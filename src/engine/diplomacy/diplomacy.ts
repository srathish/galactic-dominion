import { BODY, GOVERNMENTS } from "../../data/space";
import { TECHS } from "../../data/technologies";
import { AI_CLASSES, contact, fleetPower, galaxyName, knows, note, orderMove, roll, spawnShip, sysDist } from "../space/space";
import { hostile } from "../combat/combat";
import { COUNCIL_MAJORITY, DIPLOMATIC_MIN_TURN } from "../victory/victory";
import type { Civ, GameState } from "../types";
import { galaxyOf } from "../types";

export const civPower = (g: GameState, c: Civ) => fleetPower(g, c.id) + c.economy * 0.3;
export const playerPower = (g: GameState) => fleetPower(g, 0) + 40;
export const civSystems = (g: GameState, id: number) => g.systems.filter(s => s.owner === id);
/** Hand a civilization's systems, bodies and planet surfaces to another owner. Conquest already did this; annexing and integration did not, so rival-held worlds stayed unviewable and produced nothing. */
export function takeCivWorlds(g: GameState, from: number, to = 0) {
  for (const s of g.systems) if (s.owner === from) {
    s.owner = to;
    if (to === 0) { s.seen = true; s.explored = true; }
    for (const id of s.bodies) {
      const b = g.bodies[id];
      if (to === 0) b.surveyed = true;
      if (b.owner === from) b.owner = to;
      if (b.world !== null && g.worlds[b.world].owner === from) g.worlds[b.world].owner = to;
    }
  }
  for (const w of g.worlds) if (w.owner === from) {
    w.owner = to;
    const b = g.bodies[w.body];
    if (b && (b.owner === from || b.owner === null)) b.owner = to;
  }
}
/** Trust as the other side feels it, including what they think of your government. */
export const effectiveTrust = (g: GameState, c: Civ) => c.trust + (GOVERNMENTS[g.government]?.trust ?? 0);
export const DIPLO_ACTIONS: Record<string, { label: string; note: string }> = {
  trade: { label: "Trade agreement", note: "Credits every turn for both sides. Needs trust 10." },
  research: { label: "Research agreement", note: "+6% science. Needs trust 30." },
  nap: { label: "Non-aggression pact", note: "They will not attack you. Needs trust 20." },
  borders: { label: "Open borders", note: "Trust grows faster. Needs trust 15." },
  alliance: { label: "Defensive alliance", note: "They join your wars. Needs trust 60." },
  exchange: { label: "Technology exchange", note: "Spend 50 influence for a burst of research. Needs trust 40." },
  gift: { label: "Send a gift", note: "Spend 200 credits for +8 trust." },
  spy: { label: "Espionage", note: "Spend 40 influence to map their space and steal research. You may be caught." },
  sanction: { label: "Propose sanctions", note: "Spend 80 influence. If the Council agrees, their economy shrinks." },
  tribute: { label: "Demand submission", note: "A much weaker civilization may become your vassal." },
  war: { label: "Declare war", note: "Ends all treaties with them." },
  peace: { label: "Propose peace", note: "Free. They accept once the war has lasted 8 turns and they are not clearly winning." },
  reparations: { label: "Buy peace", note: "Pay them to end the war now. The price grows with the size of their economy." },
  integrate: { label: "Invite them to join you", note: "An ally or vassal that trusts you above 75 will merge into the Commonwealth." }
};
/** Credits it takes to buy peace from a civilization. */
export const peacePrice = (c: Civ) => Math.round(250 + c.economy * 1.5);
/** Carries out one diplomatic action by the player. Returns an error for things that cannot even be attempted. */
export function diplomacyAction(g: GameState, civId: number, action: string): string | null {
  const c = g.civs[civId]; if (!c || c.human || !c.alive) return "No such civilization."; if (!c.contact) return "You have not made contact.";
  if (c.dormant && action !== "war" && action !== "gift") return `${c.name} does not answer.`;
  const trust = effectiveTrust(g, c), treaty = ["trade", "research", "nap", "borders", "alliance", "exchange"].includes(action), need: Record<string, number> = { trade: 10, research: 30, nap: 20, borders: 15, alliance: 60, exchange: 40 };
  if (treaty) {
    if (!knows(g, "universalTranslation")) return "Research Universal translation before negotiating treaties."; if (c.status === "war") return "You are at war with them.";
    if (action === "exchange") { if (g.stock.influence < 50) return "Needs 50 influence."; if (trust < 40) { note(g, `${c.name} declined a technology exchange.`); return null; } g.stock.influence -= 50; g.research.progress += 150 + c.tech * 200; c.trust += 3; note(g, `Technology exchanged with ${c.name}.`, "good"); return null; }
    if (action === "alliance" ? c.status === "alliance" : c.treaties[action as "trade"]) return "That agreement is already in force.";
    if (trust < need[action]) { c.trust -= 1; note(g, `${c.name} declined: they do not trust you enough yet (${Math.round(trust)} of ${need[action]}).`); return null; }
    if (action === "alliance") c.status = "alliance"; else c.treaties[action as "trade"] = true; c.trust += 4; note(g, `${DIPLO_ACTIONS[action].label} signed with ${c.name}.`, "good"); return null;
  }
  if (action === "gift") { if (g.stock.credits < 200) return "Needs 200 credits."; g.stock.credits -= 200; c.trust = Math.min(100, c.trust + 8); note(g, `${c.name} accepted your gift.`); return null; }
  if (action === "spy") { if (g.stock.influence < 40) return "Needs 40 influence."; g.stock.influence -= 40; for (const s of civSystems(g, c.id)) { s.seen = true; s.explored = true; for (const b of s.bodies) g.bodies[b].surveyed = true; } g.research.progress += 100;
    if (roll(g, c.id, 91) < 0.35) { c.trust -= 20; c.grievance += 10; note(g, `Your agents mapped ${c.name}'s space but were caught.`, "warn"); } else note(g, `Your agents mapped ${c.name}'s space unnoticed.`, "good"); return null; }
  if (action === "sanction") { if (!g.council.formed) return "There is no Galactic Council yet."; if (!knows(g, "galacticLaw")) return "Research Galactic law first."; if (g.stock.influence < 80) return "Needs 80 influence."; g.stock.influence -= 80;
    const voters = g.civs.filter(x => !x.human && x.alive && x.contact && x.id !== c.id && !x.dormant), yes = voters.filter(x => effectiveTrust(g, x) > 10).length;
    if (yes * 2 >= voters.length && voters.length) { c.economy *= 0.85; c.trust -= 25; note(g, `The Council sanctioned ${c.name}.`, "good"); } else note(g, `The Council rejected sanctions on ${c.name}.`); return null; }
  if (action === "war") { if (c.status === "war") return "You are already at war."; const broke = c.treaties.nap || c.status === "alliance";
    c.status = "war"; c.warSince = g.turn; c.trust = Math.max(-100, c.trust - 60); c.treaties = { trade: false, research: false, nap: false, borders: false };
    for (const o of g.civs) if (!o.human && o.alive && o.id !== c.id) { if (broke) o.trust -= 15; if (o.status === "alliance" && !o.wars.includes(c.id)) { o.wars.push(c.id); note(g, `${o.name} joins your war against ${c.name}.`); } }
    note(g, `You declared war on ${c.name}.`, "warn"); g.stats.wars = (g.stats.wars ?? 0) + 1; return null; }
  if (action === "peace") { if (c.status !== "war") return "You are not at war with them.";
    if (g.turn - c.warSince >= 8 && (civPower(g, c) < 1.4 * playerPower(g) || roll(g, c.id, 93) < 0.3)) { c.status = "peace"; c.trust = Math.max(c.trust, -20); note(g, `Peace with ${c.name}.`, "good"); } else note(g, `${c.name} refused peace.`); return null; }
  if (action === "reparations") { if (c.status !== "war") return "You are not at war with them."; if (c.key === "voidborn") return "The Voidborn do not negotiate."; const price = peacePrice(c); if (g.stock.credits < price) return `Buying peace costs ${price} credits and you have ${Math.floor(g.stock.credits)}.`;
    g.stock.credits -= price; c.status = "peace"; c.trust = Math.max(c.trust, -15); c.economy += price / 20; note(g, `You paid ${price} credits and ${c.name} ended the war.`, "good"); return null; }
  if (action === "integrate") { if (c.status !== "alliance" && c.status !== "vassal") return "Only an ally or a vassal will consider joining you. Sign a defensive alliance first."; const trust2 = effectiveTrust(g, c);
    if (trust2 < 75) { note(g, `${c.name} is not ready to join you: trust is ${Math.round(trust2)} and it needs to be 75. Trade, open borders and gifts raise it.`); return null; }
    takeCivWorlds(g, c.id, 0);
    for (const sh of g.ships) if (sh.civ === c.id) sh.civ = 0;   // their fleet joins yours
    for (const sh of g.ships) if (sh.design.startsWith("ai:") && sh.civ === 0) { const hull = sh.design.slice(3); if (!g.designs.some(d => d.id === "joined:" + hull)) g.designs.push({ id: "joined:" + hull, name: `${c.name.split(" ").slice(-1)[0]} ${hull}`, hull, weapon: hull === "corvette" ? "kinetic" : "laser", defense: "armor", engine: 1 }); sh.design = "joined:" + hull; }
    c.alive = false; c.status = "vassal"; g.stock.influence += 150; g.stats.integrations = (g.stats.integrations ?? 0) + 1; note(g, `${c.name} has joined the Commonwealth. Their star systems and ships are now yours.`, "good"); return null; }
  if (action === "tribute") { if (c.status === "vassal") return "They are already your vassal.";
    if (civPower(g, c) < 0.4 * playerPower(g)) { c.status = "vassal"; c.treaties.trade = true; note(g, `${c.name} submits and becomes your vassal.`, "good"); } else { c.trust -= 10; note(g, `${c.name} refused to submit.`); } return null; }
  return "Unknown action.";
}

