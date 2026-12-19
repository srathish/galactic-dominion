import { TECHS } from "../../data/technologies";
import { SPEED_COST } from "../../data/calendar";
import { DISTRICTS } from "../../data/districts";
import { DEFENSES, EVOLUTIONS, GOVERNMENTS, HULLS, WEAPONS } from "../../data/space";
import { districtAllowed, districtCost, empireMods, shipCost, syncPopulation, upgradeCost } from "../economy/economy";
import { processTurn, advanceResearchGoal, researchPath, techAvailable, completeQueueItem, enqueueUpgrade } from "../turns/turn";
import { awaitingDeparture, campaignOrders, campaignTargets, colonize, colonyCapacity, designOf, knows, megaAllowed, note, orderMove, canColonize, cancelOrders, establishOutpost } from "../space/space";
import { diplomacyAction } from "../diplomacy/diplomacy";
import { resolveEvent } from "../events/events";
import { lacking } from "../../data/advice";
import { neighbors } from "../hex";
import type { Command, GameState, QueueItem, World } from "../types";

/** Credits to finish the first item in a queue at once. */
export const rushCost = (remaining: number) => Math.ceil(Math.max(0, remaining) * 2.5);
export const MARKET_RATE = 2.5;
/** Settlers found a new city on the same world. They need no Spaceport, only people and room. */
export const SETTLER = { production: 120, minerals: 40, people: 2 };
export function settlerBlocked(g: GameState, w: World, s: { population: number; queue: { kind: string }[] }): string | null {
  const room = colonyCapacity(g.bodies[w.body]) - w.settlements.length - w.settlements.reduce((a, o) => a + o.queue.filter(q => q.kind === "settler").length, 0);
  if (room <= 0) return `${g.bodies[w.body].name} has room for ${colonyCapacity(g.bodies[w.body])} settlements and they are all taken or planned.`;
  if (s.population < SETTLER.people) return `Needs at least ${SETTLER.people} million people here. Let the city grow first.`; return null;
}
/** Credits to buy one more tile for a settlement. The price climbs as its territory grows. */
export const tilePrice = (owned: number) => 40 + owned * 12;
/** The settlement that could buy this tile (it must be unclaimed and touch that settlement's land), or null. */
export function tileBuyer(w: World, tile: number): number | null {
  const t = w.tiles[tile]; if (!t || t.owner !== null || t.terrain === "deepOcean") return null;
  for (const v of neighbors(tile, w.cols, w.rows)) { const o = w.tiles[v].owner; if (o !== null && o >= 0) return o; } return null;
}

