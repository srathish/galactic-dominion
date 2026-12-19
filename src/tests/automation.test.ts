import { describe, expect, it } from "vitest";
import { ERAS } from "../data/calendar";
import { TECHS } from "../data/technologies";
import { BODY } from "../data/space";
import { calendar, gameCalendar } from "../engine/calendar/calendar";
import { applyCommand } from "../engine/commands/commands";
import { EVENTS } from "../engine/events/events";
import { newGame } from "../engine/simulation";
import { automateShips, megaPrice, shipStats, spawnShip } from "../engine/space/space";
import { battle, repairShips } from "../engine/combat/combat";
import type { GameState, Ship } from "../engine/types";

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
