import { useGame, targetOwner } from "../state/store";
import { previewOrder, designOf } from "../engine/space/space";
import { attackOutlook } from "../engine/combat/combat";
import { HULLS } from "../data/space";
import type { GameState } from "../engine/types";
import { Dot } from "./common";

const FORECAST: Record<string, [string, string]> = {
  win: ["Decisive victory likely", "good"], likely: ["You should win", "good"], close: ["Too close to call", "warn"], loss: ["You would probably lose", "bad"], none: ["None of these ships can fight", "bad"]
};

/** The strength of both sides at a system you might attack, and how a fight would likely go. */
export function Outlook({ game, sys, foe, ships }: { game: GameState; sys: number; foe: number; ships?: number[] }) {
  // the ships being sent count as if they were already there
  const g = ships ? (() => { const c = structuredClone(game); for (const s of c.ships) if (ships.includes(s.id)) { s.sys = sys; s.transit = false; s.route = []; } return c; })() : game;
  const o = attackOutlook(g, sys, foe), [label, tone] = FORECAST[o.forecast];
  return (
    <div className="outlook">
      <div className={"forecast " + tone}>{label}{o.my.armed > 0 && <small> · {Math.round(o.odds.aWin * 100)}% to win within 3 turns</small>}</div>
      <div className="sides">
        <div><b>You</b><span>{o.my.armed} warship{o.my.armed === 1 ? "" : "s"}{o.my.ships > o.my.armed ? ` (+${o.my.ships - o.my.armed} unarmed)` : ""}</span><span>Strength {o.my.atk} firing, {o.my.def} defending</span><span>{o.my.hp} HP · lose about {o.odds.aLost.toFixed(1)}</span></div>
        <div><b><Dot color={game.civs[foe].color} />{game.civs[foe].name}</b><span>{o.their.ships} ship{o.their.ships === 1 ? "" : "s"}, {o.their.stations} station{o.their.stations === 1 ? "" : "s"}</span><span>Strength {o.their.atk} firing, {o.their.def} defending</span><span>{o.their.hp} HP · lose about {o.odds.bLost.toFixed(1)}</span></div>
      </div>
      {o.siege > 0 ? <p className="good">Siege under way: the system falls in {o.siegeNeed - o.siege} more turn{o.siegeNeed - o.siege === 1 ? "" : "s"} if you hold it.</p>
        : <p className="muted">Fighting happens at the end of each turn. Once nothing armed of theirs is left, a {o.siegeNeed}-turn siege takes the whole system.</p>}
    </div>
  );
}

/** Follows the pointer while ships are dragged: a line from where the drag began, the destination, travel time, and for an enemy target a battle forecast. */
export function DragPreview() {
  const drag = useGame(s => s.drag), target = useGame(s => s.dragTarget), game = useGame(s => s.game), scale = useGame(s => s.scale);
  if (!drag) return null;
  const ships = game.ships.filter(s => drag.ships.includes(s.id)), names = [...new Set(ships.map(s => designOf(game, s.design).name))];
  const who = ships.length === 1 ? names[0] : `${ships.length} ships`;
  let body: React.ReactNode;
  if (!target) body = <><b>Move {who}</b><span className="muted">Drop on a world or a star.{scale === "system" ? " Scroll out to reach other stars." : ""}</span></>;
  else {
    const p = previewOrder(game, ships, target.sys, target.body), where = target.body !== null ? game.bodies[target.body].name : game.systems[target.sys].name + (target.sys === useGame.getState().system && scale === "system" ? " (the star)" : "");
    const foe = targetOwner(game, target.sys, target.body), civ = foe !== null ? game.civs[foe] : null, war = civ?.status === "war";
    body = <>
      <b>{civ ? (war ? "Attack " : "Move to ") : "Move to "}{where}</b>
      {p.error ? <span className="bad">{p.error}</span> : <span>{p.turns === 0 ? "Already there" : `Arrives in ${p.turns} turn${p.turns === 1 ? "" : "s"}`}</span>}
      {civ && !civ.contact && <span className="muted">Held by an empire you have not met.</span>}
      {civ && civ.contact && !war && <span className="warn">You are at peace with {civ.name}. Dropping here asks whether to declare war.</span>}
      {civ && civ.contact && !p.error && <Outlook game={game} sys={target.sys} foe={foe!} ships={drag.ships} />}
    </>;
  }
  const left = Math.min(drag.x + 18, innerWidth - 300), top = Math.min(drag.y + 18, innerHeight - 220);
  return (
    <>
      <svg className="drag-line" aria-hidden="true"><line x1={drag.x0} y1={drag.y0} x2={drag.x} y2={drag.y} /><circle cx={drag.x} cy={drag.y} r={target ? 11 : 6} /></svg>
      <div className={"drag-card" + (target && targetOwner(game, target.sys, target.body) !== null ? " hostile" : "")} style={{ left, top }} role="status">{body}</div>
    </>
  );
}

