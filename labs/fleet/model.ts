// The fleet lab's state and turn rules. Ship numbers come from the game's shipStats and the fight from its fightUnits,
// so the combat is the game's. The part being tried here is the order layer: dragging ships onto enemy ships, a planet,
// or open space, and a proposed rule for attacking a single planet (marked PROPOSED below).
import { newGame } from "../../src/engine/simulation";
import { shipStats } from "../../src/engine/space/space";
import { fightUnits, beatenSide, capturedUnits, simulateOdds, type BattleLog, type Unit } from "../../src/engine/combat/combat";
import { COMBAT_RULES, HEAL, RANK_NAMES, XP, rankOf } from "../../src/data/combat";
import { HULLS } from "../../src/data/space";
import type { GameState } from "../../src/engine/types";

export type Side = "you" | "foe";
export interface LabShip { id: number; side: Side; hull: string; weapon: string | null; defense: string | null; xp: number; hp: number; x: number; z: number; at: number | null; order: Order | null; name: string; }
export type Order = { kind: "move"; x: number; z: number } | { kind: "attackShips"; target: number } | { kind: "attackPlanet"; planet: number } | { kind: "orbit"; planet: number };
export interface Planet { id: number; name: string; owner: Side | null; x: number; z: number; r: number; color: string; stations: number[]; siege: number; }
export interface Fight { where: string; x: number; z: number; log: BattleLog; aIds: (number | null)[]; bIds: (number | null)[]; captured: number[]; result: string; }
export interface Lab { taken?: number[]; turn: number; ships: LabShip[]; planets: Planet[]; fights: Fight[]; notes: string[]; uid: number; foeTech: number; myMilitary: number; }

/** PROPOSED: how attacking one planet works in this lab. */
export const PLANET_RULES = {
  /** turns your armed ships must hold a planet's orbit, with nothing armed of theirs left there, to take it */
  siegeTurns: 2,
  /** enemy ships within this distance of a planet join its defence */
  defendRange: 3.2,
  /** distance a ship covers in one turn inside a system */
  speed: 16
};

let g: GameState | null = null;
const game = (lab: Lab) => {
  g ??= newGame(7);
  g.civs[1].tech = lab.foeTech; g.civs[1].contact = true; g.civs[1].status = "war";
  const mil = g.research.known.filter(t => !t.startsWith("lab:"));
  void mil; return g;
};
const designId = (s: { hull: string; weapon: string | null; defense: string | null }) => `lab:${s.hull}:${s.weapon ?? "-"}:${s.defense ?? "-"}`;
export function stats(lab: Lab, s: LabShip) {
  const gg = game(lab), id = designId(s);
  if (!gg.designs.some(d => d.id === id)) gg.designs.push({ id, name: HULLS[s.hull].name, hull: s.hull, weapon: s.weapon, defense: s.defense, engine: 1 });
  return shipStats(gg, { civ: s.side === "you" ? 0 : 1, design: id, xp: s.xp });
}
export const rankName = (xp: number) => RANK_NAMES[rankOf(xp)];

/** The ship as a combat unit, with the home-ground bonus when it defends a planet its side owns. */
function unitOf(lab: Lab, s: LabShip, home: boolean): Unit {
  const st = stats(lab, s), h = home ? 1 + COMBAT_RULES.homeGround / 100 : 1;
  return { ship: { id: s.id } as never, hull: s.hull, hp: s.hp, max: 100, atk: st.atk, def: st.strength * h, weapon: s.weapon, defense: s.defense, xp: s.xp };
}
function stationUnit(lab: Lab, p: Planet, hp: number): Unit {
  const level = p.owner === "you" ? 1 + lab.myMilitary * 0.5 : lab.foeTech, cs = COMBAT_RULES.stationStrength * (1 + (COMBAT_RULES.armsPerLevel / 100) * (level - 1));
  return { ship: null, hp, max: COMBAT_RULES.stationHp, atk: cs, def: cs * (1 + COMBAT_RULES.homeGround / 100) * 1.2, weapon: "kinetic", defense: "armor" };
}

