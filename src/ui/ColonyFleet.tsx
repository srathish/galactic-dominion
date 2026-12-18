import { useGame } from "../state/store";
import { colonyTargets, designOf } from "../engine/space/space";
import type { GameState, Ship } from "../engine/types";

export function colonyShips(game: GameState): Ship[] { return game.ships.filter(s => s.civ === 0 && designOf(game, s.design).hull === "colony"); }
export function idleColonyShips(game: GameState): Ship[] { return colonyShips(game).filter(s => !s.transit && !s.route.length && s.destBody === null && !s.auto && !s.settle); }

/** One row per colony ship: where it is, where it is going, and a list of the nearest worlds it can settle. */
export function ColonyFleet({ game }: { game: GameState }) {
  const st = useGame.getState(), ships = colonyShips(game);
  if (!ships.length) return <p className="muted">You have no colony ships. Build them in the Ships tab of a city with a Spaceport.</p>;
  const where = (b: number) => { const body = game.bodies[b]; return body.system === 0 ? body.name : `${body.name} (${game.systems[body.system].name})`; };
  const status = (s: Ship) => s.transit || s.route.length ? `Travelling to ${s.destBody !== null ? where(s.destBody) : game.systems[s.route[s.route.length - 1]?.sys ?? s.sys].name}${s.settle ? ", will settle on arrival" : ""}` : s.destBody !== null ? `Flying to ${where(s.destBody)}${s.settle ? ", will settle on arrival" : ""}` : s.auto ? "Automatic: no free world in reach yet" : `Waiting at ${s.body !== null ? where(s.body) : game.systems[s.sys].name}`;
  const allAuto = ships.every(s => s.auto);
  return (
    <div className="fleet">
      <div className="row"><button className={"btn" + (allAuto ? "" : " gold")} onClick={() => st.dispatch({ type: "autoColony", ships: ships.map(s => s.id), on: !allAuto })}>{allAuto ? "Stop automating all" : `Automate all ${ships.length}`}</button><span className="muted">Automatic ships each fly to the nearest free world and settle it. No two go to the same world.</span></div>
      <p className="muted">Only surveyed worlds you have the research to settle are listed. Send a probe to chart more.</p>
      <ul className="fleet-list">{ships.map((s, i) => { const targets = s.transit ? [] : colonyTargets(game, s, false).slice(0, 12);
        return <li key={s.id}><b>Colony ship {i + 1}</b><span>{status(s)}</span>
          <select aria-label={`Destination for colony ship ${i + 1}`} value="" disabled={s.transit || !targets.length} onChange={e => { if (e.target.value) st.dispatch({ type: "sendColonists", ships: [s.id], body: Number(e.target.value) }); }}>
            <option value="">{s.transit ? "Between stars" : targets.length ? "Send to…" : "Nowhere to settle yet"}</option>
            {targets.map(t => <option key={t.body} value={t.body}>{where(t.body)} · {t.turns === 0 ? "here now" : t.turns + (t.turns === 1 ? " turn" : " turns")}{t.empty ? "" : " · already settled"}</option>)}
          </select>
          <button className={"chip" + (s.auto ? " on" : "")} aria-pressed={!!s.auto} onClick={() => st.dispatch({ type: "autoColony", ships: [s.id], on: !s.auto })}>Auto</button>
          <button className="btn tiny" onClick={() => { st.setPanel(null); st.goTo(s.sys === 0 ? "system" : "galaxy", s.sys === 0 ? 0 : undefined); const u = useGame.getState(); u.selectSystem(s.sys); u.selectShips([s.id]); }}>Show</button>
        </li>; })}</ul>
    </div>
  );
}
