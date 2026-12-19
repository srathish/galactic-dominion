import { useGame } from "../state/store";
import { BODY, DISCOVERIES, HULLS, MEGAS, STAR } from "../data/space";
import { awaitingDeparture, megaPrice, canColonize, colonyCapacity, designOf, findRoute, megaAllowed, shipStats, sysDist, knows, galaxyName } from "../engine/space/space";
import { galaxyOf } from "../engine/types";
import type { GameState, Ship } from "../engine/types";
import { Dot } from "./common";
import { RANK_NAMES } from "../data/combat";
import { AttackBox } from "./Orders";
import { armDrag } from "../rendering/ShipDrag";

function ShipRow({ game, ship }: { game: GameState; ship: Ship }) {
  const picked = useGame(s => s.selectedShips), st = useGame.getState(), stats = shipStats(game, ship), on = picked.includes(ship.id);
  const left = ship.eta + ship.route.slice(1).reduce((a, h) => a + h.turns, 0), where = ship.transit ? `${awaitingDeparture(ship) ? "leaving for" : "flying to"} ${ship.destBody !== null ? game.bodies[ship.destBody].name + ", " : ""}${game.systems[ship.route[ship.route.length - 1]?.sys ?? ship.sys].name}, ${left} turn${left === 1 ? "" : "s"}` : ship.destBody !== null ? `flying to ${game.bodies[ship.destBody].name}, ${ship.inSysEta} turn${ship.inSysEta === 1 ? "" : "s"}` : ship.body !== null ? `at ${game.bodies[ship.body].name}` : `in ${game.systems[ship.sys].name}`;
  return <div className={"shiprow" + (on ? " on" : "")}><label onPointerDown={e => { if (e.button === 0 && !(ship.transit && !awaitingDeparture(ship))) armDrag(on ? picked : [ship.id], e.clientX, e.clientY); }}><input type="checkbox" checked={on} disabled={ship.transit && !awaitingDeparture(ship)} onChange={() => st.selectShips(on ? picked.filter(i => i !== ship.id) : [...picked, ship.id])} /><span><b>{stats.name}</b><small>{where} · {ship.hp}/{stats.maxHp} HP{stats.atk > 0 ? ` · strength ${Math.round(stats.atk)}` : ""}{stats.rank ? ` · ${RANK_NAMES[stats.rank]}` : ""}</small></span></label><button type="button" className={"chip" + (ship.auto ? " on" : "")} aria-pressed={!!ship.auto} aria-label={`${ship.auto ? "Stop automating" : "Automate"} ${stats.name}`} onClick={() => st.dispatch({ type: "autoShip", ships: [ship.id], on: !ship.auto })}>Auto</button></div>;
}
/** Selection panel for the solar system and galaxy views: worlds, ships, orders, outposts, gates and megastructures. */
export function SpacePanel({ game }: { game: GameState }) {
  const scale = useGame(s => s.scale), system = useGame(s => s.system), bodyId = useGame(s => s.selectedBody), selSys = useGame(s => s.selectedSystem), picked = useGame(s => s.selectedShips), moveMode = useGame(s => s.moveMode);
  const st = useGame.getState(), sysId = scale === "galaxy" ? selSys ?? system : system, sys = game.systems[sysId], star = STAR[sys.star];
  const body = scale === "system" && bodyId !== null && game.bodies[bodyId]?.system === system ? game.bodies[bodyId] : null;
  const mine = game.ships.filter(s => s.civ === 0), here = mine.filter(s => s.sys === sysId), sel = mine.filter(s => picked.includes(s.id));
  const hull = (s: Ship) => designOf(game, s.design).hull, colonyShip = (sel.find(s => hull(s) === "colony" && body && s.body === body.id && !s.transit) ?? here.find(s => hull(s) === "colony" && body && s.body === body.id && !s.transit && s.destBody === null)), builder = sel.find(s => hull(s) === "builder" && s.sys === sysId && !s.transit) ?? here.find(s => hull(s) === "builder" && !s.transit);
  const foreign = [...new Set(game.ships.filter(s => s.civ !== 0 && s.sys === sysId && !s.transit).map(s => s.civ))];
  const route = sel.length && sel[0].sys !== sysId ? findRoute(game, 0, sel[0].sys, sysId) : null, turns = route ? route.reduce((a, h) => a + h.turns, 0) : 0;
  const orders = (
    <>
      <h4>Your ships {scale === "galaxy" ? "here" : "in this system"}</h4>
      {here.length === 0 && <p className="muted">None. Ships are built at a Spaceport and appear in orbit of their world.</p>}
      <div className="rows">{here.map(s => <ShipRow key={s.id} game={game} ship={s} />)}</div>
      {here.length > 1 && <div className="row"><button className="btn tiny" onClick={() => st.selectShips(here.filter(s => !s.transit || awaitingDeparture(s)).map(s => s.id))}>Select all here</button><button className={"btn tiny" + (here.every(s => s.auto) ? "" : " gold")} onClick={() => { const on = !here.every(s => s.auto); st.dispatch({ type: "autoShip", ships: here.map(s => s.id), on }); }}>{here.every(s => s.auto) ? "Stop auto here" : "Auto all here"}</button></div>}
      {sel.length > 0 && (<>
        <h4>{sel.length} ship{sel.length === 1 ? "" : "s"} selected</h4>
        {sel.some(s => s.sys !== sysId) && <div className="rows">{sel.filter(s => s.sys !== sysId).map(s => <ShipRow key={s.id} game={game} ship={s} />)}</div>}
        <div className="row">
          <button className={"btn" + (moveMode ? " gold" : "")} onClick={() => st.setMoveMode(!moveMode)}>{moveMode ? "Click a destination…" : "Move"}</button>
          <button className={"btn" + (sel.every(s => s.auto) ? "" : " gold")} onClick={() => { const on = !sel.every(s => s.auto); st.dispatch({ type: "autoShip", ships: sel.map(s => s.id), on }); }}>{sel.every(s => s.auto) ? "Stop auto" : "Auto"}</button>
          {scale === "galaxy" && sel[0].sys !== sysId && <button className="btn" disabled={!route || !route.length} onClick={() => { if (st.dispatch({ type: "moveShips", ships: picked, sys: sysId, body: null })) st.say(`Course set for ${sys.name}.`); }}>{route && route.length ? `Send to ${sys.name}: ${turns} turn${turns === 1 ? "" : "s"} by ${[...new Set(route.map(h => h.via))].join(" and ")}` : "No route with your drives"}</button>}
          {body && sel.some(s => s.sys === sysId && s.body !== body.id && !s.transit) && <button className="btn" onClick={() => st.dispatch({ type: "moveShips", ships: picked, sys: sysId, body: body.id })}>Send to {body.name}</button>}
          <button className="btn" onClick={() => { for (const s of sel) st.dispatch({ type: "shipAction", ship: s.id, action: "scrap" }); }}>Scrap</button>
        </div>
        {!route && sel[0].sys !== sysId && scale === "galaxy" && <p className="advice">{knows(game, "generationShips") || knows(game, "hyperspace") || knows(game, "warpDrive") ? "That star is out of reach. Hyperspace follows the lanes; warp and sub-light have a maximum range. Hop through nearer stars or research a better drive." : "You need an interstellar drive: research Generation ships, Hyperspace navigation or Warp drive."}</p>}
      </>)}
    </>
  );
  if (scale === "galaxy") {
    const d = sysDist(sys, game.systems[0]), owner = sys.owner !== null ? game.civs[sys.owner] : null;
    return (
      <section className="panel select">
        <h2>Star system</h2><h3>{sys.name}</h3>
        <dl className="kv"><dt>Star</dt><dd>{star.name}</dd>{galaxyOf(sys) === 0 ? <><dt>Distance from Sol</dt><dd>{d.toFixed(0)} light-years</dd></> : <><dt>Galaxy</dt><dd>{galaxyName(game, galaxyOf(sys))}</dd></>}<dt>Owner</dt><dd>{owner ? <><Dot color={owner.color} />{owner.name}</> : "Unclaimed"}</dd>
          <dt>Status</dt><dd>{sys.explored ? `Explored, ${sys.bodies.length} worlds` : "Seen from afar"}</dd>
          {sys.wormhole !== null && sys.wormholeKnown && <><dt>Wormhole to</dt><dd>{game.systems[sys.wormhole].name}{knows(game, "wormholeStabilization") ? "" : " (unstable)"}</dd></>}
          {sys.rift != null && (sys.explored || game.systems[sys.rift].explored) && <><dt>Rift to</dt><dd><button className="link" onClick={() => useGame.getState().viewGalaxy(galaxyOf(game.systems[sys.rift!]))}>{game.systems[sys.rift].name}, {galaxyName(game, galaxyOf(game.systems[sys.rift]))}</button></dd></>}
          {sys.gate && <><dt>Gate</dt><dd>Wormhole gate</dd></>}{sys.siege > 0 && <><dt>Siege</dt><dd className="neg">{sys.siege} turns, by {game.civs[sys.siegeBy ?? 0]?.name}</dd></>}
        </dl>
        {!sys.explored && <p className="muted">Send a probe or any ship to chart its worlds and investigate anything unusual.</p>}
        {sys.explored && sys.megas.length > 0 && <p>{sys.megas.map(m => `${MEGAS[m.id].name} ${m.done ? "finished" : `stage ${m.stage} of ${MEGAS[m.id].stages}`}`).join("; ")}</p>}
        <AttackBox game={game} sys={sysId} />{foreign.map(c => <p key={c} className={game.civs[c].status === "war" ? "neg" : ""}><Dot color={game.civs[c].color} />{game.civs[c].name}: {game.ships.filter(s => s.civ === c && s.sys === sysId && !s.transit).length} ships here{game.civs[c].status === "war" ? " (enemy)" : ""}</p>)}
        {owner && !owner.human && owner.home === sysId && <p className="muted">This is the home system of {owner.name}.</p>}
        <div className="row"><button className="btn gold" disabled={!sys.explored} onClick={() => st.goTo("system", sysId)}>{sys.explored ? "Enter system" : "Not charted yet"}</button><button className="btn" onClick={() => st.focusPoint(sys.x, sys.y, true)}>Centre</button></div>
        {orders}
        <h4>All your ships</h4>
        <div className="rows">{mine.filter(s => s.sys !== sysId).slice(0, 14).map(s => <ShipRow key={s.id} game={game} ship={s} />)}</div>
        {mine.length === 0 && <p className="muted">You have no ships yet.</p>}
      </section>
    );
  }
  const why = body ? canColonize(game, body) : null, world = body && body.world !== null ? game.worlds[body.world] : null, planetMegas = Object.values(MEGAS).filter(m => m.site === "planet"), sysMegas = Object.values(MEGAS).filter(m => m.site !== "planet");
  return (
    <section className="panel select">
      {body ? (<>
        <h2>{BODY[body.type].name}</h2><h3>{body.name}</h3>
        <dl className="kv"><dt>Owner</dt><dd>{body.owner !== null ? <><Dot color={game.civs[body.owner]?.color ?? "#fff"} />{game.civs[body.owner]?.name}</> : "Unclaimed"}</dd>
          {BODY[body.type].colonize !== null && <><dt>Room for</dt><dd>{colonyCapacity(body)} settlements{world ? `, ${world.settlements.length} founded` : ""}</dd></>}
          <dt>Survey</dt><dd>{body.surveyed ? "Complete" : "Not surveyed"}</dd>{body.outpost && <><dt>Outpost</dt><dd>{body.type === "gas" ? "+14 energy" : body.type === "belt" ? "+10 minerals" : "+5 minerals, +4 science"}</dd></>}
          {world && world.kind !== "terran" && world.kind !== "ring" && <><dt>Terraformed</dt><dd>{Math.round(world.terraform * 100)}%</dd></>}
        </dl>
        <p className="muted">{BODY[body.type].note}</p>
        {BODY[body.type].colonize !== null && body.owner !== 0 && <p className={why ? "advice" : "pos"}>{why ?? "Ready to settle. Fly a Colony ship here and press Found colony."}</p>}
        <div className="row">
          {world && world.owner === 0 && <button className="btn gold" onClick={() => st.goTo("surface", world.id)}>View surface</button>}
          {colonyShip && <button className="btn gold" disabled={!!why} onClick={() => st.dispatch({ type: "shipAction", ship: colonyShip.id, action: "colonize" })}>Found colony</button>}
          {!colonyShip && !why && BODY[body.type].colonize !== null && (() => { const free = game.ships.filter(s => s.civ === 0 && !s.transit && !s.settle && designOf(game, s.design).hull === "colony"); if (!free.length) return null; const pick = free.find(s => s.sys === body.system) ?? free[0]; return <button className="btn gold" onClick={() => { if (st.dispatch({ type: "sendColonists", ships: [pick.id], body: body.id })) st.say(`A colony ship is on its way to ${body.name} and will settle when it arrives.`); }}>Send a colony ship here</button>; })()}
          {builder && builder.body === body.id && !body.outpost && body.world === null && <button className="btn gold" onClick={() => st.dispatch({ type: "shipAction", ship: builder.id, action: "outpost" })}>Build outpost (120 credits)</button>}
        </div>
        {BODY[body.type].colonize === null && !body.outpost && body.owner !== null && body.owner !== 0 ? null : BODY[body.type].colonize === null && !body.outpost && !(builder && builder.body === body.id) && <p className="advice">{knows(game, "orbitalStations") ? "Fly a Constructor here to build an outpost. Constructors are built in a city's Ships tab." : "An outpost here needs Orbital stations research, then a Constructor ship."}</p>}
        {BODY[body.type].colonize !== null && !why && body.owner !== 0 && !colonyShip && <p className="muted">No colony ship is here yet. Build one in a city's Ships tab and move it to {body.name}.</p>}
        {builder && body.owner === 0 && world && planetMegas.filter(m => knows(game, m.requires)).map(m => { const e = megaAllowed(game, sysId, body.id, m.id); return <button key={m.id} className="btn choice" disabled={!!e} onClick={() => st.dispatch({ type: "startMega", sys: sysId, body: body.id, mega: m.id })}><b>Build {m.name}</b><small>{e ?? m.note}</small></button>; })}
      </>) : (<>
        <h2>{star.name}</h2><h3>{sys.name} system</h3>
        <p className="muted">Click a world to inspect it. Double-click one of your worlds to land.</p>
        <div className="rows">{sys.bodies.map(i => game.bodies[i]).map(b => <button key={b.id} className="btn choice" onClick={() => st.selectBody(b.id)}><b>{b.owner !== null && <Dot color={game.civs[b.owner]?.color ?? "#fff"} />}{b.name}</b><small>{b.surveyed ? BODY[b.type].name : "Not surveyed"}{b.outpost ? " · outpost" : ""}{b.world !== null && game.worlds[b.world].owner === 0 ? ` · ${game.worlds[b.world].settlements.length} settlement${game.worlds[b.world].settlements.length === 1 ? "" : "s"}` : ""}</small></button>)}</div>
      </>)}
      {sys.megas.length > 0 && <><h4>Megastructures</h4>{sys.megas.map(m => <div key={m.id + m.body} className="queue"><div><b>{MEGAS[m.id].name}</b><span>{m.done ? "Finished" : m.progress < 0 ? "Waiting for credits and minerals" : `Stage ${m.stage + 1} of ${MEGAS[m.id].stages}`}</span></div><div className="bar"><i style={{ width: `${m.done ? 100 : ((m.stage + Math.max(0, m.progress) / megaPrice(game, m.id).turns) / MEGAS[m.id].stages) * 100}%` }} /></div></div>)}</>}
      {builder && sys.owner === 0 && (<>
        <h4>Constructor projects</h4>
        <div className="rows">
          {knows(game, "artificialWormholes") && !sys.gate && <button className="btn choice" onClick={() => st.dispatch({ type: "shipAction", ship: builder.id, action: "gate" })}><b>Build a wormhole gate</b><small>600 credits and 300 minerals. Any two of your gates are one turn apart.</small></button>}
          {sysMegas.filter(m => knows(game, m.requires) && !sys.megas.some(x => x.id === m.id)).map(m => { const e = megaAllowed(game, sysId, null, m.id); return <button key={m.id} className="btn choice" disabled={!!e} onClick={() => st.dispatch({ type: "startMega", sys: sysId, body: null, mega: m.id })}><b>Build {m.name}</b><small>{e ?? `${m.stages} stages. ${m.note}`}</small>{(() => { const p = megaPrice(game, m.id); return <small className={p.discount ? "good" : "muted"}>Each stage: {p.credits} credits, {p.minerals} minerals, {p.turns} turns{p.discount ? ` · ${p.discount}% cheaper and ${p.faster}% faster: your crews have built ${p.finished ? `${p.finished} before` : ""}${p.finished && p.related ? " and " : ""}${p.related ? `${p.related} related` : ""}` : ""}</small>; })()}</button>; })}
          {!sysMegas.some(m => knows(game, m.requires)) && !knows(game, "artificialWormholes") && <p className="muted">No megastructure technology yet. Start with Space elevator or Dyson swarm research.</p>}
        </div>
      </>)}
      <AttackBox game={game} sys={sysId} />{foreign.map(c => <p key={c} className={game.civs[c].status === "war" ? "neg" : ""}><Dot color={game.civs[c].color} />{game.civs[c].name}: {game.ships.filter(s => s.civ === c && s.sys === sysId && !s.transit).length} ships in this system</p>)}
      {orders}
      {sys.anomaly === null && game.discoveries.length > 0 && sysId !== 0 && <p className="muted">Discoveries so far: {[...new Set(game.discoveries)].map(d => DISCOVERIES[d].name).join(", ")}.</p>}
      <p className="muted">{HULLS.probe.name}s and scouts survey a world by flying to it.</p>
    </section>
  );
}
