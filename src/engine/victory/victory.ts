import type { Economy } from "../economy/economy";
import { knows, note } from "../space/space";
import type { GameState } from "../types";
import { galaxyOf } from "../types";

/** A winning Council vote before this turn does not elect you. Diplomatic victory was arriving on the first ballot, around the time the Council formed. */
export const DIPLOMATIC_MIN_TURN = 300;
/** Share of the Council vote needed to be elected its leader. */
export const COUNCIL_MAJORITY = 2 / 3;
export const VICTORIES: Record<string, { name: string; how: string }> = {
  domination: { name: "Domination", how: "Every other major civilization is conquered or your vassal." },
  scientific: { name: "Scientific", how: "Complete the Unified theory of everything." },
  economic: { name: "Economic", how: "With Galactic markets, out-earn every other civilization combined for 30 turns." },
  diplomatic: { name: "Diplomatic", how: `From turn ${DIPLOMATIC_MIN_TURN}, be elected leader of the Galactic Council with two-thirds of the vote.` },
  cultural: { name: "Cultural", how: "Accumulate overwhelming culture." },
  ascension: { name: "Technological Ascension", how: "Choose an ascension path and complete the transformation." },
  megastructure: { name: "Megastructure", how: "Finish three megastructures, one of them a Dyson sphere." },
  dimensional: { name: "Dimensional", how: "Complete the Genesis gate." },
  survival: { name: "Survival", how: "Defeat the Voidborn incursion." }
};
/** Culture needed for a Cultural victory. */
/** The rivals that count toward victories: the major civilizations of the home galaxy. Other galaxies are a later frontier, not a condition. */
export const homeRivals = (g: GameState) => g.civs.filter(c => !c.human && !c.dormant && c.key !== "voidborn" && galaxyOf(g.systems[c.home]) === 0);
export const cultureGoal = (g: GameState) => 40000 + 10000 * g.civs.filter(c => !c.human && c.alive && c.key !== "voidborn" && galaxyOf(g.systems[c.home]) === 0).length;
/** Checks every victory condition. Play continues after any of them. */
export function checkVictories(g: GameState, eco: Economy) {
  const win = (id: string) => { if (!g.victories.includes(id)) { g.victories.push(id); g.stats["victory:" + id] = g.turn; note(g, `${VICTORIES[id].name} victory achieved. You may keep playing.`, "good"); } };
  const rivals = homeRivals(g);
  if (rivals.length && rivals.some(c => c.contact) && rivals.every(c => !c.alive || c.status === "vassal")) win("domination");
  if (knows(g, "unifiedTheory")) win("scientific");
  const others = g.civs.reduce((a, c) => a + (!c.human && c.alive && galaxyOf(g.systems[c.home]) === 0 ? c.economy : 0), 0);
  g.econLead = knows(g, "galacticMarkets") && eco.net.credits > others ? g.econLead + 1 : 0; if (g.econLead >= 30) win("economic");
  if (g.council.leader === 0 && g.turn >= DIPLOMATIC_MIN_TURN) win("diplomatic");
  if (g.stock.culture >= cultureGoal(g)) win("cultural");
  if (g.evolution && g.evolution !== "traditional") { g.ascension = Math.min(100, g.ascension + 0.1 + eco.net.science / 12000); if (g.ascension >= 100) win("ascension"); }
  const done = g.systems.flatMap(s => (s.owner === 0 ? s.megas.filter(m => m.done).map(m => m.id) : []));
  if (done.length >= 3 && done.includes("dysonSphere")) win("megastructure");
  if (done.includes("genesisGate")) win("dimensional");
  if (g.crisis.defeated) win("survival");
}