export const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
export const planetNear = (lab: Lab, s: { x: number; z: number }) => lab.planets.find(p => dist(p, s) < PLANET_RULES.defendRange) ?? null;
/** Who would fight if your selected ships attacked this target now: the target's side and its supporting ships and stations. */
export function defendersOf(lab: Lab, target: Order): { ships: LabShip[]; planet: Planet | null } {
  const foe = lab.ships.filter(s => s.side === "foe" && s.hp > 0);
  if (target.kind === "attackPlanet") { const p = lab.planets[target.planet]; return { planet: p, ships: foe.filter(s => dist(s, p) < PLANET_RULES.defendRange) }; }
  if (target.kind === "attackShips") { const t = lab.ships.find(s => s.id === target.target)!; const p = planetNear(lab, t); return { planet: p && p.owner === "foe" ? p : null, ships: foe.filter(s => dist(s, t) < 2.2 || (p && dist(s, p) < PLANET_RULES.defendRange)) }; }
  return { ships: [], planet: null };
}
/** The preview while dragging: chance to win within three turns, using the game's simulation. */
export function preview(lab: Lab, mine: LabShip[], target: Order) {
  const d = defendersOf(lab, target), A = mine.map(s => unitOf(lab, s, false));
  const B = [...d.ships.map(s => unitOf(lab, s, !!d.planet)), ...(d.planet ? d.planet.stations.filter(h => h > 0).map(h => stationUnit(lab, d.planet!, h)) : [])];
  const turns = Math.max(0, ...mine.map(s => Math.ceil(dist(s, target.kind === "attackPlanet" ? lab.planets[target.planet] : lab.ships.find(x => x.id === (target as { target: number }).target) ?? s) / PLANET_RULES.speed)));
  return { odds: B.length ? simulateOdds(A, B, 240) : null, ships: d.ships.length, stations: d.planet ? d.planet.stations.filter(h => h > 0).length : 0, turns, planet: d.planet };
}

