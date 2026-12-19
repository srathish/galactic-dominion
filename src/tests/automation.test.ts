import { describe, expect, it } from "vitest";
import { ERAS } from "../data/calendar";
import { TECHS } from "../data/technologies";
import { BODY } from "../data/space";
import { calendar, gameCalendar } from "../engine/calendar/calendar";
import { applyCommand } from "../engine/commands/commands";
import { EVENTS } from "../engine/events/events";
import { newGame } from "../engine/simulation";
import { automateShips, megaPrice, shipStats, spawnShip } from "../engine/space/space";
import { battle, repairShips, resolveCombat } from "../engine/combat/combat";
import { civCanSettle, settleChance } from "../engine/diplomacy/diplomacy";
import type { GameState, Ship } from "../engine/types";
import { galaxyOf } from "../engine/types";
import { interpret } from "../engine/chat/chat";
import { fromSave, toSave } from "../engine/persistence/save";
import { findRoute, updateSensors } from "../engine/space/space";

const learn = (g: GameState, ...ids: string[]) => { for (const id of ids) if (!g.research.known.includes(id)) g.research.known.push(id); };
const end = (g: GameState, n = 1) => { for (let i = 0; i < n; i++) { if (g.event) applyCommand(g, { type: "resolveEvent", choice: EVENTS.find(e => e.id === g.event!.id)!.choices.findIndex(c => !c.can || c.can(g)) }); applyCommand(g, { type: "endTurn" }); } };
const hull = (g: GameState, id: string, weapon: string | null = null) => { g.designs.push({ id, name: id, hull: id, weapon, defense: weapon ? "armor" : null, engine: 1 }); };
const auto = (g: GameState, ships: Ship[], on = true) => expect(applyCommand(g, { type: "autoShip", ships: ships.map(s => s.id), on })).toBeNull();

