import { DISTRICTS } from "../../data/districts";
import { RESOURCES, TERRAIN } from "../../data/terrain";
import { TECHS } from "../../data/technologies";
import { EVOLUTIONS, GOVERNMENTS, HULLS, MEGAS } from "../../data/space";
import { neighbors } from "../hex";
import { YIELD_KEYS, zeroYields, type DistrictId, type GameState, type World, type YieldKey, type Yields } from "../types";

export interface Mods { mult: Yields; growth: number; buildCost: number; stability: number; housing: number; unlocked: Set<DistrictId>; revealHidden: boolean; foodNeed: number; energyNeed: number; hostile: number; shipCost: number; megaCost: number; }
export function techMods(known: string[]): Mods {
  const m: Mods = { mult: { food: 1, production: 1, credits: 1, science: 1, energy: 1, minerals: 1, culture: 1, influence: 1 }, growth: 1, buildCost: 1, stability: 0, housing: 1, unlocked: new Set(), revealHidden: false, foodNeed: 1, energyNeed: 1, hostile: 0, shipCost: 1, megaCost: 1 };
  for (const id of known) { const e = TECHS[id]?.effect; if (!e) continue;
    if (e.mult) for (const k of YIELD_KEYS) if (e.mult[k]) m.mult[k] *= e.mult[k]!;
    if (e.growth) m.growth *= e.growth; if (e.buildCost) m.buildCost *= e.buildCost; if (e.stability) m.stability += e.stability; if (e.housing) m.housing *= e.housing;
    if (e.unlocks) for (const d of e.unlocks) m.unlocked.add(d); if (e.revealHidden) m.revealHidden = true; }
  if (known.includes("orbitalLaunch")) m.shipCost *= 0.9; if (known.includes("programmableMatter")) m.megaCost *= 0.8;
  return m;
}
/** Every empire-wide modifier in one place: technology, government, evolution path and finished megastructures. */
export function empireMods(g: GameState): Mods {
  const m = techMods(g.research.known), gov = GOVERNMENTS[g.government], evo = g.evolution ? EVOLUTIONS[g.evolution] : null;
  if (gov) { for (const k of YIELD_KEYS) if (gov.mult[k]) m.mult[k] *= gov.mult[k]!; m.stability += gov.stability; m.shipCost *= gov.ships; }
  if (evo) { for (const k of YIELD_KEYS) if (evo.mult[k]) m.mult[k] *= evo.mult[k]!; m.stability += evo.stability; m.foodNeed *= evo.food; m.energyNeed *= evo.energy; m.growth *= evo.growth; m.hostile += evo.hostile; }
  for (const s of g.systems) for (const x of s.megas) if (x.id === "shipyard") m.shipCost *= Math.pow(0.88, x.stage);
  return m;
}

export function adjacencyBonus(w: World, tile: number, district: DistrictId): { yields: Partial<Yields>; reasons: string[] } {
  const def = DISTRICTS[district], out: Partial<Yields> = {}, reasons: string[] = [], around = neighbors(tile, w.cols, w.rows).map(i => w.tiles[i]);
  for (const rule of def.adjacency) {
    let count = 0;
    for (const t of around) {
      if (rule.terrain && rule.terrain.includes(t.terrain)) count++;
      else if (rule.district && t.district && rule.district.includes(t.district)) count++;
      else if (rule.resource && t.resource && !t.resourceHidden && rule.resource.includes(t.resource)) count++;
      else if (rule.river && t.river) count++;
      else if (rule.road && t.road) count++;
    }
    count = Math.min(count, 3);
    if (count) { out[rule.per] = (out[rule.per] ?? 0) + count * rule.amount; reasons.push(`+${count * rule.amount} ${rule.per} ${rule.label}`); }
  }
  return { yields: out, reasons };
}
export function districtAllowed(w: World, tile: number, district: DistrictId, known: string[], seeding = false): boolean {
  const t = w.tiles[tile], def = DISTRICTS[district];
  if (!t || t.owner === null || t.owner < 0 || t.district || !TERRAIN[t.terrain].buildable) return false;
  if (w.settlements.some(s => s.tile === tile)) return false;
  if (!seeding && !def.buildable) return false;
  if (!seeding && def.requires && !known.includes(def.requires)) return false;
  if (def.flatOnly && t.terrain === "hills") return false;
  if (district === "terraformer" && (w.kind === "terran" || w.kind === "ring")) return false;
  if (def.perSettlement) { const have = w.tiles.filter(x => x.owner === t.owner && x.district === district).length + (seeding ? 0 : w.settlements[t.owner].queue.filter(q => q.district === district).length); if (have >= def.perSettlement) return false; }
  return true;
}
export function districtCost(district: DistrictId, mods: Mods, speedCost: number): { production: number; minerals: number } {
  const d = DISTRICTS[district]; return { production: Math.round(d.cost * mods.buildCost * speedCost), minerals: Math.round(d.minerals * mods.buildCost) };
}
/** How mild a world is for people, 0 (deadly) to 1 (Earth-like). Terraforming and some evolution paths raise it. */
export function worldHabit(w: World, mods: Mods): number { return w.kind === "terran" || w.kind === "ring" ? 1 : Math.min(1, 0.22 + w.terraform * 0.78 + mods.hostile); }