/** The technology level a computer civilization needs before it can use a research of this tier: 0.9 for tier 2, 1.2 for tier 3.
 *  Rivals have a level, not a research tree, so this stands in for "has researched it". */
export const techLevelForTier = (tier: number) => 0.3 + 0.3 * tier;
/** Whether a computer civilization's technology lets it settle this body: the same research the player would need
 *  (pressurized habitats for barren worlds, orbital stations for outposts on gas giants and belts, and so on). */
export function civCanSettle(c: Civ, type: keyof typeof BODY): boolean {
  const req = BODY[type].colonize ?? "orbitalStations";
  return c.tech >= techLevelForTier(req ? TECHS[req]?.tier ?? 0 : 0);
}
/** Chance each turn that a computer civilization settles one more body: 3% per technology level. */
/** Chance each turn of settling one more body: set by technology, and by size, so an empire of many systems fills them as fast as a small one. */
export const settleChance = (c: Civ, systems = 3) => 0.04 * c.tech * Math.max(1, systems / 3);
/** Computer civilizations settle the bodies in systems they own, nearest their home first, as fast as their technology allows.
 *  Settling marks the body as theirs (an outpost on gas giants and belts); it comes with the system if it is conquered. */
function settleTurn(g: GameState, c: Civ, mine: GameState["systems"]) {
  if (roll(g, c.id, 41) < settleChance(c, mine.length)) settleOne(g, c, mine);
}
/** Settles the next body a civilization can reach and use. Returns false when nothing is left for it. */
export function settleOne(g: GameState, c: Civ, mine: GameState["systems"], quiet = false): boolean {
  const home = g.systems[c.home];
  for (const s of [...mine].sort((a, b) => sysDist(a, home) - sysDist(b, home) || a.id - b.id)) {
    const b = s.bodies.map(i => g.bodies[i]).find(x => x.owner === null && civCanSettle(c, x.type)); if (!b) continue;
    b.owner = c.id; if (BODY[b.type].colonize === null) b.outpost = true;
    if (!quiet && c.contact && s.seen) note(g, `${c.name} ${b.outpost ? "built an outpost at" : "settled"} ${b.name}.`);
    return true;
  }
  return false;
}
/** Everything the computer civilizations do in a turn: grow, expand, build, feel, fight. */
export function civTurn(g: GameState) {
  const pp = playerPower(g);
  for (const c of g.civs) {
    if (c.human || !c.alive) continue; const mine = civSystems(g, c.id); if (!mine.length) { c.alive = false; continue; }
    const crisis = c.key === "voidborn";
    if (!c.dormant) { c.economy *= 1.004 + c.expand * 0.003 + c.trade * 0.002; c.tech = Math.min(3.2, c.tech + 0.0008 + c.sci * 0.0012); }
    // expansion along the lanes
    if (!c.dormant && mine.length < Math.ceil(g.systems.length / (g.civs.filter(x => !x.human && x.alive).length + 2)) && roll(g, c.id, 11) < 0.012 + c.expand * 0.028) { const cand = [...new Set(mine.flatMap(s => s.lanes))].map(i => g.systems[i]).filter(s => s.owner === null && s.id !== 0 && !s.bodies.some(b => g.bodies[b].owner === 0) && (g.turn > 240 || sysDist(s, g.systems[0]) > 38)).sort((a, b) => sysDist(a, g.systems[c.home]) - sysDist(b, g.systems[c.home]))[0]; if (cand) { cand.owner = c.id; if (cand.seen && c.contact) note(g, `${c.name} claimed ${cand.name}.`); } }
    // an ancient empire settled everything it holds long ago
    if (c.dormant) { while (settleOne(g, c, mine, true)); } else if (!crisis) settleTurn(g, c, mine);
    // shipbuilding
    const ships = g.ships.filter(s => s.civ === c.id), cap = crisis ? 40 : Math.round(2 + mine.length * (0.6 + c.aggr) + (c.dormant ? 8 : 0));
    if (ships.length < cap && g.turn % Math.max(2, Math.round(7 - c.aggr * 4)) === c.id % 2) spawnShip(g, c.id, "ai:" + AI_CLASSES[Math.max(0, Math.min(AI_CLASSES.length - 1, Math.floor((c.tech - 0.6) * 3.2)))], c.home, null);
    if (c.dormant) continue;
    // feelings toward the player
    if (c.contact && !crisis) {
      const base = 10 - c.aggr * 30 + c.trade * 10, near = mine.some(s => g.systems.some(p => p.owner === 0 && sysDist(s, p) < 26));
      c.trust += (base - c.trust) * 0.01 + (c.treaties.trade ? 0.3 : 0) + (c.treaties.borders ? 0.25 : 0) + (c.treaties.research ? 0.2 : 0) + (knows(g, "interstellarDiplomacy") ? 0.1 : 0) - (near ? 0.12 * c.aggr : 0) - c.grievance * 0.02;
      c.grievance = Math.max(0, c.grievance - 0.3); c.trust = Math.max(-100, Math.min(100, c.trust));
      const safe = c.treaties.nap || c.status === "alliance" || c.status === "vassal";
      if (c.status === "peace" && !safe && g.turn > 75 && civPower(g, c) > pp * 1.3 && (c.trust < -45 || (c.aggr > 0.6 && c.trust < 5 && roll(g, c.id, 17) < 0.02))) { c.status = "war"; c.warSince = g.turn; c.treaties = { trade: false, research: false, nap: false, borders: false }; g.stats.wars = (g.stats.wars ?? 0) + 1; note(g, `${c.name} has declared war on you.`, "warn"); }
      else if (c.status === "war" && !g.event && g.turn - c.warSince >= 6 && civPower(g, c) >= pp && roll(g, c.id, 31) < 0.12) g.event = { id: "peaceOffer", data: c.id };
      else if (c.status === "peace" && !g.event && c.trust > -10 && c.trust < 55 && roll(g, c.id, 37) < 0.02) g.event = { id: c.trade > 0.55 ? "tradeOffer" : "request", data: c.id };
      else if (c.status === "war" && g.turn - c.warSince > 25 && civPower(g, c) < pp && roll(g, c.id, 19) < 0.08) { c.status = "peace"; c.trust = -20; note(g, `${c.name} sues for peace. The war is over.`, "good"); }
    }
    // wars between computer civilizations
    c.wars = c.wars.filter(o => g.civs[o]?.alive);
    if (!crisis && c.wars.length === 0 && roll(g, c.id, 23) < c.aggr * 0.012) { const foe = g.civs.filter(o => !o.human && o.alive && o.id !== c.id && !o.dormant && civPower(g, o) < civPower(g, c) && civSystems(g, o.id).some(s => mine.some(m => m.lanes.includes(s.id))))[0]; if (foe) { c.wars.push(foe.id); if (c.contact && foe.contact) note(g, `${c.name} and ${foe.name} are at war.`); } }
    else if (c.wars.length && !crisis && roll(g, c.id, 29) < 0.03) c.wars.pop();
    // fleets: defend home, or gather and strike the nearest enemy system
    const idle = ships.filter(s => !s.transit && !s.route.length), enemies = g.civs.filter(o => o.id !== c.id && o.alive && hostile(g, c.id, o.id));
    const threatened = mine.find(s => g.ships.some(x => x.sys === s.id && !x.transit && hostile(g, c.id, x.civ)));
    if (threatened) { for (const s of idle) if (s.sys !== threatened.id) orderMove(g, s, threatened.id, null); continue; }
    if (!enemies.length) { for (const s of idle) if (s.sys !== c.home && g.systems[s.sys].owner !== c.id) orderMove(g, s, c.home, null); continue; }
    const targets = g.systems.filter(s => s.owner !== null && enemies.some(e => e.id === s.owner)).sort((a, b) => sysDist(a, g.systems[c.home]) - sysDist(b, g.systems[c.home]) || a.id - b.id);
    const target = targets[0], home = idle.filter(s => s.sys === c.home);
    if (target && home.length >= (crisis ? 4 : 3) && fleetPower(g, c.id, c.home) > fleetPower(g, target.owner!, target.id) * 1.2) for (const s of home) orderMove(g, s, target.id, null);
    for (const s of idle) if (s.sys !== c.home && g.systems[s.sys].owner !== c.id && !hostile(g, c.id, g.systems[s.sys].owner ?? -1)) orderMove(g, s, c.home, null);
  }
}
/** Turns between Galactic Council elections. The rules text says 25; an earlier build waited 40, and the two are now the same on purpose.
 *  The first vote is scheduled 12 turns after the Council forms (see contact in space.ts). Later votes use this interval. */
