import { WEAPONS } from "../../data/space";
import { note, roll, shipStats, knows, contact } from "../space/space";
import type { BattleReport, GameState, Ship } from "../types";

export const hostile = (g: GameState, a: number, b: number): boolean => {
  if (a === b) return false; const A = g.civs[a], B = g.civs[b]; if (!A || !B) return false;
  if (A.human) return B.status === "war" && B.contact; if (B.human) return A.status === "war" && A.contact;
  return A.wars.includes(b) || B.wars.includes(a);
};
export interface Unit { ship: Ship | null; hp: number; max: number; atk: number; weapon: string | null; defense: string | null; }
function side(g: GameState, civ: number, sys: number): Unit[] {
  return forces(g, civ, sys);
}
/** Everything a civilization would fight with in a system this turn: its ships there plus, in a system it owns, orbital defences. */
export function forces(g: GameState, civ: number, sys: number): Unit[] {
  const units: Unit[] = g.ships.filter(s => s.civ === civ && s.sys === sys && !s.transit).map(s => { const st = shipStats(g, s); return { ship: s, hp: s.hp, max: st.maxHp, atk: st.atk, weapon: st.weapon, defense: st.defense }; });
  if (g.systems[sys].owner === civ) {
    let bases = 0;
    if (civ === 0) {
      for (const b of g.systems[sys].bodies) { const w = g.bodies[b].world; if (w !== null && g.worlds[w].owner === 0) bases += g.worlds[w].tiles.filter(t => t.district === "military").length; }
      if (sys === 0) bases += 2 + Math.floor(g.research.known.length / 12);   // the home system always has some orbital defenses
    } else {
      const c = g.civs[civ];
      const held = g.systems[sys].bodies.filter(b => g.bodies[b].owner === civ).length;
      bases = Math.max(1, Math.round((c?.tech ?? 1) * 1.4) + Math.min(2, held));
      if (c && c.home === sys) bases += 2;
    }
    const hp = civ === 0 ? 160 : 130, atk = civ === 0 ? 24 : 18;
    for (let i = 0; i < bases; i++) units.push({ ship: null, hp, max: hp, atk, weapon: "kinetic", defense: "armor" });
  }
  return units;
}
/** One turn of fighting between two civilizations in a system: up to five rounds of simultaneous fire. */
/** Every shot of a battle, for replays: which side fired, from which unit at which, how hard, and what with. Units are numbered as in forces(). */
export interface Shot { round: number; side: "a" | "b"; from: number; to: number; dmg: number; weapon: string | null; }
export interface BattleLog { a: Unit[]; b: Unit[]; shots: Shot[]; hpAfterRound: { a: number[]; b: number[] }[]; }
export function battle(g: GameState, sys: number, a: number, b: number, log?: BattleLog): BattleReport | null {
  const A = side(g, a, sys), B = side(g, b, sys);
  if (log) { log.a = A.map(u => ({ ...u })); log.b = B.map(u => ({ ...u })); log.shots = []; log.hpAfterRound = []; } if (!A.length || !B.length) return null;
  if (!A.some(u => u.atk > 0) && !B.some(u => u.atk > 0)) return null;
  const report: BattleReport = { turn: g.turn, sys, a, b, rounds: [], aLost: 0, bLost: 0, winner: null }, total = (u: Unit[]) => u.reduce((s, x) => s + Math.max(0, x.hp), 0);
  const volley = (from: Unit[], to: Unit[], round: number, salt: number): number => { const sideKey = from === A ? "a" : "b";
    const targets = to.filter(u => u.hp > 0 && !(round === 0 && u.defense === "stealth")); if (!targets.length) return 0; let dealt = 0;
    from.forEach((u, i) => { if (u.hp <= 0 || u.atk <= 0) return; const t = targets[(i + round) % targets.length], vs = u.weapon ? WEAPONS[u.weapon].vs[t.defense ?? "none"] ?? 1 : 1;
      const d = u.atk * vs * (0.85 + roll(g, sys * 97 + i + round * 13, salt) * 0.3); (t as Unit & { pending?: number }).pending = ((t as Unit & { pending?: number }).pending ?? 0) + d; dealt += d; log?.shots.push({ round, side: sideKey, from: i, to: to.indexOf(t), dmg: Math.round(d), weapon: u.weapon }); });
    return dealt;
  };
  for (let r = 0; r < 5 && total(A) > 0 && total(B) > 0; r++) {
    const aDmg = volley(A, B, r, 3), bDmg = volley(B, A, r, 5);
    for (const u of [...A, ...B] as (Unit & { pending?: number })[]) { if (u.pending) { u.hp -= u.pending; u.pending = 0; } if (u.hp > 0 && u.defense === "shields") u.hp = Math.min(u.max, u.hp + u.max * 0.08); }
    report.rounds.push({ aHp: Math.round(total(A)), bHp: Math.round(total(B)), aDmg: Math.round(aDmg), bDmg: Math.round(bDmg) });
    log?.hpAfterRound.push({ a: A.map(u => Math.max(0, Math.round(u.hp))), b: B.map(u => Math.max(0, Math.round(u.hp))) });
  }
  for (const [units, key] of [[A, "aLost"], [B, "bLost"]] as const) for (const u of units) { if (!u.ship) continue; if (u.hp <= 0) { g.ships.splice(g.ships.indexOf(u.ship), 1); report[key]++; } else u.ship.hp = Math.round(u.hp); }
  const aUp = A.some(u => u.hp > 0), bUp = B.some(u => u.hp > 0);
  report.winner = aUp && !bUp ? a : bUp && !aUp ? b : null;
  g.battles.unshift(report); if (g.battles.length > 12) g.battles.length = 12;
  if (a === 0 || b === 0) { const foe = g.civs[a === 0 ? b : a], lost = a === 0 ? report.aLost : report.bLost, killed = a === 0 ? report.bLost : report.aLost; contact(g, foe.id, "Battle");
    note(g, `Battle at ${g.systems[sys].name} against ${foe.name}: you lost ${lost} ship${lost === 1 ? "" : "s"} and destroyed ${killed}.`, report.winner === 0 ? "good" : "warn"); g.stats.battles = (g.stats.battles ?? 0) + 1; }
  return report;
}
/** Fights every hostile pair sharing a system, then advances sieges and conquests. */
export function resolveCombat(g: GameState) {
  for (const s of g.systems) {
    const civs = [...new Set(g.ships.filter(x => x.sys === s.id && !x.transit).map(x => x.civ))]; if (s.owner !== null && !civs.includes(s.owner)) civs.push(s.owner);
    for (let i = 0; i < civs.length; i++) for (let j = i + 1; j < civs.length; j++) if (hostile(g, civs[i], civs[j])) battle(g, s.id, civs[i], civs[j]);
    if (s.owner === null) continue;
    const armed = (c: number) => g.ships.some(x => x.civ === c && x.sys === s.id && !x.transit && shipStats(g, x).atk > 0);
    const defended = (c: number) => armed(c) || side(g, c, s.id).some(u => u.hp > 0 && u.ship === null);
    const invader = [...new Set(g.ships.filter(x => x.sys === s.id && !x.transit).map(x => x.civ))].find(c => hostile(g, c, s.owner!) && armed(c));
    if (invader === undefined || defended(s.owner)) { s.siege = 0; s.siegeBy = null; continue; }
    s.siege = s.siegeBy === invader ? s.siege + 1 : 1; s.siegeBy = invader;
    const need = (s.owner === 0 && knows(g, "planetaryShields") ? 6 : 3) + (s.id === 0 ? 3 : 0);
    if (s.owner === 0 && s.siege === 1) note(g, `${g.civs[invader].name} is besieging ${s.name}. It falls in ${need - 1} turns unless you break the siege.`, "warn");
    if (s.siege >= need) conquer(g, s.id, invader);
  }
}
function conquer(g: GameState, sys: number, by: number) {
  const s = g.systems[sys], old = s.owner!; s.owner = by; s.siege = 0; s.siegeBy = null; s.megas = by === 0 ? s.megas : [];
  for (const b of s.bodies) { const body = g.bodies[b]; if (body.owner === old) { body.owner = by; if (body.world !== null) g.worlds[body.world].owner = by; } }
  if (by === 0) { g.stats.conquests = (g.stats.conquests ?? 0) + 1; note(g, `You conquered ${s.name} from ${g.civs[old].name}.`, "good"); if (g.civs[old].home === sys && !g.event) g.event = { id: "conquest", data: old }; }
  else if (old === 0) { note(g, `${s.name} has fallen to ${g.civs[by].name}.`, "warn"); if (sys === 0) g.defeated = true; }
  const c = g.civs[old]; if (!c.human && !g.systems.some(x => x.owner === old)) { c.alive = false; g.ships = g.ships.filter(x => x.civ !== old); note(g, `${c.name} has been destroyed.`); }
}

