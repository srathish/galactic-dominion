import { useEffect, useMemo, useRef, useState } from "react";
import { LoadingScreen, TitleScreen } from "./Menus";
import { DragPreview, WarPrompt } from "./Orders";
import { ShipsDrawer } from "./ShipsDrawer";
import { Chat } from "./Chat";
import { buttonTip, districtTip, shipTip, tileTip } from "../rendering/tips";
import { idleColonyShips } from "./ColonyFleet";
import { useGame, type Layer, type Panel } from "../state/store";
import { DENSITY, builtDensity, densityLevel, computeEconomy, adjacencyBonus, districtCost, districtAllowed, ecoOf, empireMods, kardashev, shipCost, upgradeCost, worldHabit } from "../engine/economy/economy";
import { formatYear, gameCalendar } from "../engine/calendar/calendar";
import { techAvailable, techCost } from "../engine/turns/turn";
import { bestDistrictTile } from "../engine/generation/world";
import { MAX_QUEUE, MARKET_RATE, rushCost, SETTLER, settlerBlocked, tileBuyer, tilePrice } from "../engine/commands/commands";
import { governorPick } from "../engine/ai/governor";
import { canGoInterstellar, knows } from "../engine/space/space";
import { galaxyOf } from "../engine/types";
import { EVENT_BY_ID } from "../engine/events/events";
import { VICTORIES } from "../engine/victory/victory";
import { DISTRICTS, DISTRICT_ORDER } from "../data/districts";
import { RESOURCES, TERRAIN } from "../data/terrain";
import { TECHS, TECH_LIST } from "../data/technologies";
import { BODY, HULLS } from "../data/space";
import { SPEED_COST } from "../data/calendar";
import { minimapPick, minimapTileOrigin } from "../engine/hex";
import { zoomFrame } from "../rendering/zoom";
import { ADVICE } from "../data/advice";
import type { DistrictId, Focus, GameState, Yields } from "../engine/types";
import { Dot, fmt, formatPopulation, Icon, Modal, signed, YieldLine } from "./common";
import { Panels } from "./Panels";
import { SpacePanel } from "./SpacePanel";

function Stat({ icon, label, value, delta, tip }: { icon: string; label: string; value: string; delta?: number; tip?: string }) {
  return <div className="stat" title={tip ?? label}><Icon name={icon} /><span className="lab">{label}</span><b className={value.startsWith("−") ? "neg" : ""}>{value}</b>{delta !== undefined && <i className={delta < 0 ? "neg" : "pos"}>{signed(delta)}</i>}</div>;
}
function TopBar({ game }: { game: GameState }) {
  const eco = useMemo(() => computeEconomy(game), [game]), cal = gameCalendar(game), n = eco.net;
  return (
    <header className="topbar">
      <div className="emblem"><svg viewBox="0 0 40 40" width="30" height="30" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeWidth="1.6" /><ellipse cx="20" cy="20" rx="17" ry="6.5" fill="none" stroke="currentColor" strokeWidth="1.2" transform="rotate(-28 20 20)" /><circle cx="20" cy="20" r="5" fill="currentColor" /></svg><div><b>Terran Commonwealth</b><span>Type {kardashev(game, eco).toFixed(2)} civilization</span></div></div>
      <div className="stats">
        <Stat icon="credits" label="Credits" value={fmt(game.stock.credits)} delta={n.credits} tip={n.credits < 0 ? "Credits are falling. " + ADVICE.credits : "Credits"} />
        <Stat icon="energy" label="Energy" value={signed(n.energy)} tip={n.energy < 0 ? "Energy shortage. " + ADVICE.energy : "Energy balance per turn"} />
        <Stat icon="minerals" label="Minerals" value={fmt(game.stock.minerals)} delta={n.minerals} tip={"Minerals pay for districts and ships. " + ADVICE.minerals} />
        <Stat icon="food" label="Food" value={signed(n.food)} tip={n.food < 0 ? "Food shortage. " + ADVICE.food : "Food balance per turn"} />
        <Stat icon="production" label="Production" value={signed(n.production)} tip={ADVICE.production} />
        <Stat icon="science" label="Science" value={signed(n.science)} tip={ADVICE.science} />
        <Stat icon="culture" label="Culture" value={fmt(game.stock.culture)} delta={n.culture} />
        <Stat icon="influence" label="Influence" value={fmt(game.stock.influence)} delta={n.influence} tip={ADVICE.influence} />
        <Stat icon="population" label="Population" value={formatPopulation(game.globalPopulation)} tip="Everyone living in your settlements" />
        <Stat icon="stability" label="Stability" value={game.stability.toFixed(0) + "%"} tip={ADVICE.stability} />
      </div>
      <div className="date"><b>{formatYear(cal.year)}</b><span>Turn {game.turn} · {cal.era}</span></div>
    </header>
  );
}
const MENU: { id: Exclude<Panel, null>; label: string; icon: string }[] = [
  { id: "empire", label: "Empire overview", icon: "empire" }, { id: "research", label: "Research", icon: "research" }, { id: "economy", label: "Economy", icon: "economy" }, { id: "government", label: "Government", icon: "government" },
  { id: "diplomacy", label: "Diplomacy", icon: "diplomacy" }, { id: "military", label: "Military", icon: "military" }, { id: "exploration", label: "Exploration", icon: "exploration" }, { id: "ships", label: "Ships: where they all are (F)", icon: "ships" }, { id: "system", label: "Save, load and settings", icon: "system" }, { id: "help", label: "Controls", icon: "help" }
];
function SideMenu({ game }: { game: GameState }) {
  const panel = useGame(s => s.panel), setPanel = useGame(s => s.setPanel), met = game.civs.some(c => !c.human && c.contact);
  return <nav className="sidemenu" aria-label="Empire menus">{MENU.map(m => { const off = m.id === "diplomacy" && !met; return <button key={m.id} className={"icon-btn" + (panel === m.id ? " on" : "")} disabled={off} title={off ? "Diplomacy: you have not met anyone yet" : m.label} aria-label={off ? "Diplomacy, unavailable until you meet another civilization" : m.label} onClick={() => setPanel(m.id)}><Icon name={m.icon} /></button>; })}</nav>;
}
function ScaleBar({ game }: { game: GameState }) {
  const scale = useGame(s => s.scale), world = useGame(s => s.world), system = useGame(s => s.system), goTo = useGame(s => s.goTo), mine = game.worlds.filter(w => w.owner === 0);
  // galaxies you have found something in; the list only appears once there is more than one
  const here = galaxyOf(game.systems[system]), known = (game.galaxies ?? []).filter(x => x.id === 0 || x.id === here || game.systems.some(s => s.seen && galaxyOf(s) === x.id));
  return (
    <nav className="scalebar" aria-label="Map scale">
      {known.length > 1
        ? <select className={"chip" + (scale === "galaxy" ? " on" : "")} value={here} onChange={e => useGame.getState().viewGalaxy(Number(e.target.value))} onClick={() => { if (scale !== "galaxy") goTo("galaxy"); }} aria-label="Choose a galaxy">{known.map(x => <option key={x.id} value={x.id}>{x.name} galaxy</option>)}</select>
        : <button className={"chip" + (scale === "galaxy" ? " on" : "")} onClick={() => goTo("galaxy")}>Galaxy</button>}<span aria-hidden="true">›</span>
      <button className={"chip" + (scale === "system" ? " on" : "")} onClick={() => goTo("system", system)}>{game.systems[system].name} system</button><span aria-hidden="true">›</span>
      {mine.length > 1
        ? <select id="world-pick" className={"chip" + (scale === "surface" ? " on" : "")} value={scale === "surface" ? world : -1} onChange={e => goTo("surface", Number(e.target.value))} aria-label="Visit a world"><option value={-1} disabled>Surface…</option>{mine.map(w => <option key={w.id} value={w.id}>{game.bodies[w.body].name}</option>)}</select>
        : <button className={"chip" + (scale === "surface" ? " on" : "")} onClick={() => goTo("surface", 0)}>Earth surface</button>}
    </nav>
  );
}
const FOCI: Focus[] = ["balanced", "research", "industrial", "military", "agricultural", "commercial", "growth", "terraforming", "extraction"];

