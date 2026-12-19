import { SAVE_VERSION, type GameState } from "../types";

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
  return s.state;
}
/** An autosave can recover a game only when that game is not already lost. */
export function isRecoverySave(raw: unknown): boolean {
  const g = fromSave(raw);
  return !!g && !g.defeated;
}