describe("all-ship automation", () => {
  it("toggles every player ship with autoShip and still accepts autoColony", () => {
    const g = newGame(3);
    hull(g, "probe"); hull(g, "colony"); hull(g, "builder"); hull(g, "frigate", "kinetic");
    const earth = g.bodies.find(b => b.name === "Earth")!;
    const probe = spawnShip(g, 0, "probe", 0, earth.id), colony = spawnShip(g, 0, "colony", 0, earth.id), builder = spawnShip(g, 0, "builder", 0, earth.id), war = spawnShip(g, 0, "frigate", 0, earth.id);
    auto(g, [probe, colony, builder, war]);
    expect([probe, colony, builder, war].every(s => s.auto)).toBe(true);
    auto(g, [probe, colony, builder, war], false);
    expect([probe, colony, builder, war].every(s => s.auto)).toBe(false);
    expect(applyCommand(g, { type: "autoShip", ships: [], on: true })).toMatch(/No ship/);
    expect(applyCommand(g, { type: "autoColony", ships: [probe.id], on: true })).toMatch(/colony/);
    expect(probe.auto).toBe(false);
    expect(applyCommand(g, { type: "autoColony", ships: [colony.id, probe.id], on: true })).toBeNull();
    expect(colony.auto).toBe(true); expect(probe.auto).toBe(false);
  });

  it("sends probes to different unsurveyed worlds, then to different unvisited stars", () => {
    const g = newGame(4);
    hull(g, "probe");
    const earth = g.bodies.find(b => b.name === "Earth")!, moon = g.bodies.find(b => b.name === "Moon")!, venus = g.bodies.find(b => b.name === "Venus")!;
    const a = spawnShip(g, 0, "probe", 0, earth.id), b = spawnShip(g, 0, "probe", 0, earth.id);
    auto(g, [a, b]);
    end(g);
    expect(a.destBody).toBe(moon.id); expect(b.destBody).toBe(venus.id);
    expect(a.auto && b.auto).toBe(true);
    end(g);
    expect(moon.surveyed).toBe(true); expect(venus.surveyed).toBe(true);
    expect(a.destBody === null || b.destBody === null || a.destBody !== b.destBody).toBe(true);

    for (const body of g.bodies) if (body.system === 0) body.surveyed = true;
    a.destBody = null; b.destBody = null; a.route = []; b.route = []; a.transit = false; b.transit = false; a.body = earth.id; b.body = earth.id; a.sys = 0; b.sys = 0; a.auto = true; b.auto = true;
    learn(g, "hyperspace");
    automateShips(g);
    const destOf = (s: Ship) => s.destBody !== null ? g.bodies[s.destBody].system : s.route.at(-1)?.sys ?? s.sys;
    expect(destOf(a)).not.toBe(0); expect(destOf(b)).not.toBe(0); expect(destOf(a)).not.toBe(destOf(b));
    expect(g.systems[destOf(a)].explored).toBe(false); expect(g.systems[destOf(b)].explored).toBe(false);
    end(g);
    expect(a.auto && b.auto).toBe(true);
    expect(a.sys !== 0 || a.route.length > 0).toBe(true);
    expect(b.sys !== 0 || b.route.length > 0).toBe(true);
  });

  it("sends constructors to different empty worlds and never builds a gate or megastructure", () => {
    const g = newGame(5);
    hull(g, "builder"); learn(g, "artificialWormholes");
    const earth = g.bodies.find(b => b.name === "Earth")!, moon = g.bodies.find(b => b.name === "Moon")!, mars = g.bodies.find(b => b.name === "Mars")!;
    moon.surveyed = true; mars.surveyed = true;
    const a = spawnShip(g, 0, "builder", 0, earth.id), b = spawnShip(g, 0, "builder", 0, earth.id);
    g.stock.credits = 5000; g.stock.minerals = 5000;
    auto(g, [a, b]);
    end(g);
    expect(a.destBody).toBe(moon.id); expect(b.destBody).toBe(mars.id);
    end(g);
    expect(moon.outpost).toBe(true); expect(mars.outpost).toBe(true); expect(moon.world).toBeNull();
    expect(g.systems[0].gate).toBe(false); expect(g.systems[0].megas).toEqual([]);
    expect(a.auto && b.auto).toBe(true);
  });

  it("waits on an empty surveyed world until credits reach 120, then builds the outpost", () => {
    const g = newGame(5);
    hull(g, "builder");
    const belt = g.bodies.find(b => b.name === "Asteroid belt")!; belt.surveyed = true;
    const ship = spawnShip(g, 0, "builder", 0, belt.id); ship.auto = true;
    g.stock.credits = 119;
    automateShips(g);
    expect(belt.outpost).toBe(false); expect(ship.body).toBe(belt.id); expect(ship.destBody).toBeNull(); expect(ship.auto).toBe(true);
    g.stock.credits = 120;
    automateShips(g);
    expect(belt.outpost).toBe(true); expect(belt.owner).toBe(0); expect(g.stock.credits).toBe(0); expect(ship.auto).toBe(true);
    expect(g.systems[0].gate).toBe(false); expect(g.systems[0].megas).toEqual([]);
  });

  it("builds an outpost on an unclaimed world and ignores worlds another civilization owns", () => {
    const g = newGame(6);
    hull(g, "builder"); learn(g, "hyperspace");
    const sys = g.systems[g.systems[0].lanes[0]]; sys.owner = null; sys.seen = true; sys.explored = true;
    const body = g.bodies[sys.bodies[0]]; body.surveyed = true; body.world = null; body.outpost = false; body.owner = null;
    const ship = spawnShip(g, 0, "builder", sys.id, body.id); ship.auto = true; g.stock.credits = 120;
    automateShips(g);
    expect(body.outpost).toBe(true); expect(body.owner).toBe(0); expect(sys.owner).toBe(0); expect(ship.auto).toBe(true);
    expect(g.systems[0].gate).toBe(false);

    const foreign = g.systems[g.systems[0].lanes[1]]; foreign.owner = 1; foreign.seen = true; foreign.explored = true;
    const held = g.bodies[foreign.bodies[0]]; held.surveyed = true; held.world = null; held.outpost = false; held.owner = null;
    const other = spawnShip(g, 0, "builder", 0, g.bodies.find(b => b.name === "Earth")!.id); other.auto = true; g.stock.credits = 500;
    automateShips(g);
    expect(other.destBody).not.toBe(held.id);
    expect(other.route.every(h => h.sys !== foreign.id)).toBe(true);
  });

  it("sends warships to hostile ships in owned systems, otherwise garrisons an empty one", () => {
    const g = newGame(7);
    hull(g, "frigate", "kinetic"); learn(g, "hyperspace");
    const earth = g.bodies.find(b => b.name === "Earth")!;
    const dest = g.systems[g.systems[0].lanes[0]]; dest.owner = 0; dest.seen = true; dest.explored = true;
    const foe = g.civs.find(c => !c.human && c.alive && !c.dormant)!; foe.contact = true; foe.status = "war";
    spawnShip(g, foe.id, "ai:corvette", dest.id, null);
    const war = spawnShip(g, 0, "frigate", 0, earth.id);
    auto(g, [war]);
    end(g);
    expect(war.sys).toBe(dest.id); expect(war.auto).toBe(true);
    expect(g.battles.some(b => b.sys === dest.id)).toBe(true);

    const home = newGame(8);
    hull(home, "frigate", "kinetic"); learn(home, "hyperspace");
    const sol = home.bodies.find(b => b.name === "Earth")!;
    const post = home.systems[home.systems[0].lanes[0]]; post.owner = 0; post.seen = true; post.explored = true;
    const enemy = home.civs.find(c => !c.human && c.alive && !c.dormant)!;
    spawnShip(home, enemy.id, "ai:corvette", enemy.home, null);
    const stay = spawnShip(home, 0, "frigate", 0, sol.id); stay.auto = true;
    end(home);
    expect(stay.sys).toBe(0); expect(stay.route.length).toBe(0); expect(stay.destBody).toBeNull();

    const extra = spawnShip(home, 0, "frigate", 0, sol.id);
    auto(home, [stay, extra]);
    end(home);
    expect(new Set([stay.sys, extra.sys])).toEqual(new Set([0, post.id]));
  });

  it("keeps colony automation, including autoColony, from doubling up", () => {
    const g = newGame(3); learn(g, "enclosedAgriculture", "pressurizedHabitats"); hull(g, "colony");
    const earth = g.bodies.find(b => b.name === "Earth")!, moon = g.bodies.find(b => b.name === "Moon")!, mars = g.bodies.find(b => b.name === "Mars")!;
    moon.surveyed = true; mars.surveyed = true;
    const a = spawnShip(g, 0, "colony", 0, earth.id), b = spawnShip(g, 0, "colony", 0, earth.id), c = spawnShip(g, 0, "colony", 0, earth.id);
    expect(applyCommand(g, { type: "autoColony", ships: [a.id], on: true })).toBeNull();
    auto(g, [b, c]);
    end(g);
    const dests = [a, b, c].map(s => s.destBody).filter((id): id is number => id !== null);
    expect(new Set(dests).size).toBe(dests.length); expect(dests.length).toBeGreaterThanOrEqual(2);
    expect([a, b, c].filter(s => s.destBody !== null).every(s => s.settle && s.auto)).toBe(true);
    for (let t = 0; t < 5; t++) end(g);
    expect(g.worlds[mars.world!]?.settlements.length).toBeGreaterThanOrEqual(1);
    expect(moon.world).not.toBeNull();
    expect(g.ships.filter(s => s.civ === 0 && s.design === "colony").length).toBe(0);
  });

  it("clears auto when a ship is given a manual order", () => {
    const g = newGame(9);
    hull(g, "probe"); hull(g, "colony"); hull(g, "builder"); hull(g, "frigate", "kinetic");
    learn(g, "enclosedAgriculture", "pressurizedHabitats", "artificialWormholes");
    const earth = g.bodies.find(b => b.name === "Earth")!, moon = g.bodies.find(b => b.name === "Moon")!, mars = g.bodies.find(b => b.name === "Mars")!;
    moon.surveyed = true; mars.surveyed = true; g.stock.credits = 2000; g.stock.minerals = 2000;
    const probe = spawnShip(g, 0, "probe", 0, earth.id), colony = spawnShip(g, 0, "colony", 0, earth.id), builder = spawnShip(g, 0, "builder", 0, moon.id), war = spawnShip(g, 0, "frigate", 0, earth.id);
    auto(g, [probe, colony, builder, war]);
    expect(applyCommand(g, { type: "moveShips", ships: [probe.id, war.id], sys: 0, body: mars.id })).toBeNull();
    expect(probe.auto).toBe(false); expect(war.auto).toBe(false); expect(probe.destBody).toBe(mars.id);
    expect(applyCommand(g, { type: "sendColonists", ships: [colony.id], body: mars.id })).toBeNull();
    expect(colony.auto).toBe(false); expect(colony.settle).toBe(true);
    expect(applyCommand(g, { type: "shipAction", ship: builder.id, action: "outpost" })).toBeNull();
    expect(builder.auto).toBe(false); expect(moon.outpost).toBe(true);
    end(g, 3);
    expect(probe.auto).toBe(false); expect(probe.body).toBe(mars.id); expect(probe.destBody).toBeNull(); expect(probe.route.length).toBe(0);
    expect(war.auto).toBe(false); expect(war.body).toBe(mars.id); expect(war.destBody).toBeNull();
    expect(builder.auto).toBe(false); expect(builder.destBody).toBeNull(); expect(builder.route.length).toBe(0);
    expect(g.systems[0].gate).toBe(false);
  });
});