function SurfacePanel({ game }: { game: GameState }) {
  const sel = useGame(s => s.selectedTile), placing = useGame(s => s.placing), hover = useGame(s => s.hoverTile), worldId = useGame(s => s.world), tab = useGame(s => s.cityTab);
  const { dispatch, setPlacing, focusTile, select, say } = useGame.getState();
  const eco = useMemo(() => computeEconomy(game), [game]), mods = useMemo(() => empireMods(game), [game]), w = game.worlds[worldId], body = game.bodies[w.body];
  if (w.owner !== 0) return <section className="panel select"><h2>{body.name}</h2><p className="advice">This world is no longer yours. It was taken by {game.civs[w.owner]?.name ?? "another civilization"}.</p><div className="row"><button className="btn gold" onClick={() => useGame.getState().goTo("system")}>Back to the system view</button></div></section>;
  if (sel === null || !w.tiles[sel]) return <section className="panel select"><h2>{body.name}</h2><p className="muted">{BODY[body.type].name}{w.kind !== "terran" && w.kind !== "ring" ? `, ${Math.round(worldHabit(w, mods) * 100)}% habitable` : ""}. Click a tile or a city. Double-click to fly there.</p><div className="row">{w.settlements.map(s => <button key={s.id} className="btn" onClick={() => { select(s.tile); focusTile(s.tile, true); }}>{s.name}</button>)}</div></section>;
  const t = w.tiles[sel], terr = TERRAIN[t.terrain], s = t.owner !== null && t.owner >= 0 ? w.settlements[t.owner] : null, e = s ? ecoOf(eco, w.id, s.id) : null;
  const tileYield: Partial<Yields> = { ...terr.yields }; if (t.river) { tileYield.food = (tileYield.food ?? 0) + 1; tileYield.credits = (tileYield.credits ?? 0) + 1; }
  const res = t.resource && !t.resourceHidden ? RESOURCES[t.resource] : null, dist = t.district ? DISTRICTS[t.district] : null, adj = t.district ? adjacencyBonus(w, t.id, t.district) : null;
  const preview = placing && hover !== null && s && w.tiles[hover]?.owner === s.id && districtAllowed(w, hover, placing, game.research.known) ? adjacencyBonus(w, hover, placing) : null;
  const port = s ? w.tiles.some(x => x.owner === s.id && x.district === "aerospace") : false, hint = s && e && s.governor.mode !== "manual" && !s.queue.length ? governorPick(game, w, s, eco, game.stock.minerals) : null;
  const queue = (d: DistrictId, tile: number) => dispatch({ type: "queueDistrict", world: w.id, settlement: s!.id, district: d, tile });
  return (
    <section className="panel select">
      {s && e && (<>
        <h2>{s.capital ? "Capital" : "Settlement"} on {body.name}</h2><h3>{s.name}</h3>
        <dl className="kv">
          <dt>Population</dt><dd className={s.population / e.housing > 0.95 ? "neg" : ""}>{s.population.toFixed(1)}M of {e.housing.toFixed(0)}M housing</dd>
          <dt>Housing style</dt><dd title="Densify to build upward. New residential districts are a last resort, and a city can have six at most.">{DENSITY[builtDensity(s.density ?? 1, game.research.known) - 1].name}{builtDensity(s.density ?? 1, game.research.known) < densityLevel(game.research.known) ? ` (research allows ${DENSITY[densityLevel(game.research.known) - 1].name.toLowerCase()})` : " (densest)"}</dd>
          <dt>Food</dt><dd className={e.foodNet < 0 ? "neg" : ""}>{signed(e.foodNet)}{e.foodNet < 0 && w.id !== 0 ? (e.fed > 0 ? " (supplied from Earth)" : " (supply is short)") : ""}</dd>
          <dt>Energy</dt><dd className={e.energyNet < 0 ? "neg" : ""}>{signed(e.energyNet)}</dd><dt>Production</dt><dd>{signed(e.production)}</dd><dt>Science</dt><dd>{signed(e.yields.science)}</dd>
          <dt>Territory</dt><dd>{e.tiles} tiles, grows in {Math.max(1, Math.ceil((14 + e.tiles * 1.5 - s.border) / (1 + e.yields.culture * 0.6)))} turns</dd>
        </dl>
        {s.population / e.housing > 0.95 && <p className="advice">Out of room. {ADVICE.housing}</p>}
        {e.foodNet < 0 && e.fed <= 0 && <p className="advice">Not enough food. {w.id === 0 ? ADVICE.food : ADVICE.supply}</p>}
        <h4>Construction queue</h4>
        {s.queue.length === 0 && <p className="muted">Empty. Choose something below.</p>}
        {s.queue.map((q, i) => <div key={i} className="queue"><div><b>{q.label}</b><span>{i === 0 ? `${Math.max(1, Math.ceil((q.cost - q.progress) / Math.max(0.1, e.production)))} turns` : "Waiting"}</span></div><div className="bar"><i style={{ width: `${Math.min(100, (q.progress / q.cost) * 100)}%` }} /></div><button className="btn tiny" onClick={() => dispatch({ type: "cancelQueue", world: w.id, settlement: s.id, index: i })} aria-label={`Cancel ${q.label}`}>Cancel</button></div>)}
        {s.queue[0] && s.queue[0].progress < s.queue[0].cost && <button className="btn" onClick={() => dispatch({ type: "rush", world: w.id, settlement: s.id })}>Finish now for {rushCost(s.queue[0].cost - s.queue[0].progress)} credits</button>}
        <div className="tabs" role="tablist" aria-label="What to build">{([["districts", "Districts"], ["ships", "Ships"], ["governor", "Governor"]] as const).map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className={"chip" + (tab === k ? " on" : "")} onClick={() => useGame.setState({ cityTab: k })}>{label}{k === "ships" && port ? " ●" : ""}</button>)}</div>
        {tab === "governor" && (<>
        <h4>Governor</h4>
        <div className="row">
          <select id="gov-mode" value={s.governor.mode} onChange={ev => dispatch({ type: "setGovernor", world: w.id, settlement: s.id, mode: ev.target.value as "manual", focus: s.governor.focus })} aria-label="Governor mode"><option value="manual">Manual</option><option value="assisted">Assisted: suggests</option><option value="auto">Autonomous: builds</option></select>
          <select id="gov-focus" value={s.governor.focus} disabled={s.governor.mode === "manual"} onChange={ev => dispatch({ type: "setGovernor", world: w.id, settlement: s.id, mode: s.governor.mode, focus: ev.target.value as Focus })} aria-label="Governor focus">{FOCI.map(f => <option key={f} value={f}>{f[0].toUpperCase() + f.slice(1)}</option>)}</select>
        </div>
        {hint?.kind === "upgrade" && <p className="advice">Governor suggests densifying this city. <button className="btn tiny" onClick={() => dispatch({ type: "upgradeDensity", world: w.id, settlement: s.id })}>Densify</button></p>}
        {hint?.kind === "district" && <p className="advice">Governor suggests a {DISTRICTS[hint.district].name.toLowerCase()}. <button className="btn tiny" onClick={() => queue(hint.district, hint.tile)}>Build it</button></p>}
        </>)}
        {tab === "districts" && (<>
        <h4>Build a district</h4>
        {placing ? (
          <div className="placing"><p><b>{DISTRICTS[placing].name}:</b> click a highlighted tile. Brighter tiles earn more.</p>{preview && <p className="pos">{preview.reasons.length ? preview.reasons.join("; ") : "No adjacency bonus here"}</p>}
            <div className="row"><button className="btn gold" onClick={() => { const tile = bestDistrictTile(w, s.id, placing, game.research.known); if (tile < 0) say("No free tile is suitable. The city's borders must grow first."); else if (queue(placing, tile)) setPlacing(null); }}>Place on best tile</button><button className="btn" onClick={() => setPlacing(null)}>Cancel</button></div></div>
        ) : (
          <div className="build">{DISTRICT_ORDER.map(id => { const d = DISTRICTS[id], cost = districtCost(id, mods, SPEED_COST[game.speed]), locked = d.requires && !game.research.known.includes(d.requires), poor = game.stock.minerals < cost.minerals, full = s.queue.length >= MAX_QUEUE, have = w.tiles.filter(t => t.owner === s.id && t.district === id).length + s.queue.filter(q => q.district === id).length, capped = d.perSettlement !== undefined && have >= d.perSettlement, wrong = id === "terraformer" && (w.kind === "terran" || w.kind === "ring");
            if (wrong) return null;
            const why = locked ? `Research ${TECHS[d.requires!].name}` : capped ? `${have} of ${d.perSettlement} already` : poor ? `Needs ${cost.minerals} minerals` : full ? "Queue is full" : `${Math.max(1, Math.ceil(cost.production / Math.max(0.1, e.production)))} turns · ${cost.minerals} minerals`;
            return <button key={id} className="btn build-btn" disabled={!!locked || full || capped} onClick={() => (poor ? say(`${d.name} needs ${cost.minerals} minerals. ${ADVICE.minerals}`) : setPlacing(id))} {...buttonTip(() => districtTip(id, cost, locked ? TECHS[d.requires!].name : null))}><i className="swatch" style={{ background: d.color }} /><span><b>{d.name.replace(" district", "")}</b><small className={poor && !locked ? "neg" : ""}>{why}</small></span></button>; })}
            {builtDensity(s.density ?? 1, game.research.known) < densityLevel(game.research.known) && <button className="btn build-btn" disabled={s.queue.length >= MAX_QUEUE || s.queue.some(q => q.kind === "upgrade")} onClick={() => dispatch({ type: "upgradeDensity", world: w.id, settlement: s.id })} title="Raise every block in this city by one tier instead of claiming more land."><i className="swatch" style={{ background: "#d9c7a3" }} /><span><b>Densify housing</b><small>{upgradeCost(s.density ?? 1, mods, SPEED_COST[game.speed]).minerals} minerals · builds upward</small></span></button>}</div>
        )}
        </>)}
        {tab === "districts" && !placing && (() => { const why = settlerBlocked(game, w, s), poor = game.stock.minerals < SETTLER.minerals;
          return <><h4>Found another city on {body.name}</h4><button className="btn choice" disabled={!!why || s.queue.length >= MAX_QUEUE} onClick={() => (poor ? say(`Settlers need ${SETTLER.minerals} minerals. ${ADVICE.minerals}`) : dispatch({ type: "queueSettler", world: w.id, settlement: s.id }))}><b>Settlers</b><small>{why ?? `${Math.max(1, Math.ceil((SETTLER.production * SPEED_COST[game.speed]) / Math.max(0.1, e.production)))} turns · ${SETTLER.minerals} minerals. They leave ${s.name} and found a new city on the best free site. No Spaceport needed.`}</small></button></>; })()}
        {tab === "ships" && (<>
        <h4>Build a ship</h4>
        {!port ? (() => { const other = game.worlds.flatMap(x => (x.owner === 0 ? x.settlements.filter(o => x.tiles.some(t2 => t2.owner === o.id && t2.district === "aerospace")).map(o => ({ x, o })) : []))[0];
          return <p className="advice">{!knows(game, "reusableRockets") ? "Ships need a Spaceport. Research Reusable rockets first, then build a Spaceport from the Districts tab." : other ? <>{s.name} has no Spaceport. {other.o.name} does. <button className="btn tiny" onClick={() => { useGame.getState().goTo("surface", other.x.id); useGame.getState().select(other.o.tile); useGame.getState().focusTile(other.o.tile, true); }}>Go to {other.o.name}</button></> : `${s.name} has no Spaceport yet. Build one from the Districts tab.`}</p>; })() : (
          <div className="build">{game.designs.map(d => { const c = shipCost(game, d.id, mods), poor = game.stock.minerals < c.minerals; return <button key={d.id} className="btn build-btn" disabled={s.queue.length >= MAX_QUEUE} {...buttonTip(() => shipTip(game, d.id, c, Math.max(1, Math.ceil((c.production * SPEED_COST[game.speed]) / Math.max(0.1, e.production)))))} onClick={() => dispatch({ type: "queueShip", world: w.id, settlement: s.id, design: d.id })}><i className="swatch" style={{ background: HULLS[d.hull].role === "war" ? "#c96b5a" : "#7fb0e6" }} /><span><b>{d.name}</b><small className={poor ? "neg" : ""}>{poor ? `Needs ${c.minerals} minerals` : `${Math.max(1, Math.ceil((c.production * SPEED_COST[game.speed]) / Math.max(0.1, e.production)))} turns · ${c.minerals} minerals`}</small></span></button>; })}</div>)}
        </>)}
        <hr />
      </>)}
      <h2>Tile</h2><h3>{dist ? dist.name : terr.name}{t.river ? " · River" : ""}{t.road ? " · Road" : ""}</h3>
      <dl className="kv">
        {dist && <><dt>District yield</dt><dd><YieldLine y={dist.yields} /></dd><dt>Adjacency</dt><dd>{adj && adj.reasons.length ? adj.reasons.join("; ") : "None"}</dd></>}
        {!dist && <><dt>Yields</dt><dd><YieldLine y={tileYield} /></dd></>}
        <dt>Terrain</dt><dd>{terr.name}, {(Math.max(0, t.elevation) * 4800).toFixed(0)} m</dd><dt>Habitability</dt><dd>{(t.habitability * 100).toFixed(0)}%</dd><dt>Movement cost</dt><dd>{terr.moveCost}</dd>
        {res && <><dt>Deposit</dt><dd>{res.name}: <YieldLine y={res.yields} /></dd></>}<dt>Owner</dt><dd>{s ? s.name : "Unclaimed"}</dd>
      </dl>
      {(() => { const buyer = !s ? tileBuyer(w, t.id) : null; if (buyer === null) return !s ? <p className="muted">Too far from your cities to buy. Borders also spread on their own as culture and population grow.</p> : null;
        const price = tilePrice(w.tiles.filter(x => x.owner === buyer).length), poor = game.stock.credits < price;
        return <><button className="btn gold" disabled={poor} onClick={() => dispatch({ type: "buyTile", world: w.id, settlement: buyer, tile: t.id })}>Buy this tile for {w.settlements[buyer].name}: {price} credits</button>{poor && <p className="advice">You have {Math.floor(game.stock.credits)} credits. {ADVICE.credits}</p>}</>; })()}
    </section>
  );
}

