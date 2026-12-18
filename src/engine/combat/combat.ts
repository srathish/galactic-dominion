import { note, roll, shipStats, knows, contact, militaryLevel, militaryFactor, orderMove } from "../space/space";
import { COMBAT_RULES, COUNTERS, DEFENSE_BONUS, HEAL, RANK_NAMES, XP, expectedDamage, rankOf } from "../../data/combat";
import type { BattleReport, GameState, Ship } from "../types";

export const hostile = (g: GameState, a: number, b: number): boolean => {
  if (a === b) return false; const A = g.civs[a], B = g.civs[b]; if (!A || !B) return false;
  if (A.human) return B.status === "war" && B.contact; if (B.human) return A.status === "war" && A.contact;
  return A.wars.includes(b) || B.wars.includes(a);
};
export interface Unit { ship: Ship | null; hull?: string; hp: number; max: number; atk: number; def: number; weapon: string | null; defense: string | null; xp?: number; }
function side(g: GameState, civ: number, sys: number): Unit[] { return forces(g, civ, sys); }
/** Everything a civilization would fight with in a system this turn: its ships there plus, in a system it owns, defence stations.
 *  Ships defending a system their empire owns get the home-ground bonus. */
export function forces(g: GameState, civ: number, sys: number): Unit[] {
  const home = g.systems[sys].owner === civ ? 1 + COMBAT_RULES.homeGround / 100 : 1;
  const units: Unit[] = g.ships.filter(s => s.civ === civ && s.sys === sys && !s.transit).map(s => { const st = shipStats(g, s); return { ship: s, hull: st.hull, hp: s.hp, max: st.maxHp, atk: st.atk, def: st.strength * home, weapon: st.weapon, defense: st.defense, xp: s.xp ?? 0 }; });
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
    // stations are like Civ's cities: 200 HP, strength that grows with arms technology, and the home-ground bonus
    const cs = COMBAT_RULES.stationStrength * militaryFactor(militaryLevel(g, civ));
    for (let i = 0; i < bases; i++) units.push({ ship: null, hp: COMBAT_RULES.stationHp, max: COMBAT_RULES.stationHp, atk: cs, def: cs * home * (1 + DEFENSE_BONUS.armor / 100), weapon: "kinetic", defense: "armor" });
  }
  return units;
}
/** Every shot of a battle, for replays: which side fired, from which unit at which, the two strengths, and the damage. Units are numbered as in forces(). */
export interface Shot { round: number; side: "a" | "b"; from: number; to: number; dmg: number; weapon: string | null; atk: number; def: number; kill: boolean; }
export interface BattleLog { a: Unit[]; b: Unit[]; shots: Shot[]; hpAfterRound: { a: number[]; b: number[] }[]; xpGained?: { a: number[]; b: number[] }; }
/** The strength one unit fires with at another: its own, plus the counter bonus or penalty, plus flanking. */
export function attackStrength(u: Unit, t: Unit, flankers = 0): number {
  const counter = u.weapon ? COUNTERS[u.weapon]?.[t.defense ?? "none"] ?? 0 : 0;
  const carrierIgnoresPd = u.hull === "carrier" && t.defense === "pd" ? 0 : counter;
  return u.atk * (1 + (carrierIgnoresPd + Math.min(COMBAT_RULES.flankingCap, flankers * COMBAT_RULES.flanking)) / 100);
}
/** One turn of fighting between two civilizations in a system, Civ V style. Both sides fire at once for three rounds.
 *  Each shot's damage is 30 HP scaled by the ratio of the two strengths (Civ's fourth-power formula), a roll of 80-120%,
 *  and less if the shooter is wounded. Each side aims most shots at its focus (the enemy closest to dying), so ships die,
 *  but a big strength lead is what really decides a fight. Survivors gain experience. */
