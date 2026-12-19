import { describe, expect, it } from "vitest";
import { newGame, replay, stateHash } from "../engine/simulation";
import { applyCommand } from "../engine/commands/commands";
import { governorCommands } from "../engine/ai/governor";
import { calendar } from "../engine/calendar/calendar";
import { builtDensity, computeEconomy, densityLevel, ecoOf, empireMods, kardashev, packedDensity, shipCost } from "../engine/economy/economy";
import { tileCenter, worldToTile, neighbors, hexDistance, minimapPick, minimapTileOrigin } from "../engine/hex";
import { fromSave, toSave } from "../engine/persistence/save";
import { addSettlement, bestDistrictTile, makeSurface } from "../engine/generation/world";
import { completeQueueItem, techAvailable } from "../engine/turns/turn";
import { canColonize, explorationReach, findRoute, sensorRange, spawnShip, updateSensors } from "../engine/space/space";
import { battle } from "../engine/combat/combat";
import { COUNCIL_INTERVAL, councilTurn, takeCivWorlds } from "../engine/diplomacy/diplomacy";
import { governorPick } from "../engine/ai/governor";
import { altitudeDistance, discoveredSystems, distanceToAltitude, inSystemProgress, lodBlend, moonRadius, pinchAltitudeDelta, zoomCeiling } from "../rendering/zoom";
import { EVENTS } from "../engine/events/events";
import { checkVictories, DIPLOMATIC_MIN_TURN, VICTORIES } from "../engine/victory/victory";
import { makeScenario } from "../engine/simulation/scenario";
import { TECH_LIST, TECHS } from "../data/technologies";
import { TERRAIN } from "../data/terrain";
import type { GameState, WorldKind } from "../engine/types";

function play(seed: number, turns: number): GameState { const g = newGame(seed); for (let t = 0; t < turns && !g.defeated; t++) { for (const c of governorCommands(g)) applyCommand(g, c); if (g.event) for (const c of governorCommands(g)) applyCommand(g, c); applyCommand(g, { type: "endTurn" }); } return g; }
const end = (g: GameState, n = 1) => { for (let i = 0; i < n; i++) { if (g.event) applyCommand(g, { type: "resolveEvent", choice: EVENTS.find(e => e.id === g.event!.id)!.choices.findIndex(c => !c.can || c.can(g)) }); applyCommand(g, { type: "endTurn" }); } };
const learn = (g: GameState, ...ids: string[]) => { for (const id of ids) if (!g.research.known.includes(id)) g.research.known.push(id); };

