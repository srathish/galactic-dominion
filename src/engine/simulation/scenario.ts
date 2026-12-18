import { HULLS } from "../../data/space";
import { TECH_LIST } from "../../data/technologies";
import { governorCommands } from "../ai/governor";
import { applyCommand } from "../commands/commands";
import { contact, findRoute, note, orderMove, spawnShip, sysDist } from "../space/space";
import type { GameState } from "../types";
import { newGame } from "./index";

export const SCENARIOS: Record<string, { name: string; note: string; turns: number }> = {
  explore: { name: "Exploring other stars", note: "About turn 120. An interstellar drive, several colonies, ships out among nearby stars, first contacts made.", turns: 120 },
  war: { name: "At war with another civilization", note: "About turn 200. A larger empire and a fleet, with an enemy fleet already on its way to one of your systems.", turns: 200 },
  endgame: { name: "Almost fully advanced", note: "About turn 380. Every technology researched, megastructures under way, a wide empire, and the galaxy's late threats in play.", turns: 380 }
};
/** Builds a later-game state by letting the governor play, so the middle and late game can be tried without playing up to them. */
export function makeScenario(kind: string, seed = 2026): GameState {
  const def = SCENARIOS[kind] ?? SCENARIOS.explore, g = newGame(seed, kind === "endgame" ? { galaxy: "small" } : {});
  for (let t = 0; t < def.turns && !g.defeated; t++) { for (const c of governorCommands(g)) applyCommand(g, c); if (g.event) for (const c of governorCommands(g)) applyCommand(g, c); applyCommand(g, { type: "endTurn" }); }
  for (const w of g.worlds) if (w.owner === 0) for (const s of w.settlements) s.governor = { mode: "assisted", focus: "balanced" };
  if (kind === "war") {
    const home = g.systems[0], foe = g.civs.filter(c => !c.human && c.alive && !c.dormant && c.key !== "voidborn").sort((a, b) => sysDist(g.systems[a.home], home) - sysDist(g.systems[b.home], home))[0];
    if (foe) {
      g.systems[foe.home].seen = true; contact(g, foe.id, "Border clashes"); foe.status = "war"; foe.warSince = g.turn; foe.trust = -70; foe.treaties = { trade: false, research: false, nap: false, borders: false };
      const best = g.designs.filter(d => HULLS[d.hull].role === "war").sort((a, b) => HULLS[b.hull].cost - HULLS[a.hull].cost)[0];
      if (best) for (let i = 0; i < 5; i++) spawnShip(g, 0, best.id, 0, g.worlds[0].body);
      // an enemy strike force sets out for your nearest outlying system (or for Sol if you have no other)
      const mine = g.systems.filter(s => s.owner === 0).sort((a, b) => sysDist(a, g.systems[foe.home]) - sysDist(b, g.systems[foe.home])), target = mine.find(s => s.id !== 0 && findRoute(g, foe.id, foe.home, s.id)) ?? home;
      for (let i = 0; i < 5; i++) orderMove(g, spawnShip(g, foe.id, "ai:" + (foe.tech > 1.1 ? "destroyer" : "frigate"), foe.home, null), target.id, null);
      note(g, `${foe.name} has declared war on you. A fleet is on its way to ${target.name}.`, "warn"); g.stats.wars = (g.stats.wars ?? 0) + 1;
    }
  }
  if (kind === "endgame") { for (const t of TECH_LIST) if (!g.research.known.includes(t.id)) g.research.known.push(t.id); g.research.current = null; g.research.progress = 0; g.stock.credits = Math.max(g.stock.credits, 20000); g.stock.minerals = Math.max(g.stock.minerals, 8000); }
  g.stock.credits = Math.max(g.stock.credits, 3000); g.stock.minerals = Math.max(g.stock.minerals, 1500); g.event = null;
  note(g, `Scenario loaded: ${def.name}. Your cities are set to Assisted governors; change that in each city's Governor tab.`);
  return g;
}
