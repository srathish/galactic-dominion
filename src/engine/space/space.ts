import { BODY, DEFENSES, DISCOVERIES, HULLS, MEGAS, WEAPONS } from "../../data/space";
import { TECH_LIST, TECHS } from "../../data/technologies";
import { hash2 } from "../rng";
import { COMBAT_RULES, DEFENSE_BONUS, HULL_STRENGTH, WEAPON_BONUS, rankOf } from "../../data/combat";
import { addSettlement, makeSurface } from "../generation/world";
import { empireMods } from "../economy/economy";
import type { Body, GameState, Hop, Note, Ship, ShipDesign, StarSystem, WorldKind } from "../types";

export function note(g: GameState, text: string, kind: Note["kind"] = "info") { g.notes.unshift({ turn: g.turn, text, kind }); if (g.notes.length > 60) g.notes.length = 60; }
/** Deterministic roll in 0..1 that depends on the turn and a salt, so replays match. */
export const roll = (g: GameState, a: number, b: number) => hash2(g.turn * 131 + a, b, g.seed);
export const knows = (g: GameState, tech: string) => g.research.known.includes(tech);
export const sysDist = (a: StarSystem, b: StarSystem) => Math.hypot(a.x - b.x, a.y - b.y);

/** Turns to fly between two bodies in one star system. */
export const inSystemTurns = (g: GameState) => (knows(g, "ionPropulsion") ? 1 : 2);
export function sensorRange(g: GameState): number { return knows(g, "galacticSurveillance") ? 1e9 : knows(g, "gravitationalSensors") ? 100 : knows(g, "deepSpaceProbes") ? 62 : knows(g, "advancedTelescopes") ? 42 : 28; }
export const canGoInterstellar = (g: GameState) => ["generationShips", "hyperspace", "warpDrive"].some(t => knows(g, t));

/** Every way a civilization's ships can leave a system this turn, with travel time. */
export function travelEdges(g: GameState, civ: number, from: number): Hop[] {
  const s = g.systems[from], out: Hop[] = [];
  if (civ !== 0) { for (const l of s.lanes) out.push({ sys: l, turns: 2, via: "hyperspace" }); if (s.wormhole !== null && g.civs[civ].key === "orinth") out.push({ sys: s.wormhole, turns: 1, via: "wormhole" }); return out; }
  if (knows(g, "hyperspace")) for (const l of s.lanes) out.push({ sys: l, turns: 1, via: "hyperspace" });
  const warp = knows(g, "warpDrive"), boost = knows(g, "antimatterPropulsion") ? 1.6 : 1, slow = knows(g, "generationShips");
  if (warp || slow) {
    // every star can always reach its three nearest neighbours, so no drive can leave you stranded
    const third = g.systems.filter(t => t.id !== from).map(t => sysDist(s, t)).sort((a, b) => a - b)[2] ?? 0;
    for (const t of g.systems) { if (t.id === from) continue; const d = sysDist(s, t);
      if (warp && d <= Math.max(34 * boost, third)) out.push({ sys: t.id, turns: Math.max(1, Math.ceil(d / (17 * boost))), via: "warp" });
      else if (slow && d <= Math.max(24, third)) out.push({ sys: t.id, turns: Math.ceil(d * 0.8), via: "sub-light" }); } }
  if (s.wormhole !== null && s.wormholeKnown) out.push({ sys: s.wormhole, turns: 1, via: knows(g, "wormholeStabilization") ? "wormhole" : "unstable wormhole" });
  const nexus = g.systems.some(x => x.owner === 0 && x.megas.some(m => m.id === "nexus" && m.done));
  if ((s.gate || (nexus && s.owner === 0)) && knows(g, "artificialWormholes")) for (const t of g.systems) if (t.id !== from && (t.gate || (nexus && t.owner === 0))) out.push({ sys: t.id, turns: 1, via: "gate" });
  return out;
}
/** Fastest route between two systems, or null if none of the civilization's drives can make it. */
export function findRoute(g: GameState, civ: number, from: number, to: number): Hop[] | null {
  if (from === to) return [];
  const dist = new Map<number, number>([[from, 0]]), prev = new Map<number, Hop & { from: number }>(), open = [from], done = new Set<number>();
  while (open.length) {
    open.sort((a, b) => dist.get(a)! - dist.get(b)! || a - b); const u = open.shift()!; if (done.has(u)) continue; done.add(u); if (u === to) break;
    for (const e of travelEdges(g, civ, u)) { const d = dist.get(u)! + e.turns + (e.via === "unstable wormhole" ? 0.5 : 0); if (d < (dist.get(e.sys) ?? Infinity)) { dist.set(e.sys, d); prev.set(e.sys, { ...e, from: u }); open.push(e.sys); } }
  }
  if (!prev.has(to)) return null; const path: Hop[] = []; for (let x = to; x !== from; x = prev.get(x)!.from) { const p = prev.get(x)!; path.unshift({ sys: p.sys, turns: p.turns, via: p.via }); } return path;
}