export const MAX_QUEUE = 5;
/** Minerals returned when a queued project is cancelled. The amount stored on the item wins, so a later change in price cannot mint minerals. */
export function refundFor(g: GameState, world: World, item: QueueItem, density = 1): number {
  if (typeof item.minerals === "number") return item.minerals;
  if (item.kind === "district" && item.district) return districtCost(item.district, empireMods(g), SPEED_COST[g.speed]).minerals;
  if (item.kind === "upgrade") return upgradeCost(density, empireMods(g), SPEED_COST[g.speed]).minerals;
  if (item.kind === "settler") return SETTLER.minerals;
  const elevator = g.systems[g.bodies[world.body].system].megas.some(m => m.id === "spaceElevator" && m.stage > 0) ? 0.75 : 1;
  return Math.round(shipCost(g, item.design ?? "", empireMods(g)).minerals * elevator);
}
/** Applies one player or AI action. Returns an error message, or null if it was accepted and logged. */
export function applyCommand(g: GameState, c: Command): string | null {
  const settlement = (world: number, id: number) => { const w = g.worlds[world]; return w && w.owner === 0 ? w.settlements[id] ?? null : null; };
  switch (c.type) {
    case "setResearch": if (!techAvailable(g, c.tech)) return "That technology is not available yet."; g.research.current = c.tech; if (g.research.goal && !researchPath(g, g.research.goal).includes(c.tech)) g.research.goal = null; break;
    case "setResearchGoal": {
      if (c.tech === null) { g.research.goal = null; break; }
      const t = TECHS[c.tech]; if (!t) return "No such technology."; if (g.research.known.includes(c.tech)) return "Already researched.";
      if (researchPath(g, c.tech).some(id => TECHS[id].future)) return "That technology is a later milestone and cannot be researched yet.";
      g.research.goal = c.tech;
      // switch now unless the current research is already a step on the way
      if (!g.research.current || !researchPath(g, c.tech).includes(g.research.current)) g.research.current = null;
      advanceResearchGoal(g); break; }
    case "queueDistrict": {
      const w = g.worlds[c.world], s = settlement(c.world, c.settlement); if (!s) return "No such settlement."; if (s.queue.length >= MAX_QUEUE) return "The construction queue is full.";
      if (w.tiles[c.tile]?.owner !== s.id) return "That tile does not belong to this settlement.";
      if (w.settlements.some(o => o.queue.some(q => q.tile === c.tile))) return "Something is already planned for that tile.";
      if (!districtAllowed(w, c.tile, c.district, g.research.known)) return "That district cannot be built there.";
      const cost = districtCost(c.district, empireMods(g), SPEED_COST[g.speed]); if (g.stock.minerals < cost.minerals) return lacking("minerals", `${DISTRICTS[c.district].name} needs ${cost.minerals} minerals and you have ${Math.floor(g.stock.minerals)}.`);
      g.stock.minerals -= cost.minerals; s.queue.push({ kind: "district", district: c.district, tile: c.tile, label: DISTRICTS[c.district].name, progress: 0, cost: cost.production, minerals: cost.minerals }); break; }
    case "queueShip": {
      const w = g.worlds[c.world], s = settlement(c.world, c.settlement); if (!s) return "No such settlement."; if (s.queue.length >= MAX_QUEUE) return "The construction queue is full.";
      if (!w.tiles.some(t => t.owner === s.id && t.district === "aerospace")) return "This settlement needs a Spaceport to build ships.";
      const d = g.designs.find(x => x.id === c.design); if (!d) return "No such ship design."; if (!knows(g, HULLS[d.hull].requires)) return "That hull is not researched.";
      const elevator = g.systems[g.bodies[w.body].system].megas.some(m => m.id === "spaceElevator" && m.stage > 0) ? 0.75 : 1, base = shipCost(g, d.id, empireMods(g)), cost = { production: Math.round(base.production * elevator * SPEED_COST[g.speed]), minerals: Math.round(base.minerals * elevator) };
      if (g.stock.minerals < cost.minerals) return lacking("minerals", `${d.name} needs ${cost.minerals} minerals and you have ${Math.floor(g.stock.minerals)}.`);
      g.stock.minerals -= cost.minerals; s.queue.push({ kind: "ship", design: d.id, label: d.name, progress: 0, cost: cost.production, minerals: cost.minerals, ...(c.auto ? { auto: true } : {}) }); break; }
    case "queueSettler": {
      const w = g.worlds[c.world], s = settlement(c.world, c.settlement); if (!s) return "No such settlement."; if (s.queue.length >= MAX_QUEUE) return "The construction queue is full.";
      const why = settlerBlocked(g, w, s); if (why) return why; if (g.stock.minerals < SETTLER.minerals) return lacking("minerals", `Settlers need ${SETTLER.minerals} minerals and you have ${Math.floor(g.stock.minerals)}.`);
      g.stock.minerals -= SETTLER.minerals; s.queue.push({ kind: "settler", label: "Settlers", progress: 0, cost: Math.round(SETTLER.production * SPEED_COST[g.speed]), minerals: SETTLER.minerals }); break; }
    case "cancelQueue": {
      const w = g.worlds[c.world], s = settlement(c.world, c.settlement), item = s?.queue[c.index]; if (!w || !s || !item) return "Nothing to cancel.";
      g.stock.minerals += refundFor(g, w, item, s.density ?? 1); s.queue.splice(c.index, 1); break; }
    case "setGovernor": { const s = settlement(c.world, c.settlement); if (!s) return "No such settlement."; s.governor = { mode: c.mode, focus: c.focus }; break; }
    case "moveShips": {
      const ships = c.ships.map(id => g.ships.find(s => s.id === id && s.civ === 0)).filter(Boolean); if (!ships.length) return "No ships selected.";
      if (!g.systems[c.sys]) return "No such system."; if (c.body !== null && g.bodies[c.body]?.system !== c.sys) return "That world is in another system."; if (!g.systems[c.sys].seen) return "You cannot see that star yet.";
      let err: string | null = null, moved = 0; for (const s of ships) {
        // a ship between stars cannot turn, but it can be told where to go the moment it arrives
        if (s!.transit && !awaitingDeparture(s!)) { s!.next = { sys: c.sys, body: c.body }; s!.campaign = null; if (c.body !== null) s!.auto = false; moved++; continue; }
        s!.next = null; const e = orderMove(g, s!, c.sys, c.body); if (e) { err = e; continue; } moved++;
        const hull = designOf(g, s!.design).hull, target = c.body !== null ? g.bodies[c.body] : null;
        // a colony ship sent to a world it can settle settles there; one sent to a world it cannot just parks
        s!.settle = hull === "colony" && !!target && canColonize(g, target) === null;
        if (s!.settle && s!.body === c.body && !s!.transit && s!.destBody === null) colonize(g, s!);
        // sent to a star (no world picked), a ship on Auto stays on Auto and carries on by itself once it arrives
        if (target || c.sys === s!.sys) s!.auto = false; s!.campaign = null; }
      if (!moved) return err; break; }
    case "stopShips": {
      let n = 0; for (const id of c.ships) { const s = g.ships.find(x => x.id === id && x.civ === 0); if (s && (cancelOrders(s) || s.next)) { s.next = null; s.auto = false; s.campaign = null; n++; } }
      if (!n) return "Those ships are already between stars and cannot stop."; break; }
    case "campaign": {
      const ships = c.ships.map(id => g.ships.find(s => s.id === id && s.civ === 0)).filter((s): s is NonNullable<typeof s> => !!s); if (!ships.length) return "No ships selected.";
      if (c.civ === null && c.galaxy === undefined) { for (const s of ships) s.campaign = null; break; }
      const target = c.civ ?? -(c.galaxy ?? 0) - 1;
      if (c.civ !== null) { const foe = g.civs[c.civ]; if (!foe || foe.human || !foe.alive) return "No such civilization."; if (!foe.contact) return "You have not made contact with them."; if (foe.status !== "war") return `You are not at war with ${foe.name}. Declare war first.`; }
      else if (!campaignTargets(g, target).length) return "You are at war with no one who holds a system in that galaxy.";
      const armed = ships.filter(s => HULLS[designOf(g, s.design).hull].atk > 0); if (!armed.length) return "A campaign needs warships.";
      for (const s of armed) { s.campaign = target; s.auto = false; s.settle = false; s.next = null; if (!s.transit || awaitingDeparture(s)) cancelOrders(s); }
      campaignOrders(g); break; }
    case "sendColonists": {
      const b = g.bodies[c.body]; if (!b) return "No such world."; const why = canColonize(g, b); if (why) return why;
      const ships = c.ships.map(id => g.ships.find(s => s.id === id && s.civ === 0 && designOf(g, s.design).hull === "colony")).filter(Boolean); if (!ships.length) return "No colony ship selected.";
      let err: string | null = null, sent = 0; for (const s of ships) { if (s!.body === b.id && !s!.transit) { const e = colonize(g, s!); if (e) err = e; else { s!.auto = false; sent++; } continue; } const e = orderMove(g, s!, b.system, b.id); if (e) err = e; else { s!.settle = true; s!.auto = false; sent++; } } if (!sent) return err; break; }
    case "autoColony":
    case "autoShip": {
      const colonyOnly = c.type === "autoColony"; let n = 0;
      for (const id of c.ships) { const s = g.ships.find(x => x.id === id && x.civ === 0); if (!s || (colonyOnly && designOf(g, s.design).hull !== "colony")) continue; s.auto = c.on; if (!c.on && !s.transit && !s.route.length && s.destBody === null) s.settle = false; n++; }
      if (!n) return colonyOnly ? "No colony ship selected." : "No ship selected."; break; }
    case "shipAction": {
      const ship = g.ships.find(s => s.id === c.ship && s.civ === 0); if (!ship) return "No such ship."; if (ship.transit) return "That ship is in transit."; const hull = designOf(g, ship.design).hull;
      if (c.action === "scrap") { ship.auto = false; g.ships.splice(g.ships.indexOf(ship), 1); }
      else if (c.action === "colonize") { if (hull !== "colony") return "Only a colony ship can found a settlement."; const e = colonize(g, ship); if (e) return e; ship.auto = false; }
      else if (c.action === "outpost") { const e = establishOutpost(g, ship); if (e) return e; ship.auto = false; }
      else if (c.action === "gate") { if (hull !== "builder") return "Only a constructor can build a gate."; if (!knows(g, "artificialWormholes")) return "Research Artificial wormholes first."; const s = g.systems[ship.sys]; if (s.gate) return "This system already has a gate."; if (s.owner !== 0) return "You must own the system.";
        if (g.stock.credits < 600 || g.stock.minerals < 300) return "A gate costs 600 credits and 300 minerals."; g.stock.credits -= 600; g.stock.minerals -= 300; s.gate = true; ship.auto = false; note(g, `Wormhole gate built at ${s.name}.`, "good"); }
      break; }
    case "startMega": { const e = megaAllowed(g, c.sys, c.body, c.mega); if (e) return e; g.systems[c.sys].megas.push({ id: c.mega, body: c.body, stage: 0, progress: -1, done: false }); break; }
    case "saveDesign": {
      const d = c.design, hull = HULLS[d.hull]; if (!hull || hull.role !== "war") return "Only warships can be customized."; if (!knows(g, hull.requires)) return "That hull is not researched.";
      if (d.weapon && (!WEAPONS[d.weapon] || !knows(g, WEAPONS[d.weapon].requires))) return "That weapon is not researched."; if (d.defense && (!DEFENSES[d.defense] || !knows(g, DEFENSES[d.defense].requires))) return "That defense is not researched.";
      if (!d.name.trim()) return "Give the design a name."; const id = "c:" + d.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-"), i = g.designs.findIndex(x => x.id === id), nd = { id, name: d.name.trim().slice(0, 28), hull: d.hull, weapon: d.weapon, defense: d.defense, engine: 1 };
      if (i >= 0) g.designs[i] = nd; else { if (g.designs.length >= 30) return "Too many designs."; g.designs.push(nd); } break; }
    case "setGovernment": { const gov = GOVERNMENTS[c.gov]; if (!gov) return "No such government."; if (g.government === c.gov) return "That is already your government."; if (gov.requires && !knows(g, gov.requires)) return "Technology not researched.";
      if (g.stock.influence < 60) return lacking("influence", "Changing government costs 60 influence."); g.stock.influence -= 60; g.stability = Math.max(0, g.stability - 8); g.government = c.gov; note(g, `The Commonwealth is now a ${gov.name.toLowerCase()}. The transition unsettled people.`); break; }
    case "chooseEvolution": { const e = EVOLUTIONS[c.path]; if (!e) return "No such path."; if (g.evolution) return "Your civilization has already chosen its path."; if (e.requires ? !knows(g, e.requires) : g.turn < 40) return "That path is not open yet.";
      g.evolution = c.path; g.stats.evolution = g.turn; note(g, `Humanity commits to ${e.name.toLowerCase()}.`, "good"); break; }
    case "diplomacy": { const e = diplomacyAction(g, c.civ, c.action); if (e) return e; break; }
    case "resolveEvent": { const e = resolveEvent(g, c.choice); if (e) return e; break; }
    case "upgradeDensity": { const w = g.worlds[c.world], s = settlement(c.world, c.settlement); if (!s || !w) return "No such settlement."; const e = enqueueUpgrade(g, w, s); if (e) return e; break; }
    case "rush": { const w = g.worlds[c.world], s = settlement(c.world, c.settlement), item = s?.queue[0]; if (!s || !w || !item) return "Nothing is being built."; const cost = rushCost(item.cost - item.progress); if (g.stock.credits < cost) return lacking("credits", `Rushing this costs ${cost} credits.`); g.stock.credits -= cost; item.progress = item.cost; completeQueueItem(g, w, s); break; }
    case "buyTile": { const w = g.worlds[c.world], s = settlement(c.world, c.settlement); if (!s) return "No such settlement."; if (tileBuyer(w, c.tile) === null || !neighbors(c.tile, w.cols, w.rows).some(v => w.tiles[v].owner === s.id)) return "You can only buy an unclaimed tile next to this settlement's land.";
      const cost = tilePrice(w.tiles.filter(t => t.owner === s.id).length); if (g.stock.credits < cost) return lacking("credits", `That tile costs ${cost} credits.`); g.stock.credits -= cost; w.tiles[c.tile].owner = s.id; break; }
    case "market": { const n = Math.max(0, Math.round(c.minerals)), cost = Math.ceil(n * MARKET_RATE); if (!n) return "Choose an amount."; if (g.stock.credits < cost) return lacking("credits", `${n} minerals cost ${cost} credits.`); g.stock.credits -= cost; g.stock.minerals += n; break; }
    case "councilVote": return "No vote is open.";
    case "endTurn": if (g.event) return "A decision is waiting. Answer it before ending the turn."; processTurn(g); break;
  }
  syncPopulation(g); g.log.push(c); return null;
}
