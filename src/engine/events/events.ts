import { peacePrice, takeCivWorlds } from "../diplomacy/diplomacy";
import { AI_CLASSES, contact, knows, note, roll, spawnShip, sysDist } from "../space/space";
import type { GameState } from "../types";

export interface EventChoice { label: string; note: string; can?: (g: GameState) => boolean; run: (g: GameState, data: number) => void; }
export interface EventDef { id: string; title: string; text: (g: GameState, data: number) => string; when?: (g: GameState) => boolean; choices: EventChoice[]; }
const colonies = (g: GameState) => g.worlds.reduce((a, w) => a + (w.owner === 0 ? w.settlements.length : 0), 0);
/** Give a civilization its home system back, including the worlds and bodies conquest had just taken. Setting only the system left the homeworld marked as yours. */
function restoreHomeSystem(g: GameState, civId: number) {
  const c = g.civs[civId]; if (!c) return;
  const sys = g.systems[c.home]; if (!sys) return;
  sys.owner = civId; c.alive = true;
  for (const id of sys.bodies) {
    if (id === 0) continue;
    const b = g.bodies[id]; if (!b) continue;
    if (b.owner === 0) b.owner = civId;
    if (b.world !== null) { const w = g.worlds[b.world]; if (w && w.owner === 0) w.owner = civId; }
  }
}
/** Events come from the state of the simulation and always offer a choice. */
export const EVENTS: EventDef[] = [
  { id: "asteroid", title: "Asteroid on a collision course", when: g => g.turn >= 8, text: () => "Astronomers have found a 400-metre asteroid that will strike Earth within the decade. There is time to act.",
    choices: [
      { label: "Deflect it with a rocket mission", note: "Costs 150 credits. +40 influence. Needs Reusable rockets.", can: g => knows(g, "reusableRockets") && g.stock.credits >= 150, run: g => { g.stock.credits -= 150; g.stock.influence += 40; note(g, "The deflection mission succeeded. The world watched.", "good"); } },
      { label: "Fund a permanent planetary defense programme", note: "Costs 300 credits. A large push toward Orbital defense.", can: g => g.stock.credits >= 300, run: g => { g.stock.credits -= 300; g.research.progress += 180; g.stability += 3; } },
      { label: "Evacuate the impact zone", note: "No cost. -6 stability.", run: g => { g.stability -= 6; note(g, "The impact zone was evacuated in time. Confidence in the government is shaken.", "warn"); } }] },
  { id: "breakthrough", title: "A scientific breakthrough", when: g => g.turn >= 14, text: () => "A research team has results that could be developed in several directions. Funding can only follow one.",
    choices: [
      { label: "Pure research", note: "+200 research.", run: g => { g.research.progress += 200; } },
      { label: "License it to industry", note: "+350 credits.", run: g => { g.stock.credits += 350; } },
      { label: "Open it to the public", note: "+120 culture, +3 stability.", run: g => { g.stock.culture += 120; g.stability += 3; } }] },
  { id: "alienSignal", title: "A signal from deep space", when: g => g.turn >= 30 && !g.civs.some(c => !c.human && c.contact), text: () => "A narrow-band signal is repeating from beyond the solar system. It is not natural.",
    choices: [
      { label: "Answer it", note: "Makes contact with the nearest civilization. They will know where you are.", run: g => { const c = g.civs.filter(x => !x.human && x.alive && !x.dormant).sort((a, b) => sysDist(g.systems[a.home], g.systems[0]) - sysDist(g.systems[b.home], g.systems[0]))[0]; if (c) { g.systems[c.home].seen = true; contact(g, c.id, "You answered their signal"); if (c.aggr > 0.7) c.trust -= 10; } } },
      { label: "Listen and learn", note: "+180 research.", run: g => { g.research.progress += 180; } },
      { label: "Stay silent", note: "+4 stability.", run: g => { g.stability += 4; } }] },
  { id: "aiRights", title: "The machines ask a question", when: g => knows(g, "agi") && g.evolution !== "synthetic", text: () => "Your artificial minds have formally asked what they are to you: tools, citizens or something else.",
    choices: [
      { label: "Citizens", note: "+6 stability, +150 culture.", run: g => { g.stability += 6; g.stock.culture += 150; } },
      { label: "Tools, under strict limits", note: "+300 research, -7 stability.", run: g => { g.research.progress += 300; g.stability -= 7; } },
      { label: "Partners in a shared future", note: "+80 influence. Machine paths look kindly on you.", run: g => { g.stock.influence += 80; } }] },
  { id: "independence", title: "A colony demands self-rule", when: g => colonies(g) >= 5 && g.stability < 48, text: () => "A distant colony has convened its own assembly and is asking for autonomy.",
    choices: [
      { label: "Grant autonomy", note: "Costs 60 influence. +10 stability.", can: g => g.stock.influence >= 60, run: g => { g.stock.influence -= 60; g.stability += 10; } },
      { label: "Send administrators and aid", note: "Costs 300 credits. +5 stability.", can: g => g.stock.credits >= 300, run: g => { g.stock.credits -= 300; g.stability += 5; } },
      { label: "Refuse", note: "-8 stability.", run: g => { g.stability -= 8; } }] },
  { id: "crisisWarning", title: "Strange readings at the rim", when: g => g.turn >= 265 && !g.crisis.warned, text: () => "Sensors at the edge of the galaxy show space itself thinning. Something is pressing through from outside. You have perhaps fifteen turns.",
    choices: [
      { label: "Build a home fleet now", note: "Costs 500 credits. Two of your best warships at Sol.", can: g => g.stock.credits >= 500 && g.designs.some(d => AI_CLASSES.includes(d.hull)), run: g => { g.stock.credits -= 500; const best = g.designs.filter(d => AI_CLASSES.includes(d.hull)).sort((a, b) => AI_CLASSES.indexOf(b.hull) - AI_CLASSES.indexOf(a.hull))[0]; for (let i = 0; i < 2; i++) spawnShip(g, 0, best.id, 0, null); } },
      { label: "Study the phenomenon", note: "+400 research.", run: g => { g.research.progress += 400; } },
      { label: "Warn the other civilizations", note: "+10 trust with everyone you have met.", run: g => { for (const c of g.civs) if (!c.human && c.contact) c.trust += 10; } }] },
  { id: "dormantAI", title: "A sleeping mind", text: (g, d) => `The machine intelligence in orbit at ${g.systems[d].name} is intact. Its builders are long gone.`,
    choices: [
      { label: "Wake it", note: "+600 research. It may not like what it finds.", run: (g, d) => { g.research.progress += 600; if (roll(g, d, 51) < 0.3) { g.stability -= 10; note(g, "The awakened mind broadcast its contempt for its discoverers to every screen on Earth.", "warn"); } } },
      { label: "Leave it asleep", note: "+60 influence.", run: g => { g.stock.influence += 60; } },
      { label: "Dismantle it for parts", note: "+500 minerals.", run: g => { g.stock.minerals += 500; } }] },
  { id: "artifact", title: "An artifact no one understands", text: (g, d) => `The object recovered at ${g.systems[d].name} resists every analysis so far.`,
    choices: [
      { label: "Study it in secret", note: "+450 research.", run: g => { g.research.progress += 450; } },
      { label: "Sell it", note: "+900 credits.", run: g => { g.stock.credits += 900; } },
      { label: "Share it with everyone", note: "+12 trust with every civilization you have met.", run: g => { for (const c of g.civs) if (!c.human && c.contact) c.trust += 12; } }] },
  { id: "peaceOffer", title: "An offer to end the war", text: (g, d) => `${g.civs[d].name} believes it is winning, but war is expensive. Their envoy offers peace if you pay ${Math.round(peacePrice(g.civs[d]) * 0.7)} credits.`,
    choices: [
      { label: "Pay and make peace", note: "The war ends at once.", can: (g) => g.event !== null && g.stock.credits >= Math.round(peacePrice(g.civs[g.event.data]) * 0.7), run: (g, d) => { const c = g.civs[d]; g.stock.credits -= Math.round(peacePrice(c) * 0.7); c.status = "peace"; c.trust = Math.max(c.trust, -15); note(g, `Peace with ${c.name}.`, "good"); } },
      { label: "Offer a white peace instead", note: "No payment. They accept only if the war has gone on long enough.", run: (g, d) => { const c = g.civs[d]; if (g.turn - c.warSince >= 15) { c.status = "peace"; c.trust = Math.max(c.trust, -25); note(g, `${c.name} accepted peace without payment.`, "good"); } else note(g, `${c.name} rejected your counter-offer.`); } },
      { label: "Refuse", note: "The war goes on.", run: () => {} }] },
  { id: "request", title: "A request from abroad", text: (g, d) => `${g.civs[d].name} is short of raw materials and asks for 150 minerals. They would remember the favour.`,
    choices: [
      { label: "Send the minerals", note: "Costs 150 minerals. +15 trust.", can: g => g.stock.minerals >= 150, run: (g, d) => { g.stock.minerals -= 150; g.civs[d].trust = Math.min(100, g.civs[d].trust + 15); } },
      { label: "Sell them instead", note: "Costs 150 minerals. +450 credits, +3 trust.", can: g => g.stock.minerals >= 150, run: (g, d) => { g.stock.minerals -= 150; g.stock.credits += 450; g.civs[d].trust += 3; } },
      { label: "Decline", note: "-5 trust.", run: (g, d) => { g.civs[d].trust -= 5; } }] },
  { id: "tradeOffer", title: "A trade proposal", text: (g, d) => `Merchants of ${g.civs[d].name} want something you have. They offer 600 credits for 200 minerals, or a share of their research for 60 influence.`,
    choices: [
      { label: "Sell 200 minerals", note: "+600 credits, +4 trust.", can: g => g.stock.minerals >= 200, run: (g, d) => { g.stock.minerals -= 200; g.stock.credits += 600; g.civs[d].trust += 4; } },
      { label: "Trade influence for research", note: "Costs 60 influence. +350 research, +4 trust.", can: g => g.stock.influence >= 60, run: (g, d) => { g.stock.influence -= 60; g.research.progress += 350; g.civs[d].trust += 4; } },
      { label: "No deal", note: "Nothing changes.", run: () => {} }] },
  { id: "conquest", title: "A homeworld has fallen", text: (g, d) => `You hold the home system of ${g.civs[d].name}. What becomes of them?`,
    choices: [
      { label: "Annex everything", note: "All their systems become yours. -12 stability.", run: (g, d) => { takeCivWorlds(g, d, 0); g.civs[d].alive = false; g.ships = g.ships.filter(x => x.civ !== d); g.stability -= 12; note(g, `${g.civs[d].name} has been annexed.`); } },
      { label: "Install a puppet government", note: "They become your vassal and pay tribute.", run: (g, d) => { const c = g.civs[d]; c.status = "vassal"; c.treaties.trade = true; c.trust = 0; restoreHomeSystem(g, d); } },
      { label: "Release them", note: "Peace, +40 trust and +100 influence.", run: (g, d) => { const c = g.civs[d]; c.status = "peace"; c.trust = Math.max(c.trust, 0) + 40; g.stock.influence += 100; restoreHomeSystem(g, d); } }] }
];
export const EVENT_BY_ID: Record<string, EventDef> = Object.fromEntries(EVENTS.map(e => [e.id, e]));
/** Raises at most one new event per turn, and never while another is waiting for an answer. */
export function triggerEvents(g: GameState) {
  if (g.event) return;
  for (const e of EVENTS) if (e.when && !g.fired.includes(e.id) && e.when(g)) { g.fired.push(e.id); g.event = { id: e.id, data: 0 }; if (e.id === "crisisWarning") g.crisis.warned = true; note(g, `Decision needed: ${e.title}.`, "warn"); return; }
}
export function resolveEvent(g: GameState, choice: number): string | null {
  if (!g.event) return "No decision is waiting."; const def = EVENT_BY_ID[g.event.id], c = def?.choices[choice]; if (!c) return "No such choice."; if (c.can && !c.can(g)) return "You cannot afford that choice.";
  const data = g.event.data; g.event = null; c.run(g, data); g.stability = Math.max(0, Math.min(100, g.stability)); return null;
}
