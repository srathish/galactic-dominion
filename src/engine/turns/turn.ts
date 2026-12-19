import { DISTRICTS } from "../../data/districts";
import { TECHS } from "../../data/technologies";
import { TERRAIN } from "../../data/terrain";
import { SPEED_COST, SPEED_FACTOR } from "../../data/calendar";
import { hexDistance, neighbors } from "../hex";
import { hash2 } from "../rng";
import { addSettlement } from "../generation/world";
import { computeEconomy, districtCost, ecoOf, empireMods, worldHabit, DENSITY, densityLevel, syncPopulation, upgradeCost } from "../economy/economy";
import { buildMegas, ensureDefaultDesigns, moveShips, note, spawnShip, updateSensors, automateShips } from "../space/space";
import { repairShips, resolveCombat } from "../combat/combat";
import { civTurn, councilTurn, crisisTurn } from "../diplomacy/diplomacy";
import { triggerEvents } from "../events/events";
import { checkVictories } from "../victory/victory";
import { governorPick } from "../ai/governor";
import { ADVICE } from "../../data/advice";
import type { GameState, Settlement, Terrain, World } from "../types";

export { note };
export const techCost = (g: GameState, id: string) => Math.round(TECHS[id].cost * SPEED_COST[g.speed]);
/** Every technology still needed to reach a goal, the goal included, in an order that respects prerequisites. */
export function researchPath(g: GameState, goal: string): string[] {
  const out: string[] = [], seen = new Set<string>(), known = new Set(g.research.known);
  const walk = (id: string) => { if (seen.has(id) || known.has(id) || !TECHS[id]) return; seen.add(id); for (const p of TECHS[id].pre) walk(p); out.push(id); };
  walk(goal); return out;
}
/** Next technology toward the research goal: the cheapest one that can be started now. Clears a goal that is reached or out of reach. */
export function advanceResearchGoal(g: GameState): void {
  const goal = g.research.goal; if (!goal) return;
  if (g.research.known.includes(goal)) { g.research.goal = null; return; }
  if (g.research.current) return;
  const ready = researchPath(g, goal).filter(id => techAvailable(g, id)).sort((a, b) => techCost(g, a) - techCost(g, b) || a.localeCompare(b));
  if (ready.length) g.research.current = ready[0];
  else if (TECHS[goal]?.future) { g.research.goal = null; note(g, `${TECHS[goal].name} is a later milestone; the research goal was cleared.`, "info"); }
}
export const techAvailable = (g: GameState, id: string) => { const t = TECHS[id]; return !!t && !t.future && !g.research.known.includes(id) && t.pre.every(p => g.research.known.includes(p)); };
const GREEN: Terrain[] = ["tundra", "plains", "grassland"];

/** Queue a one-step density upgrade. Returns an error string, or null when the project is queued. */
export function enqueueUpgrade(g: GameState, w: World, s: Settlement): string | null {
  const cap = densityLevel(g.research.known), level = s.density ?? 1;
  if (level >= cap) return "This city is already as dense as your technology allows. Research further to build higher.";
  if (s.queue.some(q => q.kind === "upgrade")) return "This city is already densifying.";
  if (s.queue.length >= 5) return "The construction queue is full.";
  const cost = upgradeCost(level, empireMods(g), SPEED_COST[g.speed]);
  if (g.stock.minerals < cost.minerals) return `Densifying needs ${cost.minerals} minerals and you have ${Math.floor(g.stock.minerals)}.`;
  g.stock.minerals -= cost.minerals;
  s.queue.push({ kind: "upgrade", label: `Densify to ${DENSITY[Math.min(DENSITY.length - 1, level)].name}`, progress: 0, cost: cost.production, minerals: cost.minerals });
  return null;
}