describe("calendar pacing", () => {
  it("runs about a year a turn early on, passes the era years, and speeds up smoothly with no jumps", () => {
    expect(calendar(1, "standard")).toMatchObject({ year: 2026, era: "Modern Humanity" });
    expect(calendar(25, "standard").year).toBe(2050);
    expect(calendar(51, "standard").year).toBe(2100);
    let prev = 2026, prevStep = 1;
    for (let t = 2; t <= 456; t++) {
      const year = calendar(t, "standard").year, step = year - prev;
      expect(step, `turn ${t}`).toBeGreaterThanOrEqual(t <= 40 ? 0 : 1);
      if (t <= 50) expect(step, `turn ${t}`).toBeLessThanOrEqual(3);
      // no sudden change of pace: each turn is at most about 15% longer than the one before (rounding aside)
      if (t > 60) expect(step / prevStep, `turn ${t}`).toBeLessThan(1.18);
      if (step > 0) prevStep = step; prev = year;
    }
    expect(calendar(1 + ERAS.reduce((sum, era) => sum + era.turns, 0), "standard").year).toBe(ERAS[ERAS.length - 1].to);
  });
  it("names the era from milestones, with the calendar as a fallback", () => {
    const g = newGame(7);
    expect(gameCalendar(g).era).toBe("Modern Humanity");
    g.stats.firstLaunch = 3; expect(gameCalendar(g).era).toBe("Space Age");
    g.stats.firstColony = 9; g.stats.firstInterstellar = 20; expect(gameCalendar(g).era).toBe("Interstellar Age");
    const late = newGame(8); late.turn = 140; expect(gameCalendar(late).eraIndex).toBe(calendar(140, "standard").eraIndex);
    late.stats.firstLaunch = 2; late.stats.firstColony = 5; late.stats.firstInterstellar = 60; late.council.formed = true; for (const id of Object.keys(TECHS)) if (TECHS[id].tier <= 6 && !late.research.known.includes(id)) late.research.known.push(id);
    expect(gameCalendar(late).eraIndex).toBeGreaterThan(calendar(140, "standard").eraIndex);
  });
});

describe("research goal", () => {
  it("works through every prerequisite of a distant technology by itself, then stops", async () => {
    const { researchPath } = await import("../engine/turns/turn");
    const g = newGame(5), target = Object.values(TECHS).find(t => t.tier === 3 && !t.future && t.pre.length > 0 && researchPath(g, t.id).length >= 3)!;
    const path = researchPath(g, target.id);
    expect(applyCommand(g, { type: "setResearchGoal", tech: target.id })).toBeNull();
    expect(path).toContain(g.research.current);
    const order: string[] = [];
    for (let t = 0; t < 400 && !g.research.known.includes(target.id); t++) { const before = g.research.known.length; applyCommand(g, { type: "endTurn" }); if (g.event) applyCommand(g, { type: "resolveEvent", choice: 0 }); if (g.research.known.length > before) order.push(g.research.known[g.research.known.length - 1]); }
    expect(g.research.known).toContain(target.id);
    expect([...order].sort()).toEqual([...path].sort());   // exactly the path, nothing else
    for (const id of order) for (const p of TECHS[id].pre) if (path.includes(p)) expect(order.indexOf(p), `${p} before ${id}`).toBeLessThan(order.indexOf(id));
    expect(g.research.goal).toBeNull();
    expect(applyCommand(g, { type: "setResearchGoal", tech: target.id })).not.toBeNull();   // already researched
  });
});

