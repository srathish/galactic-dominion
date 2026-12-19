// Detailed ship models, one per hull class. Hulls are extruded from a top-down outline with bevelled edges, then fitted
// with a bridge, turrets with barrels, engine bells, sensor masts and lit trim. Two looks: "near" (2020s-2100s spacecraft:
// white and grey with gold foil and solar wings) and "far" (dark armoured hulls with glowing seams).
// Each model has a hull (metal, coloured by vertex) and trim (lit in the owner's colour). Ships face +Z.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Era = "near" | "far";
type Part = [THREE.BufferGeometry, string];
const paint = (geo: THREE.BufferGeometry, color: string) => {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(), c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute("color", new THREE.BufferAttribute(a, 3)); if (g.attributes.uv) g.deleteAttribute("uv"); if (!g.attributes.normal) g.computeVertexNormals(); return g;
};
const merge = (parts: Part[]) => { const g = mergeGeometries(parts.map(([geo, c]) => paint(geo, c)))!; g.computeBoundingSphere(); return g; };
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cylZ = (r1: number, r2: number, len: number, seg: number, x = 0, y = 0, z = 0) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateX(Math.PI / 2).translate(x, y, z);
const disc = (r: number, x: number, y: number, z: number) => new THREE.CircleGeometry(r, 14).rotateY(Math.PI).translate(x, y, z);

/** A hull body from a top-down outline: nose at +Z, stern at -Z, extruded upward and bevelled. */
function hullBody(len: number, wide: number, tall: number, nose = 0.35, waist = 0.6, stern = 0.85) {
  const half = len / 2, w = wide / 2, sh = new THREE.Shape();
  sh.moveTo(0, half); sh.lineTo(w * waist, half - len * nose); sh.lineTo(w, -half * 0.2); sh.lineTo(w * stern, -half); sh.lineTo(-w * stern, -half); sh.lineTo(-w, -half * 0.2); sh.lineTo(-w * waist, half - len * nose); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: tall, bevelEnabled: true, bevelThickness: tall * 0.18, bevelSize: Math.min(w, tall) * 0.16, bevelSegments: 2, curveSegments: 4 });
  // the shape lies in XY with depth along Z: turn it so the outline is in XZ and the depth is height (Y)
  geo.rotateX(-Math.PI / 2); geo.translate(0, -tall / 2, 0); geo.computeVertexNormals(); return geo;
}
function turret(x: number, y: number, z: number, s: number, metal: string, dark: string): Part[] {
  return [[new THREE.CylinderGeometry(0.11 * s, 0.13 * s, 0.07 * s, 10).translate(x, y, z), metal], [box(0.16 * s, 0.07 * s, 0.14 * s, x, y + 0.06 * s, z), metal],
    [box(0.025 * s, 0.025 * s, 0.32 * s, x + 0.04 * s, y + 0.07 * s, z + 0.2 * s), dark], [box(0.025 * s, 0.025 * s, 0.32 * s, x - 0.04 * s, y + 0.07 * s, z + 0.2 * s), dark]];
}
const PALETTE = { near: { metal: "#d9dee6", dark: "#4b5361", accent: "#c8a050", panel: "#25365c" }, far: { metal: "#56606f", dark: "#262b34", accent: "#8b95a6", panel: "#1d2433" } };
const WHITE = "#ffffff";

export interface ShipModel { hull: THREE.BufferGeometry; trim: THREE.BufferGeometry; length: number }
interface WarSpec { len: number; wide: number; tall: number; turrets: number; engines: number; nose?: number; waist?: number; stern?: number; bridge: number; extra?: "hangar" | "spine" | "fins" | "wings" }
const WAR: Record<string, WarSpec> = {
  corvette: { len: 1.0, wide: 0.42, tall: 0.12, turrets: 1, engines: 2, nose: 0.42, waist: 0.5, bridge: 0.8, extra: "fins" },
  frigate: { len: 1.3, wide: 0.5, tall: 0.15, turrets: 2, engines: 2, bridge: 1 },
  destroyer: { len: 1.7, wide: 0.48, tall: 0.16, turrets: 3, engines: 3, nose: 0.4, waist: 0.45, bridge: 1, extra: "fins" },
  cruiser: { len: 2.1, wide: 0.72, tall: 0.22, turrets: 4, engines: 3, bridge: 1.25 },
  battleship: { len: 2.6, wide: 0.9, tall: 0.28, turrets: 6, engines: 4, nose: 0.28, waist: 0.75, bridge: 1.5 },
  carrier: { len: 2.6, wide: 1.0, tall: 0.24, turrets: 2, engines: 4, nose: 0.2, waist: 0.85, stern: 1, bridge: 1.2, extra: "hangar" },
  dreadnought: { len: 3.4, wide: 1.1, tall: 0.34, turrets: 8, engines: 5, nose: 0.3, waist: 0.6, bridge: 1.8, extra: "spine" }
};