export const AI_CLASSES = ["corvette", "frigate", "destroyer", "cruiser", "battleship", "dreadnought", "titan"];
export function designOf(g: GameState, id: string): ShipDesign {
  if (id.startsWith("ai:")) { const hull = id.slice(3); return { id, name: HULLS[hull].name, hull, weapon: hull === "corvette" ? "kinetic" : hull === "frigate" ? "missiles" : hull === "destroyer" ? "laser" : "plasma", defense: hull === "cruiser" || hull === "battleship" ? "shields" : "armor", engine: 1 }; }
  return g.designs.find(d => d.id === id) ?? { id, name: "Unknown", hull: "probe", weapon: null, defense: null, engine: 1 };
}
/** A ship's combat numbers. strength is its Combat Strength when defending; atk its strength when firing (0 if it cannot fight). */
export interface ShipStats { name: string; hull: string; role: string; maxHp: number; atk: number; strength: number; rank: number; weapon: string | null; defense: string | null; }
/** How advanced a civilization's arms are, from 1 to 6. A rival's comes from its technology; yours from the Military research you know (+0.5 each). */
export function militaryLevel(g: GameState, civ: number): number {
  if (civ !== 0) return g.civs[civ]?.tech ?? 1;
  return Math.min(6, 1 + 0.5 * g.research.known.filter(t => TECHS[t]?.track === "Military").length);
}
/** Arms technology as a strength multiplier: +12% per level above 1, the same rule for everyone. */
export const militaryFactor = (level: number) => 1 + (COMBAT_RULES.armsPerLevel / 100) * (level - 1);
/** A design's strength before it is saved: firing (0 if unarmed) and defending, for a green ship of yours. */
export function designStrength(g: GameState, d: { hull: string; weapon: string | null; defense: string | null }) {
  const pct = COMBAT_RULES.armsPerLevel * (militaryLevel(g, 0) - 1) + (knows(g, "neutronium") ? 20 : knows(g, "nanotechnology") ? 10 : 0), base = (HULL_STRENGTH[d.hull] ?? 5) * (1 + pct / 100);
  return { atk: HULLS[d.hull]?.atk ? base * (1 + (WEAPON_BONUS[d.weapon ?? "none"] ?? 0) / 100) : 0, strength: base * (1 + (DEFENSE_BONUS[d.defense ?? "none"] ?? 0) / 100) };
}
export function shipStats(g: GameState, ship: { civ: number; design: string; xp?: number }): ShipStats {
  const d = designOf(g, ship.design), hull = HULLS[d.hull], rank = rankOf(ship.xp);
  // Civ-style: bonuses are percentages that add together, then multiply the hull's base strength
  const pct = (COMBAT_RULES.armsPerLevel * (militaryLevel(g, ship.civ) - 1)) + COMBAT_RULES.rankBonus * rank + (ship.civ === 0 ? (knows(g, "neutronium") ? 20 : knows(g, "nanotechnology") ? 10 : 0) : 0);
  const base = (HULL_STRENGTH[d.hull] ?? 5) * (1 + pct / 100), armed = hull.atk > 0;
  return { name: d.name, hull: d.hull, role: hull.role, maxHp: COMBAT_RULES.hp, rank,
    atk: armed ? base * (1 + (WEAPON_BONUS[d.weapon ?? "none"] ?? 0) / 100) : 0,
    strength: base * (1 + (DEFENSE_BONUS[d.defense ?? "none"] ?? 0) / 100), weapon: d.weapon, defense: d.defense };
}
export function fleetPower(g: GameState, civ: number, sys: number | null = null): number { let p = 0; for (const s of g.ships) if (s.civ === civ && (sys === null || (s.sys === sys && !s.transit))) { const st = shipStats(g, s); p += st.atk * 4 + s.hp * 0.25; } return p; }
export function spawnShip(g: GameState, civ: number, design: string, sys: number, body: number | null): Ship {
  const ship: Ship = { id: g.uid++, civ, design, hp: 1, sys, body, route: [], eta: 0, transit: false, destBody: null, inSysEta: 0 }; ship.hp = shipStats(g, ship).maxHp; g.ships.push(ship); return ship;
}
/** Designs available by default as hulls unlock. */
export function ensureDefaultDesigns(g: GameState) {
  for (const h of Object.values(HULLS)) { if (!knows(g, h.requires) || g.designs.some(d => d.hull === h.id)) continue;
    const weapon = h.role === "war" ? ["antimatter", "plasma", "laser", "missiles", "kinetic"].find(w => knows(g, WEAPONS[w].requires)) ?? null : null;
    const defense = h.role === "war" ? ["shields", "armor"].find(x => knows(g, DEFENSES[x].requires)) ?? null : null;
    g.designs.push({ id: h.id, name: h.name, hull: h.id, weapon, defense, engine: 1 }); }
}