export function battle(g: GameState, sys: number, a: number, b: number, log?: BattleLog): BattleReport | null {
  const A = side(g, a, sys), B = side(g, b, sys);
  if (log) { log.a = A.map(u => ({ ...u })); log.b = B.map(u => ({ ...u })); log.shots = []; log.hpAfterRound = []; }
  if (!A.length || !B.length) return null;
  if (!A.some(u => u.atk > 0) && !B.some(u => u.atk > 0)) return null;
  const report: BattleReport = { turn: g.turn, sys, a, b, rounds: [], aLost: 0, bLost: 0, winner: null };
  const total = (u: Unit[]) => u.reduce((s, x) => s + Math.max(0, x.hp), 0), armed = (u: Unit[]) => u.some(x => x.hp > 0 && x.atk > 0);
  const gained = new Map<Unit, number>(); const xp = (u: Unit, n: number) => gained.set(u, (gained.get(u) ?? 0) + n);
  type P = Unit & { pending?: number; killedBy?: Unit };
  const volley = (from: Unit[], to: Unit[], round: number, salt: number): number => {
    const sideKey = from === A ? "a" : "b", alive = to.filter(u => u.hp > 0); if (!alive.length) return 0; let dealt = 0;
    const firedAt = new Map<Unit, number>();
    from.forEach((u, i) => {
      if (u.hp <= 0 || u.atk <= 0) return;
      const r = (k: number) => roll(g, sys * 97 + i * 31 + round * 13 + k * 7, salt + k * 101);
      const left = (t: Unit) => t.hp - ((t as P).pending ?? 0);
      const open = alive.filter(t => left(t) > 0), pool = open.length ? open : alive;
      const focus = pool.reduce((m, t) => (left(t) < left(m) ? t : m), pool[0]);
      const t = r(1) < COMBAT_RULES.focus ? focus : pool[Math.floor(r(2) * pool.length) % pool.length];
      const atk = attackStrength(u, t, firedAt.get(t) ?? 0), wounded = 1 - COMBAT_RULES.woundedPenalty * (1 - Math.max(0, u.hp) / u.max);
      const luck = COMBAT_RULES.rollLow + r(5) * (COMBAT_RULES.rollHigh - COMBAT_RULES.rollLow);
      const d = expectedDamage(atk, t.def) * luck * wounded;
      const before = left(t); (t as P).pending = ((t as P).pending ?? 0) + d; dealt += d; firedAt.set(t, (firedAt.get(t) ?? 0) + 1);
      xp(u, XP.fire); const kill = before > 0 && before - d <= 0; if (kill) xp(u, XP.kill);
      log?.shots.push({ round, side: sideKey, from: i, to: to.indexOf(t), dmg: Math.round(d), weapon: u.weapon, atk: Math.round(atk * 10) / 10, def: Math.round(t.def * 10) / 10, kill });
    });
    for (const t of firedAt.keys()) xp(t, XP.defend);
    return dealt;
  };
  for (let r = 0; r < COMBAT_RULES.roundsPerTurn && armed(A) && armed(B) && total(A) > 0 && total(B) > 0; r++) {
    const aDmg = volley(A, B, r, 3), bDmg = volley(B, A, r, 5);
    for (const u of [...A, ...B] as P[]) { if (u.pending) { u.hp -= u.pending; u.pending = 0; } if (u.hp > 0 && u.defense === "shields") u.hp = Math.min(u.max, u.hp + COMBAT_RULES.shieldRegen); }
    report.rounds.push({ aHp: Math.round(total(A)), bHp: Math.round(total(B)), aDmg: Math.round(aDmg), bDmg: Math.round(bDmg) });
    log?.hpAfterRound.push({ a: A.map(u => Math.max(0, Math.round(u.hp))), b: B.map(u => Math.max(0, Math.round(u.hp))) });
  }
  const promoted: string[] = [];
  for (const [units, key] of [[A, "aLost"], [B, "bLost"]] as const) for (const u of units) {
    if (!u.ship) continue; u.ship.fought = g.turn;
    if (u.hp <= 0) { g.ships.splice(g.ships.indexOf(u.ship), 1); report[key]++; continue; }
    u.ship.hp = Math.round(u.hp); const was = rankOf(u.ship.xp); u.ship.xp = (u.ship.xp ?? 0) + (gained.get(u) ?? 0);
    const now = rankOf(u.ship.xp); if (now > was && u.ship.civ === 0) promoted.push(`${shipStats(g, u.ship).name} to ${RANK_NAMES[now]}`);
  }
  if (log) log.xpGained = { a: A.map(u => gained.get(u) ?? 0), b: B.map(u => gained.get(u) ?? 0) };
  // a side with nothing armed left has lost; if both still stand, one left far weaker withdraws (unless stations hold the system)
  const aUp = armed(A), bUp = armed(B);
  report.winner = aUp && !bUp ? a : bUp && !aUp ? b : null;
  if (report.winner === null && aUp && bUp) {
    const power = (u: Unit[]) => u.reduce((t, x) => t + (x.hp > 0 ? x.hp * Math.max(1, x.atk) : 0), 0), pa = power(A), pb = power(B);
    const loser = pa < pb * COMBAT_RULES.withdrawBelow ? a : pb < pa * COMBAT_RULES.withdrawBelow ? b : null, losing = loser === a ? A : B;
    if (loser !== null && !losing.some(u => !u.ship && u.hp > 0)) { report.winner = loser === a ? b : a; report.retreated = withdraw(g, loser, sys); }
  }
  g.battles.unshift(report); if (g.battles.length > 12) g.battles.length = 12;
  if (a === 0 || b === 0) { const foe = g.civs[a === 0 ? b : a], lost = a === 0 ? report.aLost : report.bLost, killed = a === 0 ? report.bLost : report.aLost; contact(g, foe.id, "Battle");
    note(g, `Battle at ${g.systems[sys].name} against ${foe.name}: you lost ${lost} ship${lost === 1 ? "" : "s"} and destroyed ${killed}.${promoted.length ? ` Promoted: ${promoted.join(", ")}.` : ""}`, report.winner === 0 ? "good" : "warn"); g.stats.battles = (g.stats.battles ?? 0) + 1; }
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
/** Ships heal when they did not fight this turn and are not between stars: 10 HP in the field, 20 in a system you own, 25 where you have a Spaceport. */
export function repairShips(g: GameState) {
  const docks = new Set<number>();
  for (const w of g.worlds) if (w.owner !== null && w.tiles.some(t => t.district === "aerospace")) { const b = g.bodies.find(x => x.world === w.id); if (b) docks.add(b.system * 100 + (w.owner ?? 0)); }
  for (const s of g.ships) {
    if (s.transit || s.fought === g.turn) continue; const max = shipStats(g, s).maxHp; if (s.hp >= max) continue;
    const heal = docks.has(s.sys * 100 + s.civ) ? HEAL.spaceport : g.systems[s.sys].owner === s.civ ? HEAL.owned : HEAL.field;
    s.hp = Math.min(max, s.hp + heal);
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

/** Plays a fight between two sets of units many times with the battle's own rules (strength ratio, focus fire, wounds,
 *  shields), over a few turns if needed, and counts how often each side is left holding the field. Fast enough for previews. */
export function simulateOdds(A0: Unit[], B0: Unit[], runs = 200, turns = 3) {
  let aWin = 0, bWin = 0, aLost = 0, bLost = 0;
  const armed = (u: Unit[]) => u.some(x => x.hp > 0 && x.atk > 0);
  for (let k = 0; k < runs; k++) {
    const A = A0.map(u => ({ ...u })), B = B0.map(u => ({ ...u }));
    for (let t = 0; t < turns * COMBAT_RULES.roundsPerTurn && armed(A) && armed(B); t++) {
      const pend = new Map<Unit, number>();
      for (const [from, to] of [[A, B], [B, A]] as const) {
        const fired = new Map<Unit, number>();
        for (const u of from) { if (u.hp <= 0 || u.atk <= 0) continue; const alive = to.filter(x => x.hp - (pend.get(x) ?? 0) > 0), pool = alive.length ? alive : to.filter(x => x.hp > 0); if (!pool.length) break;
          const tg = Math.random() < COMBAT_RULES.focus ? pool.reduce((m, x) => (x.hp - (pend.get(x) ?? 0) < m.hp - (pend.get(m) ?? 0) ? x : m), pool[0]) : pool[Math.floor(Math.random() * pool.length)];
          const d = expectedDamage(attackStrength(u, tg, fired.get(tg) ?? 0), tg.def) * (COMBAT_RULES.rollLow + Math.random() * (COMBAT_RULES.rollHigh - COMBAT_RULES.rollLow)) * (1 - COMBAT_RULES.woundedPenalty * (1 - Math.max(0, u.hp) / u.max));
          pend.set(tg, (pend.get(tg) ?? 0) + d); fired.set(tg, (fired.get(tg) ?? 0) + 1); }
      }
      for (const [u, d] of pend) u.hp -= d; for (const u of [...A, ...B]) if (u.hp > 0 && u.defense === "shields") u.hp = Math.min(u.max, u.hp + COMBAT_RULES.shieldRegen);
    }
    const au = armed(A), bu = armed(B), pw = (u: Unit[]) => u.reduce((t, x) => t + (x.hp > 0 ? x.hp * Math.max(1, x.atk) : 0), 0);
    if (au && !bu) aWin++; else if (bu && !au) bWin++; else if (au && bu) { const pa = pw(A), pb = pw(B); if (pb < pa * COMBAT_RULES.withdrawBelow) aWin++; else if (pa < pb * COMBAT_RULES.withdrawBelow) bWin++; }
    aLost += A.filter(u => u.ship && u.hp <= 0).length; bLost += B.filter(u => u.ship && u.hp <= 0).length;
  }
  return { aWin: aWin / runs, bWin: bWin / runs, open: 1 - (aWin + bWin) / runs, aLost: aLost / runs, bLost: bLost / runs };
}
/** What an attack on a system would look like: both sides' strength, the chance to win within three turns, and the siege timer. */
export function attackOutlook(g: GameState, sys: number, foe: number) {
  const mine = forces(g, 0, sys).filter(u => u.ship), theirs = forces(g, foe, sys);
  const avg = (u: Unit[], k: "atk" | "def") => { const f = u.filter(x => x[k] > 0); return f.length ? Math.round(f.reduce((a, x) => a + x[k], 0) / f.length) : 0; };
  const my = { ships: mine.length, armed: mine.filter(u => u.atk > 0).length, atk: avg(mine, "atk"), def: avg(mine, "def"), hp: Math.round(mine.reduce((a, u) => a + u.hp, 0)) };
  const their = { ships: theirs.filter(u => u.ship).length, stations: theirs.filter(u => !u.ship).length, atk: avg(theirs, "atk"), def: avg(theirs, "def"), hp: Math.round(theirs.reduce((a, u) => a + u.hp, 0)) };
  const odds = my.armed ? simulateOdds(mine, theirs, 160) : { aWin: 0, bWin: 1, open: 0, aLost: my.ships, bLost: 0 };
  const forecast: "none" | "win" | "likely" | "close" | "loss" = !my.armed ? "none" : odds.aWin > 0.85 ? "win" : odds.aWin > 0.6 ? "likely" : odds.aWin > 0.35 ? "close" : "loss";
  const s = g.systems[sys], need = 3; // a rival's system falls after 3 turns of siege
  return { my, their, forecast, odds, siege: s.siegeBy === 0 ? s.siege : 0, siegeNeed: need };
}