describe("automatic scouts", () => {
  it("explore new stars by themselves, like probes", () => {
    const g = newGame(6); g.research.known.push("hyperspace");
    for (const b of g.bodies) if (b.system === 0) b.surveyed = true;
    if (!g.designs.some(d => d.hull === "scout")) g.designs.push({ id: "scout", name: "Scout", hull: "scout", weapon: null, defense: null, engine: 1 });
    const earth = g.bodies.find(b => b.name === "Earth")!, design = g.designs.find(d => d.hull === "scout")!.id;
    const scout = spawnShip(g, 0, design, 0, earth.id); scout.auto = true;
    automateShips(g);
    const dest = scout.destBody !== null ? g.bodies[scout.destBody].system : scout.route.at(-1)?.sys ?? scout.sys;
    expect(dest).not.toBe(0); expect(g.systems[dest].explored).toBe(false);
  });
});

describe("ship orders", () => {
  it("a colony ship moved to a world it can settle founds a colony when it gets there", () => {
    const g = newGame(8); hull(g, "colony");
    const earth = g.bodies.find(b => b.name === "Earth")!, moon = g.bodies.find(b => b.name === "Moon")!;
    moon.surveyed = true; learn(g, ...Object.values(BODY).map(b => b.colonize).filter((x): x is string => !!x));
    const ship = spawnShip(g, 0, "colony", 0, earth.id);
    expect(applyCommand(g, { type: "moveShips", ships: [ship.id], sys: 0, body: moon.id })).toBeNull();
    expect(ship.settle).toBe(true);
    end(g, 8);
    expect(g.ships.includes(ship)).toBe(false); expect(moon.owner).toBe(0);
  });
  it("an order to another star can be changed or cancelled until the ship leaves", () => {
    const g = newGame(9); hull(g, "probe"); learn(g, "hyperspace");
    const earth = g.bodies.find(b => b.name === "Earth")!, ship = spawnShip(g, 0, "probe", 0, earth.id);
    const far = g.systems.find(s => s.id !== 0 && s.seen)!;
    expect(applyCommand(g, { type: "moveShips", ships: [ship.id], sys: far.id, body: null })).toBeNull();
    expect(ship.body).toBe(earth.id);
    expect(applyCommand(g, { type: "stopShips", ships: [ship.id] })).toBeNull();
    expect(ship.route.length).toBe(0); expect(ship.transit).toBe(false); expect(ship.body).toBe(earth.id);
    applyCommand(g, { type: "moveShips", ships: [ship.id], sys: far.id, body: null }); end(g);
    if (ship.route.length) expect(applyCommand(g, { type: "stopShips", ships: [ship.id] })).not.toBeNull();
  });
  it("a ship on Auto sent to a star stays on Auto; one sent to a world does not", () => {
    const g = newGame(10); hull(g, "probe"); learn(g, "hyperspace");
    const earth = g.bodies.find(b => b.name === "Earth")!, mars = g.bodies.find(b => b.name === "Mars")!;
    const a = spawnShip(g, 0, "probe", 0, earth.id), b = spawnShip(g, 0, "probe", 0, earth.id); a.auto = true; b.auto = true;
    const far = g.systems.find(s => s.id !== 0 && s.seen)!;
    applyCommand(g, { type: "moveShips", ships: [a.id], sys: far.id, body: null });
    applyCommand(g, { type: "moveShips", ships: [b.id], sys: 0, body: mars.id });
    expect(a.auto).toBe(true); expect(b.auto).toBe(false);
  });
});

describe("megastructure experience", () => {
  it("each finished megastructure of a type makes the next cheaper and faster, down to a floor", () => {
    const g = newGame(11);
    const base = megaPrice(g, "dysonSwarm"), sphere0 = megaPrice(g, "dysonSphere");
    expect(base.discount).toBe(0);
    const own = g.systems.filter(s => s.id !== 0).slice(0, 6); for (const s of own) s.owner = 0;
    own[0].megas.push({ id: "dysonSwarm", body: null, stage: 5, progress: 0, done: true });
    const one = megaPrice(g, "dysonSwarm");
    expect(one.credits).toBeLessThan(base.credits); expect(one.discount).toBe(25); expect(one.turns).toBeLessThan(base.turns);
    expect(megaPrice(g, "dysonSphere").credits).toBeLessThan(sphere0.credits);            // related know-how helps a little
    expect(megaPrice(g, "dysonSphere").credits).toBeGreaterThan(sphere0.credits * 0.75);
    for (const s of own.slice(1)) s.megas.push({ id: "dysonSwarm", body: null, stage: 5, progress: 0, done: true });
    const many = megaPrice(g, "dysonSwarm");
    expect(many.discount).toBe(60); expect(many.turns).toBeGreaterThanOrEqual(Math.round(base.turns * 0.5));
  });
});