describe("world and galaxy generation", () => {
  it("is deterministic for a seed and differs between seeds", () => { expect(stateHash(newGame(7))).toBe(stateHash(newGame(7))); expect(stateHash(newGame(7))).not.toBe(stateHash(newGame(8))); });
  it("gives every seed a valid Earth with no starting shortages", () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 2026]) {
      const g = newGame(seed), w = g.worlds[0], land = w.tiles.filter(t => t.elevation >= 0).length / w.tiles.length, e = computeEconomy(g);
      expect(w.settlements.length).toBe(3); expect(land).toBeGreaterThan(0.3); expect(land).toBeLessThan(0.65); expect(w.rivers.length).toBeGreaterThan(0);
      expect(e.net.energy).toBeGreaterThan(0); expect(e.net.food).toBeGreaterThan(0); expect(e.net.credits).toBeGreaterThan(0); expect(e.net.science).toBeGreaterThan(5); expect(e.net.minerals).toBeGreaterThan(3);
    }
  });
  it("can settle every kind of world", () => { for (const kind of ["terran", "barren", "desert", "ice", "ocean", "volcanic", "toxic", "ring"] as WorldKind[]) for (const size of [1, 2, 3, 4]) { const w = makeSurface(1, 1, 99 + size, kind, size); expect(w.tiles.some(t => TERRAIN[t.terrain].buildable)).toBe(true); const s = addSettlement(w, "Test", 0.6, false, 7); expect(s, `${kind} size ${size}`).not.toBeNull(); expect(w.tiles.filter(t => t.owner === 0).length).toBeGreaterThan(3); } });
  it("builds a connected galaxy with our solar system and rivals far from it", () => {
    for (const size of ["tiny", "small"]) { const g = newGame(3, { galaxy: size }), seen = new Set([0]), q = [0];
      while (q.length) { const u = q.pop()!; for (const v of g.systems[u].lanes) if (!seen.has(v)) { seen.add(v); q.push(v); } }
      const homeGalaxy = g.systems.filter(x => (x.galaxy ?? 0) === 0);
      expect(seen.size).toBe(homeGalaxy.length); expect(g.systems[0].name).toBe("Sol"); expect(g.bodies.filter(b => b.system === 0).map(b => b.name)).toContain("Mars"); expect(g.civs.length).toBeGreaterThan(4);
      for (const c of g.civs.slice(1).filter(c => (g.systems[c.home].galaxy ?? 0) === 0)) expect(Math.hypot(g.systems[c.home].x - g.systems[0].x, g.systems[c.home].y - g.systems[0].y)).toBeGreaterThan(25); }
  });
});
describe("hex maths and calendar", () => {
  it("maps tile centres back to their tile", () => { for (let id = 0; id < 56 * 36; id += 7) { const [x, z] = tileCenter(id % 56, Math.floor(id / 56), 56, 36); expect(worldToTile(x, z, 56, 36)).toBe(id); expect(worldToTile(x + 0.4, z - 0.3, 56, 36)).toBe(id); } });
  it("neighbours are one step apart", () => { for (const id of [0, 57, 600, 2015]) for (const n of neighbors(id, 56, 36)) expect(hexDistance(id, n, 56)).toBe(1); });
  it("starts in 2026, never runs backwards and reaches about a million years", () => { expect(calendar(1, "standard").year).toBe(2026); let last = 0; for (let t = 1; t <= 456; t++) { const y = calendar(t, "standard").year; expect(y).toBeGreaterThanOrEqual(last); last = y; } expect(calendar(456, "standard").year).toBe(1002026); });
});
describe("research", () => {
  it("has a consistent technology web", () => { for (const t of TECH_LIST) for (const p of t.pre) { expect(TECHS[p], `${t.id} needs ${p}`).toBeDefined(); expect(TECHS[p].tier).toBeLessThanOrEqual(t.tier); } });
  it("unlocks every tier 2 technology once all of tier 1 is known", () => { const g = newGame(4); learn(g, ...TECH_LIST.filter(t => t.tier === 1).map(t => t.id)); for (const t of TECH_LIST.filter(x => x.tier === 2)) expect(techAvailable(g, t.id), t.id).toBe(true); });
  it("can reach every technology from the start", () => { const g = newGame(4); for (let guard = 0; guard < 200; guard++) { const open = TECH_LIST.filter(t => techAvailable(g, t.id)); if (!open.length) break; learn(g, open[0].id); } expect(g.research.known.length).toBe(TECH_LIST.length); });
});
describe("commands and turns", () => {
  it("replays a command log to the identical state", () => { const g = play(42, 60); expect(stateHash(replay(42, {}, g.log))).toBe(stateHash(g)); });
  it("rejects invalid commands without logging them", () => {
    const g = newGame(3), w = g.worlds[0];
    expect(applyCommand(g, { type: "setResearch", tech: "warpDrive" })).not.toBeNull();
    expect(applyCommand(g, { type: "queueDistrict", world: 0, settlement: 0, district: "aerospace", tile: bestDistrictTile(w, 0, "residential", []) })).not.toBeNull();
    expect(applyCommand(g, { type: "queueDistrict", world: 0, settlement: 0, district: "residential", tile: w.settlements[1].tile })).not.toBeNull();
    expect(applyCommand(g, { type: "queueShip", world: 0, settlement: 0, design: "probe" })).not.toBeNull();
    expect(applyCommand(g, { type: "setGovernment", gov: "hive" })).not.toBeNull(); expect(applyCommand(g, { type: "diplomacy", civ: 1, action: "trade" })).not.toBeNull();
    expect(g.log.length).toBe(0);
  });
  it("explains what to do when minerals run short", () => { const g = newGame(3); g.stock.minerals = 0; const e = applyCommand(g, { type: "queueDistrict", world: 0, settlement: 0, district: "residential", tile: bestDistrictTile(g.worlds[0], 0, "residential", []) }); expect(e).toMatch(/Industrial districts/); });
  it("grows city borders over time", () => { const g = newGame(5), before = g.worlds[0].tiles.filter(t => t.owner === 0).length; end(g, 40); expect(g.worlds[0].tiles.filter(t => t.owner === 0).length).toBeGreaterThan(before); });
  it("goes from rockets to a spaceport to a surveyed Moon to a lunar colony", () => {
    const g = newGame(5), w = g.worlds[0]; expect(applyCommand(g, { type: "setResearch", tech: "reusableRockets" })).toBeNull();
    for (let t = 0; t < 12 && !g.research.known.includes("reusableRockets"); t++) end(g);
    const tile = bestDistrictTile(w, 0, "aerospace", g.research.known); expect(tile).toBeGreaterThanOrEqual(0);
    expect(applyCommand(g, { type: "queueDistrict", world: 0, settlement: 0, district: "aerospace", tile })).toBeNull(); for (let t = 0; t < 30 && w.tiles[tile].district !== "aerospace"; t++) end(g);
    expect(w.tiles[tile].district).toBe("aerospace"); g.stock.minerals += 500; learn(g, "pressurizedHabitats");
    expect(applyCommand(g, { type: "queueShip", world: 0, settlement: 0, design: "probe" })).toBeNull(); expect(applyCommand(g, { type: "queueShip", world: 0, settlement: 0, design: "colony" })).toBeNull();
    const own = () => g.ships.filter(x => x.civ === 0); for (let t = 0; t < 40 && own().length < 2; t++) end(g); expect(own().length).toBe(2);
    const moon = g.bodies.find(b => b.name === "Moon")!, probe = g.ships.find(s => s.design === "probe")!, colony = g.ships.find(s => s.design === "colony")!;
    expect(canColonize(g, moon)).toMatch(/Survey/); expect(applyCommand(g, { type: "moveShips", ships: [probe.id, colony.id], sys: 0, body: moon.id })).toBeNull(); end(g, 3);
    expect(moon.surveyed).toBe(true); expect(applyCommand(g, { type: "shipAction", ship: colony.id, action: "colonize" })).toBeNull();
    expect(g.worlds.length).toBe(2); expect(g.worlds[1].settlements[0].name).toBe("Tranquility"); expect(computeEconomy(g).settlements.length).toBe(4); end(g, 5); expect(g.worlds[1].settlements[0].population).toBeGreaterThan(0.2);
  });
  it("rushes with credits and buys minerals", () => { const g = newGame(5), tile = bestDistrictTile(g.worlds[0], 1, "commercial", []); applyCommand(g, { type: "queueDistrict", world: 0, settlement: 1, district: "commercial", tile }); g.stock.credits = 5000; expect(applyCommand(g, { type: "rush", world: 0, settlement: 1 })).toBeNull(); expect(g.worlds[0].tiles[tile].district).toBe("commercial"); expect(g.worlds[0].settlements[1].queue.length).toBe(0); const m = g.stock.minerals; expect(applyCommand(g, { type: "market", minerals: 100 })).toBeNull(); expect(g.stock.minerals).toBe(m + 100); });
  it("buys an adjacent tile with credits and refuses distant ones", () => { const g = newGame(5), w = g.worlds[0], edge = w.tiles.find(t => t.owner === null && t.terrain !== "deepOcean" && neighbors(t.id, w.cols, w.rows).some(v => w.tiles[v].owner === 0))!, far = w.tiles.find(t => t.owner === null && !neighbors(t.id, w.cols, w.rows).some(v => w.tiles[v].owner !== null))!;
    g.stock.credits = 1000; expect(applyCommand(g, { type: "buyTile", world: 0, settlement: 0, tile: far.id })).not.toBeNull(); expect(applyCommand(g, { type: "buyTile", world: 0, settlement: 0, tile: edge.id })).toBeNull(); expect(edge.owner).toBe(0); expect(g.stock.credits).toBeLessThan(1000); });
  it("founds a new city on the same world with settlers, on Earth and on a colony", () => {
    const g = newGame(5); g.stock.minerals = 500; expect(applyCommand(g, { type: "queueSettler", world: 0, settlement: 0 })).toBeNull(); for (let t = 0; t < 30 && g.worlds[0].settlements.length < 4; t++) end(g);
    expect(g.worlds[0].settlements.length).toBe(4); expect(g.worlds[0].tiles.filter(t => t.owner === 3).length).toBeGreaterThan(3);
    const mars = g.bodies.find(b => b.name === "Mars")!; mars.surveyed = true; learn(g, "enclosedAgriculture"); g.designs.push({ id: "colony", name: "Colony ship", hull: "colony", weapon: null, defense: null, engine: 1 }); const ship = spawnShip(g, 0, "colony", 0, mars.id);
    expect(applyCommand(g, { type: "shipAction", ship: ship.id, action: "colonize" })).toBeNull(); const w = g.worlds[mars.world!]; expect(applyCommand(g, { type: "queueSettler", world: w.id, settlement: 0 })).toMatch(/million people/);
    w.settlements[0].population = 3; g.stock.minerals = 500; expect(applyCommand(g, { type: "queueSettler", world: w.id, settlement: 0 })).toBeNull(); g.stock.credits = 9000; applyCommand(g, { type: "rush", world: w.id, settlement: 0 }); end(g); expect(w.settlements.length).toBe(2);
  });
  it("reveals wormholes in systems explored before the technology", () => { const g = newGame(3), s = g.systems.find(x => x.wormhole !== null)!; s.explored = true; end(g); expect(s.wormholeKnown).toBe(false); learn(g, "wormholeDetection"); end(g); expect(s.wormholeKnown).toBe(true); });
  it("lets each first drive reach another star in every galaxy", () => { for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) for (const drive of ["generationShips", "hyperspace", "warpDrive"]) { const g = newGame(seed); learn(g, drive); end(g); expect(g.systems.some(s => s.id !== 0 && s.seen && findRoute(g, 0, 0, s.id)), `seed ${seed} ${drive}`).toBe(true); } });
  it("keeps every number finite over a long governed game", () => { const g = play(11, 150); for (const w of g.worlds) for (const s of w.settlements) expect(Number.isFinite(s.population)).toBe(true); expect(Number.isFinite(g.stock.credits)).toBe(true); expect(kardashev(g, computeEconomy(g))).toBeGreaterThan(0.72); expect(g.stats.firstColony).toBeDefined(); });
});
describe("space, combat and saves", () => {
  it("always shows some stars near home, and they can be reached once you have a drive", () => { for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) { const g = newGame(seed), near = g.systems.filter(s => s.seen && s.id !== 0); expect(near.length, `seed ${seed}`).toBeGreaterThanOrEqual(4); learn(g, "generationShips"); expect(near.some(s => findRoute(g, 0, 0, s.id)), `seed ${seed} sub-light`).toBe(true); } });
  it("needs a drive to leave the solar system, then finds routes", () => { const g = newGame(6), far = g.systems[0].lanes[0]; expect(findRoute(g, 0, 0, far)).toBeNull(); learn(g, "hyperspace"); expect(findRoute(g, 0, 0, far)!.length).toBe(1); const any = g.systems.filter(x => (x.galaxy ?? 0) === 0).pop()!.id; expect(findRoute(g, 0, 0, any)).not.toBeNull(); });
  it("resolves the same battle the same way", () => {
    const run = () => { const g = newGame(9); learn(g, "orbitalDefense", "railguns", "advancedAlloys"); g.designs.push({ id: "f", name: "F", hull: "frigate", weapon: "kinetic", defense: "armor", engine: 1 }); const foe = g.civs[1]; foe.contact = true; foe.status = "war"; const sys = g.systems[0].lanes[0];
      for (let i = 0; i < 4; i++) spawnShip(g, 0, "f", sys, null); for (let i = 0; i < 4; i++) spawnShip(g, foe.id, "ai:frigate", sys, null); const r = battle(g, sys, 0, foe.id)!; return [r.aLost, r.bLost, r.rounds.length, g.ships.length]; };
    const a = run(); expect(a).toEqual(run()); expect(a[2]).toBeGreaterThan(0);
  });
  it("builds the two jump-ahead scenarios", () => {
    const a = makeScenario("explore"); expect(a.systems.filter(s => s.explored).length).toBeGreaterThan(2); expect(a.worlds.filter(w => w.owner === 0).length).toBeGreaterThan(1); expect(a.ships.some(s => s.civ === 0)).toBe(true);
    const b = makeScenario("war"), foe = b.civs.find(c => c.status === "war")!; expect(foe).toBeDefined(); expect(b.ships.filter(s => s.civ === foe.id && s.route.length).length).toBeGreaterThanOrEqual(5); expect(b.ships.filter(s => s.civ === 0).length).toBeGreaterThan(5);
    for (let t = 0; t < 25 && !b.battles.length; t++) { if (b.event) applyCommand(b, { type: "resolveEvent", choice: EVENTS.find(e => e.id === b.event!.id)!.choices.findIndex(c => !c.can || c.can(b)) }); applyCommand(b, { type: "endTurn" }); }
    expect(b.defeated).toBe(false);
  });
  it("buys peace, and lets a trusting ally join the empire", () => {
    const g = newGame(9), c = g.civs.find(x => !x.human && !x.dormant)!, id = c.id, n = g.systems.filter(s => s.owner === c.id).length; c.contact = true; c.status = "war"; c.warSince = 1; g.stock.credits = 50; expect(applyCommand(g, { type: "diplomacy", civ: id, action: "reparations" })).toMatch(/costs/);
    g.stock.credits = 5000; expect(applyCommand(g, { type: "diplomacy", civ: id, action: "reparations" })).toBeNull(); expect(c.status).toBe("peace"); expect(g.stock.credits).toBeLessThan(5000);
    expect(applyCommand(g, { type: "diplomacy", civ: id, action: "integrate" })).toMatch(/ally or a vassal/); c.status = "alliance"; c.trust = 20; applyCommand(g, { type: "diplomacy", civ: id, action: "integrate" }); expect(c.alive).toBe(true);
    c.trust = 95; spawnShip(g, id, "ai:frigate", c.home, null); applyCommand(g, { type: "diplomacy", civ: id, action: "integrate" }); expect(c.alive).toBe(false); expect(g.systems.filter(s => s.owner === 0).length).toBe(1 + n); expect(g.ships.every(s => s.civ !== id)).toBe(true); applyCommand(g, { type: "endTurn" }); expect(Number.isFinite(g.stock.credits)).toBe(true);
  });
  it("round-trips a save and refuses old ones", () => { const g = play(9, 30), back = fromSave(JSON.parse(JSON.stringify(toSave(g, "2026-01-01")))); expect(back && stateHash(back)).toBe(stateHash(g)); expect(fromSave({ nope: 1 })).toBeNull(); expect(fromSave({ format: "galactic-dominion", version: 1, state: { tiles: [] } })).toBeNull(); });
  it("blocks the turn until an event is answered", () => { const g = newGame(2); for (let t = 0; t < 12 && !g.event; t++) applyCommand(g, { type: "endTurn" }); expect(g.event).not.toBeNull(); expect(applyCommand(g, { type: "endTurn" })).toMatch(/decision/i); expect(applyCommand(g, { type: "resolveEvent", choice: 2 })).toBeNull(); expect(applyCommand(g, { type: "endTurn" })).toBeNull(); });
  it("sends colony ships to settle on arrival, and automates them without doubling up", () => {
    const g = newGame(3); learn(g, "enclosedAgriculture"); learn(g, "pressurizedHabitats"); g.designs.push({ id: "colony", name: "Colony ship", hull: "colony", weapon: null, defense: null, engine: 1 });
    const earth = g.bodies.find(b => b.name === "Earth")!, moon = g.bodies.find(b => b.name === "Moon")!, mars = g.bodies.find(b => b.name === "Mars")!; moon.surveyed = true; mars.surveyed = true;
    const a = spawnShip(g, 0, "colony", 0, earth.id), b = spawnShip(g, 0, "colony", 0, earth.id), c = spawnShip(g, 0, "colony", 0, earth.id);
    expect(applyCommand(g, { type: "sendColonists", ships: [a.id], body: g.bodies.find(x => x.name === "Jupiter")!.id })).not.toBeNull();
    expect(applyCommand(g, { type: "sendColonists", ships: [a.id], body: mars.id })).toBeNull(); expect(applyCommand(g, { type: "autoColony", ships: [b.id, c.id], on: true })).toBeNull();
    for (let t = 0; t < 6; t++) { if (g.event) applyCommand(g, { type: "resolveEvent", choice: 0 }); applyCommand(g, { type: "endTurn" }); }
    expect(g.worlds[mars.world!]?.settlements.length).toBeGreaterThanOrEqual(1); expect(moon.world).not.toBeNull(); expect(g.ships.filter(s => s.civ === 0 && s.design === "colony").length).toBe(0);
    const settled = g.worlds.filter(w => w.id > 0 && w.owner === 0).reduce((n, w) => n + w.settlements.length, 0); expect(settled).toBe(3);
  });
  it("keeps the state consistent through a long automated campaign", () => {
    for (const seed of [21, 22]) { const g = play(seed, 320);
      for (const v of Object.values(g.stock)) expect(Number.isFinite(v)).toBe(true);
      for (const b of g.bodies) if (b.owner === 0) expect(g.systems[b.system].owner, `${b.name} is yours but its system is not (seed ${seed})`).toBe(0);
      for (const w of g.worlds) { if (w.owner === 0) expect(g.bodies[w.body].owner).toBe(0); for (const st of w.settlements) { expect(Number.isFinite(st.population)).toBe(true); expect(st.population).toBeGreaterThan(0); } }
      for (const sh of g.ships) { expect(g.systems[sh.sys]).toBeDefined(); expect(sh.hp).toBeGreaterThan(0); if (sh.body !== null) expect(g.bodies[sh.body].system).toBe(sh.sys); }
      for (const c of g.civs) { expect(Number.isFinite(c.economy)).toBe(true); expect(Number.isFinite(c.trust)).toBe(true); } }
  }, 120000);
});

