// Checks the colony ship manager: eight colony ships, pick one destination from the list, automate the rest, play on.
import puppeteer from "puppeteer-core";
const url = "http://localhost:4173/";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--window-size=1280,800"] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 800 });
const errors = []; page.on("pageerror", e => errors.push(e.message.slice(0, 300)));
await page.setRequestInterception(true); page.on("request", r => (r.url().startsWith(url) ? r.continue() : r.abort()));
await page.goto(url, { waitUntil: "load", timeout: 60000 }); const wait = ms => new Promise(r => setTimeout(r, ms)); await wait(4000);
const count = () => page.evaluate(() => { const g = window.__dominion.store.getState().game; return { turn: g.turn, colonyShips: g.ships.filter(s => s.civ === 0 && s.design === "colony").length, auto: g.ships.filter(s => s.auto).length, settling: g.ships.filter(s => s.settle).length, colonies: g.worlds.filter(w => w.id > 0 && w.owner === 0).reduce((n, w) => n + w.settlements.length, 0), worlds: g.worlds.filter(w => w.id > 0 && w.owner === 0).length }; });
await page.evaluate(() => { const st = window.__dominion.store; st.getState().startScenario("explore"); const g = structuredClone(st.getState().game); if (!g.designs.some(d => d.id === "colony")) g.designs.push({ id: "colony", name: "Colony ship", hull: "colony", weapon: null, defense: null, engine: 1 }); const earth = g.bodies.find(b => b.name === "Earth"); let id = Math.max(0, ...g.ships.map(s => s.id)) + 1; for (let i = 0; i < 8; i++) g.ships.push({ id: id++, civ: 0, design: "colony", hp: 40, sys: 0, body: earth.id, route: [], eta: 0, transit: false, destBody: null, inSysEta: 0 }); st.setState({ game: g }); });
await wait(1500); console.log("start", JSON.stringify(await count()));
console.log("alert:", await page.evaluate(() => [...document.querySelectorAll(".pend")].map(b => b.textContent).find(t => /colony ship/.test(t)) ?? null));
await page.evaluate(() => [...document.querySelectorAll(".pend")].find(b => /colony ship/.test(b.textContent))?.click()); await wait(800);
console.log("rows:", await page.evaluate(() => document.querySelectorAll(".fleet-list li").length), "options for ship 1:", await page.evaluate(() => [...document.querySelector(".fleet-list select").options].map(o => o.textContent).slice(0, 6)));
await page.screenshot({ path: "shots/colony-fleet.jpg", type: "jpeg", quality: 85 });
const val = await page.evaluate(() => document.querySelector(".fleet-list select").options[2]?.value ?? document.querySelector(".fleet-list select").options[1].value);
await page.select(".fleet-list select", val); await wait(500); console.log("after choosing a destination", JSON.stringify(await count()), await page.evaluate(() => document.querySelector(".fleet-list li span").textContent));
await page.evaluate(() => [...document.querySelectorAll(".fleet .btn")].find(b => /Automate all/.test(b.textContent))?.click()); await wait(500); console.log("after automate all", JSON.stringify(await count()));
await page.evaluate(() => window.__dominion.store.getState().setPanel(null));
for (const n of [3, 5, 10, 15]) { await page.evaluate(n => window.__dominion.autoplay(n), n); await wait(600); console.log(JSON.stringify(await count())); }
console.log("where:", await page.evaluate(() => { const g = window.__dominion.store.getState().game; return g.worlds.filter(w => w.id > 0 && w.owner === 0).map(w => g.bodies[w.body].name + " (" + g.systems[g.bodies[w.body].system].name + "): " + w.settlements.length).join("; "); }));
console.log("errors", JSON.stringify(errors)); await browser.close();