/** Points your sensors listen from: owned stars, and every ship of yours, including ones between stars. */
export function sensorOrigins(g: GameState): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (const s of g.systems) if (s.owner === 0) pts.push({ x: s.x, y: s.y });
  for (const sh of g.ships) if (sh.civ === 0) {
    const here = g.systems[sh.sys]; if (!here) continue;
    if (sh.transit && sh.route[0]) {
      const to = g.systems[sh.route[0].sys];
      const f = to ? Math.min(1, Math.max(0, 1 - sh.eta / Math.max(1, sh.route[0].turns))) : 0;
      pts.push(to ? { x: here.x + (to.x - here.x) * f, y: here.y + (to.y - here.y) * f } : { x: here.x, y: here.y });
    } else pts.push({ x: here.x, y: here.y });
  }
  if (!pts.length && g.systems[0]) pts.push({ x: g.systems[0].x, y: g.systems[0].y });
  return pts;
}
/** How far, in light-years from Sol, the player can currently see. Ships extend this, not only owned systems. */
export function explorationReach(g: GameState): number {
  const range = sensorRange(g), home = g.systems[0]; if (!home) return range;
  let far = range;
  for (const o of sensorOrigins(g)) far = Math.max(far, Math.hypot(o.x - home.x, o.y - home.y) + range);
  for (const s of g.systems) if (s.seen) far = Math.max(far, sysDist(home, s));
  return far;
}
export function updateSensors(g: GameState) {
  const range = sensorRange(g);
  // the nearest few stars to each of your systems are always visible, as are the far ends of lanes once you can fly them
  for (const m of g.systems) if (m.owner === 0) { for (const s of g.systems.filter(x => x.id !== m.id).sort((a, b) => sysDist(a, m) - sysDist(b, m) || a.id - b.id).slice(0, 4)) s.seen = true; if (knows(g, "hyperspace")) for (const l of m.lanes) g.systems[l].seen = true; }
  // wormholes in systems explored before the detection technology existed are found as soon as it does
  if (knows(g, "wormholeDetection")) for (const s of g.systems) if (s.explored && s.wormhole !== null && !s.wormholeKnown) { s.wormholeKnown = true; g.systems[s.wormhole].wormholeKnown = true; g.systems[s.wormhole].seen = true; note(g, `A natural wormhole in ${s.name} leads to ${g.systems[s.wormhole].name}.`, "good"); }
  for (const o of sensorOrigins(g)) for (const s of g.systems) if (Math.hypot(s.x - o.x, s.y - o.y) <= range) s.seen = true;
  for (const s of g.systems) if (s.seen && s.owner !== null && s.owner !== 0 && knows(g, "alienSignalDetection")) contact(g, s.owner, `Signals from ${s.name}`);
}
export function contact(g: GameState, civ: number, how: string) {
  const c = g.civs[civ]; if (!c || c.human || c.contact || !c.alive) return; c.contact = true; g.stats.firstContact ??= g.turn;
  note(g, `First contact: ${how}. You have met ${c.name}, a Type ${c.tech.toFixed(1)} civilization.`, "good");
  if (!g.council.formed && g.civs.filter(x => !x.human && x.contact && x.alive).length >= 3) { g.council.formed = true; g.council.nextVote = g.turn + 12; note(g, "Enough civilizations are in contact to form a Galactic Council. Its first vote is in 12 turns.", "good"); }
}
function discover(g: GameState, s: StarSystem) {
  const id = s.anomaly; if (!id) return; s.anomaly = null; g.discoveries.push(id); const d = DISCOVERIES[id];
  if (id === "derelict") g.research.progress += 250; else if (id === "station") { g.stock.credits += 400; g.stock.minerals += 300; }
  else if (id === "ruins") { g.stock.culture += 200; g.research.progress += 120; }
  else if (id === "archive") { const open = TECH_LIST.filter(t => !knows(g, t.id) && t.tier <= 5 && t.pre.every(p => knows(g, p))).sort((a, b) => b.cost - a.cost || a.id.localeCompare(b.id))[0]; if (open) { g.research.known.push(open.id); if (g.research.current === open.id) g.research.current = null; note(g, `The archive at ${s.name} taught you ${open.name}.`, "good"); } }
  else if (id === "lostGate") { s.gate = true; if (s.wormhole !== null) { s.wormholeKnown = true; g.systems[s.wormhole].wormholeKnown = true; } }
  else if (id === "signal") { const far = g.civs.filter(c => !c.human && c.alive && !c.contact).sort((a, b) => sysDist(g.systems[a.home], s) - sysDist(g.systems[b.home], s))[0]; if (far) { g.systems[far.home].seen = true; contact(g, far.id, `The signal at ${s.name} was theirs`); } }
  else if ((id === "dormantAI" || id === "artifact") && !g.event) g.event = { id, data: s.id };
  note(g, `Discovery at ${s.name}: ${d.name}. ${d.text}`, "good");
}
function arriveSystem(g: GameState, ship: Ship, via: string) {
  const s = g.systems[ship.sys]; if (ship.civ !== 0) { if (s.owner === 0) contact(g, ship.civ, `Their ships entered ${s.name}`); return; }
  if (via === "unstable wormhole" && roll(g, ship.id, 71) < 0.4) { ship.hp = Math.round(ship.hp * 0.6); note(g, `The unstable wormhole damaged a ship arriving at ${s.name}.`, "warn"); }
  g.stats.firstInterstellar ??= g.turn;
  if (!s.explored) { s.explored = true; s.seen = true; for (const b of s.bodies) g.bodies[b].surveyed = true; g.research.progress += 30; note(g, `${s.name} explored: ${s.bodies.length} worlds charted.`);
    if (s.wormhole !== null && knows(g, "wormholeDetection")) { s.wormholeKnown = true; g.systems[s.wormhole].wormholeKnown = true; g.systems[s.wormhole].seen = true; note(g, `A natural wormhole in ${s.name} leads to ${g.systems[s.wormhole].name}.`, "good"); }
    discover(g, s); }
  if (s.owner !== null && s.owner !== 0) contact(g, s.owner, `Your ship reached ${s.name}`);
}
function chartBody(g: GameState, b: Body) {
  if (b.surveyed) return; b.surveyed = true; g.research.progress += 15; g.stats.firstSurvey ??= g.turn;
  note(g, `${b.name} surveyed: ${BODY[b.type].name.toLowerCase()}. ${BODY[b.type].note}`, "good");
}
function arriveBody(g: GameState, ship: Ship) {
  if (ship.civ !== 0 || ship.body === null) return; chartBody(g, g.bodies[ship.body]);
}
/** Moves every ship one turn along its orders. */
export function moveShips(g: GameState) {
  for (const ship of g.ships) {
    if (ship.route.length) {
      ship.transit = true; ship.body = null; ship.eta--;
      if (ship.eta <= 0) { const hop = ship.route.shift()!; ship.sys = hop.sys; ship.transit = false; arriveSystem(g, ship, hop.via); if (ship.route.length) ship.eta = ship.route[0].turns; else if (ship.destBody !== null) ship.inSysEta = ship.civ === 0 ? inSystemTurns(g) : 1; }
    } else if (ship.destBody !== null) { ship.inSysEta--; if (ship.inSysEta <= 0) { ship.body = ship.destBody; ship.destBody = null; arriveBody(g, ship); } }
  }
}
/** What an order would take before it is given: turns to arrive (the slowest ship), or why it cannot go. */
export function previewOrder(g: GameState, ships: Ship[], sys: number, body: number | null): { turns: number; error: string | null } {
  let turns = 0, error: string | null = null, ok = 0;
  for (const s of ships) {
    if (s.transit && !awaitingDeparture(s)) { error = "Already between stars"; continue; }
    if (sys === s.sys) { if (body !== s.body) turns = Math.max(turns, inSystemTurns(g)); ok++; continue; }
    if (s.civ === 0 && !canGoInterstellar(g)) { error = "No interstellar drive yet"; continue; }
    const r = findRoute(g, s.civ, s.sys, sys); if (!r || !r.length) { error = "Out of range of your drives"; continue; }
    turns = Math.max(turns, r.reduce((a, h) => a + h.turns, 0) + (body !== null ? inSystemTurns(g) : 0)); ok++;
  }
  return { turns, error: ok ? null : error ?? "Nothing to send" };
}
/** A ship ordered to another star that has not left yet: it still sits at its world, so its orders can be changed. */
export const awaitingDeparture = (s: Ship) => s.transit && s.route.length > 0 && s.body !== null;
/** Drops a ship's travel orders where it is, if it has not left for another star. */
export function cancelOrders(ship: Ship): boolean {
  if (ship.transit && !awaitingDeparture(ship)) return false;
  ship.route = []; ship.transit = false; ship.destBody = null; ship.settle = false; return true;
}
export function orderMove(g: GameState, ship: Ship, sys: number, body: number | null): string | null {
  if (ship.transit && !awaitingDeparture(ship)) return "That ship is between stars and cannot change course.";
  if (awaitingDeparture(ship)) cancelOrders(ship);
  if (sys !== ship.sys) { if (ship.civ === 0 && !canGoInterstellar(g)) return "No interstellar drive yet. Research generation ships, hyperspace or warp drive.";
    // the ship keeps its world until it actually leaves next turn, so the order can still be changed or cancelled
    const r = findRoute(g, ship.civ, ship.sys, sys); if (!r || !r.length) return "No route there with your current drives."; ship.route = r; ship.eta = r[0].turns; ship.destBody = body; ship.transit = true; return null; }
  ship.route = []; if (body === ship.body) { ship.destBody = null; return null; } ship.destBody = body; ship.inSysEta = ship.civ === 0 ? inSystemTurns(g) : 1; return null;
}

