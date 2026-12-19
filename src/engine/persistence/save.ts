import { SAVE_VERSION, type GameState } from "../types";
import { ensureGalaxies, OTHER_GALAXIES } from "../generation/galaxies";
import { updateSensors } from "../space/space";

export interface SaveFile { format: "galactic-dominion"; version: number; savedAt: string; state: GameState; }
export function toSave(g: GameState, now: string): SaveFile { return { format: "galactic-dominion", version: SAVE_VERSION, savedAt: now, state: g }; }
/** Validates a save. Version 1 saves (Earth only) predate the galaxy and cannot be upgraded, so they are refused. */
export function fromSave(raw: unknown): GameState | null {
  const s = raw as SaveFile; if (!s || s.format !== "galactic-dominion" || !s.state) return null;
  if (s.version !== SAVE_VERSION || !Array.isArray(s.state.worlds) || !Array.isArray(s.state.systems)) return null;
  let millions = 0;
  for (const w of s.state.worlds) for (const st of w.settlements ?? []) { st.density ??= 1; if (w.owner === 0) millions += st.population; }
  s.state.globalPopulation = millions / 1000;
  // ships moved to Civ-style 100 HP; older saves kept hull points in the hundreds
  for (const sh of s.state.ships ?? []) if (sh.hp > 100) sh.hp = 100;
  // saves from before there was more than one galaxy get the others now, grown to the turn the save has reached
  if (ensureGalaxies(s.state)) { updateSensors(s.state); s.state.notes.unshift({ turn: s.state.turn, text: `Deep-space surveys have found ${OTHER_GALAXIES.length} other galaxies: ${OTHER_GALAXIES.map(x => x.name).join(", ")}. Each is reached through a rift at the rim of ours.`, kind: "good" }); }
  return s.state;
}
/** An autosave can recover a game only when that game is not already lost. */
export function isRecoverySave(raw: unknown): boolean {
  const g = fromSave(raw);
  return !!g && !g.defeated;
}