/** What an attack on a system would look like: both sides' strength, a rough forecast, and the siege timer. */
export function attackOutlook(g: GameState, sys: number, foe: number) {
  const mine = forces(g, 0, sys).filter(u => u.ship), theirs = forces(g, foe, sys);
  const sum = (u: Unit[], k: "atk" | "hp") => Math.round(u.reduce((a, x) => a + Math.max(0, x[k]), 0));
  const my = { ships: mine.length, armed: mine.filter(u => u.atk > 0).length, atk: sum(mine, "atk"), hp: sum(mine, "hp") };
  const their = { ships: theirs.filter(u => u.ship).length, stations: theirs.filter(u => !u.ship).length, atk: sum(theirs, "atk"), hp: sum(theirs, "hp") };
  // turns each side needs to wear the other down; the side that needs fewer usually wins
  const myTurns = my.atk > 0 ? their.hp / my.atk : Infinity, theirTurns = their.atk > 0 ? my.hp / their.atk : Infinity;
  const ratio = theirTurns / Math.max(0.01, myTurns);
  const forecast: "none" | "win" | "likely" | "close" | "loss" = my.atk <= 0 ? "none" : their.hp <= 0 ? "win" : ratio > 1.8 ? "win" : ratio > 1.15 ? "likely" : ratio > 0.8 ? "close" : "loss";
  const s = g.systems[sys], need = 3; // matches resolveCombat: a rival's system falls after 3 turns of siege
  return { my, their, forecast, siege: s.siegeBy === 0 ? s.siege : 0, siegeNeed: need };
}