export function colonyCapacity(b: Body): number { return b.type === "ring" ? 12 : b.size * 2; }
export function canColonize(g: GameState, b: Body): string | null {
  const req = BODY[b.type].colonize; if (req === null) return "This kind of world cannot be settled. Build an outpost instead.";
  if (!b.surveyed) return "Survey it with a probe first."; if (b.owner !== null && b.owner !== 0) return "Another civilization holds this world."; { const so = g.systems[b.system].owner; if (so !== null && so !== 0) return `This system belongs to ${g.civs[so]?.name ?? "another civilization"}. Take the system first, or settle elsewhere.`; }
  if (req && !knows(g, req)) return `Needs ${TECH_LIST.find(t => t.id === req)?.name ?? req}.`;
  if (b.world !== null && g.worlds[b.world].settlements.length >= colonyCapacity(b)) return "This world has no room for another settlement."; return null;
}
const COLONY_NAMES = ["Tranquility", "Armstrong", "Ares", "Olympus", "New Hope", "Vostok", "Pioneer", "Horizon", "Meridian", "Concord", "Farpoint", "Aurora", "Haven", "Endeavour", "Zenith", "Landfall", "Sojourn", "Lagrange", "Halcyon", "Perihelion"];
export function colonize(g: GameState, ship: Ship): string | null {
  if (ship.body === null) return "Fly the colony ship to a world first."; const b = g.bodies[ship.body], why = canColonize(g, b); if (why) return why;
  if (b.world === null) { const w = makeSurface(g.worlds.length, b.id, b.seed, b.type as WorldKind, b.size); g.worlds.push(w); b.world = w.id; }
  const w = g.worlds[b.world], count = g.worlds.reduce((a, x) => a + (x.id ? x.settlements.length : 0), 0), s = addSettlement(w, w.settlements.length === 0 && b.name === "Moon" ? "Tranquility" : w.settlements.length === 0 && b.name === "Mars" ? "Ares" : COLONY_NAMES[(count + 2) % COLONY_NAMES.length] + (count >= COLONY_NAMES.length ? " " + (count + 1) : ""), 0.6, false, 7);
  if (!s) return "No suitable site is left on this world.";
  b.owner = 0; w.owner = 0; if (g.systems[b.system].owner === null) g.systems[b.system].owner = 0; g.ships.splice(g.ships.indexOf(ship), 1);
  g.stats.firstColony ??= g.turn; note(g, `Colony founded: ${s.name} on ${b.name}.`, "good"); return null;
}
/** Megastructures that share know-how: finishing one makes the others a little easier. */
const MEGA_KIN: Record<string, string[]> = {
  spaceElevator: ["orbitalRing"], orbitalRing: ["spaceElevator"], dysonSwarm: ["dysonSphere", "matrioshka"], dysonSphere: ["dysonSwarm", "matrioshka"],
  matrioshka: ["dysonSphere"], blackHoleReactor: ["artificialStar"], artificialStar: ["blackHoleReactor"], nexus: ["genesisGate"], genesisGate: ["nexus"]
};
/** The experience curve: each finished megastructure of a type makes the next one 25% cheaper (down to 40% of the price)
 *  and 15% quicker per stage (down to half the time). Finished related types count for half. */