describe("combat with odds", () => {
  const setup = (seed: number) => {
    const g = newGame(seed), foe = g.civs.find(c => !c.human && !c.dormant)!, sys = g.systems.find(s => s.owner === null && s.id !== 0)!.id;
    foe.status = "war"; foe.contact = true; foe.tech = 1; hull(g, "frigate", "kinetic");
    return { g, foe, sys };
  };
  it("military research raises your strength when firing and defending; HP stays 100", () => {
    const { g } = setup(21), before = shipStats(g, { civ: 0, design: "frigate" });
    learn(g, "orbitalDefense", "railguns", "guidedMissiles", "laserWeapons");
    const after = shipStats(g, { civ: 0, design: "frigate" });
    expect(after.atk).toBeGreaterThan(before.atk * 1.2); expect(after.strength).toBeGreaterThan(before.strength * 1.2); expect(after.maxHp).toBe(100);
  });
  it("an even fight usually ends with ships lost, and the result is not fixed", () => {
    let decided = 0, aWins = 0, bWins = 0, losses = 0;
    for (let k = 0; k < 40; k++) {
      const { g, foe, sys } = setup(30 + k);
      for (let i = 0; i < 5; i++) { spawnShip(g, 0, "frigate", sys, null); spawnShip(g, foe.id, "frigate", sys, null); }
      let r = battle(g, sys, 0, foe.id)!; losses += r.aLost + r.bLost;
      if (r.winner === null) { g.turn++; r = battle(g, sys, 0, foe.id) ?? r; losses += r.aLost + r.bLost; }   // an even fight carries on next turn
      if (r.winner !== null) decided++; if (r.winner === 0) aWins++; if (r.winner === foe.id) bWins++;
    }
    expect(losses).toBeGreaterThan(40); expect(decided).toBeGreaterThan(20); expect(aWins).toBeGreaterThan(3); expect(bWins).toBeGreaterThan(3);
  });
  it("damaged ships repair when they do not fight, fastest in their own systems", () => {
    const { g, sys } = setup(22), home = g.ships.length;
    const out = spawnShip(g, 0, "frigate", sys, null), mine = spawnShip(g, 0, "frigate", 0, null), max = out.hp;
    out.hp = Math.round(max / 2); mine.hp = Math.round(max / 2); expect(g.ships.length).toBe(home + 2);
    repairShips(g);
    expect(out.hp).toBeGreaterThan(max / 2); expect(mine.hp - max / 2).toBeGreaterThan(out.hp - max / 2);
    out.fought = g.turn; const before = out.hp; repairShips(g); expect(out.hp).toBe(before);
  });
});

describe("civ-style combat", () => {
  it("a strength lead is decisive, following the fourth-power ratio", async () => {
    const { expectedDamage, ratioMultiplier } = await import("../data/combat");
    expect(Math.round(expectedDamage(10, 10))).toBe(30);
    expect(ratioMultiplier(20, 10)).toBeGreaterThan(1.7); expect(Math.round(expectedDamage(10, 20))).toBeLessThan(18);
    expect(expectedDamage(30, 10)).toBeGreaterThan(85);
  });
  it("ships gain experience and rank up", () => {
    const g = newGame(41), foe = g.civs.find(c => !c.human && !c.dormant)!, sys = g.systems.find(s => s.owner === null && s.id !== 0)!.id;
    foe.status = "war"; foe.contact = true; foe.tech = 1; hull(g, "cruiser", "laser"); hull(g, "corvette", "kinetic");
    const vet = spawnShip(g, 0, "cruiser", sys, null); spawnShip(g, foe.id, "corvette", sys, null); spawnShip(g, foe.id, "corvette", sys, null);
    battle(g, sys, 0, foe.id);
    expect(vet.xp).toBeGreaterThanOrEqual(10); expect(shipStats(g, vet).rank).toBeGreaterThanOrEqual(1);
  });
});

describe("prize ships", () => {
  it("a beaten side's unarmed and badly damaged ships are captured", () => {
    const g = newGame(51), foe = g.civs.find(c => !c.human && !c.dormant)!, sys = g.systems.find(s => s.owner === null && s.id !== 0)!.id;
    foe.status = "war"; foe.contact = true; foe.tech = 1; hull(g, "battleship", "plasma"); hull(g, "corvette", "kinetic"); hull(g, "colony");
    for (let i = 0; i < 3; i++) spawnShip(g, 0, "battleship", sys, null);
    const prize = spawnShip(g, foe.id, "colony", sys, null); spawnShip(g, foe.id, "corvette", sys, null);
    const r = battle(g, sys, 0, foe.id)!;
    expect(r.winner).toBe(0); expect(prize.civ).toBe(0); expect(g.ships.includes(prize)).toBe(true); expect(r.captured).toBeGreaterThanOrEqual(1);
  });
});

