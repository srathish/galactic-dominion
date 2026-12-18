import { SAVE_VERSION, type GameState } from "../types";

export interface SaveFile { format: "galactic-dominion"; version: number; savedAt: string; state: GameState; }
export function toSave(g: GameState, now: string): SaveFile { return { format: "galactic-dominion", version: SAVE_VERSION, savedAt: now, state: g }; }
/** Validates a save. Version 1 saves (Earth only) predate the galaxy and cannot be upgraded, so they are refused. */
export function fromSave(raw: unknown): GameState | null {
  const s = raw as SaveFile; if (!s || s.format !== "galactic-dominion" || !s.state) return null;
  if (s.version !== SAVE_VERSION || !Array.isArray(s.state.worlds) || !Array.isArray(s.state.systems)) return null;
  return s.state;
}
