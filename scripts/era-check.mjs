// Captures Earth's capital in each scenario to compare how buildings look across eras.
import puppeteer from "puppeteer-core";
const url = "http://localhost:4173/";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--window-size=1280,800"] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 800 });
const errors = []; page.on("pageerror", e => errors.push(e.message.slice(0, 300)));
await page.setRequestInterception(true); page.on("request", r => (r.url().startsWith(url) ? r.continue() : r.abort()));
await page.goto(url, { waitUntil: "load", timeout: 60000 }); const wait = ms => new Promise(r => setTimeout(r, ms)); await wait(4000);
for (const k of ["explore", "war", "endgame"]) {
  await page.evaluate(k => window.__dominion.store.getState().startScenario(k), k); await wait(4000);
  await page.evaluate(() => { const st = window.__dominion.store.getState(); st.goTo("surface", 0); }); await wait(2500);
  await page.evaluate(() => { const st = window.__dominion.store.getState(); st.focusTile(st.game.worlds[0].settlements[0].tile, true); }); await wait(5000);
  await page.screenshot({ path: `shots/era-${k}.jpg`, type: "jpeg", quality: 85 }); console.log(k, await page.evaluate(() => window.__dominion.store.getState().game.research.known.length));
}
console.log("errors", JSON.stringify(errors)); await browser.close();
