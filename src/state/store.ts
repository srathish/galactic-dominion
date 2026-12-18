import { create } from "zustand";
import { applyCommand } from "../engine/commands/commands";
import { newGame, type GameOptions } from "../engine/simulation";
import { fromSave, isRecoverySave, toSave } from "../engine/persistence/save";
import type { Command, DistrictId, GameState } from "../engine/types";
import { idbGet, idbSet } from "./db";
import { explorationReach, updateSensors } from "../engine/space/space";
import { ALTITUDE_JUMP, GALAXY_SWITCH, SURFACE_SWITCH, scaleForAltitude, zoomCeiling } from "../rendering/zoom";
import { makeScenario } from "../engine/simulation/scenario";
import { sfx } from "./audio";

export type Layer = "none" | "ownership" | "resources" | "habitability";
export type Panel = "research" | "empire" | "economy" | "government" | "diplomacy" | "military" | "exploration" | "help" | "system" | "ships" | null;
export type Scale = "surface" | "system" | "galaxy";
export interface Focus { kind: "tile" | "point"; tile: number; x: number; z: number; zoom: boolean; n: number; }
interface Store {
  game: GameState;
  scale: Scale; world: number; system: number; fade: number; altitude: number; altitudeGoal: number | null;
  /** The planet the system view zooms toward: the one clicked, or the one under the cursor when scrolling in. */
  focusBody: number | null; setFocusBody(id: number | null): void;
  tip: Tip | null; setTip(t: Tip | null): void;
  /** The star the galaxy view zooms toward: the one clicked, or the one under the cursor when scrolling in. */
  focusSystem: number | null; setFocusSystem(id: number | null): void;
  selectedTile: number | null; hoverTile: number | null; selectedBody: number | null; selectedSystem: number | null; selectedShips: number[]; moveMode: boolean;
  panel: Panel; placing: DistrictId | null; layer: Layer; focus: Focus | null; cityTab: "districts" | "ships" | "governor";
  toast: { text: string; n: number } | null; lowQuality: boolean; largeText: boolean; savedAt: string | null; seenVictories: number; launchFx: number; recoverySave: boolean;
  dispatch(c: Command): boolean;
  goTo(scale: Scale, id?: number): void;
  setAltitude(n: number, keepGoal?: boolean): void;
  select(tile: number | null): void; setHover(tile: number | null): void; selectBody(id: number | null): void; selectSystem(id: number | null): void; selectShips(ids: number[]): void; setMoveMode(v: boolean): void;
  setPanel(p: Panel): void; setPlacing(d: DistrictId | null): void; setLayer(l: Layer): void;
  focusTile(tile: number, zoom?: boolean): void; focusPoint(x: number, z: number, zoom?: boolean): void; say(text: string): void;
  setLowQuality(v: boolean): void; setLargeText(v: boolean): void; ackVictories(): void;
  startNew(seed: number, opts?: GameOptions): void; startScenario(kind: string): void; save(slot?: string, snapshot?: GameState): Promise<void>; load(slot?: string): Promise<boolean>;
}
let counter = 0, lastBlockedSay = 0;
/** A tooltip: what something is and what it does. */
export interface Tip { title: string; kind?: string; lines: string[]; /** set by a menu button rather than the 3D map */ ui?: boolean }