describe("computer civilizations settle their systems", () => {
  it("settles faster with higher technology, and only worlds its technology allows", () => {
    const g = newGame(5), c = g.civs.find(x => !x.human && !x.dormant)!;
    expect(settleChance({ ...c, tech: 2 })).toBeCloseTo(2 * settleChance({ ...c, tech: 1 }));
    expect(civCanSettle({ ...c, tech: 0.65 }, "terran")).toBe(true);
    expect(civCanSettle({ ...c, tech: 0.65 }, "barren")).toBe(false);   // pressurized habitats, tier 2
    expect(civCanSettle({ ...c, tech: 0.95 }, "barren")).toBe(true);
    expect(civCanSettle({ ...c, tech: 0.95 }, "volcanic")).toBe(false); // extreme environments, tier 3
    expect(civCanSettle({ ...c, tech: 1.25 }, "gas")).toBe(true);       // outposts need orbital stations, tier 3
  });
  it("rivals hold more than their home planet after a long game, all inside their own systems", () => {
    const g = newGame(5); end(g, 150);
    const settled = g.bodies.filter(b => b.owner !== null && b.owner !== 0);
    expect(settled.length).toBeGreaterThan(g.civs.filter(c => !c.human).length);
    for (const b of settled) { expect(g.systems[b.system].owner).toBe(b.owner); expect(civCanSettle(g.civs[b.owner!], b.type) || g.civs[b.owner!].home === b.system).toBe(true); }
  });
});
describe("sieges", () => {
  it("a rival system falls after its stations are destroyed and the fleet holds it for three turns", () => {
    const g = newGame(3), foe = g.civs.find(c => !c.human && !c.dormant)!;
    foe.status = "war"; foe.contact = true; foe.tech = 1; hull(g, "battleship", "plasma");
    const sys = g.systems.find(s => s.owner === foe.id && s.id !== foe.home) ?? g.systems[foe.home];
    g.ships = g.ships.filter(s => s.civ !== foe.id);
    for (let i = 0; i < 20; i++) spawnShip(g, 0, "battleship", sys.id, null);
    const need = 3;
    for (let t = 0; t < need + 2 && sys.owner !== 0; t++) { g.turn++; resolveCombat(g); }
    expect(sys.owner).toBe(0);
  });
});