const MINI: Record<string, string> = { deepOcean: "#12395c", ocean: "#1c5478", coast: "#3b8f9a", plains: "#a3ad62", grassland: "#73a64e", forest: "#4f7d3c", jungle: "#3c7a3e", desert: "#dcc183", hills: "#8e9460", mountains: "#857b6e", tundra: "#a8ad97", ice: "#eef3f8", regolith: "#8f8f94", dust: "#b8683f", lava: "#4a241a", toxic: "#8c9a3e" };
function Minimap({ game }: { game: GameState }) {
  const ref = useRef<HTMLCanvasElement>(null), sel = useGame(s => s.selectedTile), scale = useGame(s => s.scale), worldId = useGame(s => s.world), selSys = useGame(s => s.selectedSystem), system = useGame(s => s.system), w = game.worlds[worldId], S = 204 / (w.cols + 0.5);
  useEffect(() => {
    const cv = ref.current; if (!cv) return; const ctx = cv.getContext("2d")!; ctx.fillStyle = "#070c18"; ctx.fillRect(0, 0, cv.width, cv.height);
    if (scale === "surface") {
      for (const t of w.tiles) { const [x, y] = minimapTileOrigin(t.col, t.row, S); ctx.fillStyle = MINI[t.terrain]; ctx.fillRect(x, y, S + 0.5, S * 0.87 + 0.5); if (t.owner !== null && t.owner >= 0) { ctx.fillStyle = "rgba(240,200,96,.38)"; ctx.fillRect(x, y, S + 0.5, S * 0.87 + 0.5); } }
      for (const s of w.settlements) { const t = w.tiles[s.tile], [x, y] = minimapTileOrigin(t.col, t.row, S); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x + S / 2, y + S * 0.435, 3, 0, 7); ctx.fill(); }
      if (sel !== null && w.tiles[sel]) { const t = w.tiles[sel], [x, y] = minimapTileOrigin(t.col, t.row, S); ctx.strokeStyle = "#ffd978"; ctx.lineWidth = 1.5; ctx.strokeRect(x - 1, y - 1, S + 2, S * 0.87 + 2); }
    } else {
      const X = (x: number) => 102 + x * 0.95, Y = (y: number) => 64 + y * 0.6, gal = galaxyOf(game.systems[system]);
      for (const s of game.systems) { if (!s.seen || galaxyOf(s) !== gal) continue; ctx.fillStyle = s.owner !== null ? game.civs[s.owner]?.color ?? "#fff" : s.explored ? "#cfe0ff" : "#56688a"; ctx.fillRect(X(s.x) - 1.5, Y(s.y) - 1.5, 3, 3); }
      const cur0 = game.systems[selSys ?? system], cur = galaxyOf(cur0) === gal ? cur0 : game.systems[system]; ctx.strokeStyle = "#ffd978"; ctx.lineWidth = 1.5; ctx.strokeRect(X(cur.x) - 5, Y(cur.y) - 5, 10, 10);
    }
  }, [game, sel, scale, worldId, selSys, system]); // eslint-disable-line react-hooks/exhaustive-deps
  const jump = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * 204, py = ((e.clientY - r.top) / r.height) * 128, st = useGame.getState();
    if (scale === "surface") st.focusTile(minimapPick(px, py, S, w.cols, w.rows));
    else {
      const x = (px - 102) / 0.95, y = (py - 64) / 0.6;
      const gal = galaxyOf(game.systems[system]), nearest = game.systems.filter(s => s.seen && galaxyOf(s) === gal).sort((a, b) => (a.x - x) ** 2 + (a.y - y) ** 2 - ((b.x - x) ** 2 + (b.y - y) ** 2))[0];
      if (scale === "system" && nearest && Math.hypot(nearest.x - x, nearest.y - y) < 8) { if (nearest.explored) st.goTo("system", nearest.id); else st.say("Send a ship there first to chart that system."); }
      else st.focusPoint(zoomFrame.x + zoomFrame.galaxyScale * (x - zoomFrame.systemX), zoomFrame.z + zoomFrame.galaxyScale * (y - zoomFrame.systemZ));
    }
  };
  return <canvas ref={ref} className="minimap" width={204} height={128} onClick={jump} aria-label={scale === "surface" ? "Minimap of this world. Click to move the camera." : "Minimap of the galaxy."} />;
}

