// Quick visual check of the surface: wide view, close city view, colony.
import puppeteer from "puppeteer-core";
const url = "http://localhost:4173/";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--window-size=1440,900"] });
const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 900 });
const errors = []; page.on("console", m => { if (m.type() === "error" && !m.text().includes("ERR_FAILED") && !m.text().includes("404")) errors.push(m.text().slice(0, 300)); }); page.on("pageerror", e => errors.push("PAGEERROR " + e.message.slice(0, 300)));
await page.setRequestInterception(true); page.on("request", r => (r.url().startsWith(url) ? r.continue() : r.abort()));
await page.goto(url, { waitUntil: "load", timeout: 60000 });
const wait = ms => new Promise(r => setTimeout(r, ms)), shot = async name => { await page.screenshot({ path: `shots/${name}.jpg`, type: "jpeg", quality: 85 }); console.log("shot", name); };
await wait(6000); await shot("g1-start");
await page.evaluate(() => { const el = [...document.querySelectorAll(".select .btn")].find(b => b.textContent.includes("Unity")); if (el) el.click(); }); await wait(3000); await shot("g2-city");
console.log(await page.evaluate(() => window.__dominion.autoplay(40))); await wait(3000); await shot("g3-turn40");
console.log(JSON.stringify(errors.slice(0, 5)));
await browser.close();