/** Asked when ships are sent to an empire you are at peace with. */
export function WarPrompt() {
  const c = useGame(s => s.confirmWar), game = useGame(s => s.game);
  if (!c) return null;
  const civ = game.civs[c.civ], where = c.body !== null ? game.bodies[c.body].name : game.systems[c.sys].name, st = useGame.getState();
  const allies = game.civs.filter(o => !o.human && o.alive && o.contact && o.id !== civ.id && o.status === "alliance").map(o => o.name);
  return (
    <div className="modal top"><div className="sheet" role="dialog" aria-modal="true" aria-label={`Declare war on ${civ.name}?`}>
      <header><h2><Dot color={civ.color} />Attack {civ.name}?</h2></header>
      <p>{where} belongs to {civ.name}, and you are at peace{civ.treaties.nap ? " with a non-aggression pact" : ""}. To attack, you must declare war.</p>
      <Outlook game={game} sys={c.sys} foe={c.civ} ships={c.ships} />
      <ul className="muted">
        <li>Their trust in you falls sharply and every treaty with them ends.</li>
        {(civ.treaties.nap || civ.status === "alliance") && <li>Breaking a pact or alliance makes every other empire trust you less.</li>}
        {allies.length > 0 && <li>Your allies ({allies.join(", ")}) may join the war.</li>}
        <li>They will send fleets against your systems.</li>
      </ul>
      <div className="row"><button className="btn gold" onClick={() => st.resolveWar("war")}>Declare war and attack</button><button className="btn" onClick={() => st.resolveWar("move")}>Just move there, stay at peace</button><button className="btn" onClick={() => st.resolveWar("cancel")}>Cancel</button></div>
    </div></div>
  );
}

/** In the system panel: what attacking this system means right now, with the next step as a button. */
export function AttackBox({ game, sys }: { game: GameState; sys: number }) {
  const s = game.systems[sys], foe = s.owner !== null && s.owner !== 0 ? s.owner : null; if (foe === null) return null;
  const civ = game.civs[foe], st = useGame.getState();
  const warships = game.ships.filter(x => x.civ === 0 && HULLS[designOf(game, x.design).hull].role === "war");
  const here = warships.filter(x => x.sys === sys && !x.transit), idle = warships.filter(x => !x.transit && !x.route.length && x.destBody === null && x.sys !== sys && !x.auto);
  const send = () => { const p = previewOrder(game, idle, sys, null); if (p.error) { st.say(p.error); return; } st.orderShips(idle.map(x => x.id), sys, null); };
  return (
    <div className="attack-box">
      <h4><Dot color={civ.color} />{civ.name}'s system</h4>
      {!civ.contact ? <p className="muted">You have not met them yet. Meeting them (a ship of yours seeing one of theirs, or their space) opens diplomacy and war.</p> : <>
        <p>{civ.status === "war" ? "You are at war." : `You are at ${civ.status === "alliance" ? "an alliance" : "peace"} with them.`} {here.length ? `${here.length} of your warships ${here.length === 1 ? "is" : "are"} here.` : "None of your warships are here."}</p>
        <Outlook game={game} sys={sys} foe={foe} />
        <div className="row">
          {civ.status !== "war" && <button className="btn" onClick={() => useGame.setState({ confirmWar: { civ: foe, ships: here.map(x => x.id), sys, body: null } })}>Declare war…</button>}
          {idle.length > 0 && <button className="btn gold" onClick={send}>Send {idle.length} idle warship{idle.length === 1 ? "" : "s"} here</button>}
        </div>
        <p className="muted small">Tip: drag a warship from the map or the Ships list onto this star to send it, with a battle preview.</p>
      </>}
    </div>
  );
}