const OBJECTIVES: [string, (g: GameState) => boolean, string][] = [
  ["Choose something to research", g => !!g.research.current || g.research.known.length > 0, "Press R or the flask icon on the left."],
  ["Start building a district", g => g.log.some(c => c.type === "queueDistrict"), "Select a city, pick a district, then click a highlighted tile."],
  ["Research Reusable rockets", g => knows(g, "reusableRockets"), "It is in the Propulsion row of the technology web."],
  ["Build a Spaceport", g => g.stats.firstSpaceport !== undefined, "Select your capital and choose Spaceport."],
  ["Launch a probe", g => g.stats.firstLaunch !== undefined, "Select the city that has the Spaceport, open its Ships tab and click Probe. It launches when construction finishes, usually next turn."],
  ["Survey the Moon or Mars", g => g.stats.firstSurvey !== undefined, "Open the Sol system view, select Earth, tick the probe, press Move, then click the Moon."],
  ["Research Pressurized habitats", g => knows(g, "pressurizedHabitats"), "It lets people live on airless worlds."],
  ["Found a colony off Earth", g => g.stats.firstColony !== undefined, "Build a Colony ship from the Ships tab of a city, fly it to a surveyed world, then press Found colony."],
  ["Research an interstellar drive", g => canGoInterstellar(g), "Generation ships, Hyperspace navigation or Warp drive."],
  ["Reach another star", g => g.stats.firstInterstellar !== undefined, "Open the Galaxy view, tick a ship in the panel, press Move, then click a nearby star. Better telescopes and sensors reveal more stars."],
  ["Meet another civilization", g => g.stats.firstContact !== undefined, "Explore outward, or research Alien signal detection."],
  ["Build a megastructure", g => g.systems.some(s => s.megas.some(m => m.stage > 0)), "Research one, fly a Constructor to your system, and start it from the system view."],
  ["Decide what humanity becomes", g => !!g.evolution, "Open Empire overview when a path unlocks."],
  ["Win a victory", g => g.victories.length > 0, "Empire overview lists all nine ways."]
];
/** A button that takes the player straight to where the current goal is done. */
function goalAction(title: string, game: GameState): { label: string; run(): void } | null {
  const st = useGame.getState(), city = (w: number, tile: number, tabName: "districts" | "ships") => { st.goTo("surface", w); useGame.getState().select(tile); useGame.getState().focusTile(tile, true); useGame.setState({ cityTab: tabName, panel: null }); };
  const port = game.worlds.flatMap(w => (w.owner === 0 ? w.settlements.filter(s => w.tiles.some(t => t.owner === s.id && t.district === "aerospace")).map(s => ({ w, s })) : []))[0], cap = game.worlds[0].settlements[0];
  if (title === "Choose something to research" || title.startsWith("Research ")) return { label: "Open research", run: () => st.setPanel("research") };
  if (title === "Start building a district") return { label: "Go to the capital", run: () => city(0, cap.tile, "districts") };
  if (title === "Build a Spaceport") return { label: "Place a Spaceport", run: () => { city(0, cap.tile, "districts"); useGame.getState().setPlacing("aerospace"); } };
  if (title === "Launch a probe" || title === "Found a colony off Earth") { if (!port) return null; if (title !== "Launch a probe" && game.ships.some(x => x.civ === 0 && x.design === "colony")) return { label: "Go to the system view", run: () => { st.goTo("system", 0); } }; return { label: `Open the shipyard in ${port.s.name}`, run: () => city(port.w.id, port.s.tile, "ships") }; }
  if (title === "Survey the Moon or Mars") { const probes = game.ships.filter(x => x.civ === 0 && x.sys === 0 && !x.transit && (x.design === "probe" || x.design === "scout")); if (!probes.length) return port ? { label: "Build a probe first", run: () => city(port.w.id, port.s.tile, "ships") } : null;
    return { label: "Select the probe and pick a target", run: () => { st.goTo("system", 0); const u = useGame.getState(); u.selectBody(probes[0].body); u.selectShips(probes.map(p => p.id)); u.setMoveMode(true); } }; }
  if (title === "Reach another star" || title === "Meet another civilization") return { label: "Open the galaxy map", run: () => st.goTo("galaxy") };
  if (title === "Decide what humanity becomes" || title === "Win a victory") return { label: "Open Empire overview", run: () => st.setPanel("empire") };
  return null;
}
function noteFix(text: string): { label: string; run(): void } | null {
  const st = useGame.getState(), cap = st.game.worlds[0].settlements[0], place = (d: DistrictId) => () => { st.goTo("surface", 0); useGame.getState().select(cap.tile); useGame.getState().focusTile(cap.tile, true); useGame.getState().setPlacing(d); };
  if (text.startsWith("Energy shortage")) return { label: "Place an Energy district", run: place("energy") };
  if (text.startsWith("Food shortage") || text.startsWith("Colonies are short of food")) return { label: "Place farms", run: place("agricultural") };
  if (text.startsWith("Minerals are nearly gone")) return { label: "Open the market", run: () => st.setPanel("economy") };
  if (text.startsWith("Decision needed")) return null;
  return null;
}
function TurnDock({ game }: { game: GameState }) {
  const layer = useGame(s => s.layer), scale = useGame(s => s.scale), { dispatch, setLayer, setPanel, select, focusTile, goTo } = useGame.getState();
  const needResearch = !game.research.current && TECH_LIST.some(t => techAvailable(game, t.id)), cur = game.research.current ? TECHS[game.research.current] : null;
  const idle = game.worlds.flatMap(w => (w.owner === 0 ? w.settlements.filter(s => s.queue.length === 0 && s.governor.mode !== "auto").map(s => ({ w, s })) : [])).slice(0, 3);
  const idleShips = game.ships.filter(s => s.civ === 0 && !s.transit && !s.route.length && s.destBody === null && HULLS[game.designs.find(d => d.id === s.design)?.hull ?? "probe"].role !== "war").length;
  const done = OBJECTIVES.filter(o => o[1](game)).length, next = OBJECTIVES.find(o => !o[1](game));
  // enemy fleets whose route ends in one of your systems, or that are already inside one
  const tmap = new Map<string, { key: string; name: string; from: number; to: number; turns: number; count: number }>();
  for (const sh of game.ships) { const c = game.civs[sh.civ]; if (!c || c.human || c.status !== "war" || !c.contact) continue; const to = sh.route.length ? sh.route[sh.route.length - 1].sys : sh.sys; if (game.systems[to].owner !== 0) continue;
    const turns = sh.route.length ? sh.eta + sh.route.slice(1).reduce((a, h) => a + h.turns, 0) : 0, key = c.id + ":" + to + ":" + turns, e = tmap.get(key); if (e) e.count++; else tmap.set(key, { key, name: c.name, from: sh.sys, to, turns, count: 1 }); }
  const threats = [...tmap.values()].sort((a, b) => a.turns - b.turns).slice(0, 3);
  return (
    <section className="dock">
      <div className="notes" aria-live="polite">{game.notes.slice(0, 3).map((n, i) => { const fix = n.kind === "warn" && n.turn >= game.turn - 1 ? noteFix(n.text) : null; return <p key={game.turn + "-" + i} className={"note " + n.kind}><span>T{n.turn}</span>{n.text}{fix && <button className="btn tiny" onClick={fix.run}>{fix.label}</button>}</p>; })}</div>
      {next && (() => { const act = goalAction(next[0], game); return <div className="goal"><span>Goal {done + 1} of {OBJECTIVES.length}</span><b>{next[0]}</b><small>{next[2]}</small>{act && <button className="btn tiny gold" onClick={act.run}>{act.label}</button>}</div>; })()}
      <div className="dock-row">
        <div className="mapbox"><Minimap game={game} />
          {scale === "surface" && <div className="layers" role="group" aria-label="Map layers">{(["none", "ownership", "resources", "habitability"] as Layer[]).map(l => <button key={l} className={"chip" + (layer === l ? " on" : "")} onClick={() => setLayer(l)}>{l === "none" ? "Terrain" : l[0].toUpperCase() + l.slice(1)}</button>)}</div>}</div>
        <div className="turnbox">
          <div className="pending">
            {idleColonyShips(game).length > 0 && <button className="pend" onClick={() => { const u = useGame.getState(); if (u.panel !== "exploration") u.setPanel("exploration"); }}>{idleColonyShips(game).length} colony ship{idleColonyShips(game).length === 1 ? "" : "s"} waiting for orders. Choose destinations</button>}
            {threats.map(t => <button key={t.key} className="pend danger" onClick={() => { goTo("galaxy"); const u = useGame.getState(); u.selectSystem(t.from); u.focusPoint((game.systems[t.from].x + game.systems[t.to].x) / 2, (game.systems[t.from].y + game.systems[t.to].y) / 2, false); }}>{t.count} {t.name} ship{t.count === 1 ? "" : "s"} heading for {game.systems[t.to].name}, {t.turns} turn{t.turns === 1 ? "" : "s"} away. Show on map</button>)}
            {game.event && <span className="pend">A decision is waiting</span>}
            {needResearch && <button className="pend" onClick={() => setPanel("research")}>Choose research</button>}
            {idle.map(({ w, s }) => <button key={w.id + "-" + s.id} className="pend" onClick={() => { goTo("surface", w.id); useGame.getState().select(s.tile); useGame.getState().focusTile(s.tile, true); void select; void focusTile; }}>{s.name}: empty queue</button>)}
            {idleShips > 0 && <button className="pend" onClick={() => { if (useGame.getState().panel !== "ships") setPanel("ships"); }}>{idleShips} ship{idleShips === 1 ? "" : "s"} awaiting orders</button>}
            {cur && <span className="researching">Researching {cur.name}<span className="bar"><i style={{ width: `${Math.min(100, (game.research.progress / techCost(game, cur.id)) * 100)}%` }} /></span></span>}
          </div>
          <button className="endturn" disabled={!!game.event} onClick={() => dispatch({ type: "endTurn" })}><b>End turn</b><span>Space</span></button>
        </div>
      </div>
    </section>
  );
}
function Labels({ game }: { game: GameState }) {
  const scale = useGame(s => s.scale), world = useGame(s => s.world), system = useGame(s => s.system), selSys = useGame(s => s.selectedSystem), st = useGame.getState();
  return (
    <div className="labels" id="labels">
      {scale === "surface" && game.worlds[world].settlements.map(s => <button key={s.id} data-key={`c${world}:${s.id}`} className="city-label" onClick={() => { st.select(s.tile); st.focusTile(s.tile, true); }}>{s.capital && <span className="star">★</span>}<b>{s.name}</b><span>{s.population.toFixed(1)}M</span></button>)}
      {scale === "system" && game.systems[system].bodies.map(i => game.bodies[i]).filter(b => b.type !== "belt").map(b => { const n = game.ships.filter(x => x.civ === 0 && x.body === b.id && !x.transit).length; return <button key={b.id} data-key={"b" + b.id} className={"city-label small" + (b.surveyed ? "" : " dim")} onClick={() => { const u = useGame.getState(); if (u.moveMode && u.selectedShips.length) { if (u.dispatch({ type: "moveShips", ships: u.selectedShips, sys: system, body: b.id })) { u.setMoveMode(false); u.say(`Course set for ${b.name}.`); } } else u.selectBody(b.id); }}>{b.owner !== null && <Dot color={game.civs[b.owner]?.color ?? "#fff"} />}<b>{b.name}</b>{n > 0 && <span className="plate-ships" role="link" title="Select these ships" onClick={e => { e.stopPropagation(); const u = useGame.getState(); u.selectBody(b.id); u.selectShips(game.ships.filter(x => x.civ === 0 && x.body === b.id && !x.transit).map(x => x.id)); }}>{n} ship{n === 1 ? "" : "s"}</span>}</button>; })}
      {scale === "galaxy" && (game.galaxies ?? []).filter(x => x.id !== galaxyOf(game.systems[system])).map(x => <button key={"g" + x.id} data-key={"g" + x.id} className="city-label small galaxy" onClick={() => useGame.getState().viewGalaxy(x.id)}><b>{x.name}</b><span>galaxy</span></button>)}
      {scale === "galaxy" && game.systems.filter(s => s.seen && galaxyOf(s) === galaxyOf(game.systems[system]) && (s.explored || s.owner !== null || s.id === selSys)).map(s => <button key={s.id} data-key={"s" + s.id} className="city-label small" onClick={() => { const u = useGame.getState(); if (u.moveMode && u.selectedShips.length) { if (u.dispatch({ type: "moveShips", ships: u.selectedShips, sys: s.id, body: null })) { u.setMoveMode(false); u.say(`Course set for ${s.name}.`); } } else u.selectSystem(s.id); }}>{s.owner !== null && <Dot color={game.civs[s.owner]?.color ?? "#fff"} />}<b>{s.name}</b></button>)}
    </div>
  );
}
function EventModal({ game }: { game: GameState }) {
  if (!game.event) return null; const def = EVENT_BY_ID[game.event.id], data = game.event.data;
  return <div className="modal top"><div className="sheet" role="dialog" aria-modal="true" aria-label={def.title}><header><h2>{def.title}</h2></header><p>{def.text(game, data)}</p>
    <div className="rows">{def.choices.map((c, i) => { const ok = !c.can || c.can(game); return <button key={i} className="btn choice" disabled={!ok} onClick={() => useGame.getState().dispatch({ type: "resolveEvent", choice: i })}><b>{c.label}</b><small>{c.note}{ok ? "" : " You cannot afford this."}</small></button>; })}</div></div></div>;
}
function VictoryModal({ game }: { game: GameState }) {
  const seen = useGame(s => s.seenVictories), recovery = useGame(s => s.recoverySave), st = useGame.getState();
  if (game.defeated) return <div className="modal top"><div className="sheet" role="dialog" aria-modal="true" aria-label="Defeat"><header><h2>Earth has fallen</h2></header><p>The home system is lost and the Commonwealth with it, in {formatYear(gameCalendar(game).year)}.</p><div className="row"><button className="btn gold" onClick={() => st.startNew(Math.floor(Math.random() * 1e6))}>Start a new game</button>{recovery && <button className="btn" onClick={() => void useGame.getState().load("autosave")}>Load the autosave</button>}</div></div></div>;
  if (game.victories.length <= seen) return null; const id = game.victories[game.victories.length - 1];
  return <div className="modal top"><div className="sheet" role="dialog" aria-modal="true" aria-label="Victory"><header><h2>{VICTORIES[id].name} victory</h2></header><p>{VICTORIES[id].how}</p><p className="muted">Achieved in {formatYear(gameCalendar(game).year)}, turn {game.turn}. {game.victories.length} of 9 victories so far. You can keep playing.</p><div className="row"><button className="btn gold" onClick={() => st.ackVictories()}>Keep playing</button></div></div></div>;
}
export function HUD() {
  const game = useGame(s => s.game), toast = useGame(s => s.toast), scale = useGame(s => s.scale), fade = useGame(s => s.fade), large = useGame(s => s.largeText), moveMode = useGame(s => s.moveMode), launch = useGame(s => s.launchFx);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useGame.getState();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (st.screen === "game" && !st.loading) void st.save(); return; }
      const tag = (e.target as HTMLElement)?.tagName; if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (st.screen !== "game" || st.loading) return;
      if (e.code === "Space") { e.preventDefault(); if (!st.panel && !st.game.event) st.dispatch({ type: "endTurn" }); }
      else if (e.key === "Escape") { if (st.placing) st.setPlacing(null); else if (st.moveMode) st.setMoveMode(false); else if (st.panel) st.setPanel(null); else if (st.selectedTile !== null) st.select(null); else if (st.scale === "surface") st.goTo("system"); else if (st.scale === "system") st.goTo("galaxy"); }
      else if (e.key.toLowerCase() === "r" && !e.metaKey && !e.ctrlKey) st.setPanel("research");
      else if (e.key.toLowerCase() === "g" && !e.metaKey && !e.ctrlKey) st.goTo("galaxy");
      else if (e.key.toLowerCase() === "f" && !e.metaKey && !e.ctrlKey) st.setPanel("ships");
      else if ((e.key.toLowerCase() === "t" || e.key === "/") && !e.metaKey && !e.ctrlKey) { e.preventDefault(); st.setChatOpen(true); (document.querySelector(".chat input") as HTMLInputElement | null)?.focus(); }
    };
    addEventListener("keydown", onKey); return () => removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => { document.documentElement.classList.toggle("large", large); }, [large]);
  const screen = useGame(s => s.screen);
  if (screen === "title") return <div className="hud"><TitleScreen /><LoadingScreen />{toast && <div className="toast" key={toast.n} role="status">{toast.text}</div>}</div>;
  return (
    <div className="hud">
      <div className="fade" key={"f" + fade} /><Labels game={game} /><HoverTip />
      <TopBar game={game} /><SideMenu game={game} /><ScaleBar game={game} />
      {scale === "surface" ? <SurfacePanel game={game} /> : <SpacePanel game={game} />}
      <TurnDock game={game} /><Panels game={game} /><ShipsDrawer game={game} /><Chat /><EventModal game={game} /><VictoryModal game={game} />
      {moveMode && <div className="banner" role="status">Choose a destination: click a {scale === "galaxy" ? "star" : "world, or zoom out and click another star"}. Escape cancels.</div>}
      {launch > 0 && game.stats.launchTurn === game.turn - 1 && game.stats.firstLaunch === game.stats.launchTurn && <div className="banner gold" key={"l" + launch} role="status">Liftoff. Humanity's first mission from the new spaceport is on its way.</div>}
      {toast && <div className="toast" key={toast.n} role="status">{toast.text}</div>}<DragPreview /><WarPrompt /><LoadingScreen />
    </div>
  );
}
export { Modal, MARKET_RATE };

