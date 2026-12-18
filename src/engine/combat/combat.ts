import { WEAPONS } from "../../data/space";
import { note, roll, shipStats, knows, contact, militaryLevel, militaryFactor, orderMove } from "../space/space";
import { HULLS } from "../../data/space";
import type { BattleReport, GameState, Ship } from "../types";

export const hostile = (g: GameState, a: number, b: number): boolean => {
  if (a === b) return false; const A = g.civs[a], B = g.civs[b]; if (!A || !B) return false;
  if (A.human) return B.status === "war" && B.contact; if (B.human) return A.status === "war" && A.contact;
  return A.wars.includes(b) || B.wars.includes(a);
};
export interface Unit { ship: Ship | null; hull?: string; hp: number; max: number; atk: number; weapon: string | null; defense: string | null; }
function side(g: GameState, civ: number, sys: number): Unit[] {
  return forces(g, civ, sys);
}
/** Everything a civilization would fight with in a system this turn: its ships there plus, in a system it owns, orbital defences. */
export function forces(g: GameState, civ: number, sys: number): Unit[] {
  const units: Unit[] = g.ships.filter(s => s.civ === civ && s.sys === sys && !s.transit).map(s => { const st = shipStats(g, s); return { ship: s, hull: st.hull, hp: s.hp, max: st.maxHp, atk: st.atk, weapon: st.weapon, defense: st.defense }; });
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
    const f = militaryFactor(militaryLevel(g, civ)), hp = Math.round(140 * f), atk = 20 * f; // stations improve with arms technology, like ships
    for (let i = 0; i < bases; i++) units.push({ ship: null, hp, max: hp, atk, weapon: "kinetic", defense: "armor" });
  }
  return units;
}
/** The odds of a single shot. Small hulls are harder to hit; stealth adds more. Every shot can also land a critical hit. */
export const COMBAT = { retreatBelow: 0.75, maxRounds: 8, baseHit: 0.85, crit: 0.1, critMult: 1.75, luckLow: 0.8, luckHigh: 1.2, focus: 0.65, shieldRegen: 0.08 };
const DODGE: Record<string, number> = { corvette: 0.22, frigate: 0.14, destroyer: 0.12, cruiser: 0.07, carrier: 0.04, battleship: 0.03, dreadnought: 0 };
export const hitChance = (target: Unit) => Math.max(0.35, COMBAT.baseHit - (target.ship ? DODGE[target.hull ?? ""] ?? 0.1 : 0) - (target.defense === "stealth" ? 0.2 : 0));

/** Every shot of a battle, for replays: which side fired, from which unit at which, whether it hit, how hard, and what with. Units are numbered as in forces(). */
export interface Shot { round: number; side: "a" | "b"; from: number; to: number; dmg: number; weapon: string | null; hit: boolean; crit: boolean; }
export interface BattleLog { a: Unit[]; b: Unit[]; shots: Shot[]; hpAfterRound: { a: number[]; b: number[] }[]; }
/** One turn of fighting between two civilizations in a system. Both sides fire at once each round, up to eight rounds or until one side
 *  has nothing left that can fight. Each side picks a focus target (its most damaged enemy) for most of its shots, so ships die and battles
 *  end. Shots can miss (small and stealthy ships dodge), land a critical hit, and vary in damage, so a strong fleet usually wins but not always. */
