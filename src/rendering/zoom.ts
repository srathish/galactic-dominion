import { hash2 } from "../engine/rng";

/** Where the camera is anchored, written by the scene each frame so the minimap can aim at the same point. */
export const zoomFrame = { x: 0, y: 0, z: 0, frozen: false, galaxyScale: 1, systemX: 0, systemZ: 0 };

/** Continuous altitude, on a logarithmic scale.
 *  0 surface, 1 Earth and its moon, 2 the star system, 3 nearby stars, 4 the observable galaxy. */
export const ALTITUDE_MIN = 0;
export const ALTITUDE_MAX = 4;
/** Where the breadcrumb, hotkeys and double-click land. The camera eases; it does not cut. */
export const ALTITUDE_JUMP = { surface: 0.32, system: 1.72, galaxy: 3.55 } as const;
/** Below this altitude the flat surface map is shown; above it the 3D planet. They never overlap: crossing it cuts behind a short fade. */
export const SURFACE_SWITCH = 0.95;
/** Above this altitude the galaxy map is shown; below it the star system. Same rule: one tier at a time. */
export const GALAXY_SWITCH = 2.4;

const LOG_NEAR = Math.log(15);
const LOG_FAR = Math.log(420);

export function altitudeDistance(alt: number): number {
  const a = Math.max(ALTITUDE_MIN, Math.min(ALTITUDE_MAX, alt));
  return Math.exp(LOG_NEAR + (a / ALTITUDE_MAX) * (LOG_FAR - LOG_NEAR));
}
export function distanceToAltitude(dist: number): number {
  const d = Math.max(Math.exp(LOG_NEAR), Math.min(Math.exp(LOG_FAR), dist));
  return ((Math.log(d) - LOG_NEAR) / (LOG_FAR - LOG_NEAR)) * ALTITUDE_MAX;
}

export function scaleForAltitude(alt: number): "surface" | "system" | "galaxy" {
  if (alt < SURFACE_SWITCH) return "surface";
  if (alt < GALAXY_SWITCH) return "system";
  return "galaxy";
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** How strongly each scale is on screen. Neighbours overlap so the view crossfades instead of cutting. */
export function lodBlend(alt: number): { surface: number; orbit: number; system: number; galaxy: number } {
  // Three tiers, never on screen together: the planet's surface, its star system, the galaxy.
  const surface = alt < SURFACE_SWITCH ? 1 : 0, inSystem = alt >= SURFACE_SWITCH && alt < GALAXY_SWITCH ? 1 : 0;
  const orbit = inSystem * (1 - smooth(1.42, 1.88, alt));
  const system = inSystem * smooth(1.18, 1.62, alt);
  const galaxy = alt >= GALAXY_SWITCH ? 1 : 0;
  return { surface, orbit, system, galaxy };
}

/** Size of each layer around the point the camera is looking at. The surface shrinks onto the planet; the system shrinks onto its star. */
export function contentScale(alt: number): { surface: number; system: number; galaxy: number } {
  return {
    surface: 1,
    // Just above the switch the focused planet fills the view, then the system eases out to its normal size.
    system: (1.08 - smooth(1.2, 2.85, alt) * 0.76) * (1 + 3.2 * (1 - smooth(SURFACE_SWITCH, 1.3, alt))),
    galaxy: 1.4 - smooth(2.25, 3.85, alt) * 0.4
  };
}

/** 0 keeps the focused world in the middle of the frame; 1 puts the star there. */
export function systemCenterT(alt: number): number {
  // the focused planet stays centred while the view is magnified, then the frame slides over to the star
  return smooth(1.3, 1.7, alt);
}

/** Highest altitude the player may scroll to. Unexplored space stays out of frame. Full surveillance opens the whole galaxy. */
export function zoomCeiling(reachLy: number): number {
  if (!Number.isFinite(reachLy)) return 2;
  if (reachLy >= 1e8) return ALTITUDE_MAX;
  const t = Math.max(0, Math.min(1, (reachLy - 18) / 110));
  return 2 + 2 * t;
}

/** Stars the galaxy map is allowed to draw. Anything not discovered is omitted so dust and halos cannot leak its position. */
export function discoveredSystems<T extends { seen: boolean }>(systems: T[]): T[] {
  return systems.filter(s => s.seen);
}

/** Moon orbit distance. Each moon gets its own radius; a shared constant made every moon circle its planet at the same distance. */
export function moonRadius(id: number, size: number, seed: number): number {
  return 2.35 + size * 0.5 + hash2(id, 8, seed) * 1.85;
}

/** Altitude change for one step of a two-finger pinch. `previous` and `next` are the pixel gap between the fingers.
 *  Spreading them zooms in, so altitude falls, matching a wheel scroll upward. Each event is capped so one pinch cannot skip a whole scale. */
export function pinchAltitudeDelta(previous: number, next: number): number {
  if (!(previous > 0) || !(next > 0) || previous === next) return 0;
  const raw = Math.log(previous / next) * 0.85;
  if (Math.abs(raw) < 0.001) return 0;
  return Math.max(-0.2, Math.min(0.2, raw));
}

/** Fraction of an in-system hop already flown. 0 at departure. The old view jumped 30% of the way immediately. */
export function inSystemProgress(eta: number, trip: number): number {
  const total = Math.max(1, trip, eta);
  return Math.max(0, Math.min(1, 1 - eta / total));
}
