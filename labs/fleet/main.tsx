import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Canvas, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { FleetScene, SIDE_COLOR, playbackLength, type Playback } from "./Scene3D";
import { startLab, endTurn, preview, stats, rankName, dist, PLANET_RULES, type Lab, type LabShip, type Order, type Planet } from "./model";
import type { Era } from "../../src/rendering/shipModels2";
import "../warfare/lab.css";
import "./fleet.css";

type Target = { order: Order; label: string; hostile: boolean; point: THREE.Vector3 };
const pct = (x: number) => `${Math.round(x * 100)}%`;

function App() {
  const [lab, setLab] = useState<Lab>(startLab), [sel, setSel] = useState<number[]>([]), [hover, setHover] = useState<{ kind: "ship" | "planet"; id: number } | null>(null);
  const [era, setEra] = useState<Era>("near"), [play, setPlay] = useState<Playback | null>(null), [box, setBox] = useState<{ x0: number; y0: number; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ x: number; y: number; target: Target | null } | null>(null);
  const clock = useRef(0), projector = useRef<((p: THREE.Vector3) => { x: number; y: number }) | null>(null), groundAt = useRef<((x: number, y: number) => THREE.Vector3 | null) | null>(null);
  const pending = useRef<{ kind: "drag" | "box"; x: number; y: number } | null>(null);
  const mine = useMemo(() => lab.ships.filter(s => sel.includes(s.id) && s.side === "you"), [lab, sel]);

  /** What is under the pointer as an order target: an enemy ship, a planet, or a point in space. */
  const targetAt = useCallback((x: number, y: number): Target | null => {
    const proj = projector.current, ground = groundAt.current; if (!proj || !ground) return null;
    let best: Target | null = null, bd = 46;
    for (const s of lab.ships) if (s.side === "foe") { const p = proj(new THREE.Vector3(s.x, 0.3, s.z)), d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = { order: { kind: "attackShips", target: s.id }, label: `Attack the enemy ${s.name}${lab.ships.filter(o => o.side === "foe" && dist(o, s) < 2.2).length > 1 ? " and the ships with it" : ""}`, hostile: true, point: new THREE.Vector3(s.x, 0.3, s.z) }; } }
    if (best) return best;
    for (const p of lab.planets) { const c = proj(new THREE.Vector3(p.x, 0, p.z)), edge = proj(new THREE.Vector3(p.x + p.r + 0.6, 0, p.z)), r = Math.max(28, Math.hypot(edge.x - c.x, edge.y - c.y)), d = Math.hypot(c.x - x, c.y - y);
      if (d < r) return p.owner === "foe" ? { order: { kind: "attackPlanet", planet: p.id }, label: `Attack ${p.name}`, hostile: true, point: new THREE.Vector3(p.x, 0.3, p.z) } : { order: { kind: "orbit", planet: p.id }, label: `Move to ${p.name}`, hostile: false, point: new THREE.Vector3(p.x, 0.3, p.z) }; }
    const g = ground(x, y); return g ? { order: { kind: "move", x: g.x, z: g.z }, label: "Move here", hostile: false, point: g.setY(0.3) } : null;
  }, [lab]);
  const give = useCallback((t: Target) => { if (!mine.length) return; setLab(L => ({ ...L, ships: L.ships.map(s => (sel.includes(s.id) && s.side === "you" ? { ...s, order: t.order } : s)) })); }, [mine, sel]);

  // pointer handling on the window, so drags can end anywhere
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const p = pending.current; if (!p) return;
      if (p.kind === "drag" && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) setDrag({ x: e.clientX, y: e.clientY, target: targetAt(e.clientX, e.clientY) });
      if (p.kind === "box" && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) setBox({ x0: p.x, y0: p.y, x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => {
      const p = pending.current; pending.current = null; if (!p) return;
      if (p.kind === "drag") { setDrag(d => { if (d?.target) give(d.target); return null; }); }
      if (p.kind === "box") { setBox(b => { if (b && projector.current) { const [x1, x2] = [Math.min(b.x0, b.x), Math.max(b.x0, b.x)], [y1, y2] = [Math.min(b.y0, b.y), Math.max(b.y0, b.y)];
          const inside = lab.ships.filter(s => s.side === "you").filter(s => { const q = projector.current!(new THREE.Vector3(s.x, 0.3, s.z)); return q.x >= x1 && q.x <= x2 && q.y >= y1 && q.y <= y2; }).map(s => s.id);
          setSel(cur => (e.shiftKey ? [...new Set([...cur, ...inside])] : inside)); } else if (!e.shiftKey) setSel([]); return null; }); }
    };
    const context = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest("canvas")) return; e.preventDefault(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { pending.current = null; setDrag(null); setBox(null); } };
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("contextmenu", context); addEventListener("keydown", key);
    return () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("contextmenu", context); removeEventListener("keydown", key); };
  }, [targetAt, give, lab]);

  const rightClick = (e: ThreeEvent<PointerEvent>) => { if (e.button !== 2 || !mine.length || play) return false; const t = targetAt(e.nativeEvent.clientX, e.nativeEvent.clientY); if (t) give(t); return true; };
  const onShipDown = (s: LabShip, e: ThreeEvent<PointerEvent>) => {
    if (play) return; if (rightClick(e)) { e.stopPropagation(); return; } if (e.button !== 0) return; e.stopPropagation();
    if (s.side === "you") { if (!sel.includes(s.id)) setSel(cur => (e.nativeEvent.shiftKey ? [...cur, s.id] : [s.id])); pending.current = { kind: "drag", x: e.nativeEvent.clientX, y: e.nativeEvent.clientY }; }
  };
  const onPlanetDown = (_p: Planet, e: ThreeEvent<PointerEvent>) => { if (play) return; if (rightClick(e)) { e.stopPropagation(); return; } };
  const onGroundDown = (e: ThreeEvent<PointerEvent>) => { if (play) return; if (rightClick(e)) return; if (e.button === 0) pending.current = { kind: "box", x: e.nativeEvent.clientX, y: e.nativeEvent.clientY }; };

  const next = () => {
    if (play) return; const to = endTurn(lab); clock.current = 0; setSel(cur => cur.filter(id => to.ships.some(s => s.id === id && s.side === "you"))); setPlay({ from: lab, to, t0: performance.now() });
    setTimeout(() => { setLab(to); setPlay(null); }, playbackLength({ from: lab, to, t0: 0 }) * 1000 + 200);
  };
  const pv = useMemo(() => (drag?.target && drag.target.hostile && mine.length ? preview(lab, mine, drag.target.order) : null), [drag?.target, lab, mine]);
  const hoverShip = hover?.kind === "ship" ? lab.ships.find(s => s.id === hover.id) : null, hoverPlanet = hover?.kind === "planet" ? lab.planets[hover.id] : null;
  // debug hook for automated checks: where each ship is on screen
  useEffect(() => { (window as unknown as Record<string, unknown>).__fleet = { lab, screen: (x: number, z: number) => projector.current?.(new THREE.Vector3(x, 0.3, z)) }; }, [lab]);
  const centroid = mine.length ? new THREE.Vector3(mine.reduce((a, s) => a + s.x, 0) / mine.length, 0.3, mine.reduce((a, s) => a + s.z, 0) / mine.length) : null;

  return (
    <div className="lab fleet">
      <header><div><p className="kicker">Galactic Dominion · Lab</p><h1>Fleet command</h1></div><p className="muted">Drag your ships onto an enemy fleet, a planet, or open space. Combat is the game's own. Capturing ships and taking single planets are proposals to try here.</p></header>
      <div className="cols2">
        <div className="view">
          <Canvas shadows camera={{ position: [-4, 27, 25], fov: 42 }} onContextMenu={e => e.preventDefault()}>
            <FleetScene lab={lab} play={play} era={era} selected={sel} hover={hover} setHover={setHover} onShipDown={onShipDown} onPlanetDown={onPlanetDown} onGroundDown={onGroundDown}
              dragLine={drag?.target && centroid ? { from: centroid, to: drag.target.point, hostile: drag.target.hostile } : null} clock={clock} projector={projector} groundAt={groundAt} />
          </Canvas>
          {box && <div className="boxsel" style={{ left: Math.min(box.x0, box.x), top: Math.min(box.y0, box.y), width: Math.abs(box.x - box.x0), height: Math.abs(box.y - box.y0) }} />}
          {drag && <div className={"dragcard" + (drag.target?.hostile ? " hostile" : "")} style={{ left: Math.min(drag.x + 18, innerWidth - 300), top: Math.min(drag.y + 18, innerHeight - 240) }}>
            <b>{drag.target ? drag.target.label : "Drop on a ship, planet or open space"}</b><span className="muted">{mine.length} ship{mine.length === 1 ? "" : "s"} selected</span>
            {pv && <>{pv.odds ? <><div className="bars"><i className="att" style={{ width: pct(pv.odds.aWin) }} /><i className="draw" style={{ width: pct(pv.odds.open) }} /><i className="def" style={{ width: pct(pv.odds.bWin) }} /></div>
              <span><b className={pv.odds.aWin > 0.6 ? "good" : pv.odds.aWin > 0.35 ? "" : "bad"}>{pct(pv.odds.aWin)} to win</b> within 3 turns</span>
              <span className="muted">Against {pv.ships} ship{pv.ships === 1 ? "" : "s"}{pv.stations ? ` and ${pv.stations} station${pv.stations === 1 ? "" : "s"}` : ""}. You'd lose about {pv.odds.aLost.toFixed(1)}; they'd lose about {pv.odds.bLost.toFixed(1)}.</span></> : <span>Nothing there can fight back.</span>}
              {pv.planet && <span className="muted">Then hold orbit {PLANET_RULES.siegeTurns} turns with nothing armed of theirs left to take {pv.planet.name}.</span>}</>}
          </div>}
          {hoverShip && !drag && <div className="tip">{(() => { const st = stats(lab, hoverShip); return <><b style={{ color: SIDE_COLOR[hoverShip.side] }}>{hoverShip.side === "you" ? "Your" : "Enemy"} {hoverShip.name}</b><span>{hoverShip.hp}/100 HP · strength {Math.round(st.atk || st.strength)}{st.atk ? "" : " (cannot attack)"} · {rankName(hoverShip.xp)} ({hoverShip.xp} XP)</span>{hoverShip.weapon && <span className="muted">{hoverShip.weapon} · {hoverShip.defense ?? "no defence"}</span>}</>; })()}</div>}
          {hoverPlanet && !drag && <div className="tip"><b style={{ color: hoverPlanet.owner ? SIDE_COLOR[hoverPlanet.owner] : undefined }}>{hoverPlanet.name}</b><span>{hoverPlanet.owner === "you" ? "Yours" : hoverPlanet.owner === "foe" ? "Enemy planet" : "Unclaimed"} · {hoverPlanet.stations.filter(h => h > 0).length} defence station{hoverPlanet.stations.filter(h => h > 0).length === 1 ? "" : "s"}</span>{hoverPlanet.siege > 0 && <span className="good">Under siege: {PLANET_RULES.siegeTurns - hoverPlanet.siege} more turn</span>}</div>}
          <div className="hud-bottom"><span>Turn {lab.turn}</span><button className="btn gold" disabled={!!play} onClick={next}>{play ? "Playing…" : "End turn"}</button></div>
        </div>
        <aside className="side-panel">
          <section><h3>Selected <small>{mine.length}</small></h3>
            {mine.length === 0 ? <p className="muted">Click a ship, shift-click for more, or drag a box on empty space. Then drag them onto a target, or right-click it.</p> :
              <ul className="sel">{mine.map(s => { const st = stats(lab, s); return <li key={s.id}><b>{s.name}</b><span className="muted">{rankName(s.xp)} · strength {Math.round(st.atk || st.strength)}</span><i className="hp"><i style={{ width: s.hp + "%" }} /></i><small>{s.order ? (s.order.kind === "attackPlanet" ? `Attacking ${lab.planets[s.order.planet].name}` : s.order.kind === "attackShips" ? "Attacking ships" : s.order.kind === "orbit" ? `To ${lab.planets[s.order.planet].name}` : "Moving") : "No orders"}</small></li>; })}</ul>}
            {mine.length > 0 && <button className="btn small" onClick={() => setLab(L => ({ ...L, ships: L.ships.map(s => (sel.includes(s.id) ? { ...s, order: null } : s)) }))}>Cancel orders</button>}
          </section>
          <section><h3>Last turn</h3>{lab.notes.length ? <ul className="notes">{lab.notes.map((n, i) => <li key={i}>{n}</li>)}</ul> : <p className="muted">Nothing happened.</p>}</section>
          <section><h3>Settings</h3>
            <label>Ship look<span className="row">{(["near", "far"] as Era[]).map(e => <button key={e} className={"chip" + (era === e ? " on" : "")} onClick={() => setEra(e)}>{e === "near" ? "Near future" : "Far future"}</button>)}</span></label>
            <label>Enemy technology <b>{lab.foeTech}</b><input type="range" min={1} max={6} step={0.5} value={lab.foeTech} onChange={e => setLab(L => ({ ...L, foeTech: +e.target.value }))} /></label>
            <button className="btn small" onClick={() => { setLab(startLab()); setSel([]); }}>Restart</button>
          </section>
          <section className="rules"><h3>Rules being tried</h3><ol>
            <li>Drag onto an <b>enemy ship</b>: your ships chase it and fight it and any ships with it. Drag onto an <b>enemy planet</b>: you fight its stations and the ships defending it. Drag onto open space or a friendly planet: you move there.</li>
            <li>Enemy ships near a planet you attack come to defend it.</li>
            <li>Fights use the game's combat: strength ratio, 100 HP, three rounds a turn, experience.</li>
            <li><b>No withdrawing.</b> A beaten side's unarmed ships and warships under 25 HP are <b>captured</b> by the winner.</li>
            <li><b>Taking a planet</b> (proposed): destroy its stations, then hold orbit for {PLANET_RULES.siegeTurns} turns with nothing armed of theirs nearby. Only that planet changes hands, not the whole system.</li>
            <li>Ships cross the system in about two turns. Ships that don't fight heal 10 HP a turn, 20 near a friendly planet.</li>
          </ol></section>
        </aside>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