/** One turn: ships move along their orders, fights break out wherever enemies share a spot, sieges advance, ships heal. */
export function endTurn(lab: Lab): Lab {
  const L: Lab = structuredClone(lab); L.turn++; L.fights = []; L.notes = []; L.taken = [];
  // the defender: its ships near a planet you are attacking rush to defend it; otherwise they hold position
  const attacked = new Set(L.ships.filter(s => s.side === "you" && s.order?.kind === "attackPlanet").map(s => (s.order as { planet: number }).planet));
  for (const s of L.ships.filter(x => x.side === "foe")) { const p = [...attacked].map(i => L.planets[i]).find(pl => pl.owner === "foe" && dist(pl, s) < 14); if (p && dist(s, p) > 1.6) s.order = { kind: "orbit", planet: p.id }; }
  // movement
  for (const s of L.ships) {
    const o = s.order; if (!o) continue;
    const goal = o.kind === "move" ? o : o.kind === "attackShips" ? L.ships.find(x => x.id === o.target) : L.planets[(o as { planet: number }).planet];
    if (!goal || (o.kind === "attackShips" && (goal as LabShip).hp <= 0)) { s.order = null; continue; }
    const tx = goal.x + (o.kind === "move" ? 0 : (s.id % 5 - 2) * 0.45), tz = goal.z + (o.kind === "move" ? 0 : ((s.id * 3) % 5 - 2) * 0.45) + (o.kind === "attackPlanet" || o.kind === "orbit" ? 1.4 : 0);
    // fly around the star: if the straight line passes too close to it, head for a point beside it first
    const STAR_CLEAR = 5.5, dx = tx - s.x, dz = tz - s.z, len2 = dx * dx + dz * dz, k = len2 ? Math.max(0, Math.min(1, -(s.x * dx + s.z * dz) / len2)) : 0;
    let wx = tx, wz = tz; const cx = s.x + dx * k, cz = s.z + dz * k, cd = Math.hypot(cx, cz);
    if (cd < STAR_CLEAR && k > 0 && k < 1) { const nx = cd > 0.01 ? cx / cd : -dz / Math.sqrt(len2), nz = cd > 0.01 ? cz / cd : dx / Math.sqrt(len2); wx = nx * (STAR_CLEAR + 1); wz = nz * (STAR_CLEAR + 1); }
    const d = Math.hypot(wx - s.x, wz - s.z), step = Math.min(d, PLANET_RULES.speed);
    if (d > 0.01) { s.x += (wx - s.x) / d * step; s.z += (wz - s.z) / d * step; }
    if (o.kind === "move" && Math.hypot(tx - s.x, tz - s.z) < 0.05) s.order = null;
  }
  // fights: group everyone by nearest planet (or open-space cluster) and fight where both sides have something armed
  const spots: { x: number; z: number; planet: Planet | null; you: LabShip[]; foe: LabShip[] }[] = [];
  for (const s of L.ships.filter(x => x.hp > 0)) {
    const p = planetNear(L, s); let spot = spots.find(sp => (p ? sp.planet === p : !sp.planet && dist(sp, s) < 2.5));
    if (!spot) { spot = { x: p ? p.x : s.x, z: p ? p.z : s.z, planet: p, you: [], foe: [] }; spots.push(spot); }
    spot[s.side].push(s);
  }
  for (const p of L.planets) if (p.stations.some(h => h > 0) && !spots.some(sp => sp.planet === p)) spots.push({ x: p.x, z: p.z, planet: p, you: [], foe: [] });
  for (const sp of spots) {
    const st = sp.planet && sp.planet.stations.some(h => h > 0) ? sp.planet : null, stationSide = st?.owner;
    const A = sp.you.map(s => unitOf(L, s, sp.planet?.owner === "you")), B = sp.foe.map(s => unitOf(L, s, sp.planet?.owner === "foe"));
    const aIds: (number | null)[] = sp.you.map(s => s.id), bIds: (number | null)[] = sp.foe.map(s => s.id);
    if (st) for (const [i, h] of st.stations.entries()) if (h > 0) { (stationSide === "you" ? A : B).push(stationUnit(L, st, h)); (stationSide === "you" ? aIds : bIds).push(-1 - i); }
    if (!A.some(u => u.atk > 0) && !B.some(u => u.atk > 0)) continue; if (!A.length || !B.length) continue;
    const log = { a: [], b: [], shots: [], hpAfterRound: [] } as BattleLog;
    const out = fightUnits(A, B, () => Math.random(), log);
    const apply = (units: Unit[], ids: (number | null)[]) => units.forEach((u, i) => { const id = ids[i]!; if (id < 0 && st) { st.stations[-1 - id] = Math.max(0, Math.round(u.hp)); return; } const s = L.ships.find(x => x.id === id)!; s.hp = Math.max(0, Math.round(u.hp)); s.xp += out.gained.get(u) ?? 0; });
    apply(A, aIds); apply(B, bIds);
    // the beaten side loses its unarmed ships and any warship boarded under 25 HP: the winner takes them
    const beaten = beatenSide(A, B); let result = beaten === "b" ? "You win" : beaten === "a" ? "The enemy wins" : "Undecided, the fight goes on";
    const captured: number[] = [];
    if (beaten) for (const u of capturedUnits(beaten === "a" ? A : B)) { const id = (beaten === "a" ? aIds : bIds)[(beaten === "a" ? A : B).indexOf(u)]!; const sh = L.ships.find(x => x.id === id); if (sh && sh.hp > 0) { sh.side = beaten === "a" ? "foe" : "you"; sh.order = null; sh.xp = 0; captured.push(sh.id); } }
    if (captured.length) result += `, capturing ${captured.length} ship${captured.length === 1 ? "" : "s"}`;
    const lostA = A.filter(u => u.hp <= 0).length, lostB = B.filter(u => u.hp <= 0).length;
    L.fights.push({ where: sp.planet ? sp.planet.name : "open space", x: sp.x, z: sp.z, log, aIds, bIds, captured, result: `${result}. You lost ${lostA}, they lost ${lostB}.` });
    L.notes.push(`Battle at ${sp.planet ? sp.planet.name : "open space"}: ${result.toLowerCase()}; you lost ${lostA}, they lost ${lostB}.`);
  }
  for (const s of L.ships) if (s.hp <= 0) s.order = null;
  const dead = new Set(L.ships.filter(s => s.hp <= 0).map(s => s.id)); L.ships = L.ships.filter(s => !dead.has(s.id));
  // PROPOSED planet siege: your armed ships in orbit and nothing armed of theirs there -> the planet falls after siegeTurns
  for (const p of L.planets) {
    if (p.owner === "you") continue;
    const mine = L.ships.filter(s => s.side === "you" && dist(s, p) < PLANET_RULES.defendRange && stats(L, s).atk > 0), theirs = L.ships.filter(s => s.side === "foe" && dist(s, p) < PLANET_RULES.defendRange && stats(L, s).atk > 0);
    if (mine.length && !theirs.length && !p.stations.some(h => h > 0)) { p.siege++; L.notes.push(p.siege >= PLANET_RULES.siegeTurns ? `${p.name} has fallen to you.` : `Siege of ${p.name}: ${PLANET_RULES.siegeTurns - p.siege} more turn to take it.`); if (p.siege >= PLANET_RULES.siegeTurns) { p.owner = "you"; p.siege = 0; p.stations = []; L.taken = [...(L.taken ?? []), p.id]; } }
    else p.siege = 0;
  }
  // healing for ships that did not fight
  const fought = new Set(L.fights.flatMap(f => [...f.aIds, ...f.bIds]));
  for (const s of L.ships) if (!fought.has(s.id) && s.hp < 100) { const p = planetNear(L, s); s.hp = Math.min(100, s.hp + (p && p.owner === s.side ? HEAL.owned : HEAL.field)); }
  return L;
}

