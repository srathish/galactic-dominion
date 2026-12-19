/** War campaign runner: plays peacefully, then declares war on the strongest rival met and records how the war goes.
 *  Usage: npx tsx scripts/war-sim.ts --seeds 1,2,3,4 --peace 200 --war 120 --galaxy small */
import { newGame } from "../src/engine/simulation";
import { applyCommand } from "../src/engine/commands/commands";
import { governorCommands } from "../src/engine/ai/governor";
import { civPower, playerPower } from "../src/engine/diplomacy/diplomacy";
import { HULLS } from "../src/data/space";
import { designOf } from "../src/engine/space/space";

const arg = (k: string, d: string) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const seeds = arg("seeds", "1,2,3,4").split(",").map(Number), peace = +arg("peace", "200"), war = +arg("war", "120"), galaxy = arg("galaxy", "small");
console.log("seed | foe | power you/them at war | battles | your losses | their losses | captured by you/them | systems taken/lost | defeated | your warships at end");
for (const seed of seeds) {
  const g = newGame(seed, { galaxy }); const step = () => { for (const c of governorCommands(g)) applyCommand(g, c); if (g.event) for (const c of governorCommands(g)) applyCommand(g, c); applyCommand(g, { type: "endTurn" }); };
  for (let t = 0; t < peace && !g.defeated; t++) step();
  const met = g.civs.filter(c => !c.human && c.alive && c.contact && !c.dormant).sort((a, b) => civPower(g, b) - civPower(g, a)), foe = met[0];
  if (!foe) { console.log(`${seed} | nobody met by turn ${peace}`); continue; }
  applyCommand(g, { type: "diplomacy", civ: foe.id, action: "war" });
  const pw = `${playerPower(g).toFixed(0)}/${civPower(g, foe).toFixed(0)}`, ownedBefore = new Set(g.systems.filter(s => s.owner === 0).map(s => s.id)), foeBefore = new Set(g.systems.filter(s => s.owner === foe.id).map(s => s.id));
  let battles = 0, mine = 0, theirs = 0, capYou = 0, capThem = 0; const seen = new Set<string>();
  for (let t = 0; t < war && !g.defeated; t++) {
    for (const s of g.ships) if (s.civ === 0 && HULLS[designOf(g, s.design).hull].role === "war") s.auto = true;   // the player's warships defend on Auto
    if (foe.status !== "war") applyCommand(g, { type: "diplomacy", civ: foe.id, action: "war" });                 // stay at war for the test
    step();
    for (const r of g.battles) { const k = `${r.turn}:${r.sys}:${r.a}:${r.b}`; if (seen.has(k) || (r.a !== 0 && r.b !== 0)) continue; seen.add(k); battles++;
      const youA = r.a === 0; mine += youA ? r.aLost : r.bLost; theirs += youA ? r.bLost : r.aLost; const cap = (r as { captured?: number }).captured ?? 0; if (cap) { if (r.winner === 0) capYou += cap; else capThem += cap; } }
  }
  const taken = g.systems.filter(s => s.owner === 0 && foeBefore.has(s.id)).length, lost = [...ownedBefore].filter(id => g.systems[id].owner !== 0).length;
  const warships = g.ships.filter(s => s.civ === 0 && HULLS[designOf(g, s.design).hull].role === "war").length;
  console.log([seed, foe.name, pw, battles, mine, theirs, `${capYou}/${capThem}`, `${taken}/${lost}`, g.defeated ? `yes, turn ${g.turn}` : "no", warships].join(" | "));
}