/** Finish the first thing in a city's queue right now. Shared by the end of a turn and by rushing. */
export function completeQueueItem(g: GameState, w: World, s: Settlement): void {
  const item = s.queue[0]; if (!item) return;
  const overflow = item.progress - item.cost;
  s.queue.shift();
  if (item.kind === "upgrade") {
    const cap = densityLevel(g.research.known);
    s.density = Math.min(cap, (s.density ?? 1) + 1);
    note(g, `${s.name} densified to ${DENSITY[s.density - 1].name.toLowerCase()}. The same ground now holds more people.`, "good");
  } else if (item.kind === "district") {
    w.tiles[item.tile!].district = item.district!; w.tiles[item.tile!].urban = false;
    note(g, `${s.name} completed a ${DISTRICTS[item.district!].name.toLowerCase()}.`, "good");
    if (item.district === "aerospace") g.stats.firstSpaceport ??= g.turn;
  } else if (item.kind === "settler") {
    const body = g.bodies[w.body];
    const names = w.id === 0 ? ["New Geneva", "Azure Coast", "Highmark", "Sundar Delta", "Northreach", "Cape Meridian", "Larkspur", "Ostrava Plain"] : ["Second Landing", "Far Ridge", "Deepwell", "Outer Reach", "Longshadow", "Brightside", "Newfield", "Harbor"];
    const made = addSettlement(w, names[(w.settlements.length - (w.id === 0 ? 3 : 1) + names.length) % names.length], 0.6, false, 7);
    if (made) { s.population = Math.max(0.5, s.population - 0.6); g.stats.settlersFounded = (g.stats.settlersFounded ?? 0) + 1; note(g, `Settlers from ${s.name} founded ${made.name} on ${body.name}.`, "good"); }
    else { g.stock.minerals += 40; note(g, `The settlers from ${s.name} found no suitable site left on ${body.name} and returned.`, "warn"); }
  } else {
    const body = g.bodies[w.body];
    const built = spawnShip(g, 0, item.design!, body.system, body.id); if (item.auto) built.auto = true;
    const port = w.tiles.find(t => t.owner === s.id && t.district === "aerospace");
    g.stats.firstLaunch ??= g.turn; g.stats.launchTurn = g.turn; g.stats.launchWorld = w.id; g.stats.launchTile = port ? port.id : s.tile;
    note(g, `${item.label} launched from ${s.name}.`, "good");
  }
  if (s.queue[0] && overflow > 0) s.queue[0].progress += overflow;
}

