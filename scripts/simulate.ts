/** Headless campaign runner. Usage: npm run sim -- --seeds 1,2,3 --turns 300 --galaxy tiny */
import { newGame } from "../src/engine/simulation";
import { applyCommand } from "../src/engine/commands/commands";
import { governorCommands } from "../src/engine/ai/governor";
import { computeEconomy, kardashev } from "../src/engine/economy/economy";
import { calendar } from "../src/engine/calendar/calendar";

const arg = (k: string, d: string) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const seeds = arg("seeds", "1,2,3,4,5,6").split(",").map(Number), turns = Number(arg("turns", "300")), galaxy = arg("galaxy", "tiny");
console.log("seed | launch | survey | colony | interstellar | contact | techs | colonies | outposts | megas | ships | wars | battles | K | stability | credits | victories | rejected | ms/turn | year");
for (const seed of seeds) {
  const g = newGame(seed, { galaxy }); let rejected = 0; const t0 = performance.now();
  for (let t = 0; t < turns && !g.defeated; t++) { for (const c of governorCommands(g)) if (applyCommand(g, c)) rejected++; if (g.event) for (const c of governorCommands(g)) applyCommand(g, c); if (applyCommand(g, { type: "endTurn" })) break; }
  const eco = computeEconomy(g), st = g.stats, v = (k: string) => st[k] ?? "-";
  const vt = Object.keys(st).filter(k => k.startsWith("victory:")).map(k => k.slice(8, 12) + "@" + st[k]).join(" ");
  console.log([seed, v("firstLaunch"), v("firstSurvey"), v("firstColony"), v("firstInterstellar"), v("firstContact"), g.research.known.length, eco.settlements.length, g.bodies.filter(b => b.outpost && b.owner === 0).length,
    g.systems.reduce((a, s) => a + s.megas.filter(m => m.done).length, 0), g.ships.filter(s => s.civ === 0).length, v("wars"), v("battles"), kardashev(g, eco).toFixed(2), g.stability.toFixed(0), g.stock.credits.toFixed(0),
    (vt || "none") + (g.defeated ? " DEFEATED@" + g.turn : "") + (g.crisis.defeated ? " crisis-beaten" : g.crisis.active ? " crisis-active" : ""), rejected, ((performance.now() - t0) / g.turn).toFixed(1), calendar(g.turn, g.speed).year].join(" | "));
}
