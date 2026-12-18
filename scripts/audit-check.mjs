// Production-build pass for the flows that have to keep working: continuous zoom,
// the late-game scenario, every sidebar the player uses, the minimap, and save/load.
// Usage: npm run build && npx vite preview --host 127.0.0.1 --port 4173
//        node scripts/audit-check.mjs
import puppeteer from "puppeteer-core";

const url = process.argv[2] ?? "http://127.0.0.1:4173/";
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--window-size=1440,900"]
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
page.setDefaultTimeout(120000);
const errors = [];
page.on("pageerror", e => errors.push("PAGE " + e.message.slice(0, 500)));
page.on("response", r => { if (r.status() >= 400 && !/fonts\./.test(r.url())) errors.push("HTTP " + r.status() + " " + r.url()); });
page.on("console", m => {
  if (m.type() !== "error" && m.type() !== "warning") return;
  const text = m.text();
  if (/fonts\.googleapis|fonts\.gstatic/.test(text)) return;
  errors.push(m.type().toUpperCase() + " " + text.slice(0, 500));
});
await page.goto(url, { waitUntil: "load", timeout: 60000 });
const wait = ms => new Promise(r => setTimeout(r, ms));

await wait(2500);
const boot = await page.evaluate(() => {
  const c = document.querySelector(".game canvas");
  return { canvas: !!c, turn: window.__dominion?.store.getState().game.turn ?? null, w: c?.width ?? 0, h: c?.height ?? 0 };
});
console.log("boot", JSON.stringify(boot));
if (!boot.canvas) errors.push("PAGE no WebGL canvas");

await wait(400);

const zoom = await page.evaluate(async () => {
  const st = window.__dominion.store.getState();
  const cap = st.altitude;
  const steps = [0.05, 0.35, 0.7, 1.05, 1.45, 1.85, 2.2, 2.6, 3.1, 3.6, 4];
  const seen = [];
  for (const n of steps) { st.setAltitude(n); seen.push(+window.__dominion.store.getState().altitude.toFixed(3)); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }
  for (let i = steps.length - 1; i >= 0; i--) { st.setAltitude(steps[i]); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }
  const canvas = document.querySelector(".game canvas");
  st.setAltitude(1.4);
  const before = window.__dominion.store.getState().altitude;
  canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: -140, bubbles: true, cancelable: true }));
  const afterWheel = window.__dominion.store.getState().altitude;
  const touch = (id, x, y) => new Touch({ identifier: id, target: canvas, clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y, radiusX: 1, radiusY: 1, rotationAngle: 0, force: 1 });
  const fire = (type, points) => canvas.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === "touchend" ? [] : points.map(([id, x, y]) => touch(id, x, y)), changedTouches: points.map(([id, x, y]) => touch(id, x, y)) }));
  st.setAltitude(1.4);
  const pinchedFrom = window.__dominion.store.getState().altitude;
  fire("touchstart", [[1, 500, 400], [2, 560, 400]]);
  fire("touchmove", [[1, 430, 400], [2, 760, 400]]);
  const zoomIn = window.__dominion.store.getState().altitude;
  fire("touchend", [[1, 430, 400], [2, 760, 400]]);
  fire("touchstart", [[1, 430, 400], [2, 760, 400]]);
  fire("touchmove", [[1, 520, 400], [2, 560, 400]]);
  const zoomOut = window.__dominion.store.getState().altitude;
  st.setAltitude(0.32);
  return { cap, seen, before, afterWheel, pinchedFrom, zoomIn, zoomOut, scale: window.__dominion.store.getState().scale };
});
console.log("zoom", JSON.stringify(zoom));
if (!zoom || !(zoom.afterWheel < zoom.before)) errors.push("WHEEL zoom did not lower altitude");
if (!zoom || !(zoom.zoomIn < zoom.pinchedFrom - 0.01) || !(zoom.zoomOut > zoom.zoomIn + 0.01)) errors.push("PINCH " + JSON.stringify(zoom && { from: zoom.pinchedFrom, zoomIn: zoom.zoomIn, zoomOut: zoom.zoomOut }));

const late = await page.evaluate(() => {
  window.__dominion.store.getState().startScenario("endgame");
  const g = window.__dominion.store.getState().game;
  return { turn: g.turn, techs: g.research.known.length, seed: g.seed, name: g.notes.find(n => /Almost fully advanced|Scenario loaded/.test(n.text))?.text ?? "" };
});
console.log("scenario", JSON.stringify(late));
if (!late || late.techs < 80 || late.seed !== 2026) errors.push("SCENARIO " + JSON.stringify(late));
await wait(800);

