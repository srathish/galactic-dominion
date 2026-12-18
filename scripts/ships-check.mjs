// Opens the Ships list in the war scenario, clicks a group, and captures the result; also captures Earth in the advanced scenario.
import puppeteer from "puppeteer-core";
const url = "http://localhost:4173/";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--window-size=1280,800"] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 800 });
const errors = []; page.on("pageerror", e => errors.push(e.message.slice(0, 300)));
await page.setRequestInterception(true); page.on("request", r => (r.url().startsWith(url) ? r.continue() : r.abort()));
await page.goto(url, { waitUntil: "load", timeout: 60000 }); const wait = ms => new Promise(r => setTimeout(r, ms)); await wait(4000);
await page.evaluate(() => window.__dominion.store.getState().startScenario("war")); await wait(3000);
await page.keyboard.press("f"); await wait(600);
console.log("groups:", JSON.stringify(await page.evaluate(() => [...document.querySelectorAll(".ships-drawer li")].map(l => l.innerText.replace(/\n/g, " | ")))));
await page.evaluate(() => document.querySelectorAll(".ships-drawer li button")[1]?.click()); await wait(3000);
console.log(JSON.stringify(await page.evaluate(() => { const s = window.__dominion.store.getState(); return { scale: s.scale, selected: s.selectedShips.length, body: s.selectedBody, drawerStillOpen: !!document.querySelector(".ships-drawer") }; })));
await page.screenshot({ path: "shots/ships-drawer.jpg", type: "jpeg", quality: 85 });
await page.keyboard.press("f"); await wait(400); console.log("closed with F:", await page.evaluate(() => !document.querySelector(".ships-drawer")));
await page.evaluate(() => window.__dominion.store.getState().startScenario("endgame")); await wait(5000); await page.evaluate(() => window.__dominion.store.getState().goTo("surface", 0)); await wait(6000);
await page.screenshot({ path: "shots/eg-earth2.jpg", type: "jpeg", quality: 85 });
console.log("errors", JSON.stringify(errors)); await browser.close();