/** Follows the pointer: what the hovered planet, structure, gate or tile is and what it does. */
function HoverTip() {
  const tip3d = useGame(s => s.tip), hover = useGame(s => s.hoverTile), scale = useGame(s => s.scale), game = useGame(s => s.game), worldId = useGame(s => s.world), panel = useGame(s => s.panel);
  const ref = useRef<HTMLDivElement>(null), at = useRef({ x: 0, y: 0 }), [overMap, setOverMap] = useState(true);
  useEffect(() => {
    const move = (e: PointerEvent) => { at.current = { x: e.clientX, y: e.clientY }; const t = e.target as HTMLElement | null, map = !!t && (t.tagName === "CANVAS" || !!t.closest?.("#labels")); setOverMap(m => (m === map ? m : map)); const st = useGame.getState(); if (st.tip?.ui && !t?.closest?.("button")) st.setTip(null); const el = ref.current; if (!el) return; const w = el.offsetWidth, h = el.offsetHeight; el.style.left = Math.min(innerWidth - w - 8, e.clientX + 16) + "px"; el.style.top = Math.min(innerHeight - h - 8, e.clientY + 18) + "px"; };
    addEventListener("pointermove", move); return () => removeEventListener("pointermove", move);
  }, []);
  // Map tooltips only while the pointer is over the map, so one never lingers on top of a menu.
  const tip = tip3d?.ui ? tip3d : panel || !overMap ? null : tip3d ?? (scale === "surface" && hover !== null && game.worlds[worldId] ? tileTip(game.worlds[worldId], hover) : null);
  useEffect(() => { const el = ref.current; if (!el) return; const w = el.offsetWidth, h = el.offsetHeight; el.style.left = Math.min(innerWidth - w - 8, at.current.x + 16) + "px"; el.style.top = Math.min(innerHeight - h - 8, at.current.y + 18) + "px"; }, [tip]);
  if (!tip) return null;
  return <div className="hovertip" ref={ref} role="tooltip">{tip.kind && <small>{tip.kind}</small>}<b>{tip.title}</b>{tip.lines.map((l, i) => <p key={i}>{l}</p>)}</div>;
}
