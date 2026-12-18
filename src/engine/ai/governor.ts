import { DISTRICT_ORDER, DISTRICTS } from "../../data/districts";
import { SPEED_COST } from "../../data/calendar";
import { BODY, EVOLUTIONS, HULLS, MEGAS } from "../../data/space";
import { TECH_LIST } from "../../data/technologies";
import { computeEconomy, densityLevel, districtCost, ecoOf, empireMods, shipCost, upgradeCost, type Economy } from "../economy/economy";
import { bestDistrictTile } from "../generation/world";
import { techAvailable, techCost } from "../turns/turn";
import { canColonize, canGoInterstellar, designOf, findRoute, knows, megaAllowed, sysDist } from "../space/space";
import { EVENT_BY_ID } from "../events/events";
import type { Command, DistrictId, Focus, GameState, Settlement, World } from "../types";

const FOCUS: Record<Focus, Partial<Record<DistrictId, number>>> = {
  balanced: {}, research: { scientific: 4, quantum: 5 }, industrial: { industrial: 4, robotics: 4 }, military: { military: 5, industrial: 2 }, agricultural: { agricultural: 5 },
  commercial: { commercial: 5 }, growth: { residential: 5, agricultural: 2 }, terraforming: { terraformer: 8 }, extraction: { industrial: 3, energy: 3 }
};
export type GovernorChoice = { kind: "district"; district: DistrictId; tile: number } | { kind: "upgrade" };
/** What a governor would build next in a settlement, or null. Used by the Assisted hint, the Autonomous mode and the headless player. */
export function governorPick(g: GameState, w: World, s: Settlement, eco: Economy, minerals: number): GovernorChoice | null {
  const e = ecoOf(eco, w.id, s.id), mods = empireMods(g), f = FOCUS[s.governor.focus] ?? {}, known = g.research.known, hostile = w.kind !== "terran" && w.kind !== "ring";
  const owned = (d: DistrictId) => w.tiles.filter(t => t.owner === s.id && t.district === d).length + s.queue.filter(q => q.district === d).length;
  // Later copies of the same district are worth less, and past the cap they are worth nothing. Industrial no longer decays just because the city has other districts.
  const diminish = (d: DistrictId, base: number, cap: number) => { const n = owned(d); return n >= cap ? 0 : base / (1 + n * n * 0.35); };
  const level = s.density ?? 1, ceiling = densityLevel(known), ratio = s.population / Math.max(1, e.housing), crowded = ratio > 0.82;
  const resCap = DISTRICTS.residential.perSettlement ?? 6;
  if ((crowded || (s.governor.focus === "growth" && ratio > 0.62)) && level < ceiling && !s.queue.some(q => q.kind === "upgrade") && upgradeCost(level, mods, SPEED_COST[g.speed]).minerals <= minerals) return { kind: "upgrade" };
  const resScore = owned("residential") >= resCap || level < ceiling ? 0 : (crowded ? 8 : 1);
  const need: [DistrictId, number][] = [
    ["energy", eco.net.energy < 6 ? 10 : diminish("energy", 1, 4)], ["agricultural", e.foodNet < 1 ? 9 : diminish("agricultural", 0.5, 5)], ["residential", resScore],
    ["aerospace", w.id === 0 ? (s.capital && known.includes("reusableRockets") ? 12 : 7) : 2], ["industrial", diminish("industrial", 4.2, 6)], ["scientific", diminish("scientific", 3.2, 4)], ["commercial", diminish("commercial", 3, 4)], ["cultural", g.stability < 55 ? diminish("cultural", 6, 3) : diminish("cultural", 1.2, 3)],
    ["robotics", diminish("robotics", 3.4, 3)], ["quantum", diminish("quantum", 4.2, 1)], ["military", g.civs.some(c => !c.human && c.contact && c.status === "war") ? 6 : 0.8], ["terraformer", hostile && w.terraform < 1 ? diminish("terraformer", 3.2, 3) : 0]];
  for (const n of need) if (n[0] !== "residential" || level >= ceiling) n[1] += f[n[0]] ?? 0;
  need.sort((a, b) => b[1] - a[1] || DISTRICT_ORDER.indexOf(a[0]) - DISTRICT_ORDER.indexOf(b[0]));
  for (const [d, score] of need) { if (score <= 0) continue; const tile = bestDistrictTile(w, s.id, d, known); if (tile < 0) continue; if (districtCost(d, mods, SPEED_COST[g.speed]).minerals > minerals) continue; return { kind: "district", district: d, tile }; }
  return null;
}
const WANT = ["reusableRockets", "pressurizedHabitats", "advancedAgriculture", "enclosedAgriculture", "ionPropulsion", "orbitalDefense", "advancedAlloys", "orbitalLaunch", "orbitalStations", "advancedSolar", "nuclearFusion", "fusionPropulsion", "planetaryScanners", "deepSpaceProbes", "hyperspace", "railguns", "universalTranslation"];
/** A whole-empire autopilot that plays through ordinary commands. The headless simulation and the tests use it. */
export function governorCommands(g: GameState): Command[] {
  const out: Command[] = [];
  if (g.event) { const def = EVENT_BY_ID[g.event.id], i = def.choices.findIndex(c => !c.can || c.can(g)); return [{ type: "resolveEvent", choice: Math.max(0, i) }]; }
  const eco = computeEconomy(g), mods = empireMods(g);
  if (!g.research.current) {
    const open = TECH_LIST.filter(t => techAvailable(g, t.id)), pick = WANT.map(id => open.find(t => t.id === id)).find(Boolean) ?? open.sort((a, b) => techCost(g, a.id) - techCost(g, b.id) || a.id.localeCompare(b.id))[0];
    if (pick) out.push({ type: "setResearch", tech: pick.id });
  }
  if (!g.evolution) { const path = Object.keys(EVOLUTIONS).find(k => k !== "traditional" && knows(g, EVOLUTIONS[k].requires!)); if (path) out.push({ type: "chooseEvolution", path }); else if (g.turn > 140) out.push({ type: "chooseEvolution", path: "traditional" }); }
  for (const c of g.civs) if (!c.human && c.alive && c.contact && c.status === "peace" && knows(g, "universalTranslation") && !c.dormant) { const want = (["trade", "borders", "nap", "research"] as const).find(k => !c.treaties[k] && c.trust >= { trade: 10, borders: 15, nap: 20, research: 30 }[k]); if (want) out.push({ type: "diplomacy", civ: c.id, action: want }); }
  if (g.stock.minerals < 80 && g.stock.credits > 700) out.push({ type: "market", minerals: 150 });
  for (const w of g.worlds) if (w.owner === 0) for (const s of w.settlements) if (s.queue[0] && g.stock.credits > 2500 && s.queue[0].cost - s.queue[0].progress > 60) { out.push({ type: "rush", world: w.id, settlement: s.id }); break; }
  let minerals = g.stock.minerals; const mine = g.ships.filter(s => s.civ === 0), count = (role: string) => mine.filter(s => HULLS[designOf(g, s.design).hull].role === role).length;
  const queued = (hull: string) => g.worlds.some(w => w.owner === 0 && w.settlements.some(s => s.queue.some(q => q.kind === "ship" && designOf(g, q.design!).hull === hull)));
  const targets = g.bodies.filter(b => (g.systems[b.system].explored || b.system === 0) && b.owner !== null ? b.owner === 0 : true).filter(b => g.systems[b.system].explored && canColonize(g, b) === null && (b.system === 0 || canGoInterstellar(g)) && (b.world === null || g.worlds[b.world].settlements.length < 2));
  const unsurveyed = g.bodies.filter(b => b.system === 0 && !b.surveyed), unexplored = g.systems.filter(s => s.seen && !s.explored);
  const atWar = g.civs.some(c => !c.human && c.contact && c.alive && c.status === "war"), colonies = eco.settlements.length;
  for (const w of g.worlds) { if (w.owner !== 0) continue; for (const s of w.settlements) {
    if (s.queue.length) continue; const port = w.tiles.some(t => t.owner === s.id && t.district === "aerospace");
    let ship: string | null = null;
    if (port) {
      const has = (hull: string) => g.designs.find(d => d.hull === hull)?.id ?? null, war = g.designs.filter(d => HULLS[d.hull].role === "war").sort((a, b) => HULLS[b.hull].cost - HULLS[a.hull].cost)[0];
      if ((unsurveyed.length || (unexplored.length && canGoInterstellar(g))) && count("probe") + count("scout") < 2 && !queued("probe")) ship = has("probe");
      else if (targets.length && count("colony") < 2 && !queued("colony") && colonies < 3 + g.turn / 25) ship = has("colony");
      else if (knows(g, "orbitalStations") && count("constructor") === 0 && !queued("builder")) ship = has("builder");
      else if (war && count("war") < (atWar ? 6 + colonies : 2 + Math.floor(colonies / 2)) && eco.net.credits > 10) ship = war.id;
      if (ship && shipCost(g, ship, mods).minerals > minerals) ship = null;
    }
    if (ship && (g.turn % 2 === 0 || s.queue.length === 0 && ecoOf(eco, w.id, s.id).districts > 5)) { minerals -= shipCost(g, ship, mods).minerals; out.push({ type: "queueShip", world: w.id, settlement: s.id, design: ship }); continue; }
    const pick = governorPick(g, w, s, eco, minerals);
    if (pick?.kind === "upgrade") { minerals -= upgradeCost(s.density ?? 1, mods, SPEED_COST[g.speed]).minerals; out.push({ type: "upgradeDensity", world: w.id, settlement: s.id }); }
    else if (pick?.kind === "district") { minerals -= districtCost(pick.district, mods, SPEED_COST[g.speed]).minerals; out.push({ type: "queueDistrict", world: w.id, settlement: s.id, district: pick.district, tile: pick.tile }); }
  } }
  const taken = new Set<number>(mine.filter(s => s.destBody !== null).map(s => s.destBody!));
  for (const s of mine) {
    if (s.transit || s.route.length || s.destBody !== null) continue; const role = HULLS[designOf(g, s.design).hull].role, here = g.systems[s.sys];
    if (role === "probe" || role === "scout") {
      const b = g.systems[s.sys].bodies.map(i => g.bodies[i]).find(x => !x.surveyed && !taken.has(x.id));
      if (b) { taken.add(b.id); out.push({ type: "moveShips", ships: [s.id], sys: s.sys, body: b.id }); }
      else if (canGoInterstellar(g)) { const t = unexplored.filter(x => !mine.some(o => o.route.length && o.route[o.route.length - 1].sys === x.id)).sort((a, b2) => sysDist(a, here) - sysDist(b2, here) || a.id - b2.id).find(x => findRoute(g, 0, s.sys, x.id)); if (t) out.push({ type: "moveShips", ships: [s.id], sys: t.id, body: null }); }
    } else if (role === "colony") {
      if (s.body !== null && canColonize(g, g.bodies[s.body]) === null && g.bodies[s.body].world !== 0) { out.push({ type: "shipAction", ship: s.id, action: "colonize" }); continue; }
      const t = targets.filter(b => b.world !== 0 && !taken.has(b.id)).sort((a, b) => (a.system === s.sys ? 0 : 1) - (b.system === s.sys ? 0 : 1) || sysDist(g.systems[a.system], here) - sysDist(g.systems[b.system], here) || a.id - b.id).find(b => b.system === s.sys || findRoute(g, 0, s.sys, b.system));
      if (t) { taken.add(t.id); out.push({ type: "moveShips", ships: [s.id], sys: t.system, body: t.id }); }
    } else if (role === "constructor") {
      const mega = Object.keys(MEGAS).find(id => megaAllowed(g, s.sys, here.bodies.find(b => g.bodies[b].owner === 0 && g.bodies[b].world !== null) ?? null, id) === null);
      if (mega && g.stock.credits > MEGAS[mega].credits * 1.5) { out.push({ type: "startMega", sys: s.sys, body: MEGAS[mega].site === "planet" ? here.bodies.find(b => g.bodies[b].owner === 0 && g.bodies[b].world !== null) ?? null : null, mega }); continue; }
      if (s.body !== null) { const b = g.bodies[s.body]; if (BODY[b.type].colonize === null && !b.outpost && g.stock.credits >= 120) { out.push({ type: "shipAction", ship: s.id, action: "outpost" }); continue; } }
      const t = here.bodies.map(i => g.bodies[i]).find(b => BODY[b.type].colonize === null && !b.outpost && b.owner === null && !taken.has(b.id)); if (t) { taken.add(t.id); out.push({ type: "moveShips", ships: [s.id], sys: s.sys, body: t.id }); }
    }
  }
  return out;
}