export const COUNCIL_INTERVAL = 25;
/** The Galactic Council elects a leader every COUNCIL_INTERVAL turns. Two-thirds of the vote elects you, and from turn DIPLOMATIC_MIN_TURN that is a Diplomatic victory. */
export function councilTurn(g: GameState) {
  if (!g.council.formed || g.turn < g.council.nextVote) return; g.council.nextVote = g.turn + COUNCIL_INTERVAL;
  const voters = g.civs.filter(c => !c.human && c.alive && c.contact && !c.dormant && c.key !== "voidborn"); if (!voters.length) return;
  const weight = (id: number) => Math.max(1, civSystems(g, id).length), mine = weight(0) * (1 + (knows(g, "galacticLaw") ? 0.5 : 0) + (knows(g, "galacticUnification") ? 1 : 0));
  const rival = voters.slice().sort((a, b) => civPower(g, b) - civPower(g, a))[0]; let yes = mine, total = mine;
  for (const c of voters) { total += weight(c.id); if (c.status === "vassal" || c.status === "alliance" || (c.id !== rival.id && effectiveTrust(g, c) > 30)) yes += weight(c.id); }
  const share = yes / total, pct = (share * 100).toFixed(0), won = share >= COUNCIL_MAJORITY, seated = won && g.turn >= DIPLOMATIC_MIN_TURN;
  g.council.leader = seated ? 0 : rival.id;
  if (seated) note(g, `The Galactic Council elected you its leader with ${pct}% of the vote.`, "good");
  else if (won) note(g, `You won ${pct}% of the Council vote, but the Council will not elect you before turn ${DIPLOMATIC_MIN_TURN}. ${rival.name} leads it until then.`, "good");
  else note(g, `The Galactic Council elected ${rival.name}. You won ${pct}% of the vote; two-thirds is needed${g.turn >= DIPLOMATIC_MIN_TURN ? "" : `, and a diplomatic victory opens on turn ${DIPLOMATIC_MIN_TURN}`}.`, "info");
}
/** The late-game crisis: a warning, then an invasion from outside the galaxy. */
export function crisisTurn(g: GameState, speed: number) {
  const at = Math.round(280 * speed);
  if (!g.crisis.active && !g.crisis.defeated && g.turn >= at) {
    const far = (a: GameState["systems"][number]) => sysDist(a, g.systems[0]), rim = g.systems.filter(s => s.owner !== 0 && s.id !== 0 && !g.civs.some(c => c.home === s.id)).sort((a, b) => galaxyOf(a) - galaxyOf(b) && (galaxyOf(a) === 0 ? -1 : galaxyOf(b) === 0 ? 1 : 0) || (a.owner === null ? 0 : 1) - (b.owner === null ? 0 : 1) || far(b) - far(a) || a.id - b.id)[0]; if (!rim) return;   // in the home galaxy while any of it is not yours, otherwise beyond it
    const id = g.civs.length; g.civs.push({ id, key: "voidborn", name: "The Voidborn", color: "#ff3df2", human: false, alive: true, dormant: false, aggr: 1, sci: 0, trade: 0, expand: 0, home: rim.id, tech: 1.7, economy: 200, contact: true, trust: -100, status: "war", treaties: { trade: false, research: false, nap: false, borders: false }, warSince: g.turn, wars: g.civs.filter(c => !c.human).map(c => c.id), grievance: 0 });
    for (const c of g.civs) if (!c.human && c.id !== id && !c.wars.includes(id)) c.wars.push(id);
    rim.owner = id; rim.seen = true; for (let i = 0; i < 6; i++) spawnShip(g, id, "ai:cruiser", rim.id, null);
    g.crisis.active = true; g.crisis.civ = id; note(g, `A rift has opened at ${rim.name}${galaxyOf(rim) !== 0 ? " in " + galaxyName(g, galaxyOf(rim)) : ""}. The Voidborn are pouring through and are at war with everyone.`, "warn");
  }
  if (g.crisis.active && g.crisis.civ !== null && !g.civs[g.crisis.civ].alive) { g.crisis.active = false; g.crisis.defeated = true; note(g, "The rift has collapsed. The Voidborn incursion is over.", "good"); }
}
export { contact };
