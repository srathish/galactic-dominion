import { StrictMode, useCallback, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { HULLS, WEAPONS, DEFENSES } from "../../src/data/space";
import { fight, odds, roster, stage, WAR_HULLS, type Group, type Setup } from "./sim";
import { Replay } from "./Replay";
import "./lab.css";

let uid = 1;
const grp = (hull: string, weapon: string | null, defense: string | null, count: number): Group => ({ id: uid++, hull, weapon, defense, count });
const PRESETS: Record<string, { note: string; setup: Partial<Setup> }> = {
  even: { note: "Five frigates each, same weapons, open space.", setup: { attacker: [grp("frigate", "kinetic", "armor", 5)], defender: [grp("frigate", "kinetic", "armor", 5)], ownsSystem: false, foeTech: 1, homeSystem: false, worldsHeld: 0 } },
  counter: { note: "Lasers against armour: the counter should win despite fewer ships.", setup: { attacker: [grp("frigate", "laser", "shields", 4)], defender: [grp("frigate", "missiles", "armor", 5)], ownsSystem: false, foeTech: 1, homeSystem: false, worldsHeld: 0 } },
  siege: { note: "Attacking a rival's home system with its defence stations.", setup: { attacker: [grp("cruiser", "laser", "shields", 3), grp("destroyer", "kinetic", "armor", 4)], defender: [grp("frigate", "missiles", "pd", 3)], ownsSystem: true, foeTech: 3, homeSystem: true, worldsHeld: 2 } },
  swarm: { note: "Twelve corvettes against one dreadnought.", setup: { attacker: [grp("corvette", "missiles", "pd", 12)], defender: [grp("dreadnought", "antimatter", "shields", 1)], ownsSystem: false, foeTech: 2, homeSystem: false, worldsHeld: 0 } }
};
const START: Setup = { attacker: [], defender: [], foeTech: 1, ownsSystem: false, homeSystem: false, worldsHeld: 0, playerHullTech: "none", battleNo: 1, ...PRESETS.even.setup } as Setup;
const pct = (x: number) => `${Math.round(x * 100)}%`;

function GroupRow({ g, onChange, onRemove }: { g: Group; onChange: (g: Group) => void; onRemove: () => void }) {
  const h = HULLS[g.hull];
  return (
    <div className="grp">
      <select value={g.hull} onChange={e => onChange({ ...g, hull: e.target.value })} aria-label="Hull">{WAR_HULLS.map(id => <option key={id} value={id}>{HULLS[id].name}</option>)}</select>
      <select value={g.weapon ?? ""} onChange={e => onChange({ ...g, weapon: e.target.value || null })} aria-label="Weapon"><option value="">No weapon</option>{Object.entries(WEAPONS).map(([k, w]) => <option key={k} value={k}>{w.name}</option>)}</select>
      <select value={g.defense ?? ""} onChange={e => onChange({ ...g, defense: e.target.value || null })} aria-label="Defence"><option value="">No defence</option>{Object.entries(DEFENSES).map(([k, d]) => <option key={k} value={k}>{d.name}</option>)}</select>
      <input type="number" min={1} max={30} value={g.count} onChange={e => onChange({ ...g, count: Math.max(1, Math.min(30, +e.target.value || 1)) })} aria-label="How many" />
      <button className="x" onClick={onRemove} aria-label="Remove">×</button>
      <small>{h.name}: hull {h.hp}, attack {h.atk}. {h.note}</small>
    </div>
  );
}
function Side({ title, groups, set, color }: { title: string; groups: Group[]; set: (g: Group[]) => void; color: string }) {
  return (
    <section className="side">
      <h3><i style={{ background: color }} />{title}</h3>
      {groups.map(g => <GroupRow key={g.id} g={g} onChange={n => set(groups.map(x => (x.id === g.id ? n : x)))} onRemove={() => set(groups.filter(x => x.id !== g.id))} />)}
      <button className="btn small" onClick={() => set([...groups, grp("frigate", "kinetic", "armor", 3)])}>+ Add ships</button>
    </section>
  );
}

function App() {
  const [s, setS] = useState<Setup>(START), [speed, setSpeed] = useState(1), [playKey, setPlayKey] = useState(0), [round, setRound] = useState(0), [mc, setMc] = useState<ReturnType<typeof odds> | null>(null);
  const up = (p: Partial<Setup>) => { setS(x => ({ ...x, ...p })); setMc(null); };
  const result = useMemo(() => fight(s), [s]), units = useMemo(() => roster(s), [s]);
  const foeColor = useMemo(() => stage(s).civs[1].color, []); // eslint-disable-line react-hooks/exhaustive-deps
  const onRound = useCallback((r: number) => setRound(r), []);
  const winText = result.winner === "attacker" ? "You win" : result.winner === "defender" ? "The defender wins" : result.winner === "draw" ? "No winner after 5 rounds: both sides still stand" : "No battle: neither side can fight";
  return (
    <div className="lab">
      <header><div><p className="kicker">Galactic Dominion · Lab</p><h1>Warfare</h1></div><p className="muted">Runs the game's real combat code. Set up two fleets, watch the battle, then roll it hundreds of times to see the odds. Tell me what feels wrong.</p></header>
      <div className="cols">
        <aside className="setup">
          <div className="presets">{Object.entries(PRESETS).map(([k, p]) => <button key={k} className="chip" title={p.note} onClick={() => { up(p.setup); setPlayKey(x => x + 1); }}>{k === "even" ? "Even fight" : k === "counter" ? "Counters" : k === "siege" ? "Home siege" : "Swarm vs giant"}</button>)}</div>
          <Side title="You (attacker)" groups={s.attacker} set={g => up({ attacker: g })} color="#e2b24a" />
          <Side title="Rival empire (defender)" groups={s.defender} set={g => up({ defender: g })} color={foeColor} />
          <section className="side">
            <h3>Rival and battlefield</h3>
            <label>Rival technology level <b>{s.foeTech}</b><input type="range" min={1} max={6} step={0.5} value={s.foeTech} onChange={e => up({ foeTech: +e.target.value })} /><small>Their ships' hull and attack are multiplied by {(0.7 + s.foeTech * 0.45).toFixed(2)}.</small></label>
            <label className="check"><input type="checkbox" checked={s.ownsSystem} onChange={e => up({ ownsSystem: e.target.checked })} />Fight in a system they own (adds defence stations)</label>
            {s.ownsSystem && <><label>Worlds they hold here <b>{s.worldsHeld}</b><input type="range" min={0} max={4} value={s.worldsHeld} onChange={e => up({ worldsHeld: +e.target.value })} /></label>
              <label className="check"><input type="checkbox" checked={s.homeSystem} onChange={e => up({ homeSystem: e.target.checked })} />It is their home system</label></>}
            <label>Your hull technology<select value={s.playerHullTech} onChange={e => up({ playerHullTech: e.target.value as Setup["playerHullTech"] })}><option value="none">None</option><option value="nanotechnology">Nanotechnology (+15% hull)</option><option value="neutronium">Neutronium (+30% hull)</option></select></label>
          </section>
        </aside>
        <main className="arena">
          <Replay log={result.log} speed={speed} playKey={playKey + s.battleNo} onRound={onRound} foeColor={foeColor} />
          <div className="controls">
            <button className="btn gold" onClick={() => setPlayKey(x => x + 1)}>Replay</button>
            <button className="btn" onClick={() => { up({ battleNo: s.battleNo + 1 }); setPlayKey(x => x + 1); }}>Same fleets, new luck</button>
            <span className="muted">Speed</span>{[0.5, 1, 2, 4].map(v => <button key={v} className={"chip" + (speed === v ? " on" : "")} onClick={() => setSpeed(v)}>{v}×</button>)}
            <span className="muted">Battle #{s.battleNo} · round {round || "–"}</span>
          </div>
          <div className={"outcome " + result.winner}><b>{winText}</b><span>You lost {result.aLost} of {result.log.a.length} · they lost {result.bLost} of {result.log.b.length} · {result.rounds} round{result.rounds === 1 ? "" : "s"}</span>
            {result.winner === "attacker" && s.ownsSystem && <span>Next: with nothing armed of theirs left, a 3-turn siege would take the system.</span>}</div>
          <table className="rounds"><thead><tr><th>Round</th><th>Your damage</th><th>Their damage</th><th>Your hull left</th><th>Their hull left</th></tr></thead>
            <tbody>{result.log.hpAfterRound.map((h, i) => { const a = h.a.reduce((x, y) => x + y, 0), b = h.b.reduce((x, y) => x + y, 0), dA = result.log.shots.filter(x => x.round === i && x.side === "a").reduce((t, x) => t + x.dmg, 0), dB = result.log.shots.filter(x => x.round === i && x.side === "b").reduce((t, x) => t + x.dmg, 0);
              return <tr key={i} className={round === i + 1 ? "on" : ""}><td>{i + 1}</td><td>{dA}</td><td>{dB}</td><td>{a} / {Math.round(result.aHp0)}</td><td>{b} / {Math.round(result.bHp0)}</td></tr>; })}</tbody></table>
        </main>
        <aside className="results">
          <section><h3>Odds</h3>
            {!mc ? <button className="btn gold wide" onClick={() => setMc(odds(s, 500))}>Fight it 500 times</button> : <>
              <div className="bars"><i className="att" style={{ width: pct(mc.att) }} /><i className="draw" style={{ width: pct(mc.draw) }} /><i className="def" style={{ width: pct(mc.def) }} /></div>
              <p><b className="good">You win {pct(mc.att)}</b> · draw {pct(mc.draw)} · <b className="bad">they win {pct(mc.def)}</b></p>
              <p className="muted">On average you lose {mc.aLost.toFixed(1)} ships and they lose {mc.bLost.toFixed(1)}. Battles lasting 1–5 rounds: {mc.rounds.slice(1).map(n => pct(n / mc.runs)).join(" · ")}.</p>
              <button className="btn small" onClick={() => setMc(odds(s, 500))}>Run again</button></>}
          </section>
          <section><h3>Units as the game sees them</h3>
            {(["a", "b"] as const).map(k => <div key={k} className="roster"><b>{k === "a" ? "You" : "Rival"}</b>{units[k].length === 0 && <span className="muted">Nothing.</span>}
              {Object.values(units[k].reduce((m, u) => { const key = `${u.name}|${u.hp}|${u.atk}|${u.weapon}|${u.defense}`; (m[key] ??= { ...u, n: 0 }).n++; return m; }, {} as Record<string, typeof units.a[number] & { n: number }>)).map((u, i) =>
                <span key={i}>{u.n}× {u.name}: hull {u.hp}, attack {u.atk}{u.weapon ? `, ${WEAPONS[u.weapon].name.toLowerCase()}` : ""}{u.defense ? `, ${DEFENSES[u.defense].name.toLowerCase()}` : ""}</span>)}</div>)}
          </section>
          <section className="rules"><h3>Current rules</h3>
            <ol>
              <li>A battle happens at the end of a turn when two empires at war have forces in the same system. It lasts at most <b>5 rounds</b>; both sides fire at the same time.</li>
              <li>Every armed unit fires <b>one shot per round</b>. Targets rotate in a fixed order (unit 1 hits target 1, then 2…). There is no focus fire and no choosing targets.</li>
              <li>Damage = attack × weapon-against-defence multiplier × luck (85–115%). Luck is the only randomness.</li>
              <li>Railguns ×1.5 vs shields, ×0.7 vs armour. Lasers ×1.5 vs armour, ×0.7 vs shields. Missiles ×0.4 vs point defence. Plasma and antimatter are even.</li>
              <li>Armour +40% hull. Point defence +15%. Shields +35% and regenerate 8% each round. Stealth can't be hit in round 1.</li>
              <li>A weapon multiplies the hull's attack (railguns ×1, missiles ×1.3, lasers ×1.1, plasma ×1.5, antimatter ×2). With no weapon a warship still fires at ×0.8.</li>
              <li>Rival technology multiplies their hull and attack. Yours only adds hull (Nanotechnology, Neutronium), never attack.</li>
              <li>In a system they own, the rival gets defence stations (hull 130, attack 18) by technology, worlds held, and +2 at home. They are back to full every battle.</li>
              <li>Ships never repair. Damage carries over until they die. There's no retreat and no experience.</li>
              <li>If you win and they have nothing armed left in their system, a 3-turn siege takes the whole system.</li>
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
