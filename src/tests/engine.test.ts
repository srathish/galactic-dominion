import { describe, expect, it } from "vitest";
import { newGame, replay, stateHash } from "../engine/simulation";
import { applyCommand } from "../engine/commands/commands";
import { governorCommands } from "../engine/ai/governor";
import { calendar } from "../engine/calendar/calendar";
import { computeEconomy, kardashev } from "../engine/economy/economy";
import { tileCenter, worldToTile, neighbors, hexDistance } from "../engine/hex";
import { fromSave, toSave } from "../engine/persistence/save";
import { addSettlement, bestDistrictTile, makeSurface } from "../engine/generation/world";
import { techAvailable } from "../engine/turns/turn";
import { canColonize, findRoute, spawnShip } from "../engine/space/space";
import { battle } from "../engine/combat/combat";
import { EVENTS } from "../engine/events/events";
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
      expect(seen.size).toBe(g.systems.length); expect(g.systems[0].name).toBe("Sol"); expect(g.bodies.filter(b => b.system === 0).map(b => b.name)).toContain("Mars"); expect(g.civs.length).toBeGreaterThan(4);
      for (const c of g.civs.slice(1)) expect(Math.hypot(g.systems[c.home].x - g.systems[0].x, g.systems[c.home].y - g.systems[0].y)).toBeGreaterThan(25); }
  });
});
describe("hex maths and calendar", () => {
  it("maps tile centres back to their tile", () => { for (let id = 0; id < 56 * 36; id += 7) { const [x, z] = tileCenter(id % 56, Math.floor(id / 56), 56, 36); expect(worldToTile(x, z, 56, 36)).toBe(id); expect(worldToTile(x + 0.4, z - 0.3, 56, 36)).toBe(id); } });
  it("neighbours are one step apart", () => { for (const id of [0, 57, 600, 2015]) for (const n of neighbors(id, 56, 36)) expect(hexDistance(id, n, 56)).toBe(1); });
  it("starts in 2026, never runs backwards and reaches about a million years", () => { expect(calendar(1, "standard").year).toBe(2026); let last = 0; for (let t = 1; t <= 451; t++) { const y = calendar(t, "standard").year; expect(y).toBeGreaterThanOrEqual(last); last = y; } expect(calendar(451, "standard").year).toBe(1002026); });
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
  it("rushes with credits and buys minerals", () => { const g = newGame(5), tile = bestDistrictTile(g.worlds[0], 1, "commercial", []); applyCommand(g, { type: "queueDistrict", world: 0, settlement: 1, district: "commercial", tile }); g.stock.credits = 5000; expect(applyCommand(g, { type: "rush", world: 0, settlement: 1 })).toBeNull(); end(g); expect(g.worlds[0].tiles[tile].district).toBe("commercial"); const m = g.stock.minerals; expect(applyCommand(g, { type: "market", minerals: 100 })).toBeNull(); expect(g.stock.minerals).toBe(m + 100); });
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
  it("needs a drive to leave the solar system, then finds routes", () => { const g = newGame(6), far = g.systems[0].lanes[0]; expect(findRoute(g, 0, 0, far)).toBeNull(); learn(g, "hyperspace"); expect(findRoute(g, 0, 0, far)!.length).toBe(1); const any = g.systems[g.systems.length - 1].id; expect(findRoute(g, 0, 0, any)).not.toBeNull(); });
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