export function megaPrice(g: GameState, id: string) {
  const def = MEGAS[id], mods = empireMods(g);
  let finished = 0, related = 0;
  for (const s of g.systems) if (s.owner === 0) for (const x of s.megas) if (x.done) { if (x.id === id) finished++; else if (MEGA_KIN[id]?.includes(x.id)) related++; }
  const xp = finished + related * 0.5, costF = Math.max(0.4, Math.pow(0.75, xp)), timeF = Math.max(0.5, Math.pow(0.85, xp));
  return { credits: Math.round(def.credits * mods.megaCost * costF), minerals: Math.round(def.minerals * mods.megaCost * costF), turns: Math.max(2, Math.round(def.turns * timeF)),
    finished, related, discount: Math.round((1 - costF) * 100), faster: Math.round((1 - timeF) * 100) };
}
export function megaAllowed(g: GameState, sys: number, body: number | null, id: string): string | null {
  const def = MEGAS[id], s = g.systems[sys]; if (!def) return "Unknown project."; if (!knows(g, def.requires)) return "Technology not researched.";
  if (s.owner !== 0) return "You must own the system."; if (!g.ships.some(x => x.civ === 0 && x.sys === sys && !x.transit && designOf(g, x.design).hull === "builder")) return "A constructor ship must be in the system.";
  if (s.megas.some(m => m.id === id && m.body === (def.site === "planet" ? body : null))) return "Already built or under way here.";
  if (def.site === "blackhole" && s.star !== "blackhole") return "Only at a black hole."; if (def.site === "star" && (s.star === "blackhole" || s.star === "neutron")) return "Needs a living star.";
  if (def.site === "planet" && (body === null || g.bodies[body].owner !== 0 || g.bodies[body].world === null)) return "Needs one of your settled worlds.";
  if (def.needs && !s.megas.some(m => m.id === def.needs && m.done)) return `Needs a finished ${MEGAS[def.needs].name} here.`;
  const p = megaPrice(g, id); if (g.stock.credits < p.credits || g.stock.minerals < p.minerals) return `Each stage needs ${p.credits} credits and ${p.minerals} minerals. Buy minerals on the market or build more industry.`; return null;
}
/** Advances megastructures. Each stage is paid for when it starts and then takes a fixed number of turns. */
export function buildMegas(g: GameState) {
  for (const s of g.systems) for (const x of s.megas) {
    if (x.done || s.owner !== 0) continue; const def = MEGAS[x.id], price = megaPrice(g, x.id);
    if (x.progress < 0) { if (g.stock.credits >= price.credits && g.stock.minerals >= price.minerals) { g.stock.credits -= price.credits; g.stock.minerals -= price.minerals; x.progress = 0; } else continue; }
    x.progress++;
    if (x.progress >= price.turns) { x.stage++; x.progress = -1; if (x.stage >= def.stages) { x.done = true; x.progress = 0; g.stats["mega:" + x.id] ??= g.turn; note(g, `${def.name} completed at ${s.name}.`, "good");
        if (x.id === "ringworld") { const b: Body = { id: g.bodies.length, system: s.id, name: `${s.name} Ringworld`, type: "ring", orbit: 2.5, size: 4, parent: null, world: null, owner: 0, outpost: false, surveyed: true, seed: (g.seed * 53 + s.id * 7919) | 0 }; g.bodies.push(b); s.bodies.push(b.id); } }
      else note(g, `${def.name} at ${s.name}: stage ${x.stage} of ${def.stages} finished.`); }
  }
}

