// Loads the "Almost fully advanced" scenario in the browser and captures the galaxy, Sol system and Earth.
import puppeteer from "puppeteer-core";
const url = "http://localhost:4173/";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--window-size=1280,800"] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 800 });
const errors = []; page.on("pageerror", e => errors.push(e.message.slice(0, 300)));
await page.setRequestInterception(true); page.on("request", r => (r.url().startsWith(url) ? r.continue() : r.abort()));
await page.goto(url, { waitUntil: "load", timeout: 60000 }); const wait = ms => new Promise(r => setTimeout(r, ms)); await wait(4000);
await page.evaluate(() => { const st = window.__dominion.store.getState(); st.setPanel("system"); }); await wait(500);
console.log("button:", await page.evaluate(() => { const b = [...document.querySelectorAll(".btn.choice")].find(b => /Almost fully advanced/.test(b.textContent)); if (b) b.click(); return !!b; })); await wait(6000);
console.log(JSON.stringify(await page.evaluate(() => { const s = window.__dominion.store.getState(), g = s.game; return { turn: g.turn, scale: s.scale, techs: g.research.known.length, panel: s.panel }; })));
await page.screenshot({ path: "shots/eg-galaxy.jpg", type: "jpeg", quality: 85 });
await page.evaluate(() => window.__dominion.store.getState().goTo("system", 0)); await wait(4000); await page.screenshot({ path: "shots/eg-sol.jpg", type: "jpeg", quality: 85 });
await page.evaluate(() => window.__dominion.store.getState().goTo("surface", 0)); await wait(5000); await page.screenshot({ path: "shots/eg-earth.jpg", type: "jpeg", quality: 85 });
for (let i = 0; i < 5; i++) { await page.evaluate(() => document.querySelector(".modal.top .btn")?.click()); await page.keyboard.press("Space"); await wait(700); }
console.log("turn after 5 presses", await page.evaluate(() => window.__dominion.store.getState().game.turn), "errors", JSON.stringify(errors)); await browser.close();