describe("more than one galaxy", () => {
  it("a new campaign has other galaxies, each on its own map, joined to the home galaxy only by rifts", () => {
    const g = newGame(4); expect(g.galaxies!.length).toBeGreaterThan(2);
    expect(new Set(g.systems.map(s => s.name)).size).toBe(g.systems.length);
    g.systems.forEach((s, i) => expect(s.id).toBe(i)); g.bodies.forEach((b, i) => expect(b.id).toBe(i)); g.civs.forEach((c, i) => expect(c.id).toBe(i));
    for (const s of g.systems) { for (const l of s.lanes) expect(galaxyOf(g.systems[l])).toBe(galaxyOf(s)); if (s.wormhole !== null) expect(galaxyOf(g.systems[s.wormhole])).toBe(galaxyOf(s)); for (const b of s.bodies) expect(g.bodies[b].system).toBe(s.id); }
    for (const x of g.galaxies!.slice(1)) { const ends = g.systems.filter(s => galaxyOf(s) === x.id && s.rift != null); expect(ends.length).toBe(1); expect(galaxyOf(g.systems[ends[0].rift!])).toBe(0); expect(g.systems[ends[0].rift!].rift).toBe(ends[0].id); }
    for (const c of g.civs) expect(g.systems[c.home].owner).toBe(c.id);
    expect(g.systems.filter(s => galaxyOf(s) !== 0 && s.seen).length).toBe(0);
  });
  it("ships cross a rift once its star is charted, and not before", () => {
    const g = newGame(4); learn(g, "hyperspace", "warpDrive", "galacticSurveillance");
    const near = g.systems.find(s => galaxyOf(s) === 0 && s.rift != null)!, far = g.systems[near.rift!];
    updateSensors(g); expect(far.seen).toBe(false); expect(findRoute(g, 0, 0, far.id)).toBeNull();
    near.explored = true; updateSensors(g); expect(far.seen).toBe(true);
    const r = findRoute(g, 0, 0, far.id)!; expect(r[r.length - 1].via).toBe("rift");
    expect(g.systems.filter(s => galaxyOf(s) !== 0 && s.seen).length).toBe(1);   // full surveillance stops at the edge of the galaxy
    // a ship on the far side sees its surroundings, not the whole of the other galaxy
    hull(g, "probe"); spawnShip(g, 0, "probe", far.id, null); updateSensors(g);
    const there = g.systems.filter(s => galaxyOf(s) === galaxyOf(far)), seen = there.filter(s => s.seen).length;
    expect(seen).toBeGreaterThan(1); expect(seen).toBeLessThan(there.length);
    expect(g.systems.filter(s => galaxyOf(s) === 0).every(s => s.seen)).toBe(true);
  });
  it("a save from before there were other galaxies gets them when it loads", () => {
    const g = newGame(4), n = g.systems.filter(s => galaxyOf(s) === 0).length, civs = g.civs.filter(c => c.home < n).length;
    g.turn = 200; g.bodies = g.bodies.filter(b => b.system < n); g.systems = g.systems.slice(0, n); g.civs = g.civs.slice(0, civs); for (const s of g.systems) { delete s.rift; delete s.galaxy; } delete g.galaxies;
    const back = fromSave(JSON.parse(JSON.stringify(toSave(g, "now"))))!;
    expect(back.galaxies!.length).toBeGreaterThan(2); expect(back.systems.length).toBeGreaterThan(n * 2);
    const late = back.civs.filter(c => c.home >= n && !c.dormant); expect(late.length).toBeGreaterThan(3);
    for (const c of late) { expect(back.ships.some(s => s.civ === c.id)).toBe(true); expect(back.bodies.filter(b => b.owner === c.id).length).toBeGreaterThan(1); }
    end(back, 3); expect(back.turn).toBe(203);
  });
});
describe("orders typed as text", () => {
  const war = (seed = 3) => {
    const g = newGame(seed), foe = g.civs.find(c => !c.human && !c.dormant && galaxyOf(g.systems[c.home]) === 0)!; foe.contact = true; foe.tech = 1;
    learn(g, "hyperspace", "warpDrive"); hull(g, "battleship", "plasma"); hull(g, "builder"); for (const s of g.systems) if (galaxyOf(s) === 0) { s.seen = true; s.explored = true; }
    for (let i = 0; i < 8; i++) spawnShip(g, 0, "battleship", 0, null); spawnShip(g, 0, "builder", 0, null);
    return { g, foe, target: g.systems.find(s => s.owner === foe.id && s.id !== foe.home) ?? g.systems[foe.home] };
  };
  it("sends the number of ships asked for, by name, and tolerates a typo", () => {
    const { g, target } = war(), free = g.systems.find(s => s.owner === null && galaxyOf(s) === 0)!;
    const p = interpret(g, `hey send 5 ships to ${free.name.toLowerCase()}`); expect(p.commands).toEqual([{ type: "moveShips", ships: expect.any(Array), sys: free.id, body: null }]);
    expect((p.commands[0] as { ships: number[] }).ships.length).toBe(5);
    const typo = free.name.slice(0, -1) + (free.name.endsWith("x") ? "z" : "x"); expect((interpret(g, `move 2 battleships to ${typo}`).commands[0] as { sys: number }).sys).toBe(free.id);
    expect(interpret(g, `send 3 battle ships to attack ${target.name}`).commands).toEqual([]);     // at peace: it will not start a war
    expect(interpret(g, "make me a sandwich").commands).toEqual([]);
  });
  it("runs a campaign that takes a rival's systems without further orders", () => {
    const { g, foe } = war(); g.ships = g.ships.filter(s => s.civ !== foe.id);
    expect(interpret(g, `conquer ${foe.name}`).commands).toEqual([]);
    for (const c of interpret(g, `declare war on ${foe.name}`).commands) expect(applyCommand(g, c)).toBeNull(); expect(foe.status).toBe("war");
    const p = interpret(g, `conquer the ${foe.name} with all battleships`); expect(p.commands[0].type).toBe("campaign"); for (const c of p.commands) expect(applyCommand(g, c)).toBeNull();
    expect(g.ships.filter(s => s.civ === 0 && s.campaign === foe.id).length).toBe(8);
    const before = g.systems.filter(s => s.owner === foe.id).length; foe.aggr = 0;
    for (let t = 0; t < 60 && foe.alive; t++) { g.ships = g.ships.filter(s => s.civ !== foe.id); end(g); }
    expect(g.systems.filter(s => s.owner === foe.id).length).toBeLessThan(before);
    for (const c of interpret(g, "call off the campaign").commands) applyCommand(g, c); expect(g.ships.some(s => s.campaign != null)).toBe(false);
  });
  it("means warships by “ships”, takes mixed groups, and orders ships that are between stars", () => {
    const { g } = war(), far = g.systems.filter(s => s.owner === null && galaxyOf(s) === 0), a = far[0], b = far[far.length - 1];
    hull(g, "cruiser", "plasma"); for (let i = 0; i < 3; i++) spawnShip(g, 0, "cruiser", 0, null);
    const ids = (p: { commands: unknown[] }) => (p.commands[0] as { ships: number[] }).ships.map(id => g.ships.find(s => s.id === id)!);
    // more asked for than exist: every warship goes, the constructor stays, and the reply says so
    const all = interpret(g, `send 50 ships to ${a.name}`); expect(ids(all).length).toBe(11); expect(ids(all).every(s => s.design !== "builder")).toBe(true); expect(all.reply).toMatch(/only 11 warships/);
    expect(ids(interpret(g, `send everything to ${a.name}`)).length).toBe(12);
    const mix = ids(interpret(g, `send 2 cruisers and 5 battleships to ${a.name}`)); expect(mix.filter(s => s.design === "cruiser").length).toBe(2); expect(mix.filter(s => s.design === "battleship").length).toBe(5);
    expect(ids(interpret(g, `send them to ${b.name}`, { last: mix.slice(0, 3).map(s => s.id) })).length).toBe(3);
    // ships already between stars take the order and carry it out when they arrive
    for (const c of all.commands) expect(applyCommand(g, c)).toBeNull();
    for (let t = 0; t < 30 && !g.ships.some(s => s.civ === 0 && s.transit && s.design === "battleship"); t++) end(g);
    const flying = g.ships.filter(s => s.civ === 0 && s.transit && s.design === "battleship"); expect(flying.length).toBeGreaterThan(0);
    const turn = interpret(g, `send all battleships to ${b.name}`); expect(turn.reply).toMatch(/between stars/); for (const c of turn.commands) expect(applyCommand(g, c)).toBeNull();
    expect(flying.every(s => s.next?.sys === b.id)).toBe(true);
    for (let t = 0; t < 80 && flying.some(s => g.ships.includes(s) && (s.sys !== b.id || s.transit)); t++) end(g);
    expect(flying.filter(s => g.ships.includes(s)).every(s => s.sys === b.id && !s.transit && !s.next)).toBe(true);
  });
  it("campaigns against everyone you are at war with in a galaxy", () => {
    const { g } = war(), name = g.galaxies![1].name, there = g.civs.filter(c => !c.human && !c.dormant && g.systems.some(s => s.owner === c.id && galaxyOf(s) === 1));
    for (const s of g.systems) { s.seen = true; s.explored = true; } for (const c of there) c.contact = true;
    expect(interpret(g, `attack all of ${name} galaxy`).commands).toEqual([]);                       // at peace: it will not start a war
    const war1 = interpret(g, `declare war on everyone in ${name}`); expect(war1.commands.length).toBe(there.length); for (const c of war1.commands) applyCommand(g, c);
    const p = interpret(g, `attack all of ${name}`); expect(p.commands).toEqual([{ type: "campaign", ships: expect.any(Array), civ: null, galaxy: 1 }]); for (const c of p.commands) expect(applyCommand(g, c)).toBeNull();
    expect(g.ships.filter(s => s.civ === 0 && s.campaign === -2).length).toBe(8);
    // a big fleet splits into task forces and goes for several systems at once
    for (let i = 0; i < 52; i++) spawnShip(g, 0, "battleship", 0, null);
    for (const c of interpret(g, `attack all of ${name}`).commands) expect(applyCommand(g, c)).toBeNull();
    const heading = new Set(g.ships.filter(s => s.civ === 0 && s.campaign === -2 && s.route.length).map(s => s.route[s.route.length - 1].sys)); expect(heading.size).toBe(3);
    expect([...heading].every(id => galaxyOf(g.systems[id]) === 1 && g.civs[g.systems[id].owner!].status === "war")).toBe(true);
    for (const c of there) c.status = "peace"; end(g); expect(g.ships.some(s => s.campaign != null)).toBe(false);   // no enemies left there: the fleet stands down
  });
  it("understands other ways of saying things", () => {
    const { g } = war();
    expect(interpret(g, "i need 3 battleships")).toEqual(interpret(g, "build 3 battleships")); expect(interpret(g, "i need 3 battleships").reply).not.toMatch(/didn't understand/);
    expect(interpret(g, "create a constructor")).toEqual(interpret(g, "build a constructor"));
    expect(interpret(g, "skip 3").commands.length).toBe(3); expect(interpret(g, "next").commands).toEqual([{ type: "endTurn" }]);
    expect(interpret(g, "who am i at war with").reply).toMatch(/Turn \d+/);
    expect(interpret(g, "explore").reply).toMatch(/no probes or scouts|Auto on/);
  });
  it("understands turns, research, automation, building and reports", () => {
    const { g } = war();
    expect(interpret(g, "end 3 turns").commands.length).toBe(3); expect(interpret(g, "next turn").commands).toEqual([{ type: "endTurn" }]);
    expect(interpret(g, "put all constructors on auto").commands).toEqual([{ type: "autoShip", ships: [g.ships.find(s => s.design === "builder")!.id], on: true }]);
    expect(interpret(g, "research fusion propulsion").commands[0].type).toMatch(/setResearch/);
    expect(interpret(g, "status").reply).toMatch(/8 battleships/i);
    // an order to automate ships that names no kind is not guessed at
    expect(interpret(g, "automate them to spread amongst the stars").commands).toEqual([]);
    // two orders in one line: the second is read as if the first had happened
    const foe = g.civs.find(c => !c.human && c.contact)!, two = interpret(g, `declare war on ${foe.name} and conquer ${foe.name} with all battleships`);
    expect(two.commands.map(c => c.type)).toEqual(["diplomacy", "campaign"]); expect(foe.status).toBe("peace");
    expect(interpret(g, "show andromeda").look).toEqual({ galaxy: 1 });
    const mega = interpret(g, "build a dyson swarm at sol"); expect(mega.commands[0]).toMatchObject({ type: "startMega", sys: 0, mega: "dysonSwarm" }); expect(mega.reply).toMatch(/about \d+ turns in all/);
    expect(interpret(g, "research reusable rockets").reply).toMatch(/about \d+ turns?/);
  });
});

describe("building ships by text", () => {
  it("queues colony ships that go on Auto when built, and says how long they take", () => {
    const g = newGame(3); learn(g, "reusableRockets", "hyperspace"); hull(g, "colony"); g.designs.find(d => d.id === "colony")!.name = "Colony ship"; g.stock.minerals = 1e5;
    const w = g.worlds[0], s = w.settlements[0], t = w.tiles.find(x => x.owner === s.id && !x.district && !x.urban)!; t.district = "aerospace";
    const p = interpret(g, "make 3 colonyships and automate them to spread amongst the stars");
    expect(p.commands.length).toBeGreaterThan(0); expect(p.commands.every(c => c.type === "queueShip" && c.auto === true)).toBe(true);
    expect(p.reply).toMatch(/ready in \d+ turn/); expect(p.reply).toMatch(/on Auto as built/);
    // "finish now" buys them at once; with too little money it buys what it can
    g.stock.credits = 1e6; const now = interpret(g, "build 2 colony ships and finish now");
    expect(now.commands.map(c => c.type)).toEqual(["queueShip", "queueShip", "rush", "rush"]); expect(now.reply).toMatch(/Finished 2 ships now for [\d,]+ credits/);
    const poor = structuredClone(g); poor.stock.credits = 0; for (const c of interpret(poor, "build 2 colony ships").commands) applyCommand(poor, c);
    expect(interpret(poor, "finish now").commands).toEqual([]); expect(interpret(poor, "finish now").reply).toMatch(/nothing was bought/);
    for (const c of p.commands) expect(applyCommand(g, c)).toBeNull();
    const before = g.ships.filter(x => x.civ === 0 && x.design === "colony").length, rush = interpret(g, "finish now"); for (const c of rush.commands) expect(applyCommand(g, c)).toBeNull();
    expect(g.ships.filter(x => x.civ === 0 && x.design === "colony").length).toBe(before + p.commands.length); expect(g.ships.filter(x => x.design === "colony").every(x => x.auto)).toBe(true);
    for (let i = 0; i < 80 && !g.ships.some(x => x.civ === 0 && x.design === "colony") && g.worlds.filter(x => x.owner === 0).length < 2; i++) end(g);
    expect(g.ships.filter(x => x.civ === 0 && x.design === "colony").every(x => x.auto) || g.worlds.filter(x => x.owner === 0).length > 1).toBe(true);
  });
});
