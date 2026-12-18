import { useState } from "react";
import { useGame } from "../state/store";
import { awaitingDeparture, designOf } from "../engine/space/space";
import { HULLS } from "../data/space";
import { armDrag } from "../rendering/ShipDrag";
import type { GameState, Ship } from "../engine/types";

type Filter = "idle" | "moving" | "auto" | "all";
const ROLES: [string, string, string][] = [
  ["colony", "Colony ships", "Move one to a surveyed world to settle it, or set it to Auto."],
  ["explore", "Probes and scouts", "Send them to unsurveyed worlds and uncharted stars, or set them to Auto."],
  ["constructor", "Constructors", "Build outposts on worlds you cannot settle."],
  ["war", "Warships", "On Auto they guard your systems and answer attacks."]
];
const roleOf = (g: GameState, s: Ship) => { const r = HULLS[designOf(g, s.design).hull].role; return r === "probe" || r === "scout" ? "explore" : r; };

/** The fleet manager beside the map: every ship you own, what it is doing, and one-click orders. Open and close it with the ship button or the F key. */
export function ShipsDrawer({ game }: { game: GameState }) {
  const open = useGame(s => s.panel === "ships"), selected = useGame(s => s.selectedShips), moveMode = useGame(s => s.moveMode);
  const mine = game.ships.filter(s => s.civ === 0);
  const moving = (s: Ship) => s.transit || s.route.length > 0 || s.destBody !== null;
  const idle = (s: Ship) => !s.auto && !moving(s);
  const counts = { idle: mine.filter(idle).length, moving: mine.filter(s => moving(s) && !s.auto).length, auto: mine.filter(s => s.auto).length, all: mine.length };
  const [filter, setFilter] = useState<Filter | null>(null);
  if (!open) return null;
  const st = useGame.getState(), f: Filter = filter ?? (counts.idle ? "idle" : "all");
  const shown = mine.filter(s => f === "all" || (f === "idle" ? idle(s) : f === "moving" ? moving(s) && !s.auto : s.auto));

  const sysName = (id: number) => game.systems[id].name;
  const status = (s: Ship): string => {
    const dest = s.destBody !== null ? game.bodies[s.destBody].name : null;
    if (s.route.length) {
      const end = sysName(s.route[s.route.length - 1].sys), to = dest ? `${dest}, ${end}` : end;
      if (awaitingDeparture(s)) return `Leaving for ${to} next turn`;
      const left = s.eta + s.route.slice(1).reduce((a, h) => a + h.turns, 0);
      return `Flying to ${to}: ${left} turn${left === 1 ? "" : "s"}`;
    }
    if (dest) return `Flying to ${dest}: ${s.inSysEta} turn${s.inSysEta === 1 ? "" : "s"}${s.settle ? ", will settle" : ""}`;
    const at = s.body !== null ? game.bodies[s.body].name : "star orbit";
    return `${s.auto ? "At" : "Waiting at"} ${at}${s.sys === 0 ? "" : ", " + sysName(s.sys)}`;
  };
  const locate = (s: Ship) => {
    const u = useGame.getState();
    if (s.transit && !awaitingDeparture(s)) { u.goTo("galaxy"); const sys = game.systems[s.route[0]?.sys ?? s.sys]; u.focusPoint(sys.x, sys.y, false); }
    else { u.goTo("system", s.sys); const v = useGame.getState(); if (s.body !== null) v.selectBody(s.body); }
    useGame.getState().selectShips([s.id]);
  };
  const move = (s: Ship) => { locate(s); useGame.getState().setMoveMode(true); };
  const setAuto = (ships: Ship[], on: boolean) => st.dispatch({ type: "autoShip", ships: ships.map(s => s.id), on });
  const stop = (s: Ship) => st.dispatch({ type: "stopShips", ships: [s.id] });
  const canStop = (s: Ship) => !s.auto && (s.destBody !== null || awaitingDeparture(s)) && !(s.transit && !awaitingDeparture(s));

  const tabs: [Filter, string][] = [["idle", "Need orders"], ["moving", "Under way"], ["auto", "On Auto"], ["all", "All"]];
  return (
    <aside className="panel ships-drawer" aria-label="Your ships">
      <header><h2>Ships <small>{mine.length}</small></h2><button className="btn tiny" onClick={() => st.setPanel(null)} aria-label="Close ships list">Close</button></header>
      {mine.length === 0 ? <p className="muted">No ships yet. Build them in the Ships tab of a city with a Spaceport.</p> : <>
        <div className="fleet-tabs" role="tablist">{tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={f === k} className={"chip" + (f === k ? " on" : "") + (k === "idle" && counts.idle ? " warn" : "")} onClick={() => setFilter(k)}>{label} <b>{counts[k]}</b></button>)}</div>
        {f === "idle" && counts.idle > 0 && <button className="btn gold wide" onClick={() => setAuto(mine.filter(idle), true)}>Put all {counts.idle} on Auto</button>}
        {shown.length === 0 && <p className="muted">{f === "idle" ? "Every ship has orders." : "None."}</p>}
        {ROLES.map(([role, title, hint]) => {
          const list = shown.filter(s => roleOf(game, s) === role); if (!list.length) return null;
          const allAuto = list.every(s => s.auto);
          return <section key={role} className="fleet-group">
            <h4><span>{title} <small>{list.length}</small></span>{list.length > 1 && <button className={"chip" + (allAuto ? " on" : "")} onClick={() => setAuto(list, !allAuto)}>{allAuto ? "Stop Auto" : "Auto all"}</button>}</h4>
            {f === "idle" && <p className="muted small">{hint}</p>}
            <ul>{list.map(s => { const name = designOf(game, s.design).name, sel = selected.includes(s.id);
              return <li key={s.id} className={"fleet-row" + (sel ? " on" : "")}>
                <button className="fleet-name" onClick={() => locate(s)} onPointerDown={e => { if (e.button === 0 && !(s.transit && !awaitingDeparture(s))) armDrag(sel ? selected : [s.id], e.clientX, e.clientY); }} title="Click to show it on the map, or drag it onto a world or star"><b>{name}</b><small>{status(s)}</small></button>
                <div className="fleet-acts">
                  {!(s.transit && !awaitingDeparture(s)) && <button className={"chip" + (sel && moveMode ? " on" : "")} onClick={() => move(s)} title="Pick where it goes">Move</button>}
                  {canStop(s) && <button className="chip" onClick={() => stop(s)} title="Cancel its orders and stay here">Stop</button>}
                  <button className={"chip" + (s.auto ? " on" : "")} aria-pressed={!!s.auto} onClick={() => setAuto([s], !s.auto)} title={s.auto ? "Stop choosing its own orders" : "Let it choose its own orders"}>Auto</button>
                </div>
              </li>; })}</ul>
          </section>; })}
        <p className="muted small">Auto: colony ships settle the nearest good world, probes and scouts survey and explore, constructors build outposts, warships defend. A ship you send to a star (not a world) on Auto stays on Auto when it gets there.</p>
      </>}
    </aside>
  );
}