export const useGame = create<Store>((set, get) => ({
  game: newGame(2026), scale: "surface", world: 0, system: 0, fade: 0, altitude: ALTITUDE_JUMP.surface, altitudeGoal: null, focusBody: null, focusSystem: null, tip: null,
  setTip: t => { const cur = get().tip; if (cur === t || (cur && t && cur.title === t.title && cur.lines.join() === t.lines.join())) return; set({ tip: t }); },
  setFocusSystem: id => { if (get().focusSystem !== id) set({ focusSystem: id }); },
  setFocusBody: id => { if (get().focusBody !== id) set({ focusBody: id }); },
  selectedTile: null, hoverTile: null, selectedBody: null, selectedSystem: null, selectedShips: [], moveMode: false,
  panel: null, placing: null, layer: "none", focus: null, cityTab: "districts", toast: null, lowQuality: false, largeText: false, savedAt: null, seenVictories: 0, launchFx: 0, recoverySave: false,
  dispatch(c) {
    const before = get().game, next = structuredClone(before), err = applyCommand(next, c);
    if (err) { get().say(err); sfx("error"); return false; }
    const patch: Partial<Store> = { game: next };
    if (c.type === "endTurn") { sfx("turn"); if (next.stats.launchTurn === before.turn && next.stats.launchTurn !== before.stats.launchTurn) { patch.launchFx = ++counter; sfx("launch"); } void get().save("autosave", next); }
    else sfx(c.type === "setResearch" || c.type === "queueDistrict" || c.type === "queueShip" ? "confirm" : "click");
    if (next.event && !before.event) sfx("alert");
    patch.selectedShips = get().selectedShips.filter(id => next.ships.some(s => s.id === id && s.civ === 0));
    if (get().scale === "surface" && next.worlds[get().world]?.owner !== 0) { patch.scale = "system"; patch.selectedTile = null; patch.placing = null; patch.fade = ++counter; }
    set(patch); return true;
  },
  goTo(scale, id) {
    const st = get(), g = st.game; let world = st.world, system = st.system;
    if (scale === "surface") { world = id ?? world; if (!g.worlds[world] || g.worlds[world].owner !== 0) { st.say("You have no settlement there to visit."); return; } system = g.bodies[g.worlds[world].body].system; }
    else if (scale === "system") { system = id ?? system; if (!g.systems[system].explored) { st.say("Send a ship there first to chart that system."); return; } set({ focusSystem: system, focusBody: system === st.system ? st.focusBody : null }); }
    const cap = zoomCeiling(explorationReach(g));
    const altitudeGoal = scale === "galaxy" ? Math.min(ALTITUDE_JUMP.galaxy, cap) : ALTITUDE_JUMP[scale];
    sfx("whoosh"); set({ scale, world, system, altitudeGoal, fade: ++counter, // a jump to a place uses that place, not whatever the cursor last pointed at on the way
      ...(scale === "surface" ? { focusBody: g.worlds[world].body, focusSystem: system } : scale === "system" ? { focusSystem: system } : {}), selectedTile: null, hoverTile: null, placing: null, moveMode: false, selectedBody: scale === "system" ? st.selectedBody : null, selectedSystem: scale === "galaxy" ? system : st.selectedSystem });
    if (scale === "surface") { const cap = g.worlds[world].settlements[0]; if (cap) get().focusTile(cap.tile, false); }
  },
  select: tile => set({ selectedTile: tile }),
  setHover: tile => { if (get().hoverTile !== tile) set({ hoverTile: tile }); },
  selectBody: id => set(id !== null && get().altitude >= SURFACE_SWITCH ? { selectedBody: id, focusBody: id } : { selectedBody: id }), selectSystem: id => set(id !== null && get().altitude >= GALAXY_SWITCH ? { selectedSystem: id, focusSystem: id } : { selectedSystem: id }), selectShips: ids => set({ selectedShips: ids, moveMode: false }), setMoveMode: v => set({ moveMode: v }),
  setPanel: p => { sfx("click"); set({ panel: get().panel === p ? null : p }); },
  setAltitude(n, keepGoal = false) {
    const st = get(), g = st.game, cap = zoomCeiling(explorationReach(g)), prev = st.altitude;
    let altitude = Math.max(0, Math.min(cap, n));
    const patch: Partial<Store> = {};
    if (prev >= SURFACE_SWITCH && altitude < SURFACE_SWITCH) {
      // Dropping to a surface: use the planet being looked at, if it has a map of ours.
      const fb0 = st.focusBody !== null && g.bodies[st.focusBody]?.system === st.system ? st.focusBody : null;
      const fb = fb0 ?? (g.bodies[g.worlds[st.world]?.body]?.system === st.system ? g.worlds[st.world].body : null), b = fb !== null ? g.bodies[fb] : null, w = b && b.world !== null ? g.worlds[b.world] : null;
      if (!w || w.owner !== 0) {
        altitude = SURFACE_SWITCH;
        const now = Date.now(); if (now - lastBlockedSay > 2500) { lastBlockedSay = now; st.say(!b ? "Point at one of your planets and scroll in to land on it." : w ? `${b.name} isn't yours, so there is no surface map to open.` : `${b.name} has no surface map. Settle it with a colony ship first.`); }
        set({ altitude, scale: scaleForAltitude(altitude), altitudeGoal: null }); return;
      }
      patch.world = w.id; patch.system = b!.system; patch.fade = ++counter; patch.selectedTile = null; patch.placing = null;
    } else if (prev < SURFACE_SWITCH && altitude >= SURFACE_SWITCH) {
      patch.fade = ++counter; patch.focusBody = g.worlds[st.world]?.body ?? null;
    }
    if (prev >= GALAXY_SWITCH && altitude < GALAXY_SWITCH) {
      // Dropping into a star system: the star being looked at, if it has been charted.
      const target = st.focusSystem ?? st.system, s = g.systems[target];
      if (!s || !s.explored) {
        altitude = GALAXY_SWITCH;
        const now = Date.now(); if (now - lastBlockedSay > 2500) { lastBlockedSay = now; st.say(s ? `${s.name} hasn't been charted. Send a probe there first.` : "Point at a star and scroll in."); }
        set({ altitude, scale: scaleForAltitude(altitude), altitudeGoal: null }); return;
      }
      patch.fade = ++counter;
      if (target !== st.system) { patch.system = target; patch.focusBody = null; patch.selectedBody = null; }
    } else if (prev < GALAXY_SWITCH && altitude >= GALAXY_SWITCH) {
      patch.fade = ++counter; patch.focusSystem = st.system;
    }
    set({ ...patch, altitude, scale: scaleForAltitude(altitude), altitudeGoal: keepGoal ? st.altitudeGoal : null });
  },
  setPlacing: d => set({ placing: d }), setLayer: l => set({ layer: l }),
  focusTile: (tile, zoom = false) => set({ focus: { kind: "tile", tile, x: 0, z: 0, zoom, n: ++counter } }),
  focusPoint: (x, z, zoom = false) => set({ focus: { kind: "point", tile: 0, x, z, zoom, n: ++counter } }),
  say: text => set({ toast: { text, n: ++counter } }),
  setLowQuality: v => set({ lowQuality: v }), setLargeText: v => set({ largeText: v }), ackVictories: () => set({ seenVictories: get().game.victories.length }),
  startNew(seed, opts) { set({ game: newGame(seed, opts), scale: "surface", world: 0, system: 0, altitude: ALTITUDE_JUMP.surface, altitudeGoal: null, fade: ++counter, selectedTile: null, selectedBody: null, selectedSystem: null, selectedShips: [], placing: null, panel: null, seenVictories: 0 }); },
  startScenario(kind) { const g = makeScenario(kind); const cap = zoomCeiling(explorationReach(g)); set({ game: g, scale: "galaxy", world: 0, system: 0, altitude: Math.min(ALTITUDE_JUMP.galaxy, cap), altitudeGoal: null, fade: ++counter, selectedTile: null, selectedBody: null, selectedSystem: 0, selectedShips: [], placing: null, panel: null, seenVictories: g.victories.length }); get().say("Scenario loaded. You are looking at the galaxy map."); },
  async save(slot = "manual", snapshot) {
    const game = snapshot ?? get().game;
    // Losing Earth used to overwrite the only autosave with the defeated turn, so "Load the autosave" reopened the defeat screen.
    if (slot === "autosave" && game.defeated) { set({ recoverySave: isRecoverySave(await idbGet("autosave")) }); return; }
    const now = new Date().toISOString(), ok = await idbSet(slot, toSave(game, now));
    if (slot === "manual") get().say(ok ? "Game saved." : "Could not save in this browser.");
    if (ok) set({ savedAt: now, ...(slot === "autosave" ? { recoverySave: true } : {}) });
  },
  async load(slot = "manual") {
    const raw = (await idbGet(slot)) ?? (slot === "manual" ? await idbGet("autosave") : null), g = fromSave(raw);
    if (!g) { get().say("No saved game found, or it comes from an older version."); return false; }
    updateSensors(g);
    set({ game: g, scale: "surface", world: 0, system: 0, altitude: ALTITUDE_JUMP.surface, altitudeGoal: null, fade: ++counter, selectedTile: null, selectedBody: null, selectedSystem: null, selectedShips: [], placing: null, seenVictories: g.victories.length }); get().say(`Loaded turn ${g.turn}.`); return true;
  }
}));