/** Where a colony ship could settle, nearest first. Worlds another of your colony ships is already heading for are left out unless spread is false. */
export function colonyTargets(g: GameState, ship: Ship, spread = true): { body: number; turns: number; empty: boolean }[] {
  if (ship.transit) return [];
  const taken = new Set<number>(); if (spread) for (const o of g.ships) if (o.civ === 0 && o.id !== ship.id && o.settle && designOf(g, o.design).hull === "colony") { const t = o.destBody ?? o.body; if (t !== null) taken.add(t); }
  const dist = new Map<number, number>(), out: { body: number; turns: number; empty: boolean }[] = [], inter = canGoInterstellar(g);
  for (const b of g.bodies) {
    if (b.world === 0 || taken.has(b.id) || canColonize(g, b) !== null) continue; const sys = g.systems[b.system]; if (b.system !== ship.sys && (!inter || !sys.seen || (sys.owner !== null && sys.owner !== 0))) continue;
    let d = dist.get(b.system); if (d === undefined) { if (b.system === ship.sys) d = 0; else { const r = findRoute(g, 0, ship.sys, b.system); d = r && r.length ? r.reduce((a, h) => a + h.turns, 0) : -1; } dist.set(b.system, d); }
    if (d < 0) continue; out.push({ body: b.id, turns: d + (b.id === ship.body ? 0 : inSystemTurns(g)), empty: b.world === null || g.worlds[b.world].settlements.length === 0 });
  }
  return out.sort((a, b) => a.turns - b.turns || Number(b.empty) - Number(a.empty) || a.body - b.body);
}
/** Runs before movement each turn: colony ships with a settle order found their colony when they arrive, and automated ones pick the nearest free world. */
export function colonyOrders(g: GameState) {
  for (const ship of g.ships.slice()) {
    if (ship.civ !== 0 || ship.transit || ship.route.length || ship.destBody !== null || !(ship.settle || ship.auto) || designOf(g, ship.design).hull !== "colony") continue;
    if (ship.settle && ship.body !== null) { const why = colonize(g, ship); if (why === null) continue; ship.settle = false; if (!ship.auto) { note(g, `A colony ship could not settle ${g.bodies[ship.body].name}: ${why}`, "warn"); continue; } }
    if (!ship.auto) { ship.settle = false; continue; }
    const all = colonyTargets(g, ship), t = all.find(x => x.empty) ?? all[0]; if (!t) continue; const b = g.bodies[t.body];
    if (orderMove(g, ship, b.system, b.id) === null) { ship.settle = true; if (ship.body === b.id) colonize(g, ship); }
  }
}