function warship(id: string, era: Era): ShipModel {
  const sp = WAR[id] ?? WAR.frigate, P = PALETTE[era], hull: Part[] = [], trim: Part[] = [], half = sp.len / 2, top = sp.tall / 2 + sp.tall * 0.18;
  hull.push([hullBody(sp.len, sp.wide, sp.tall, sp.nose, sp.waist, sp.stern), P.metal]);
  // armour belt and a darker keel
  hull.push([hullBody(sp.len * 0.82, sp.wide * 1.06, sp.tall * 0.45, (sp.nose ?? 0.35) * 1.1, sp.waist).translate(0, -sp.tall * 0.2, -sp.len * 0.04), P.dark]);
  // bridge tower, set back
  const b = sp.bridge, bz = -half * 0.35;
  hull.push([box(0.22 * b, 0.14 * b, 0.32 * b, 0, top + 0.07 * b, bz), P.metal], [box(0.15 * b, 0.08 * b, 0.18 * b, 0, top + 0.18 * b, bz - 0.03), P.metal]);
  hull.push([new THREE.CylinderGeometry(0.012 * b, 0.012 * b, 0.28 * b, 5).translate(0, top + 0.34 * b, bz - 0.08), P.dark], [new THREE.SphereGeometry(0.035 * b, 8, 6).translate(0, top + 0.48 * b, bz - 0.08), P.metal]);
  trim.push([box(0.16 * b, 0.025 * b, 0.02, 0, top + 0.13 * b, bz + 0.165 * b), WHITE]);       // bridge windows
  // turrets along the spine, fore and aft of the bridge
  for (let i = 0; i < sp.turrets; i++) {
    const row = Math.floor(i / 2), sideX = sp.turrets > 3 ? (i % 2 ? 1 : -1) * sp.wide * 0.2 : 0, z = half * 0.55 - row * (sp.len * 0.17) - (sp.turrets <= 3 ? i * sp.len * 0.15 : 0);
    if (Math.abs(z - bz) < 0.18 * b) continue; hull.push(...turret(sideX, top, z, 0.8 + sp.wide * 0.4, P.metal, P.dark));
  }
  // engines across the stern, with lit nozzles
  for (let i = 0; i < sp.engines; i++) {
    const x = sp.engines > 1 ? (i / (sp.engines - 1) - 0.5) * sp.wide * 0.75 : 0, r = 0.06 + sp.wide * 0.05;
    hull.push([cylZ(r * 0.9, r * 1.25, 0.2, 12, x, 0, -half - 0.06), P.dark]); trim.push([disc(r * 0.95, x, 0, -half - 0.165), WHITE]);
  }
  // side lights and a hull stripe in the owner's colour
  trim.push([box(0.02, 0.025, sp.len * 0.55, sp.wide * 0.5, 0, -sp.len * 0.05), WHITE], [box(0.02, 0.025, sp.len * 0.55, -sp.wide * 0.5, 0, -sp.len * 0.05), WHITE], [box(sp.wide * 0.35, 0.012, 0.05, 0, top + 0.002, half * 0.7), WHITE]);
  if (sp.extra === "fins") hull.push([box(0.03, 0.22, 0.3, sp.wide * 0.42, 0.1, -half * 0.65).rotateZ(-0.35), P.dark], [box(0.03, 0.22, 0.3, -sp.wide * 0.42, 0.1, -half * 0.65).rotateZ(0.35), P.dark]);
  if (sp.extra === "hangar") { hull.push([box(sp.wide * 0.62, 0.04, sp.len * 0.65, 0, top + 0.02, half * 0.05), P.dark]); trim.push([box(sp.wide * 0.5, 0.05, 0.03, 0, 0, half + 0.02), WHITE], [box(0.015, 0.01, sp.len * 0.6, 0, top + 0.045, half * 0.05), WHITE]); }
  if (sp.extra === "spine") { hull.push([box(0.18, 0.2, sp.len * 0.7, 0, top + 0.1, -half * 0.05), P.dark], [cylZ(0.12, 0.12, sp.len * 0.25, 10, 0, top + 0.22, half * 0.25), P.metal]); trim.push([cylZ(0.07, 0.07, 0.02, 10, 0, top + 0.22, half * 0.38), WHITE]); }
  if (era === "far") trim.push([box(sp.wide * 0.7, 0.01, 0.015, 0, top + 0.001, 0), WHITE], [box(sp.wide * 0.55, 0.01, 0.015, 0, top + 0.001, -half * 0.5), WHITE]);   // glowing seams
  else { hull.push([box(sp.wide * 0.9, 0.01, 0.16, sp.wide * 0.9, 0, -half * 0.1), P.panel], [box(sp.wide * 0.9, 0.01, 0.16, -sp.wide * 0.9, 0, -half * 0.1), P.panel]); }  // solar wings
  return { hull: merge(hull), trim: merge(trim), length: sp.len };
}

