// The warfare lab's engine: sets up a battle in a real game state and runs the game's own battle() on it.
// Nothing here changes the rules; it only arranges ships, so what you see is what the game does.
import { newGame } from "../../src/engine/simulation";
import { spawnShip, shipStats, militaryLevel } from "../../src/engine/space/space";
export { militaryLevel };
import { battle, forces, simulateOdds, attackStrength, type BattleLog, type Unit } from "../../src/engine/combat/combat";
import { XP, RANK_NAMES, expectedDamage } from "../../src/data/combat";
export { RANK_NAMES };
import { HULLS } from "../../src/data/space";
import { TECH_LIST } from "../../src/data/technologies";
import type { GameState } from "../../src/engine/types";

export interface Group { id: number; hull: string; weapon: string | null; defense: string | null; count: number; rank?: number; }
export interface Setup {
  attacker: Group[]; defender: Group[];
  /** the defender is a rival empire; its technology level (1 to 6) scales its ships and stations, as in the game */
  foeTech: number; ownsSystem: boolean; homeSystem: boolean; worldsHeld: number;
  /** how many Military technologies you know (0 to 10); each adds half a level to your arms, like a rival's technology */
  myMilitary: number;
  /** the player's late hull technologies: Nanotechnology gives +15% hull, Neutronium +30% */
  playerHullTech: "none" | "nanotechnology" | "neutronium";
  battleNo: number;
}
export const WAR_HULLS = Object.values(HULLS).filter(h => h.role === "war").map(h => h.id);
const SYS = 3, FOE = 1;

let base: GameState | null = null;
const designId = (gr: Group) => `lab:${gr.hull}:${gr.weapon ?? "-"}:${gr.defense ?? "-"}`;

/** A game state with both fleets in one system, ready for battle(). */
export function stage(s: Setup): GameState {
  base ??= newGame(4242);
  const g = structuredClone(base);
  g.ships = []; g.battles = []; g.log = []; g.turn = 1000 + s.battleNo;
  for (const sys of g.systems) if (sys.owner === FOE) sys.owner = null;
  const c = g.civs[FOE]; c.status = "war"; c.contact = true; c.tech = s.foeTech; c.home = s.homeSystem ? SYS : -1; c.alive = true;
  const sys = g.systems[SYS]; sys.owner = s.ownsSystem ? FOE : null;
  // worlds held count toward the rival's stations (up to 2)
  sys.bodies.forEach((b, i) => { g.bodies[b].owner = s.ownsSystem && i < s.worldsHeld ? FOE : null; });
  const military = TECH_LIST.filter(t => t.track === "Military").map(t => t.id);
  g.research.known = g.research.known.filter(t => t !== "nanotechnology" && t !== "neutronium" && !military.includes(t)).concat(military.slice(0, s.myMilitary));
  if (s.playerHullTech !== "none") g.research.known.push(s.playerHullTech);
  for (const [civ, groups] of [[0, s.attacker], [FOE, s.defender]] as const) for (const gr of groups) {
    const id = designId(gr); if (!g.designs.some(d => d.id === id)) g.designs.push({ id, name: HULLS[gr.hull].name, hull: gr.hull, weapon: gr.weapon, defense: gr.defense, engine: 1 });
    for (let i = 0; i < gr.count; i++) { const sh = spawnShip(g, civ, id, SYS, null); sh.xp = gr.rank ? XP.ranks[gr.rank - 1] : 0; }
  }
  return g;
}
export interface Fight { retreated: number; shots: number; kills: number; log: BattleLog; winner: "attacker" | "defender" | "draw" | "none"; rounds: number; aLost: number; bLost: number; aHp: number; bHp: number; aHp0: number; bHp0: number; }
export function fight(s: Setup): Fight {
  const g = stage(s), log = { a: [], b: [], shots: [], hpAfterRound: [] } as BattleLog;
  const r = battle(g, SYS, 0, FOE, log);
  const sum = (u: { hp: number }[]) => u.reduce((t, x) => t + Math.max(0, x.hp), 0);
  if (!r) return { retreated: 0, shots: 0, kills: 0, log, winner: "none", rounds: 0, aLost: 0, bLost: 0, aHp: sum(log.a), bHp: sum(log.b), aHp0: sum(log.a), bHp0: sum(log.b) };
  const last = r.rounds.at(-1)!;
  const end = log.hpAfterRound.at(-1); const lost = (k: "a" | "b") => end ? end[k].filter(h => h <= 0).length : 0; // ships and stations destroyed
  return { retreated: r.retreated ?? 0, shots: log.shots.length, kills: log.shots.filter(x => x.kill).length, log, winner: r.winner === 0 ? "attacker" : r.winner === FOE ? "defender" : "draw", rounds: r.rounds.length, aLost: lost("a"), bLost: lost("b"), aHp: last.aHp, bHp: last.bHp, aHp0: sum(log.a), bHp0: sum(log.b) };
}
/** Plays the same battle many times with different luck. */
export function odds(s: Setup, runs = 500) {
  let att = 0, def = 0, draw = 0, aLost = 0, bLost = 0; const rounds = Array(10).fill(0); let retreats = 0;
  for (let k = 0; k < runs; k++) { const f = fight({ ...s, battleNo: 5000 + k * 7 }); if (f.winner === "attacker") att++; else if (f.winner === "defender") def++; else draw++; aLost += f.aLost; bLost += f.bLost; rounds[f.rounds]++; if (f.retreated) retreats++; }
  return { runs, att: att / runs, def: def / runs, draw: draw / runs, aLost: aLost / runs, bLost: bLost / runs, rounds, retreats: retreats / runs };
}
/** Each side's units as the game sees them: name, hull, attack, weapon and defence. */
export function roster(s: Setup) {
  const g = stage(s), describe = (civ: number) => forces(g, civ, SYS).map(u => ({ name: u.ship ? shipStats(g, u.ship).name : "Defence station", station: !u.ship, hp: Math.round(u.hp), atk: Math.round(u.atk * 10) / 10, def: Math.round(u.def * 10) / 10, rank: u.ship ? shipStats(g, u.ship).rank : 0, weapon: u.weapon, defense: u.defense }));
  return { a: describe(0), b: describe(FOE) };
}
/** The chance to win within three turns, using the game's preview simulation. */
export function threeTurnOdds(s: Setup) { const g = stage(s); return simulateOdds(forces(g, 0, SYS), forces(g, FOE, SYS), 400); }
/** Civ-style preview: for each kind of unit on each side against each kind on the other, the strengths and the expected damage both ways. */
export function matchups(s: Setup) {
  const g = stage(s), A = forces(g, 0, SYS), B = forces(g, FOE, SYS), name = (u: Unit) => (u.ship ? shipStats(g, u.ship).name : "Station");
  const uniq = (u: Unit[]) => [...new Map(u.map(x => [`${name(x)}|${x.weapon}|${x.defense}|${x.xp}`, x])).values()];
  const rows: { a: string; b: string; aAtk: number; bDef: number; dealt: number; bAtk: number; aDef: number; taken: number }[] = [];
  for (const a of uniq(A)) for (const b of uniq(B)) {
    const aAtk = attackStrength(a, b), bAtk = attackStrength(b, a);
    rows.push({ a: name(a), b: name(b), aAtk: Math.round(aAtk), bDef: Math.round(b.def), dealt: a.atk > 0 ? Math.round(expectedDamage(aAtk, b.def)) : 0, bAtk: Math.round(bAtk), aDef: Math.round(a.def), taken: b.atk > 0 ? Math.round(expectedDamage(bAtk, a.def)) : 0 });
  }
  return rows.slice(0, 12);
}
