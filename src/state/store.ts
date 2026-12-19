import { create } from "zustand";
import { applyCommand } from "../engine/commands/commands";
import { newGame, type GameOptions } from "../engine/simulation";
import { isRecoverySave } from "../engine/persistence/save";
import type { Command, DistrictId, GameState } from "../engine/types";
import { idbGet } from "./db";
import { listSaves, newSaveId, readSave, writeSave, type SaveMeta } from "./saves";
import { explorationReach, galaxyName, updateSensors } from "../engine/space/space";
import { galaxyOf } from "../engine/types";
import { interpret } from "../engine/chat/chat";
import { ALTITUDE_JUMP, GALAXY_SWITCH, SURFACE_SWITCH, scaleForAltitude, zoomCeiling, zoomFrame } from "../rendering/zoom";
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
  /** title: the main menu over the map; game: playing. loading: a message shown while a game is prepared. */
  screen: "title" | "game"; loading: string | null; currentSave: { id: string; name: string } | null;
  toTitle(): void; play(): void;
  beginNew(seed: number, opts?: GameOptions): Promise<void>; beginScenario(kind: string): Promise<void>; openGame(g: GameState, save?: { id: string; name: string } | null): Promise<void>;
  saveAs(name: string, id?: string): Promise<SaveMeta | null>; loadSlot(id: string): Promise<boolean>;
  /** Dragging ships to a destination: who, where the drag started on screen, the pointer now, and the world or star under it. */
  drag: { ships: number[]; x0: number; y0: number; x: number; y: number } | null; dragTarget: { sys: number; body: number | null } | null;
  setDrag(d: Store["drag"]): void; setDragTarget(t: Store["dragTarget"]): void;
  /** Sends ships to a world or star; against an empire you are at peace with it asks first. */
  orderShips(ships: number[], sys: number, body: number | null): void;
  confirmWar: { civ: number; ships: number[]; sys: number; body: number | null } | null; resolveWar(choice: "war" | "move" | "cancel"): void;
  toast: { text: string; n: number } | null; lowQuality: boolean; largeText: boolean; savedAt: string | null; seenVictories: number; launchFx: number; recoverySave: boolean;
  dispatch(c: Command): boolean;
  /** Applies a command and returns why it was refused, or null. dispatch() is this plus a message on screen. */
  exec(c: Command): string | null;
  /** Orders typed as text: what was said and what was done about it. */
  chatLog: { from: "you" | "game"; text: string; bad?: boolean }[]; chatOpen: boolean; setChatOpen(v: boolean): void; chat(text: string): void;
  /** The last typed order that changed something: the game before and after it, and the ships it moved. "cancel that" takes it back. */
  chatUndo: { text: string; before: GameState; after: GameState; ships: number[] } | null;
  /** the ships of the last typed order, so the next one can say “them” */
  chatLast: number[];
  goTo(scale: Scale, id?: number): void;
  /** Shows another galaxy's map, centred on the star you know best there. */
  viewGalaxy(id: number): void;
  setAltitude(n: number, keepGoal?: boolean): void;
  select(tile: number | null): void; setHover(tile: number | null): void; selectBody(id: number | null): void; selectSystem(id: number | null): void; selectShips(ids: number[]): void; setMoveMode(v: boolean): void;
  setPanel(p: Panel): void; setPlacing(d: DistrictId | null): void; setLayer(l: Layer): void;
  focusTile(tile: number, zoom?: boolean): void; focusPoint(x: number, z: number, zoom?: boolean): void; say(text: string): void;
  setLowQuality(v: boolean): void; setLargeText(v: boolean): void; ackVictories(): void;
  startNew(seed: number, opts?: GameOptions): void; startScenario(kind: string): void; save(slot?: string, snapshot?: GameState): Promise<void>; load(slot?: string): Promise<boolean>;
}
let counter = 0, lastBlockedSay = 0;
/** "cancel that", "undo", "never mind": taking back the last typed order. */
const isCancel = (t: string) => /^(please )?(undo|cancel|never ?mind|scratch that|take (that|it) back|belay)( that| it| this)?( (the |my )?(last |previous )?(order|command|one))?[.! ]*$/i.test(t.trim());
/** A tooltip: what something is and what it does. */
export interface Tip { title: string; kind?: string; lines: string[]; /** set by a menu button rather than the 3D map */ ui?: boolean }