const OUTPOST_COST = 120;
/** A constructor founds an outpost on the world it is already orbiting. Shared by the manual order and by automation. */
export function establishOutpost(g: GameState, ship: Ship): string | null {
  if (designOf(g, ship.design).hull !== "builder") return "Only a constructor can build an outpost.";
  if (ship.body === null) return "Fly the constructor to a world first.";
  const b = g.bodies[ship.body];
  if (b.world !== null || b.outpost) return "There is already a settlement or outpost here.";
  if (b.owner !== null && b.owner !== 0) return "Another civilization holds this world.";
  if (!b.surveyed) return "Survey it first.";
  const so = g.systems[b.system].owner; if (so !== null && so !== 0) return `This system belongs to ${g.civs[so]?.name ?? "another civilization"}.`;
  if (g.stock.credits < OUTPOST_COST) return "An outpost costs 120 credits.";
  g.stock.credits -= OUTPOST_COST; b.outpost = true; b.owner = 0;
  if (g.systems[b.system].owner === null) g.systems[b.system].owner = 0;
  g.stats.firstOutpost ??= g.turn;
  note(g, `Outpost established at ${b.name}. ${BODY[b.type].colonize === null ? "" : "It mines the surface and runs a small laboratory."}`, "good");
  return null;
}

const idleAuto = (s: Ship) => s.civ === 0 && !!s.auto && !s.transit && !s.route.length && s.destBody === null;
function closer(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false;
}
function routeTurns(g: GameState, from: number, to: number): number | null {
  if (from === to) return 0; if (!canGoInterstellar(g)) return null;
  const route = findRoute(g, 0, from, to); if (!route?.length) return null; return route.reduce((sum, hop) => sum + hop.turns, 0);
}
/** Travel time, then distance, then orbit (a moon of the current world counts as nearest), then id. */
function approach(g: GameState, ship: Ship, body: Body): number[] | null {
  const hops = body.system === ship.sys ? 0 : routeTurns(g, ship.sys, body.system); if (hops === null) return null;
  const here = ship.body !== null ? g.bodies[ship.body] : null;
  const orbit = here && body.parent === here.id ? -1 : here ? Math.abs(body.orbit - here.orbit) : body.orbit;
  const dist = body.system === ship.sys ? 0 : sysDist(g.systems[ship.sys], g.systems[body.system]);
  return [hops + (body.id === ship.body ? 0 : inSystemTurns(g)), dist, orbit, body.id];
}
function atWarWithPlayer(g: GameState, civ: number): boolean {
  const c = g.civs[civ]; return !!c && !c.human && c.contact && c.status === "war";
}
function outpostSite(g: GameState, b: Body): boolean {
  if (!b.surveyed || b.outpost || b.world !== null || (b.owner !== null && b.owner !== 0)) return false;
  const owner = g.systems[b.system].owner; return owner === null || owner === 0;
}

function automateProbes(g: GameState) {
  // Scouts explore like probes; they were left out, so a scout set to Auto just sat still.
  const explorer = (s: Ship) => { const h = designOf(g, s.design).hull; return h === "probe" || h === "scout"; };
  const probes = g.ships.filter(s => idleAuto(s) && explorer(s)).sort((a, b) => a.id - b.id);
  const claimedBodies = new Set<number>(), claimedSystems = new Set<number>();
  const claimBody = (id: number) => { claimedBodies.add(id); const sys = g.bodies[id].system; if (!g.systems[sys].explored) claimedSystems.add(sys); };
  for (const other of g.ships) {
    if (other.civ !== 0 || !explorer(other) || probes.includes(other)) continue;
    if (other.destBody !== null) claimBody(other.destBody); else if (other.route.length) claimedSystems.add(other.route[other.route.length - 1].sys);
  }
  const surveyBody = (ship: Ship): Body | null => {
    let best: Body | null = null, key = [Infinity, Infinity, Infinity];
    for (const b of g.bodies) {
      if (b.surveyed || claimedBodies.has(b.id) || claimedSystems.has(b.system)) continue;
      const sys = g.systems[b.system]; if (!sys.seen && !sys.explored) continue;
      const next = approach(g, ship, b); if (!next || !closer(next, key)) continue; best = b; key = next;
    }
    return best;
  };
  const unvisited = (ship: Ship): number | null => {
    let best: number | null = null, key = [Infinity, Infinity, Infinity];
    for (const sys of g.systems) {
      if (sys.explored || claimedSystems.has(sys.id) || sys.id === ship.sys) continue;
      const turns = routeTurns(g, ship.sys, sys.id); if (turns === null || turns <= 0) continue;
      const next = [turns, sysDist(g.systems[ship.sys], sys), sys.id]; if (!closer(next, key)) continue; best = sys.id; key = next;
    }
    return best;
  };
  for (const ship of probes) {
    let body = surveyBody(ship);
    if (body && body.id === ship.body) { claimBody(body.id); chartBody(g, body); body = surveyBody(ship); }
    if (body) { if (orderMove(g, ship, body.system, body.id) === null) claimBody(body.id); continue; }
    const sys = unvisited(ship); if (sys !== null && orderMove(g, ship, sys, null) === null) claimedSystems.add(sys);
  }
}