const played = await page.evaluate(async () => {
  const answer = () => { const b = document.querySelector(".modal.top .btn.choice, .modal.top .btn"); if (b) b.click(); };
  const turns = [];
  for (let i = 0; i < 3; i++) {
    answer();
    const ok = window.__dominion.store.getState().dispatch({ type: "endTurn" });
    turns.push({ ok, turn: window.__dominion.store.getState().game.turn, event: window.__dominion.store.getState().game.event?.id ?? null });
    await new Promise(r => requestAnimationFrame(r));
  }
  return turns;
});
console.log("turns", JSON.stringify(played));
if (!played || played.some(t => !t.ok && !t.event)) errors.push("ENDTURN " + JSON.stringify(played));

const panels = await page.evaluate(async () => {
  const open = async id => {
    const st = window.__dominion.store.getState();
    if (st.panel) st.setPanel(null);
    st.setPanel(id);
    await new Promise(r => requestAnimationFrame(r));
    const title = document.querySelector(".modal .sheet h2, .drawer h2")?.textContent ?? "";
    const openNow = window.__dominion.store.getState().panel;
    st.setPanel(null);
    return { id, openNow, title };
  };
  const out = [];
  for (const id of ["research", "diplomacy", "ships", "help", "empire"]) out.push(await open(id));
  const st = window.__dominion.store.getState();
  st.goTo("surface", 0);
  await new Promise(r => setTimeout(r, 50));
  const city = document.querySelector("#labels .city-label");
  if (city) city.click();
  await new Promise(r => requestAnimationFrame(r));
  out.push({ id: "city", selected: window.__dominion.store.getState().selectedTile, title: document.querySelector(".panel.select h2")?.textContent ?? "" });
  return out;
});
console.log("panels", JSON.stringify(panels));
for (const p of panels ?? []) if (p.id !== "city" && p.openNow !== p.id) errors.push("PANEL " + JSON.stringify(p));
if (!panels?.some(p => p.id === "city" && p.selected !== null)) errors.push("CITY " + JSON.stringify(panels));

const maps = await page.evaluate(async () => {
  const click = async scale => {
    const st = window.__dominion.store.getState();
    st.goTo(scale, scale === "surface" ? 0 : 0);
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const el = document.querySelector("canvas.minimap");
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: r.left + r.width * 0.45, clientY: r.top + r.height * 0.4 }));
    return { scale: window.__dominion.store.getState().scale, focus: window.__dominion.store.getState().focus?.n ?? null, system: window.__dominion.store.getState().system };
  };
  return { surface: await click("surface"), system: await click("system"), galaxy: await click("galaxy") };
});
console.log("minimap", JSON.stringify(maps));
if (!maps?.surface?.focus) errors.push("MINIMAP surface did not focus");
if (maps?.system?.scale !== "system" && maps?.galaxy?.scale !== "galaxy") errors.push("MINIMAP scale " + JSON.stringify(maps));

const saved = await page.evaluate(async () => {
  const st = window.__dominion.store.getState();
  st.goTo("surface", 0);
  const turn = st.game.turn;
  await st.save("manual");
  st.dispatch({ type: "setResearch", tech: st.game.research.current ? st.game.research.current : (st.game.research.known.length ? null : "reusableRockets") });
  const loaded = await window.__dominion.store.getState().load("manual");
  const back = window.__dominion.store.getState().game.turn;
  await window.__dominion.store.getState().save("autosave");
  const recovery = window.__dominion.store.getState().recoverySave;
  return { loaded, turn, back, recovery, defeated: window.__dominion.store.getState().game.defeated };
});
console.log("save", JSON.stringify(saved));
if (!saved?.loaded || saved.back !== saved.turn) errors.push("SAVE " + JSON.stringify(saved));
if (!saved?.recovery) errors.push("RECOVERY flag not set");

const council = await page.evaluate(async () => {
  window.__dominion.store.getState().setPanel("diplomacy");
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  return document.querySelector(".modal .sheet")?.innerText?.slice(0, 500) ?? "";
});
console.log("council", council.slice(0, 240).replace(/\n/g, " | "));
if (!/turn 200/.test(council) || !/60%/.test(council)) errors.push("COUNCIL copy missing turn 200 or 60%");

console.log("ERRORS", errors.length);
for (const e of errors) console.log(" -", e);
await browser.close();
if (errors.length) process.exit(1);