/** Advances the simulation by one turn. Deterministic: same state in, same state out. */
export function processTurn(g: GameState): void {
  const eco = computeEconomy(g), mods = empireMods(g);
  g.stock.credits = Math.max(0, g.stock.credits + eco.net.credits); g.stock.minerals = Math.max(0, g.stock.minerals + eco.net.minerals); g.stock.culture += eco.net.culture; g.stock.influence += eco.net.influence;
  // research
  g.research.progress += eco.net.science;
  if (g.research.current) { const id = g.research.current, cost = techCost(g, id);
    if (g.research.progress >= cost) { g.research.progress -= cost; { const was = densityLevel(g.research.known); g.research.known.push(id); const now = densityLevel(g.research.known); if (now > was) note(g, `Your engineers can build ${DENSITY[now - 1].name.toLowerCase()}. Densify a city to house about ${Math.round((DENSITY[now - 1].mult / DENSITY[was - 1].mult - 1) * 100)}% more people on the same ground.`, "good"); } g.research.current = null; note(g, `Research complete: ${TECHS[id].name}. ${TECHS[id].desc}`, "good"); g.stats["tech:" + id] ??= g.turn;
      if (TECHS[id].effect?.revealHidden) for (const w of g.worlds) for (const t of w.tiles) t.resourceHidden = false; ensureDefaultDesigns(g);
      if (g.research.goal) { const goal = g.research.goal; advanceResearchGoal(g); if (g.research.known.includes(goal)) note(g, `Research goal reached: ${TECHS[goal].name}.`, "good"); else if (g.research.current) note(g, `Toward ${TECHS[goal].name}: now researching ${TECHS[g.research.current].name} (${researchPath(g, goal).length} to go).`, "info"); } } }
  else g.research.progress = Math.min(g.research.progress, 150 + g.turn * 4);

  let minerals = g.stock.minerals;
  for (const w of g.worlds) {
    if (w.owner !== 0) continue; const habit = worldHabit(w, mods), body = g.bodies[w.body];
    for (const s of w.settlements.slice()) {   // a copy: settlers can add a city part-way through
      const e = ecoOf(eco, w.id, s.id), item = s.queue[0]; if (!e) continue;
      if (item) { item.progress += e.production; if (item.progress >= item.cost) completeQueueItem(g, w, s); }
      else if (s.governor.mode === "auto") { const pick = governorPick(g, w, s, eco, minerals);
        if (pick?.kind === "upgrade") { const before = g.stock.minerals; if (enqueueUpgrade(g, w, s) === null) { minerals -= before - g.stock.minerals; note(g, `Governor of ${s.name} started densifying the city.`); } }
        else if (pick?.kind === "district") { const c = districtCost(pick.district, mods, SPEED_COST[g.speed]); minerals -= c.minerals; g.stock.minerals -= c.minerals; s.queue.push({ kind: "district", district: pick.district, tile: pick.tile, label: DISTRICTS[pick.district].name, progress: 0, cost: c.production, minerals: c.minerals }); note(g, `Governor of ${s.name} started a ${DISTRICTS[pick.district].name.toLowerCase()}.`); } }
      const room = 1 - s.population / e.housing, before = s.population;
      if (e.fed > 0 && room > 0) s.population += s.population * 0.04 * e.fed * Math.min(1, room * 4) * mods.growth * (0.5 + 0.5 * habit) + (w.id === 0 ? 0 : 0.03 * e.fed);
      else if (e.fed < 0) s.population = Math.max(0.2, s.population + s.population * 0.012 * e.fed);
      for (const mark of [1, 5, 25, 50, 75, 100, 150, 200]) if (before < mark && s.population >= mark) note(g, `${s.name} has grown past ${mark} million people.`, "good");
      const wantUrban = Math.min(12, 3 + Math.floor(Math.log2(1 + s.population / 10))), urban = w.tiles.filter(t => t.owner === s.id && t.urban).length;
      if (urban < wantUrban) { const spot = w.tiles.filter(t => t.owner === s.id && !t.urban && !t.district && TERRAIN[t.terrain].buildable && !s.queue.some(q => q.tile === t.id) && neighbors(t.id, w.cols, w.rows).some(v => w.tiles[v].urban)).sort((a, b) => hexDistance(a.id, s.tile, w.cols) - hexDistance(b.id, s.tile, w.cols) || a.id - b.id)[0]; if (spot) spot.urban = true; }
      s.border += 1 + e.yields.culture * 0.6;
      if (s.population > e.tiles * 2.1 || s.border >= 14 + e.tiles * 1.5) { if (s.border >= 14 + e.tiles * 1.5) s.border = 0; const claim = w.tiles.filter(t => t.owner === null && t.terrain !== "deepOcean" && neighbors(t.id, w.cols, w.rows).some(v => w.tiles[v].owner === s.id)).sort((a, b) => hexDistance(a.id, s.tile, w.cols) - hexDistance(b.id, s.tile, w.cols) || b.habitability - a.habitability || a.id - b.id)[0]; if (claim) { claim.owner = s.id; if (e.tiles % 4 === 3) note(g, `${s.name}'s borders have grown to ${e.tiles + 1} tiles.`); } }
    }
    // terraforming: each plant adds a little, and tiles turn green one by one
    const plants = w.tiles.filter(t => t.district === "terraformer").length;
    if (plants && w.terraform < 1) { const was = w.terraform; w.terraform = Math.min(1, w.terraform + 0.008 * plants);
      for (const t of w.tiles) { const h = hash2(t.id, 77, w.seed); if (h >= was && h < w.terraform && ["regolith", "dust", "lava", "toxic", "desert", "ice"].includes(t.terrain)) { t.terrain = GREEN[Math.min(2, Math.floor(t.moisture * 3))]; t.habitability = TERRAIN[t.terrain].habitability; } }
      if (Math.floor(was * 4) !== Math.floor(w.terraform * 4)) note(g, `${body.name} is ${Math.round(w.terraform * 100)}% terraformed.`, "good"); }
  }
  automateShips(g); moveShips(g); automateShips(g); civTurn(g); resolveCombat(g); repairShips(g); buildMegas(g); updateSensors(g); councilTurn(g); crisisTurn(g, SPEED_FACTOR[g.speed]);
  g.stability = Math.max(0, Math.min(100, g.stability + Math.max(-3, Math.min(3, eco.stabilityTarget - g.stability))));
  syncPopulation(g);
  if (eco.net.energy < 0) note(g, "Energy shortage: production and research are reduced. " + ADVICE.energy, "warn");
  if (eco.net.food < 0) note(g, "Food shortage: settlements are shrinking. " + ADVICE.food, "warn");
  if (g.stock.minerals < 20 && eco.net.minerals < 6) note(g, "Minerals are nearly gone. " + ADVICE.minerals, "warn");
  if (eco.supply.need > eco.supply.shipped + 0.5) note(g, "Colonies are short of food. " + ADVICE.supply, "warn");
  g.turn++;
  triggerEvents(g);
  const after = computeEconomy(g); checkVictories(g, after); g.income = after.net;
  g.stats.maxK = Math.max(g.stats.maxK ?? 0, Math.round((0.73 + Math.log10(Math.max(1e-6, after.energyProduced / Math.max(1, g.baseEnergy))) / 10) * 1000));
}