function automateBuilders(g: GameState) {
  const builder = (s: Ship) => s.civ === 0 && designOf(g, s.design).hull === "builder";
  const builders = g.ships.filter(s => builder(s) && idleAuto(s)).sort((a, b) => a.id - b.id);
  const claimed = new Set<number>();
  const sitting = new Set(builders.flatMap(s => (s.body !== null && outpostSite(g, g.bodies[s.body]) ? [s.body] : [])));
  for (const other of g.ships) {
    if (!builder(other) || builders.includes(other)) continue;
    if (other.destBody !== null && !sitting.has(other.destBody)) claimed.add(other.destBody);
    else if (!other.route.length && other.destBody === null && other.body !== null && outpostSite(g, g.bodies[other.body])) claimed.add(other.body);
  }
  const nearest = (ship: Ship): Body | null => {
    let best: Body | null = null, key = [Infinity, Infinity, Infinity];
    for (const b of g.bodies) {
      if (!outpostSite(g, b) || claimed.has(b.id)) continue;
      const next = approach(g, ship, b); if (!next || !closer(next, key)) continue; best = b; key = next;
    }
    return best;
  };
  // A constructor already at a free world builds there, or waits until the treasury has 120 credits.
  const waiting = new Set<number>();
  for (const ship of builders) {
    const here = ship.body !== null ? g.bodies[ship.body] : null;
    if (!here || !outpostSite(g, here) || claimed.has(here.id)) continue;
    claimed.add(here.id);
    if (g.stock.credits < OUTPOST_COST || establishOutpost(g, ship) !== null) { waiting.add(ship.id); continue; }
    claimed.delete(here.id);
  }
  for (const ship of builders) {
    if (waiting.has(ship.id)) continue;
    const site = nearest(ship); if (!site || site.id === ship.body) { if (site) claimed.add(site.id); continue; }
    if (orderMove(g, ship, site.system, site.id) === null) claimed.add(site.id);
  }
}

function automateWarships(g: GameState) {
  const war = (s: Ship) => s.civ === 0 && shipStats(g, s).atk > 0;
  const idle = g.ships.filter(s => war(s) && idleAuto(s)).sort((a, b) => a.id - b.id); if (!idle.length) return;
  const committed = new Map<number, number>(), add = (sys: number) => committed.set(sys, (committed.get(sys) ?? 0) + 1);
  for (const other of g.ships) {
    if (!war(other) || idle.includes(other)) continue;
    if (other.route.length) add(other.route[other.route.length - 1].sys); else if (!other.transit) add(other.sys);
  }
  const go = (ship: Ship, sys: number) => { if (sys === ship.sys) { add(sys); return; } if (orderMove(g, ship, sys, null) === null) add(sys); };
  const threats = [...new Set(g.ships.filter(s => !s.transit && s.civ !== 0 && g.systems[s.sys]?.owner === 0 && atWarWithPlayer(g, s.civ)).map(s => s.sys))];
  if (threats.length) {
    for (const ship of idle) {
      if (threats.includes(ship.sys)) { add(ship.sys); continue; }
      const choices = threats.map(id => ({ id, turns: routeTurns(g, ship.sys, id), load: committed.get(id) ?? 0 })).filter((c): c is { id: number; turns: number; load: number } => c.turns !== null);
      choices.sort((a, b) => a.load - b.load || a.turns - b.turns || a.id - b.id); if (choices[0]) go(ship, choices[0].id);
    }
    return;
  }
  for (const ship of idle) {
    const ownedHere = g.systems[ship.sys]?.owner === 0;
    if (ownedHere && (committed.get(ship.sys) ?? 0) === 0) { add(ship.sys); continue; }
    const gaps = g.systems.filter(s => s.owner === 0).map(s => ({ id: s.id, turns: routeTurns(g, ship.sys, s.id) })).filter((c): c is { id: number; turns: number } => c.turns !== null && (committed.get(c.id) ?? 0) === 0);
    gaps.sort((a, b) => a.turns - b.turns || a.id - b.id);
    if (!gaps.length || gaps[0].id === ship.sys) { if (ownedHere) add(ship.sys); continue; }
    go(ship, gaps[0].id);
  }
}

/** Idle automated player ships take one order: colonies settle, probes survey, constructors build outposts, warships defend. */
export function automateShips(g: GameState) { colonyOrders(g); automateProbes(g); automateBuilders(g); automateWarships(g); }
