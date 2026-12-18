import puppeteer from "puppeteer-core";
const url = "http://localhost:4173/";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 900 });
const errors = []; page.on("pageerror", e => errors.push(e.message));
await page.setRequestInterception(true); page.on("request", r => (r.url().startsWith(url) ? r.continue() : r.abort()));
await page.goto(url, { waitUntil: "load" }); const wait = ms => new Promise(r => setTimeout(r, ms)); await wait(4000);
const click = (sel, text) => page.evaluate((sel, text) => { const el = [...document.querySelectorAll(sel)].find(b => b.textContent.includes(text)); if (!el || el.disabled) return false; el.click(); return true; }, sel, text);
await page.evaluate(() => document.querySelector('[aria-label="Save, load and settings"]').click()); await wait(400);
const out = { clicked: await click(".sheet .btn.choice", "At war") }; await wait(6000);
out.state = await page.evaluate(() => { const s = window.__dominion.store.getState(); return { scale: s.scale, turn: s.game.turn, war: s.game.civs.filter(c => c.status === "war").map(c => c.name), labels: [...document.querySelectorAll("#labels .city-label")].filter(e => e.style.display !== "none").length }; });
await page.screenshot({ path: "shots/12-war-scenario.jpg", type: "jpeg", quality: 80 });
for (let i = 0; i < 8; i++) { await page.keyboard.press("Space"); await wait(400); await page.evaluate(() => { const b = document.querySelector(".modal.top .btn.choice:not(:disabled)"); if (b) b.click(); }); }
await page.evaluate(() => window.__dominion.store.getState().setPanel("military")); await wait(700); await page.screenshot({ path: "shots/13-military.jpg", type: "jpeg", quality: 80 });
out.after = await page.evaluate(() => { const g = window.__dominion.store.getState().game; return { turn: g.turn, battles: g.battles.length, playerBattles: g.battles.filter(b => b.a === 0 || b.b === 0).length, defeated: g.defeated }; });
out.errors = errors; console.log(JSON.stringify(out)); await browser.close();
