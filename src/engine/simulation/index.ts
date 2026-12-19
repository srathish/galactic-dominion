import { makeEarth } from "../generation/world";
import { generateGalaxy, type GalaxyShape } from "../generation/galaxy";
import { ensureGalaxies } from "../generation/galaxies";
import { computeEconomy, syncPopulation } from "../economy/economy";
import { applyCommand } from "../commands/commands";
import { ensureDefaultDesigns, updateSensors } from "../space/space";
import { SAVE_VERSION, zeroYields, type Command, type GameState, type Speed } from "../types";

export interface GameOptions { speed?: Speed; galaxy?: string; shape?: GalaxyShape; }
/** A fresh campaign: unified Earth, 2026, three settlements, and a galaxy that already exists beyond sight. */
export function newGame(seed: number, opts: GameOptions = {}): GameState {
  const galaxy = generateGalaxy(seed, opts.galaxy ?? "tiny", opts.shape ?? "spiral");
  const g: GameState = { version: SAVE_VERSION, seed, speed: opts.speed ?? "standard", turn: 1, worlds: [makeEarth(seed)], ...galaxy, ships: [], designs: [],
    stock: { credits: 400, minerals: 220, culture: 0, influence: 0 }, income: zeroYields(), research: { current: null, progress: 0, known: [] },
    government: "republic", evolution: null, ascension: 0, globalPopulation: 8.1, stability: 62, baseEnergy: 1, event: null, fired: [],
    council: { formed: false, nextVote: 0, leader: null, proposal: null }, crisis: { warned: false, active: false, defeated: false, civ: null },
    battles: [], discoveries: [], victories: [], defeated: false, econLead: 0, notes: [], log: [], stats: {}, uid: 1 };
  g.worlds[0].body = g.bodies.find(b => b.world === 0)!.id;
  ensureGalaxies(g);
  const eco = computeEconomy(g); g.baseEnergy = eco.energyProduced; g.income = eco.net; g.stability = eco.stabilityTarget; syncPopulation(g); ensureDefaultDesigns(g); updateSensors(g);
  g.notes.push({ turn: 1, text: "2026. Humanity has unified under one planetary government. Choose what to research first.", kind: "info" });
  return g;
}
/** Rebuilds a game from its seed and command log. */
export function replay(seed: number, opts: GameOptions, log: Command[]): GameState { const g = newGame(seed, opts); for (const c of log) applyCommand(g, c); return g; }
/** Short fingerprint of everything that matters, for determinism checks. */
export function stateHash(g: GameState): string {
  const s = JSON.stringify([g.turn, g.stock, g.research, g.stability, g.government, g.evolution, g.victories, g.ships, g.civs, g.systems.map(x => [x.owner, x.explored, x.seen, x.megas, x.gate]), g.bodies.map(b => [b.owner, b.outpost, b.surveyed, b.world]),
    g.worlds.map(w => [w.owner, w.terraform, w.settlements, w.tiles.map(t => [t.terrain, t.owner, t.district, t.urban ? 1 : 0, t.resource])])]);
  let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16);
}
