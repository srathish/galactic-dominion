// Save slots: any number of named saves plus the autosave, each with a small summary for the Load screen.
// Saves live in this browser (IndexedDB, falling back to localStorage); they can also be downloaded and opened as files.
import { fromSave, toSave, type SaveFile } from "../engine/persistence/save";
import { gameCalendar } from "../engine/calendar/calendar";
import type { GameState } from "../engine/types";
import { idbDel, idbGet, idbSet } from "./db";

export interface SaveMeta {
  id: string; name: string; auto: boolean; savedAt: string;
  turn: number; year: number; era: string; civ: string; population: number; worlds: number; systems: number; seed: number;
}
const INDEX = "index:v1", key = (id: string) => "slot:" + id;
// The autosave at the end of a turn and a save by the player can overlap; without a queue the second one
// to finish wrote back an index read before the first, and that save vanished from the list.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> { const run = queue.then(fn, fn); queue = run.catch(() => undefined); return run; }

export function summarize(g: GameState, id: string, name: string, savedAt: string): SaveMeta {
  const cal = gameCalendar(g);
  return { id, name, auto: id === "autosave", savedAt, turn: g.turn, year: cal.year, era: cal.era, civ: g.civs[0]?.name ?? "Your civilization",
    population: g.globalPopulation, worlds: g.worlds.filter(w => w.owner === 0).length, systems: g.systems.filter(s => s.owner === 0).length, seed: g.seed };
}
async function readIndex(): Promise<SaveMeta[]> { const raw = await idbGet(INDEX); return Array.isArray(raw) ? (raw as SaveMeta[]) : []; }

/** Every save, newest first. Saves from before slots existed ("manual" and the old autosave) are picked up once. */
export function listSaves(): Promise<SaveMeta[]> { return serial(listSavesNow); }
let migrated = false;
async function listSavesNow(): Promise<SaveMeta[]> {
  let index = await readIndex(), changed = false;
  if (!migrated) for (const [old, id, name] of [["manual", "legacy-manual", "Saved game"], ["autosave", "autosave", "Autosave"]] as const) {
    if (index.some(m => m.id === id)) continue;
    const raw = await idbGet(old) as SaveFile | null, g = fromSave(raw);
    if (!g || !raw) continue;
    if (old !== key(id)) await idbSet(key(id), raw);
    index.push(summarize(g, id, name, raw.savedAt)); changed = true;
  }
  migrated = true; if (changed) await idbSet(INDEX, index);
  index = index.filter(m => m && m.id);
  return index.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}
export function writeSave(g: GameState, id: string, name: string): Promise<SaveMeta | null> { const copy = structuredClone(g); return serial(() => writeSaveNow(copy, id, name)); }
async function writeSaveNow(g: GameState, id: string, name: string): Promise<SaveMeta | null> {
  const now = new Date().toISOString();
  if (!(await idbSet(key(id), toSave(g, now)))) return null;
  const meta = summarize(g, id, name, now), index = (await readIndex()).filter(m => m.id !== id);
  index.push(meta); await idbSet(INDEX, index); return meta;
}
export async function readSave(id: string): Promise<GameState | null> { return fromSave(await idbGet(key(id))); }
export function deleteSave(id: string): Promise<void> { return serial(async () => { await idbDel(key(id)); await idbSet(INDEX, (await readIndex()).filter(m => m.id !== id)); }); }
export function renameSave(id: string, name: string): Promise<void> { return serial(async () => { await idbSet(INDEX, (await readIndex()).map(m => (m.id === id ? { ...m, name } : m))); }); }
export const newSaveId = () => Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);

/** A save as a file the player can keep or move to another browser. */
export function downloadSave(g: GameState, name: string) {
  const blob = new Blob([JSON.stringify(toSave(g, new Date().toISOString()))], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
  a.download = `${name.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "galactic-dominion"} turn ${g.turn}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export async function readSaveFile(file: File): Promise<GameState | null> { try { return fromSave(JSON.parse(await file.text())); } catch { return null; } }