/** How people are housed. Technology raises the ceiling; a city spends production to densify up to that ceiling, so late cities grow up rather than out. */
export const DENSITY = [{ name: "Houses", mult: 1 }, { name: "Apartment blocks", mult: 1.75 }, { name: "Towers", mult: 3.1 }, { name: "Megatowers", mult: 5.6 }, { name: "Arcologies", mult: 10 }];
export function densityLevel(known: string[]): number { let lvl = 1; for (const tier of [3, 4, 5, 6]) if (known.filter(id => (TECHS[id]?.tier ?? 0) >= tier).length >= 3) lvl++; return lvl; }
/** Density actually built in a city: the paid upgrade, capped by what research allows. */
export function builtDensity(level: number, known: string[]): number { return Math.max(1, Math.min(densityLevel(known), level || 1)); }
/** Large populations pack a little tighter, but the tier multiplier does the real work. */
export function packedDensity(levelMult: number, population: number): number {
  return levelMult * (1 + Math.min(1.15, Math.log2(1 + Math.max(0, population) / 80) * 0.2));
}
/** Production and minerals to raise a city one density tier. */
export function upgradeCost(level: number, mods: Mods, speedCost: number): { production: number; minerals: number } {
  const n = Math.max(1, level);
  return { production: Math.round((70 + n * 45) * mods.buildCost * speedCost), minerals: Math.round(8 + n * 10) };
}
export interface SettlementEconomy { world: number; id: number; yields: Yields; foodNeed: number; energyNeed: number; foodNet: number; energyNet: number; fed: number; housing: number; production: number; tiles: number; districts: number; stability: number; }
export interface Economy { settlements: SettlementEconomy[]; net: Yields; energyPenalty: number; energyProduced: number; stabilityTarget: number; supply: { need: number; shipped: number; capacity: number; cost: number }; upkeep: number; treatyCredits: number; spaceports: number; }
export const ecoOf = (eco: Economy, world: number, settlement: number) => eco.settlements.find(e => e.world === world && e.id === settlement)!;

