// Opens the built game in headless Chrome, plays it, and captures every scale and the main screens.
// Usage: npm run build && npx vite preview --port 4173 &  then  node scripts/screenshot.mjs
import puppeteer from "puppeteer-core";
const url = process.argv[2] ?? "http://localhost:4173/";
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--window-size=1440,900"] });
const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 900 });
const errors = []; page.on("console", m => { if (m.type() === "error" && !m.text().includes("ERR_FAILED") && !m.text().includes("404")) errors.push(m.text().slice(0, 300)); }); page.on("pageerror", e => errors.push("PAGEERROR " + e.message.slice(0, 300)));
await page.setRequestInterception(true); page.on("request", r => (r.url().startsWith(url) ? r.continue() : r.abort()));
await page.goto(url, { waitUntil: "load", timeout: 60000 });
const wait = ms => new Promise(r => setTimeout(r, ms)), shot = async name => { await page.screenshot({ path: `shots/${name}.jpg`, type: "jpeg", quality: 80 }); console.log("shot", name); };
const st = fn => page.evaluate(fn), clickText = (sel, text) => page.evaluate((sel, text) => { const el = [...document.querySelectorAll(sel)].find(b => b.textContent.includes(text)); if (el) el.click(); return !!el; }, sel, text);
await wait(5000); await shot("01-earth-2026");
await clickText(".select .btn", "Unity"); await wait(2500); await shot("02-capital-selected");
await page.keyboard.press("r"); await wait(1200); await shot("03-technology-web"); await page.keyboard.press("Escape");
console.log("turn after 30:", await st(() => window.__dominion.autoplay(30))); await wait(2500); await shot("04-earth-after-30-turns");
await st(() => window.__dominion.store.getState().goTo("system", 0)); await wait(3500); await st(() => { const g = window.__dominion.store.getState(); g.selectBody(g.game.bodies.find(b => b.name === "Moon").id); }); await wait(800); await shot("05-sol-system");
const colony = await st(() => { const g = window.__dominion.store.getState().game; const w = g.worlds.find(x => x.id > 0 && x.owner === 0); if (w) window.__dominion.store.getState().goTo("surface", w.id); return w ? g.bodies[w.body].name : null; });
console.log("first colony world:", colony); if (colony) { await wait(4000); await shot("06-colony-surface"); }
console.log("turn after 120:", await st(() => window.__dominion.autoplay(90)));
await st(() => window.__dominion.store.getState().goTo("galaxy")); await wait(4000); await shot("07-galaxy");
await st(() => window.__dominion.store.getState().setPanel("diplomacy")); await wait(800); await shot("08-diplomacy"); await st(() => window.__dominion.store.getState().setPanel("empire")); await wait(800); await shot("09-empire"); await st(() => window.__dominion.store.getState().setPanel(null));
await st(() => window.__dominion.store.getState().goTo("system", 0)); await wait(3500); await shot("10-sol-turn-120");
await st(() => window.__dominion.store.getState().goTo("surface", 0)); await wait(4000); await shot("11-earth-turn-120");
const summary = await st(() => { const g = window.__dominion.store.getState().game; return { turn: g.turn, worlds: g.worlds.filter(w => w.owner === 0).length, ships: g.ships.filter(s => s.civ === 0).length, techs: g.research.known.length, contacts: g.civs.filter(c => !c.human && c.contact).length, megas: g.systems.reduce((a, s) => a + s.megas.length, 0), event: g.event?.id ?? null }; });
console.log(JSON.stringify(summary), "errors", JSON.stringify(errors.slice(0, 6)));
await browser.close();