let uid = 1;
const ship = (side: Side, hull: string, weapon: string | null, defense: string | null, x: number, z: number, xp = 0): LabShip => ({ id: uid++, side, hull, weapon, defense, xp, hp: 100, x, z, at: null, order: null, name: HULLS[hull].name });
export function startLab(): Lab {
  uid = 1;
  const planets: Planet[] = [
    { id: 0, name: "New Terra", owner: "you", x: -16, z: 6, r: 1.5, color: "#3f7fbf", stations: [200, 200], siege: 0 },
    { id: 1, name: "Kepler Prime", owner: "foe", x: 15, z: -4, r: 1.8, color: "#b8603a", stations: [200, 200, 200], siege: 0 },
    { id: 2, name: "Kepler Minor", owner: "foe", x: 6, z: 13, r: 1.0, color: "#a8a070", stations: [200], siege: 0 },
    { id: 3, name: "Ashfall", owner: null, x: -4, z: -14, r: 0.9, color: "#7a7068", stations: [], siege: 0 }
  ];
  const ships: LabShip[] = [
    ship("you", "cruiser", "laser", "shields", -13, 4, 30), ship("you", "destroyer", "kinetic", "armor", -12, 6), ship("you", "destroyer", "kinetic", "armor", -12, 8),
    ship("you", "frigate", "missiles", "pd", -14, 9), ship("you", "frigate", "missiles", "pd", -15, 10, 10), ship("you", "corvette", "kinetic", "armor", -11, 3),
    ship("you", "carrier", "plasma", "shields", -18, 3), ship("you", "colony", null, null, -18, 9), ship("you", "probe", null, null, -17, 11),
    ship("foe", "frigate", "missiles", "armor", 12, -1), ship("foe", "frigate", "missiles", "armor", 13, 0), ship("foe", "destroyer", "laser", "armor", 14, -2, 30),
    ship("foe", "corvette", "kinetic", "pd", 4, 11), ship("foe", "battleship", "kinetic", "shields", 19, -7, 10)
  ];
  return { turn: 1, ships, planets, fights: [], notes: ["Drag your ships onto an enemy fleet, a planet, or open space. Right-click works too. End the turn to see what happens."], uid, foeTech: 2, myMilitary: 2 };
}
export { XP };