function probe(era: Era): ShipModel {
  const P = PALETTE[era];
  return { hull: merge([[cylZ(0.14, 0.18, 0.42, 6), era === "near" ? P.accent : P.metal], [new THREE.ConeGeometry(0.24, 0.1, 16, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.3), P.metal], [box(0.78, 0.015, 0.2, 0.55, 0, -0.04), P.panel], [box(0.78, 0.015, 0.2, -0.55, 0, -0.04), P.panel], [box(0.36, 0.03, 0.03), P.dark], [new THREE.CylinderGeometry(0.008, 0.008, 0.45, 4).translate(0, 0.25, -0.05), P.dark]]),
    trim: merge([[disc(0.07, 0, 0, -0.22), WHITE], [new THREE.SphereGeometry(0.025, 6, 4).translate(0, 0.48, -0.05), WHITE]]), length: 0.6 };
}
function colony(era: Era): ShipModel {
  const P = PALETTE[era], ring = new THREE.TorusGeometry(0.5, 0.075, 10, 32);
  const pods: Part[] = []; for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; pods.push([cylZ(0.11, 0.11, 0.5, 10, Math.cos(a) * 0.2, Math.sin(a) * 0.2, -0.4), P.metal]); }
  return { hull: merge([[cylZ(0.09, 0.09, 2.0, 10), P.dark], [cylZ(0.22, 0.28, 0.55, 14, 0, 0, 0.95), P.metal], [new THREE.SphereGeometry(0.22, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).translate(0, 0, 1.22), P.metal], [ring, P.metal],
    [box(1.0, 0.04, 0.05), P.dark], [box(0.04, 1.0, 0.05), P.dark], ...pods, [cylZ(0.26, 0.34, 0.32, 12, 0, 0, -1.0), P.dark]]),
    trim: merge([[new THREE.TorusGeometry(0.5, 0.03, 6, 40).translate(0, 0, 0.004), WHITE], [disc(0.22, 0, 0, -1.165), WHITE], [box(0.32, 0.04, 0.02, 0, 0.18, 1.2), WHITE]]), length: 2.2 };
}
function builder(era: Era): ShipModel {
  const P = PALETTE[era], truss: Part[] = [];
  for (const [x, y] of [[0.32, 0.18], [-0.32, 0.18], [0.32, -0.18], [-0.32, -0.18]] as const) truss.push([box(0.05, 0.05, 1.3, x, y, 0), P.dark]);
  for (const z of [-0.6, -0.2, 0.2, 0.6]) truss.push([box(0.68, 0.04, 0.04, 0, 0.18, z), P.dark], [box(0.68, 0.04, 0.04, 0, -0.18, z), P.dark], [box(0.04, 0.4, 0.04, 0.32, 0, z), P.dark], [box(0.04, 0.4, 0.04, -0.32, 0, z), P.dark]);
  return { hull: merge([...truss, [box(0.26, 0.24, 0.3, 0.1, 0, 0.3), P.accent], [box(0.26, 0.24, 0.3, -0.12, 0, -0.15), P.metal], [box(0.22, 0.2, 0.26, 0.1, 0, -0.45), P.accent], [box(0.32, 0.3, 0.42, 0, 0, 0.84), P.metal],
    [box(0.05, 0.05, 0.85, 0, 0.42, 0.3).rotateX(-0.45), P.dark], [box(0.04, 0.32, 0.04, 0, 0.5, 0.62), P.dark], [cylZ(0.18, 0.22, 0.3, 10, 0, 0, -0.82), P.dark]]),
    trim: merge([[box(0.22, 0.05, 0.02, 0, 0.06, 1.06), WHITE], [disc(0.15, 0, 0, -0.975), WHITE], [new THREE.SphereGeometry(0.03, 6, 4).translate(0, 0.66, 0.62), WHITE]]), length: 2 };
}
/** The model for a hull id in the given look. */
export function shipModel(hullId: string, era: Era = "near"): ShipModel {
  if (hullId === "probe" || hullId === "scout") return probe(era);
  if (hullId === "colony") return colony(era);
  if (hullId === "builder") return builder(era);
  return warship(hullId, era);
}
/** A defence station: a ring hub with gun pods. */
export function stationModel(era: Era = "near"): ShipModel {
  const P = PALETTE[era], parts: Part[] = [[new THREE.TorusGeometry(0.7, 0.12, 10, 24).rotateX(Math.PI / 2), P.metal], [new THREE.CylinderGeometry(0.28, 0.32, 0.5, 12), P.dark], [new THREE.CylinderGeometry(0.06, 0.06, 1.2, 6), P.dark]];
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; parts.push([box(0.12, 0.08, 0.6, Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35).rotateY(-a), P.dark]); parts.push(...turret(Math.cos(a) * 0.7, 0.12, Math.sin(a) * 0.7, 1.2, P.metal, P.dark)); }
  return { hull: merge(parts), trim: merge([[new THREE.TorusGeometry(0.7, 0.03, 6, 32).rotateX(Math.PI / 2).translate(0, 0.12, 0), WHITE], [new THREE.SphereGeometry(0.08, 8, 6).translate(0, 0.62, 0), WHITE]]), length: 1.6 };
}