/** Whose a destination is: the world's owner, or the system's owner when no world is picked. Null when it is yours or nobody's. */
export function targetOwner(g: GameState, sys: number, body: number | null): number | null {
  const o = body !== null ? g.bodies[body]?.owner ?? g.systems[sys].owner : g.systems[sys].owner; return o !== null && o !== 0 ? o : null;
}
/** Shows the loading screen, lets it paint, does the heavy work, then gives the map a moment to build before fading out. */
async function withLoading(set: (p: Partial<Store>) => void, text: string, work: () => void) {
  set({ loading: text }); await new Promise(r => setTimeout(r, 60));
  try { work(); } finally { await new Promise(r => setTimeout(r, 700)); set({ loading: null }); }
}
export const useGame = create<Store>((set, get) => ({
  game: newGame(2026), scale: "surface", world: 0, system: 0, fade: 0, altitude: ALTITUDE_JUMP.surface, altitudeGoal: null, focusBody: null, focusSystem: null, tip: null,
  setTip: t => { const cur = get().tip; if (cur === t || (cur && t && cur.title === t.title && cur.lines.join() === t.lines.join())) return; set({ tip: t }); },
  setFocusSystem: id => { if (get().focusSystem !== id) set({ focusSystem: id }); },
  setFocusBody: id => { if (get().focusBody !== id) set({ focusBody: id }); },
  selectedTile: null, hoverTile: null, selectedBody: null, selectedSystem: null, selectedShips: [], moveMode: false,
  screen: "title", loading: null, currentSave: null, drag: null, dragTarget: null, confirmWar: null, panel: null, placing: null, layer: "none", focus: null, cityTab: "districts", toast: null, lowQuality: false, largeText: false, savedAt: null, seenVictories: 0, launchFx: 0, recoverySave: false,
  dispatch(c) { const err = get().exec(c); if (err) { get().say(err); sfx("error"); return false; } return true; },
  chatLog: [], chatOpen: false, setChatOpen: v => { if (get().chatOpen !== v) set({ chatOpen: v }); },
  chatUndo: null, chatLast: [],
  chat(text) {
    const push = (reply: string, bad = false) => set({ chatLog: [...get().chatLog, { from: "you" as const, text }, { from: "game" as const, text: reply, bad }].slice(-60), chatOpen: true });
    if (isCancel(text)) {
      const u = get().chatUndo, g = get().game;
      if (!u) return push("There is no typed order to cancel.");
      // nothing has happened since: put the game back exactly as it was before the order
      if (g === u.after) { set({ game: u.before, chatUndo: null, selectedShips: get().selectedShips.filter(id => u.before.ships.some(s => s.id === id && s.civ === 0)) }); sfx("click"); return push(`Cancelled “${u.text}”. Everything is as it was before that order.`); }
      // the game has moved on: the most that can be done is to stop the ships that order sent
      const ships = u.ships.filter(id => g.ships.some(s => s.id === id && s.civ === 0 && (s.route.length > 0 || s.destBody !== null || s.campaign != null || !!s.next)));
      if (!ships.length) { set({ chatUndo: null }); return push(`“${u.text}” can no longer be cancelled: turns have passed and nothing it started is still under way.`, true); }
      get().exec({ type: "campaign", ships, civ: null }); const err = get().exec({ type: "stopShips", ships }); set({ chatUndo: null });
      return push(err ? `The campaign order is cancelled, but the ships from “${u.text}” are between stars and will finish their jump.` : `Stopped the ${ships.length} ship${ships.length === 1 ? "" : "s"} still carrying out “${u.text}”. Any already between stars finish that jump. Other effects of the order stand, because turns have passed.`);
    }
    const st = get(), plan = interpret(st.game, text, { system: st.system, last: st.chatLast });
    let done = 0, err: string | null = null;
    for (const c of plan.commands) { err = get().exec(c); if (err) break; done++; if (c.type === "endTurn" && get().game.event) break; }
    const stopped = !err && done < plan.commands.length ? ` Stopped after ${done} turn${done === 1 ? "" : "s"}: a decision is waiting.` : "";
    const reply = err ? (done ? `${plan.reply} But after ${done} of ${plan.commands.length} steps: ${err}` : err) : plan.reply + stopped;
    if (err) sfx("error");
    push(reply, !!err);
    const named = plan.commands.flatMap(c => ("ships" in c ? c.ships : "ship" in c ? [c.ship] : [])); if (done && named.length) set({ chatLast: named });
    // ending a turn cannot be taken back; anything else that changed the game can
    if (done && !plan.commands.some(c => c.type === "endTurn")) set({ chatUndo: { text, before: st.game, after: get().game, ships: plan.commands.flatMap(c => ("ships" in c ? c.ships : "ship" in c ? [c.ship] : [])) } });
    if (!err && plan.look) { const u = get(), g = u.game;
      if (plan.look.galaxy !== undefined) u.viewGalaxy(plan.look.galaxy);
      else if (plan.look.sys !== undefined && g.systems[plan.look.sys]?.seen) { const s = g.systems[plan.look.sys]; if (galaxyOf(s) !== galaxyOf(g.systems[u.system])) u.viewGalaxy(galaxyOf(s)); else if (u.scale !== "galaxy") u.goTo("galaxy"); const v = get(); v.selectSystem(s.id); v.focusPoint(zoomFrame.x + zoomFrame.galaxyScale * (s.x - g.systems[v.system].x), zoomFrame.z + zoomFrame.galaxyScale * (s.y - g.systems[v.system].y), false); } }
  },
  exec(c) {
    const before = get().game, next = structuredClone(before), err = applyCommand(next, c);
    if (err) return err;
    const patch: Partial<Store> = { game: next };
    if (c.type === "endTurn") { sfx("turn"); if (next.stats.launchTurn === before.turn && next.stats.launchTurn !== before.stats.launchTurn) { patch.launchFx = ++counter; sfx("launch"); } void get().save("autosave", next); }
    else sfx(c.type === "setResearch" || c.type === "queueDistrict" || c.type === "queueShip" ? "confirm" : "click");
    if (next.event && !before.event) sfx("alert");
    patch.selectedShips = get().selectedShips.filter(id => next.ships.some(s => s.id === id && s.civ === 0));
    if (get().scale === "surface" && next.worlds[get().world]?.owner !== 0) { patch.scale = "system"; patch.selectedTile = null; patch.placing = null; patch.fade = ++counter; }
    set(patch); return null;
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
  viewGalaxy(id) {
    const st = get(), g = st.game; if (galaxyOf(g.systems[st.system]) === id && st.scale === "galaxy") return;
    const there = g.systems.filter(s => galaxyOf(s) === id && s.seen);
    if (!there.length) { st.say(`Nothing in ${galaxyName(g, id)} has been found yet. Chart the star with the rift that leads there.`); return; }
    // where your ships or systems are, else the first star you have charted, else the far end of the rift
    const anchor = (id === 0 ? g.systems[0] : null) ?? there.find(s => s.owner === 0) ?? there.find(s => g.ships.some(x => x.civ === 0 && x.sys === s.id)) ?? there.find(s => s.explored) ?? there[0];
    const cap = zoomCeiling(explorationReach(g));
    sfx("whoosh"); set({ scale: "galaxy", system: anchor.id, focusSystem: anchor.id, focusBody: null, selectedSystem: anchor.id, selectedBody: null, selectedTile: null, placing: null, moveMode: st.moveMode, altitude: Math.min(ALTITUDE_JUMP.galaxy, cap), altitudeGoal: null, fade: ++counter });
    get().focusPoint(zoomFrame.x, zoomFrame.z, false);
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
    if (slot === "autosave" && game.defeated) { set({ recoverySave: isRecoverySave(await idbGet("slot:autosave")) }); return; }
    if (slot === "autosave") { const m = await writeSave(game, "autosave", "Autosave"); if (m) set({ savedAt: m.savedAt, recoverySave: true }); return; }
    // a quick save goes into the slot this game was last saved to or loaded from, or a new one
    const cur = get().currentSave; await get().saveAs(cur?.name ?? `${game.civs[0]?.name ?? "Game"}, turn ${game.turn}`, cur?.id);
  },
  async saveAs(name, id) {
    const g = get().game, slot = id ?? newSaveId(), m = await writeSave(g, slot, name.trim() || `Turn ${g.turn}`);
    if (!m) { get().say("Could not save in this browser. Use Download save file instead."); return null; }
    set({ savedAt: m.savedAt, currentSave: { id: m.id, name: m.name } }); get().say(`Saved: ${m.name}.`); return m;
  },
  async load(slot = "manual") {
    if (slot === "manual") { const latest = (await listSaves()).find(m => !m.auto); if (!latest) { get().say("No saved game found."); return false; } slot = latest.id; }
    return get().loadSlot(slot);
  },
  async loadSlot(id) {
    await listSaves(); // picks up saves made before save slots existed
    const g = await readSave(id);
    if (!g) { get().say("That save could not be read, or it comes from an older version."); return false; }
    const meta = (await listSaves()).find(m => m.id === id);
    await get().openGame(g, id === "autosave" ? null : { id, name: meta?.name ?? "Saved game" }); return true;
  },
  async openGame(g, save = null) {
    await withLoading(set, `Loading turn ${g.turn}`, () => {
      updateSensors(g);
      set({ game: g, screen: "game", currentSave: save, scale: "surface", world: 0, system: 0, altitude: ALTITUDE_JUMP.surface, altitudeGoal: null, fade: ++counter, selectedTile: null, selectedBody: null, selectedSystem: null, selectedShips: [], placing: null, panel: null, seenVictories: g.victories.length });
    });
    get().say(`Loaded turn ${g.turn}.`);
  },
  async beginNew(seed, opts) { await withLoading(set, "Forming the galaxy", () => { get().startNew(seed, opts); set({ screen: "game", currentSave: null }); }); },
  async beginScenario(kind) { await withLoading(set, "Playing the early centuries for you", () => { get().startScenario(kind); set({ screen: "game", currentSave: null }); }); },
  setDrag: d => set({ drag: d }), setDragTarget: t => { const c = get().dragTarget; if (c === t || (c && t && c.sys === t.sys && c.body === t.body)) return; set({ dragTarget: t }); },
  orderShips(ships, sys, body) {
    const st = get(), g = st.game, foe = targetOwner(g, sys, body);
    if (foe !== null && g.civs[foe]?.contact && g.civs[foe].status !== "war") { set({ confirmWar: { civ: foe, ships, sys, body } }); return; }
    if (st.dispatch({ type: "moveShips", ships, sys, body })) {
      const where = body !== null ? g.bodies[body].name : g.systems[sys].name;
      st.say(foe !== null && g.civs[foe]?.status === "war" ? `Attack ordered on ${where}. Battles are fought at the end of each turn once your warships arrive.` : `Course set for ${where}.`);
      set({ moveMode: false });
    }
  },
  resolveWar(choice) {
    const c = get().confirmWar; set({ confirmWar: null }); if (!c || choice === "cancel") return;
    if (choice === "war" && !get().dispatch({ type: "diplomacy", civ: c.civ, action: "war" })) return;
    if (c.ships.length) get().orderShips(c.ships, c.sys, c.body);
  },
  toTitle: () => set({ screen: "title", panel: null, placing: null, moveMode: false }),
  play: () => set({ screen: "game" })
}));
