// Click-through sweep: presses every button it can find and clicks around the 3D view at each scale, in several game states, and reports any page error or blank screen.
import puppeteer from "puppeteer-core";
const url = "http://localhost:4173/";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--window-size=900,600"] });
const page = await browser.newPage(); await page.setViewport({ width: 900, height: 600 });
let errors = []; page.on("pageerror", e => errors.push(e.message.slice(0, 400)));
page.on("console", m => { if (m.type() === "error" && !/ERR_FAILED|404|GPU stall|WebGL/.test(m.text())) errors.push("console: " + m.text().slice(0, 300)); });
await page.setRequestInterception(true); page.on("request", r => (r.url().startsWith(url) ? r.continue() : r.abort()));
await page.goto(url, { waitUntil: "load", timeout: 60000 });
const wait = ms => new Promise(r => setTimeout(r, ms)), found = [];
let seedR = 7; const rnd = () => (seedR = (seedR * 16807) % 2147483647) / 2147483647;
const SKIP = /Start a new|New game|Load|Jump ahead|Exploring|At war|Save|Close|Scrap|Declare war|Demand|Sanction/i;
const check = async what => { const blank = await page.evaluate(() => !document.querySelector(".game canvas")); if (errors.length || blank) { found.push({ what, blank, errors: errors.slice(0, 2) }); console.log("BUG", what, blank, JSON.stringify(errors.slice(0, 2))); errors = []; if (blank) { await page.reload({ waitUntil: "load" }); await wait(4000); return false; } } return true; };
const pressAll = async (scope, tag) => {
  const n = await page.evaluate(s => document.querySelectorAll(s + " button").length, scope);
  for (let i = 0; i < Math.min(n, 60); i++) {
    const text = await page.evaluate((s, i, skip) => { const b = document.querySelectorAll(s + " button")[i]; if (!b || b.disabled || new RegExp(skip, "i").test(b.textContent)) return null; b.click(); return b.textContent.slice(0, 40); }, scope, i, SKIP.source);
    if (text === null) continue; await wait(120);
    // answer any event so the game can go on
    if (!(await check(`${tag}: button "${text}"`))) return;
  }
};
const clicks = async (tag, k) => { for (let i = 0; i < k; i++) { const x = 330 + rnd() * 300, y = 120 + rnd() * 300; await page.mouse.move(x, y); await page.mouse.click(x, y); await wait(350); await pressAll(".panel.select", tag + " panel after click"); if (rnd() < 0.3) await page.mouse.click(x, y, { clickCount: 2 }); if (!(await check(`${tag}: canvas click ${Math.round(x)},${Math.round(y)}`))) return; } };
const resolve = () => page.evaluate(() => { const b = document.querySelector(".modal.top .btn"); if (b) b.click(); });
const run = async (name, setup) => {
  await page.evaluate(setup); await wait(2500); await resolve(); await check(name + ": setup");
  for (const scale of ["surface", "system", "galaxy"]) {
    await page.evaluate(s => { const st = window.__dominion.store.getState(); const w = st.game.worlds.find(w => w.owner === 0); if (s === "surface" && !w) return; st.goTo(s, s === "surface" ? w.id : s === "system" ? 0 : undefined); }, scale); await wait(2500);
    console.log("scale", scale); await clicks(`${name}/${scale}`, 5);
    await pressAll(".panel", `${name}/${scale} panels`);
    await page.evaluate(() => { const st = window.__dominion.store.getState(); const mine = st.game.ships.filter(s => s.civ === 0 && !s.transit); if (mine.length) { st.selectShips?.(mine.slice(0, 3).map(s => s.id)); st.setMoveMode?.(true); } }); await wait(300);
    await page.evaluate(() => { const l = [...document.querySelectorAll("#labels .city-label")]; if (l.length) l[l.length - 1].click(); }); await wait(300); await check(`${name}/${scale}: move by label`);
    await pressAll(".panel", `${name}/${scale} panels with ships`);
  }
  for (const p of ["empire", "economy", "government", "diplomacy", "military", "exploration", "research", "help"]) {
    await page.evaluate(p => { const st = window.__dominion.store.getState(); if (st.panel !== p) st.setPanel(p); }, p); await wait(400); console.log("panel", p); await check(`${name}: open ${p}`);
    await pressAll(".modal .sheet", `${name}/${p}`); await pressAll(".modal .sheet", `${name}/${p} second pass`);
    await page.evaluate(() => window.__dominion.store.getState().setPanel(null));
  }
  for (let i = 0; i < 6; i++) { await resolve(); await page.keyboard.press("Space"); await wait(500); await resolve(); await check(`${name}: end turn ${i}`); }
  console.log("done", name, "turn", await page.evaluate(() => window.__dominion.store.getState().game.turn));
};
await wait(4000);
const RUNS = { new: ["new game", () => window.__dominion.store.getState().startNew(11)], t60: ["turn 60", () => { window.__dominion.store.getState().startNew(12); window.__dominion.autoplay(60); }], explore: ["exploring", () => window.__dominion.store.getState().startScenario("explore")], war: ["war", () => window.__dominion.store.getState().startScenario("war")], late: ["late", () => { window.__dominion.store.getState().startScenario("war"); window.__dominion.autoplay(130); }] };
await run(...RUNS[process.argv[2]]);
console.log("FOUND", JSON.stringify(found, null, 1));
await browser.close();
