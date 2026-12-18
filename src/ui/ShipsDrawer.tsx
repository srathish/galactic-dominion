import { useGame } from "../state/store";
import { designOf } from "../engine/space/space";
import { HULLS } from "../data/space";
import type { GameState, Ship } from "../engine/types";

/** A small panel that stays beside the map: every ship you own, grouped by where it is. Open and close it with the ship button or the F key. */
export function ShipsDrawer({ game }: { game: GameState }) {
  const open = useGame(s => s.panel === "ships"), selected = useGame(s => s.selectedShips);
  if (!open) return null;
  const st = useGame.getState(), mine = game.ships.filter(s => s.civ === 0);
  const place = (s: Ship) => s.transit || s.route.length ? `In flight to ${game.systems[s.route[s.route.length - 1]?.sys ?? s.sys].name}` : `${s.body !== null ? game.bodies[s.body].name : "Star orbit"}${s.sys === 0 ? "" : ", " + game.systems[s.sys].name}`;
  const groups = new Map<string, Ship[]>(); for (const s of mine) { const k = place(s); groups.set(k, [...(groups.get(k) ?? []), s]); }
  const kinds = (list: Ship[]) => { const n = new Map<string, number>(); for (const s of list) { const name = designOf(game, s.design).name; n.set(name, (n.get(name) ?? 0) + 1); } return [...n].map(([k, v]) => (v > 1 ? v + " × " : "") + k).join(", "); };
  const doing = (s: Ship) => s.transit || s.route.length ? `${s.route.reduce((a, h) => a + h.turns, 0) - (s.route[0]?.turns ?? 0) + s.eta} turns left` : s.destBody !== null ? `heading to ${game.bodies[s.destBody].name}, ${s.inSysEta} turn${s.inSysEta === 1 ? "" : "s"}` : s.auto ? "automatic" : "idle";
  const show = (list: Ship[]) => { const s = list[0]; st.goTo(s.sys === 0 && !s.transit ? "system" : "galaxy", s.sys === 0 && !s.transit ? 0 : undefined); const u = useGame.getState(); u.selectSystem(s.sys); if (s.body !== null && !s.transit) u.selectBody(s.body); u.selectShips(list.filter(x => !x.transit).map(x => x.id)); const sys = game.systems[s.sys]; if (u.scale === "galaxy") u.focusPoint(sys.x, sys.y, false); };
  return (
    <aside className="panel ships-drawer" aria-label="Your ships">
      <header><h2>Ships <small>{mine.length}</small></h2><button className="btn tiny" onClick={() => st.setPanel(null)} aria-label="Close ships list">Close</button></header>
      {mine.length === 0 ? <p className="muted">No ships yet. Build them in the Ships tab of a city with a Spaceport.</p> :
        <ul>{[...groups].sort((a, b) => b[1].length - a[1].length).map(([where, list]) => { const war = list.filter(s => HULLS[designOf(game, s.design).hull].role === "war").length, on = list.some(s => selected.includes(s.id));
          return <li key={where} className={on ? "on" : ""}><button onClick={() => show(list)} title="Show on the map and select these ships"><b>{where}</b><span>{kinds(list)}</span><small>{[...new Set(list.map(doing))].join(" · ")}{war ? ` · ${war} warship${war === 1 ? "" : "s"}` : ""}</small></button></li>; })}</ul>}
      <p className="muted">Click a group to jump there with those ships selected, then press Move and click a destination. Colony ships have their own list under Exploration.</p>
    </aside>
  );
}