describe("housing, governors and rule fixes", () => {
  it("houses people in the centre and the organic neighbourhood, and caps residential districts", () => {
    const g = newGame(2026), w = g.worlds[0], s = w.settlements[0];
    const before = ecoOf(computeEconomy(g), 0, 0).housing;
    expect(before).toBeGreaterThan(s.baseHousing + 6);
    const urban = w.tiles.filter(t => t.owner === 0 && t.urban && !t.district && t.id !== s.tile).length;
    expect(urban).toBeGreaterThan(0);
    for (const t of w.tiles) if (t.owner === 0 && t.urban && t.id !== s.tile) t.urban = false;
    expect(ecoOf(computeEconomy(g), 0, 0).housing).toBeLessThan(before);
    let placed = w.tiles.filter(t => t.owner === 0 && t.district === "residential").length;
    g.stock.minerals = 5000;
    while (placed < 8) {
      const tile = bestDistrictTile(w, 0, "residential", g.research.known);
      const err = applyCommand(g, { type: "queueDistrict", world: 0, settlement: 0, district: "residential", tile });
      if (err) break;
      s.queue[0].progress = s.queue[0].cost; completeQueueItem(g, w, s); placed++;
    }
    expect(w.tiles.filter(t => t.owner === 0 && t.district === "residential").length).toBeLessThanOrEqual(6);
    expect(bestDistrictTile(w, 0, "residential", g.research.known)).toBe(-1);
  });
  it("densifies in place before it will stamp another residential district", () => {
    const g = newGame(4); learn(g, ...TECH_LIST.filter(t => t.tier >= 3).slice(0, 3).map(t => t.id));
    expect(densityLevel(g.research.known)).toBeGreaterThan(1);
    const w = g.worlds[0], s = w.settlements[0]; s.population = 4000; s.density = 1; g.stock.minerals = 500;
    const pick = governorPick(g, w, s, computeEconomy(g), g.stock.minerals);
    expect(pick?.kind).toBe("upgrade");
    expect(applyCommand(g, { type: "upgradeDensity", world: 0, settlement: 0 })).toBeNull();
    const low = ecoOf(computeEconomy(g), 0, 0).housing;
    s.queue[0].progress = s.queue[0].cost; completeQueueItem(g, w, s);
    expect(s.density).toBe(2);
    expect(builtDensity(s.density, g.research.known)).toBe(2);
    expect(ecoOf(computeEconomy(g), 0, 0).housing).toBeGreaterThan(low);
    expect(packedDensity(2, 100)).toBeGreaterThan(packedDensity(1, 100));
  });
  it("stops the governor once a city has enough research campuses", () => {
    const g = newGame(3), w = g.worlds[0], s = w.settlements[0]; g.stock.minerals = 20000;
    let guard = 0;
    while (guard++ < 12) {
      const tile = bestDistrictTile(w, 0, "scientific", []); if (tile < 0) break;
      w.tiles[tile].district = "scientific"; w.tiles[tile].urban = false;
      if (w.tiles.filter(t => t.owner === 0 && t.district === "scientific").length >= 4) break;
    }
    expect(w.tiles.filter(t => t.owner === 0 && t.district === "scientific").length).toBe(4);
    const pick = governorPick(g, w, s, computeEconomy(g), g.stock.minerals);
    expect(pick?.kind === "district" && pick.district === "scientific").toBe(false);
  });
  it("keeps the top-bar population equal to the people in your settlements", () => {
    const g = newGame(2026);
    const sum = () => g.worlds.filter(w => w.owner === 0).reduce((a, w) => a + w.settlements.reduce((b, s) => b + s.population, 0), 0) / 1000;
    expect(g.globalPopulation).toBeCloseTo(sum(), 6);
    end(g, 5);
    expect(g.globalPopulation).toBeCloseTo(sum(), 6);
    expect(g.globalPopulation).toBeLessThan(2);
  });
  it("gives annexed and integrated worlds to the player", () => {
    const g = newGame(8), c = g.civs.find(x => !x.human && !x.dormant && x.alive)!;
    const body = g.bodies[g.systems[c.home].bodies[0]];
    const w = makeSurface(g.worlds.length, body.id, 11, "terran", 2); w.owner = c.id; body.world = w.id; body.owner = c.id; g.worlds.push(w);
    takeCivWorlds(g, c.id, 0);
    expect(w.owner).toBe(0); expect(body.owner).toBe(0); expect(g.systems[c.home].owner).toBe(0);
    const g2 = newGame(8), c2 = g2.civs.find(x => !x.human && !x.dormant && x.alive)!;
    const b2 = g2.bodies[g2.systems[c2.home].bodies[0]];
    const w2 = makeSurface(g2.worlds.length, b2.id, 12, "terran", 2); w2.owner = c2.id; b2.world = w2.id; b2.owner = c2.id; g2.worlds.push(w2);
    c2.contact = true; c2.status = "alliance"; c2.trust = 95;
    expect(applyCommand(g2, { type: "diplomacy", civ: c2.id, action: "integrate" })).toBeNull();
    expect(w2.owner).toBe(0); expect(b2.owner).toBe(0);
  });
  it("lets defense bases win a battle, including a rival's", () => {
    const g = newGame(6), foe = g.civs.find(c => !c.human && !c.dormant && c.alive)!;
    foe.contact = true; foe.status = "war";
    spawnShip(g, foe.id, "ai:corvette", 0, null);
    const home = battle(g, 0, 0, foe.id)!;
    expect(home.winner).toBe(0);
    const away = newGame(6), foe2 = away.civs.find(c => !c.human && !c.dormant && c.alive)!;
    foe2.contact = true; foe2.status = "war";
    spawnShip(away, 0, "ai:corvette", foe2.home, null);
    const fought = battle(away, foe2.home, 0, foe2.id)!;
    expect(fought).not.toBeNull();
    expect(fought.winner).toBe(foe2.id);
  });
  it("holds a Council election every 25 turns", () => {
    const g = newGame(3), voter = g.civs.find(c => !c.human && !c.dormant && c.alive)!;
    voter.contact = true; g.council.formed = true; g.council.nextVote = g.turn;
    councilTurn(g);
    expect(COUNCIL_INTERVAL).toBe(25);
    expect(g.council.nextVote).toBe(g.turn + 25);
  });
  it("withholds a diplomatic victory until turn 300 even when the vote is won", () => {
    const g = newGame(3), voter = g.civs.find(c => !c.human && !c.dormant && c.alive)!;
    voter.contact = true; voter.status = "alliance"; voter.trust = 90;
    g.council.formed = true; g.turn = 80; g.council.nextVote = 80;
    councilTurn(g);
    expect(g.council.leader).not.toBe(0);
    expect(g.notes[0].text).toMatch(/will not elect you before turn 300/);
    expect(g.notes[0].text).not.toMatch(/two-thirds is needed/);
    checkVictories(g, computeEconomy(g));
    expect(g.victories).not.toContain("diplomatic");
    g.turn = DIPLOMATIC_MIN_TURN; g.council.nextVote = g.turn;
    councilTurn(g);
    expect(g.council.leader).toBe(0);
    checkVictories(g, computeEconomy(g));
    expect(g.victories).toContain("diplomatic");
    expect(VICTORIES.diplomatic.how).toMatch(/two-thirds/);
    expect(VICTORIES.diplomatic.how).toMatch(/300/);
    const shy = newGame(4), other = shy.civs.find(c => !c.human && !c.dormant && c.alive)!;
    other.contact = true; other.trust = 0; other.status = "peace";
    shy.council.formed = true; shy.turn = 220; shy.council.nextVote = 220;
    councilTurn(shy);
    expect(shy.council.leader).not.toBe(0);
    expect(shy.notes[0].text).toMatch(/two-thirds is needed/);
    checkVictories(shy, computeEconomy(shy));
    expect(shy.victories).not.toContain("diplomatic");
  });
  it("refunds only the minerals a ship actually cost, including a space-elevator discount", () => {
    const g = newGame(5); learn(g, "reusableRockets");
    g.designs.push({ id: "probe", name: "Probe", hull: "probe", weapon: null, defense: null, engine: 1 });
    const port = g.worlds[0].tiles.find(t => t.owner === 0)!; port.district = "aerospace";
    const full = shipCost(g, "probe", empireMods(g)).minerals;
    g.stock.minerals = 500;
    let before = g.stock.minerals;
    expect(applyCommand(g, { type: "queueShip", world: 0, settlement: 0, design: "probe" })).toBeNull();
    let item = g.worlds[0].settlements[0].queue.at(-1)!;
    expect(item.minerals).toBe(full);
    expect(applyCommand(g, { type: "cancelQueue", world: 0, settlement: 0, index: g.worlds[0].settlements[0].queue.length - 1 })).toBeNull();
    expect(g.stock.minerals).toBe(before);
    g.systems[0].megas.push({ id: "spaceElevator", body: g.worlds[0].body, stage: 1, progress: 0, done: false });
    const discounted = Math.round(full * 0.75);
    expect(discounted).toBeLessThan(full);
    before = g.stock.minerals;
    expect(applyCommand(g, { type: "queueShip", world: 0, settlement: 0, design: "probe" })).toBeNull();
    item = g.worlds[0].settlements[0].queue.at(-1)!;
    expect(item.minerals).toBe(discounted);
    expect(before - g.stock.minerals).toBe(discounted);
    expect(applyCommand(g, { type: "cancelQueue", world: 0, settlement: 0, index: g.worlds[0].settlements[0].queue.length - 1 })).toBeNull();
    expect(g.stock.minerals).toBe(before);
    g.worlds[0].settlements[0].queue.push({ kind: "ship", design: "probe", label: "Probe", progress: 0, cost: 30 });
    expect(applyCommand(g, { type: "cancelQueue", world: 0, settlement: 0, index: 0 })).toBeNull();
    expect(g.stock.minerals).toBe(before + discounted);
  });
  it("returns bodies and worlds with the home system when a fallen empire is released or puppeted", () => {
    const run = (label: string) => {
      const g = newGame(8), c = g.civs.find(x => !x.human && !x.dormant && x.alive)!;
      const sys = g.systems[c.home], body = g.bodies[sys.bodies[0]];
      const w = makeSurface(g.worlds.length, body.id, 21, "terran", 2);
      w.owner = 0; body.world = w.id; body.owner = 0; sys.owner = 0; g.worlds.push(w);
      const empty = sys.bodies.map(id => g.bodies[id]).find(b => b.id !== body.id && b.id !== 0);
      if (empty) empty.owner = 0;
      const earthBody = g.bodies[0].owner, earthWorld = g.worlds[0].owner;
      c.alive = false; g.event = { id: "conquest", data: c.id };
      const choice = EVENTS.find(e => e.id === "conquest")!.choices.findIndex(ch => ch.label === label);
      expect(applyCommand(g, { type: "resolveEvent", choice }), label).toBeNull();
      expect(sys.owner, label).toBe(c.id);
      expect(body.owner, label).toBe(c.id);
      expect(w.owner, label).toBe(c.id);
      if (empty) expect(empty.owner, label).toBe(c.id);
      expect(c.alive, label).toBe(true);
      expect(g.worlds[0].owner).toBe(earthWorld);
      expect(g.bodies[0].owner).toBe(earthBody);
      return c;
    };
    expect(run("Install a puppet government").status).toBe("vassal");
    const released = run("Release them");
    expect(released.status).toBe("peace");
    expect(released.trust).toBeGreaterThanOrEqual(40);
  });
  it("maps odd minimap rows with the half-hex shift", () => {
    const S = 4, cols = 56, rows = 36, col = 3, row = 1;
    const [x, y] = minimapTileOrigin(col, row, S);
    expect(x).toBe(col * S + S / 2);
    expect(minimapPick(x + S * 0.75, y + 0.4, S, cols, rows)).toBe(row * cols + col);
    // The right half of an odd row sits in the next column if the half-hex shift is ignored.
    expect(Math.floor((x + S * 0.75) / S)).not.toBe(col);
    const [ex, ey] = minimapTileOrigin(4, 0, S);
    expect(ex).toBe(4 * S);
    expect(minimapPick(ex + 0.2, ey + 0.2, S, cols, rows)).toBe(4);
  });
});