export function battle(g: GameState, sys: number, a: number, b: number, log?: BattleLog): BattleReport | null {
  const A = side(g, a, sys), B = side(g, b, sys);
  if (log) { log.a = A.map(u => ({ ...u })); log.b = B.map(u => ({ ...u })); log.shots = []; log.hpAfterRound = []; }
  if (!A.length || !B.length) return null;
  if (!A.some(u => u.atk > 0) && !B.some(u => u.atk > 0)) return null;
  const report: BattleReport = { turn: g.turn, sys, a, b, rounds: [], aLost: 0, bLost: 0, winner: null }, total = (u: Unit[]) => u.reduce((s, x) => s + Math.max(0, x.hp), 0);
  const armed = (u: Unit[]) => u.some(x => x.hp > 0 && x.atk > 0);
  type P = Unit & { pending?: number };
  const volley = (from: Unit[], to: Unit[], round: number, salt: number): number => {
    const sideKey = from === A ? "a" : "b", alive = to.filter(u => u.hp > 0); if (!alive.length) return 0; let dealt = 0;
    from.forEach((u, i) => {
      if (u.hp <= 0 || u.atk <= 0) return;
      const r = (k: number) => roll(g, sys * 97 + i * 31 + round * 13 + k * 7, salt + k * 101);
      // most shots go at the side's focus: the enemy closest to dying that is not already doomed by shots this round
      const open = alive.filter(t => (t.hp - ((t as P).pending ?? 0)) > 0), pool = open.length ? open : alive;
      const focus = pool.reduce((m, t) => (t.hp - ((t as P).pending ?? 0) < m.hp - ((m as P).pending ?? 0) ? t : m), pool[0]);
      const t = r(1) < COMBAT.focus ? focus : pool[Math.floor(r(2) * pool.length) % pool.length];
      const hit = r(3) < hitChance(t), crit = hit && r(4) < COMBAT.crit;
      const vs = u.weapon ? WEAPONS[u.weapon].vs[t.defense ?? "none"] ?? 1 : 1, luck = COMBAT.luckLow + r(5) * (COMBAT.luckHigh - COMBAT.luckLow);
      const d = hit ? u.atk * vs * luck * (crit ? COMBAT.critMult : 1) : 0;
      (t as P).pending = ((t as P).pending ?? 0) + d; dealt += d;
      log?.shots.push({ round, side: sideKey, from: i, to: to.indexOf(t), dmg: Math.round(d), weapon: u.weapon, hit, crit });
    });
    return dealt;
  };
  for (let r = 0; r < COMBAT.maxRounds && armed(A) && armed(B) && total(A) > 0 && total(B) > 0; r++) {
    const aDmg = volley(A, B, r, 3), bDmg = volley(B, A, r, 5);
    for (const u of [...A, ...B] as P[]) { if (u.pending) { u.hp -= u.pending; u.pending = 0; } if (u.hp > 0 && u.defense === "shields") u.hp = Math.min(u.max, u.hp + u.max * COMBAT.shieldRegen); }
    report.rounds.push({ aHp: Math.round(total(A)), bHp: Math.round(total(B)), aDmg: Math.round(aDmg), bDmg: Math.round(bDmg) });
    log?.hpAfterRound.push({ a: A.map(u => Math.max(0, Math.round(u.hp))), b: B.map(u => Math.max(0, Math.round(u.hp))) });
  }
  for (const [units, key] of [[A, "aLost"], [B, "bLost"]] as const) for (const u of units) { if (!u.ship) continue; u.ship.fought = g.turn; if (u.hp <= 0) { g.ships.splice(g.ships.indexOf(u.ship), 1); report[key]++; } else u.ship.hp = Math.round(u.hp); }
  // a side that still has anything armed holds the field; if both or neither do, nobody won
  const aUp = armed(A), bUp = armed(B);
  report.winner = aUp && !bUp ? a : bUp && !aUp ? b : null;
  // still both standing: a side left much weaker withdraws to its nearest system, unless it has stations here to hold
  if (report.winner === null && aUp && bUp) {
    const power = (u: Unit[]) => u.reduce((t, x) => t + (x.hp > 0 ? x.hp * Math.max(1, x.atk) : 0), 0), pa = power(A), pb = power(B);
    const loser = pa < pb * COMBAT.retreatBelow ? a : pb < pa * COMBAT.retreatBelow ? b : null, losing = loser === a ? A : B;
    if (loser !== null && !losing.some(u => !u.ship && u.hp > 0)) { report.winner = loser === a ? b : a; report.retreated = withdraw(g, loser, sys); }
  }
  g.battles.unshift(report); if (g.battles.length > 12) g.battles.length = 12;
  if (a === 0 || b === 0) { const foe = g.civs[a === 0 ? b : a], lost = a === 0 ? report.aLost : report.bLost, killed = a === 0 ? report.bLost : report.aLost; contact(g, foe.id, "Battle");
    note(g, `Battle at ${g.systems[sys].name} against ${foe.name}: you lost ${lost} ship${lost === 1 ? "" : "s"} and destroyed ${killed}.`, report.winner === 0 ? "good" : "warn"); g.stats.battles = (g.stats.battles ?? 0) + 1; }
  return report;
}
/** The beaten side's ships fall back to the nearest system it owns, or as far as they can toward it. Returns how many withdrew. */
function withdraw(g: GameState, civ: number, sys: number): number {
  const here = g.ships.filter(s => s.civ === civ && s.sys === sys && !s.transit); if (!here.length) return 0;
  const from = g.systems[sys], havens = g.systems.filter(s => s.owner === civ && s.id !== sys).sort((x, y) => Math.hypot(x.x - from.x, x.y - from.y) - Math.hypot(y.x - from.x, y.y - from.y));
  // ships with nowhere to go (no drive, no route) still break off this turn's fight and stay put
  for (const s of here) { s.auto = false; for (const h of havens.slice(0, 4)) if (orderMove(g, s, h.id, null) === null) break; }
  return here.length;
}
/** Ships that did not fight this turn repair: 5% of their hull in deep space, 15% in a system you own, 35% where you have a Spaceport. */
export function repairShips(g: GameState) {
  const docks = new Set<number>();
  for (const w of g.worlds) if (w.owner !== null && w.tiles.some(t => t.district === "aerospace")) { const b = g.bodies.find(x => x.world === w.id); if (b) docks.add(b.system * 100 + (w.owner ?? 0)); }
  for (const s of g.ships) {
    if (s.transit || s.fought === g.turn) continue; const max = shipStats(g, s).maxHp; if (s.hp >= max) continue;
    const own = g.systems[s.sys].owner === s.civ, rate = docks.has(s.sys * 100 + s.civ) ? 0.35 : own ? 0.15 : 0.05;
    s.hp = Math.min(max, Math.round(s.hp + max * rate));
  }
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