/** One pass over every world that works out what the empire produces and consumes this turn. */
export function computeEconomy(g: GameState): Economy {
  const mods = empireMods(g), known = g.research.known, all: SettlementEconomy[] = [], extra = zeroYields(); let spaceports = 0, districtStability = 0;
  const megaHousing = new Map<number, number>();
  for (const s of g.systems) { if (s.owner !== 0) continue; for (const x of s.megas) { const def = MEGAS[x.id]; for (const k in def.per) { const v = def.per[k]! * x.stage; if (k === "housing") { const w = x.body !== null ? g.bodies[x.body].world : null; if (w !== null) megaHousing.set(w, (megaHousing.get(w) ?? 0) + v); } else extra[k as YieldKey] += v; } } }
  for (const b of g.bodies) if (b.owner === 0 && b.outpost) { if (b.type === "gas") extra.energy += 14; else if (b.type === "belt") extra.minerals += 10; else { extra.minerals += 5; extra.science += 4; } extra.credits -= 2; }
  for (const w of g.worlds) {
    if (w.owner !== 0) continue; const habit = worldHabit(w, mods), per: SettlementEconomy[] = w.settlements.map(s => ({ world: w.id, id: s.id, yields: zeroYields(), foodNeed: 0, energyNeed: 0, foodNet: 0, energyNet: 0, fed: 0, housing: s.baseHousing, production: 0, tiles: 0, districts: 0, stability: 0 })), upkeep = w.settlements.map(() => 0);
    const knownCap = g.research.known;
    for (const t of w.tiles) {
      if (t.owner === null || t.owner < 0) continue; const e = per[t.owner]; e.tiles++;
      if (t.district) { const def = DISTRICTS[t.district], adj = adjacencyBonus(w, t.id, t.district).yields, city = w.settlements[t.owner], densM = packedDensity(DENSITY[builtDensity(city?.density ?? 1, knownCap) - 1].mult, city?.population ?? 0); e.districts++; if (t.district === "aerospace") spaceports++;
        for (const k of YIELD_KEYS) e.yields[k] += (def.yields[k] ?? 0) + (adj[k] ?? 0);
        e.housing += (def.housing ?? 0) * (0.4 + 0.6 * habit) * (t.district === "residential" ? densM : 1); e.energyNeed += def.upkeepEnergy; upkeep[t.owner] += def.upkeepCredits; e.stability += def.stability ?? 0; }
    }
    for (const s of w.settlements) {
      const e = per[s.id], work = Math.min(1, s.population / Math.max(1, e.tiles * 1.6));
      for (const t of w.tiles) {
        if (t.owner !== s.id || t.district) continue; const ty = TERRAIN[t.terrain].yields;
        for (const k of YIELD_KEYS) e.yields[k] += (ty[k] ?? 0) * work;
        if (t.river) { e.yields.food += work; e.yields.credits += work; }
        if (t.resource && (!t.resourceHidden || mods.revealHidden)) { const ry = RESOURCES[t.resource].yields; for (const k of YIELD_KEYS) e.yields[k] += (ry[k] ?? 0) * work; }
      }
      e.yields.credits += s.population * 0.16; e.yields.minerals += s.population * 0.06; e.yields.science += s.population * 0.14; e.yields.production += s.population * 0.12 + (w.id === 0 ? 0 : 3);
      e.yields.energy += s.population * 0.32 + (w.id === 0 ? 0 : 3); e.yields.culture += s.population * 0.04; e.yields.food += s.population * 0.18 * habit; e.yields.influence += s.capital ? 2 : 0.5;
      for (const k of YIELD_KEYS) e.yields[k] *= mods.mult[k];
      e.yields.credits -= upkeep[s.id];
      e.foodNeed = s.population * 0.42 * mods.foodNeed; e.energyNeed += s.population * 0.34 * mods.energyNeed;
      e.foodNet = e.yields.food - e.foodNeed; e.energyNet = e.yields.energy - e.energyNeed;
      // The centre and the organic neighbourhood house people too, on the same density curve as residential districts.
      const densM = packedDensity(DENSITY[builtDensity(s.density ?? 1, known) - 1].mult, s.population);
      let urban = 0; for (const t of w.tiles) if (t.owner === s.id && t.urban && !t.district && t.id !== s.tile) urban++;
      e.housing += 14 * densM + urban * 5 * densM;
      e.housing = (e.housing + (s.id === 0 ? megaHousing.get(w.id) ?? 0 : 0)) * mods.housing * (w.id === 0 ? 1 : (0.5 + 0.5 * habit) * (known.includes("environmentalAdaptation") && habit < 1 ? 1.4 : 1));
      districtStability += e.stability;
    }
    all.push(...per);
  }
  for (const k of YIELD_KEYS) extra[k] *= k === "credits" && extra[k] < 0 ? 1 : mods.mult[k];
  // supply: Earth's surplus feeds the colonies, limited by transport capacity and paid for in credits
  const free = known.includes("quantumTransport"), capacity = free ? Infinity : spaceports * 12 + (known.includes("orbitalCommerce") ? 20 : 0) + (known.includes("interplanetaryBanking") ? 40 : 0);
  const surplus = all.reduce((a, e) => a + Math.max(0, e.foodNet), 0), short = all.filter(e => e.world !== 0 && e.foodNet < 0), need = short.reduce((a, e) => a - e.foodNet, 0);
  const shipped = Math.min(need, capacity, surplus), cost = free ? 0 : shipped * 0.6;
  for (const e of all) { const imported = e.world !== 0 && e.foodNet < 0 && need > 0 ? (-e.foodNet / need) * shipped : 0; e.fed = Math.max(-1, Math.min(1, ((e.foodNet + imported) / Math.max(0.1, e.foodNeed)) * 4)); if (e.world !== 0 && e.foodNet < 0 && imported >= -e.foodNet - 0.01) e.fed = Math.max(e.fed, 0.25); }
  let upkeepShips = 0; for (const sh of g.ships) if (sh.civ === 0) upkeepShips += shipCost(g, sh.design, mods).production / 45;
  let treatyCredits = 0, researchPacts = 0;
  for (const c of g.civs) { if (c.human || !c.alive) continue; if (c.treaties.trade) treatyCredits += (6 + c.economy / 40) * (known.includes("galacticMarkets") ? 2 : 1); if (c.treaties.research) researchPacts++; if (c.status === "vassal") treatyCredits += c.economy * 0.1; }
  const energyProduced = all.reduce((a, e) => a + e.yields.energy, 0) + extra.energy, energyNeed = all.reduce((a, e) => a + e.energyNeed, 0), energyNet = energyProduced - energyNeed;
  const energyPenalty = energyNet < 0 ? Math.min(0.4, -energyNet / Math.max(1, energyNeed)) : 0, net = zeroYields();
  for (const e of all) { e.production = e.yields.production * (1 - energyPenalty); net.credits += e.yields.credits; net.minerals += e.yields.minerals; net.culture += e.yields.culture; net.influence += e.yields.influence; net.science += e.yields.science * (1 - energyPenalty); net.production += e.production; net.food += e.foodNet; }
  for (const k of YIELD_KEYS) if (k !== "energy" && k !== "food") net[k] += extra[k];
  net.science *= 1 + researchPacts * 0.06; net.credits += treatyCredits - cost - upkeepShips; net.energy = energyNet;
  const pops = g.worlds.flatMap(w => (w.owner === 0 ? w.settlements.map(s => s.population / Math.max(0.1, ecoOf({ settlements: all } as Economy, w.id, s.id).housing)) : []));
  const crowd = pops.reduce((a, r) => a + Math.max(0, r - 0.97), 0) * 60, wars = g.civs.filter(c => !c.human && c.alive && c.contact && c.status === "war").length, colonies = all.length;
  const stabilityTarget = Math.max(5, Math.min(100, 62 + mods.stability + Math.min(30, districtStability) - Math.min(25, crowd) - (net.food < 0 ? 10 : 0) - energyPenalty * 40 - (g.stock.credits <= 0 && net.credits < 0 ? 10 : 0) - wars * 4 - Math.max(0, colonies - 6) * 1.2));
  return { settlements: all, net, energyPenalty, energyProduced, stabilityTarget, supply: { need, shipped, capacity, cost }, upkeep: upkeepShips, treatyCredits, spaceports };
}
/** Top-bar population, in billions. It is the sum of people actually living in your settlements. */
export function syncPopulation(g: GameState): void {
  let millions = 0;
  for (const w of g.worlds) if (w.owner === 0) for (const s of w.settlements) millions += s.population;
  g.globalPopulation = millions / 1000;
}
/** Kardashev rating. Humanity today sits near 0.73; ten times the energy output adds 0.1. */
export function kardashev(g: GameState, eco: Economy): number {
  // Game energy numbers stay small for balance, so megastructures add their true astronomical scale here.
  let mega = g.research.known.includes("orbitalSolar") ? 0.06 : 0;
  for (const s of g.systems) if (s.owner === 0) for (const x of s.megas) mega += ({ dysonSwarm: 0.1, dysonSphere: 0.2, blackHoleReactor: 0.08, artificialStar: 0.05, matrioshka: 0.03 } as Record<string, number>)[x.id] ? x.stage * ({ dysonSwarm: 0.1, dysonSphere: 0.2, blackHoleReactor: 0.08, artificialStar: 0.05, matrioshka: 0.03 } as Record<string, number>)[x.id] : 0;
  return 0.73 + Math.log10(Math.max(1e-6, eco.energyProduced / Math.max(1, g.baseEnergy))) / 10 + mega;
}

/** Build cost of a ship design: hull price scaled by what is bolted on. */
export function shipCost(g: GameState, designId: string, mods: Mods): { production: number; minerals: number } {
  const d = g.designs.find(x => x.id === designId); if (!d) return { production: 100, minerals: 40 };
  const hull = HULLS[d.hull], f = 1 + (d.weapon ? ({ kinetic: 0.1, missiles: 0.15, laser: 0.2, plasma: 0.35, antimatter: 0.6 } as Record<string, number>)[d.weapon] ?? 0 : 0) + (d.defense ? ({ armor: 0.15, pd: 0.15, shields: 0.25, stealth: 0.3 } as Record<string, number>)[d.defense] ?? 0 : 0) + (d.engine - 1) * 0.12;
  return { production: Math.round(hull.cost * f * mods.shipCost), minerals: Math.round(hull.minerals * f * mods.shipCost) };
}