describe("exploration-gated zoom", () => {
  it("uses a logarithmic altitude and clamps the view to what has been discovered", () => {
    expect(altitudeDistance(0)).toBeLessThan(altitudeDistance(1));
    expect(altitudeDistance(1)).toBeLessThan(altitudeDistance(2));
    expect(altitudeDistance(4)).toBeGreaterThan(altitudeDistance(3));
    expect(distanceToAltitude(altitudeDistance(1.5))).toBeCloseTo(1.5, 5);
    expect(zoomCeiling(28)).toBeGreaterThanOrEqual(2);
    expect(zoomCeiling(28)).toBeLessThan(zoomCeiling(100));
    expect(zoomCeiling(1e9)).toBe(4);
    const low = lodBlend(0), high = lodBlend(4), mid = lodBlend(1);
    expect(low.surface).toBeGreaterThan(0.9); expect(high.galaxy).toBeGreaterThan(0.9); expect(high.surface).toBe(0);
    // the flat map and the 3D planet never overlap: one switch height, no crossfade
    expect(mid.surface).toBe(0); expect(mid.orbit).toBeGreaterThan(0); expect(lodBlend(0.9).surface).toBe(1); expect(lodBlend(0.9).orbit).toBe(0);
    const g = newGame(2);
    const hidden = g.systems.filter(s => !s.seen);
    expect(hidden.length).toBeGreaterThan(0);
    expect(discoveredSystems(g.systems).every(s => s.seen)).toBe(true);
    expect(discoveredSystems(g.systems).some(s => s.id === hidden[0].id)).toBe(false);
    const far = g.systems.filter(s => !s.seen).sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y))[0];
    const before = explorationReach(g);
    spawnShip(g, 0, "probe", far.id, null); updateSensors(g);
    expect(far.seen).toBe(true);
    expect(explorationReach(g)).toBeGreaterThan(before);
    expect(zoomCeiling(explorationReach(g))).toBeGreaterThanOrEqual(zoomCeiling(sensorRange(g)));
    expect(moonRadius(1, 1, 5)).not.toBeCloseTo(2.1, 1);
    expect(moonRadius(1, 1, 5)).not.toBeCloseTo(moonRadius(2, 3, 9), 2);
    expect(inSystemProgress(2, 2)).toBe(0);
    expect(inSystemProgress(1, 2)).toBeCloseTo(0.5, 5);
    expect(pinchAltitudeDelta(100, 100)).toBe(0);
    expect(pinchAltitudeDelta(100, 160)).toBeLessThan(0);
    expect(pinchAltitudeDelta(160, 100)).toBeGreaterThan(0);
    expect(Math.abs(pinchAltitudeDelta(10, 800))).toBeLessThanOrEqual(0.2);
    expect(pinchAltitudeDelta(0, 40)).toBe(0);
  });
});
