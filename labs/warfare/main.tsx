import { StrictMode, useCallback, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { HULLS, WEAPONS, DEFENSES } from "../../src/data/space";
import { fight, odds, roster, stage, WAR_HULLS, type Group, type Setup } from "./sim";
import { Replay } from "./Replay";
import "./lab.css";

let uid = 1;
const grp = (hull: string, weapon: string | null, defense: string | null, count: number): Group => ({ id: uid++, hull, weapon, defense, count });
const PRESETS: Record<string, { note: string; setup: Partial<Setup> }> = {
  even: { note: "Five frigates each, same weapons, open space.", setup: { attacker: [grp("frigate", "kinetic", "armor", 5)], defender: [grp("frigate", "kinetic", "armor", 5)], ownsSystem: false, foeTech: 1, myMilitary: 0, homeSystem: false, worldsHeld: 0 } },
  counter: { note: "Lasers against armour: the counter should win despite fewer ships.", setup: { attacker: [grp("frigate", "laser", "shields", 4)], defender: [grp("frigate", "missiles", "armor", 5)], ownsSystem: false, foeTech: 1, myMilitary: 0, homeSystem: false, worldsHeld: 0 } },
  siege: { note: "Attacking a rival's home system with its defence stations.", setup: { attacker: [grp("cruiser", "laser", "shields", 3), grp("destroyer", "kinetic", "armor", 4)], defender: [grp("frigate", "missiles", "pd", 3)], ownsSystem: true, foeTech: 3, myMilitary: 4, homeSystem: true, worldsHeld: 2 } },
  swarm: { note: "Twelve corvettes against one dreadnought.", setup: { attacker: [grp("corvette", "missiles", "pd", 12)], defender: [grp("dreadnought", "antimatter", "shields", 1)], ownsSystem: false, foeTech: 2, myMilitary: 2, homeSystem: false, worldsHeld: 0 } }
};
const START: Setup = { attacker: [], defender: [], foeTech: 1, ownsSystem: false, homeSystem: false, worldsHeld: 0, playerHullTech: "none", myMilitary: 0, battleNo: 1, ...PRESETS.even.setup } as Setup;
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
  const winText = result.winner === "attacker" ? (result.retreated ? "You win: they withdraw" : "You win") : result.winner === "defender" ? (result.retreated ? "They win: you withdraw" : "The defender wins") : result.winner === "draw" ? "Undecided this turn" : "No battle: neither side can fight";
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
            <label>Rival technology level <b>{s.foeTech}</b><input type="range" min={1} max={6} step={0.5} value={s.foeTech} onChange={e => up({ foeTech: +e.target.value })} /><small>Their ships' and stations' hull and attack ×{(0.7 + s.foeTech * 0.45).toFixed(2)}.</small></label>
            <label className="check"><input type="checkbox" checked={s.ownsSystem} onChange={e => up({ ownsSystem: e.target.checked })} />Fight in a system they own (adds defence stations)</label>
            {s.ownsSystem && <><label>Worlds they hold here <b>{s.worldsHeld}</b><input type="range" min={0} max={4} value={s.worldsHeld} onChange={e => up({ worldsHeld: +e.target.value })} /></label>
              <label className="check"><input type="checkbox" checked={s.homeSystem} onChange={e => up({ homeSystem: e.target.checked })} />It is their home system</label></>}
            <label>Your military research <b>{s.myMilitary} of 10 techs</b><input type="range" min={0} max={10} value={s.myMilitary} onChange={e => up({ myMilitary: +e.target.value })} /><small>Your arms level {(1 + s.myMilitary * 0.5).toFixed(1)}: your ships' hull and attack ×{(0.7 + (1 + s.myMilitary * 0.5) * 0.45).toFixed(2)}.</small></label>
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
          <div className={"outcome " + result.winner}><b>{winText}</b><span>You lost {result.aLost} of {result.log.a.length} · they lost {result.bLost} of {result.log.b.length} · {result.rounds} round{result.rounds === 1 ? "" : "s"} · {result.hits} of {result.shots} shots hit, {result.crits} critical</span>
            {result.retreated > 0 && <span>The beaten side withdrew {result.retreated} ship{result.retreated === 1 ? "" : "s"} to its nearest system.</span>}
            {result.winner === "draw" && <span className="muted">Both sides are still standing. In the game the battle carries on next turn, with the damage kept.</span>}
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
              <p className="muted">On average you lose {mc.aLost.toFixed(1)} ships and they lose {mc.bLost.toFixed(1)}. A side withdrew in {pct(mc.retreats)} of battles. "Draw" means still fighting after 8 rounds; it carries on next turn.</p>
              <button className="btn small" onClick={() => setMc(odds(s, 500))}>Run again</button></>}
          </section>
          <section><h3>Units as the game sees them</h3>
            {(["a", "b"] as const).map(k => <div key={k} className="roster"><b>{k === "a" ? "You" : "Rival"}</b>{units[k].length === 0 && <span className="muted">Nothing.</span>}
              {Object.values(units[k].reduce((m, u) => { const key = `${u.name}|${u.hp}|${u.atk}|${u.weapon}|${u.defense}`; (m[key] ??= { ...u, n: 0 }).n++; return m; }, {} as Record<string, typeof units.a[number] & { n: number }>)).map((u, i) =>
                <span key={i}>{u.n}× {u.name}: hull {u.hp}, attack {u.atk}{u.weapon ? `, ${WEAPONS[u.weapon].name.toLowerCase()}` : ""}{u.defense ? `, ${DEFENSES[u.defense].name.toLowerCase()}` : ""}</span>)}</div>)}
          </section>
          <section className="rules"><h3>Current rules</h3>
            <ol>
              <li>A battle happens at the end of a turn when two empires at war have forces in the same system. Both sides fire at once each round, for up to <b>8 rounds</b> or until one side has nothing armed left.</li>
              <li>Each side <b>focuses fire</b>: about 65% of shots go at the enemy closest to dying, the rest at random targets, so ships actually die.</li>
              <li>Every shot rolls to <b>hit</b>: 85%, less against small hulls (corvette −22%, frigate −14%, destroyer −12%, cruiser −7%) and −20% more against stealth. A hit is a <b>critical</b> 10% of the time (×1.75).</li>
              <li>Damage = attack × weapon-against-defence × luck (80–120%). Railguns ×1.5 vs shields, ×0.7 vs armour; lasers ×1.5 vs armour, ×0.7 vs shields; missiles ×0.4 vs point defence.</li>
              <li>Armour +40% hull. Point defence +15%. Shields +35% and regenerate 8% each round. Stealth is hard to hit.</li>
              <li><b>Arms technology</b> multiplies hull <i>and</i> attack by 0.7 + 0.45 × level, the same for everyone. Your level is 1 + 0.5 per Military technology; a rival's is its technology. Defence stations scale too.</li>
              <li>If both sides still stand after 8 rounds, one left under 75% of the other's strength <b>withdraws</b> to its nearest system (unless it has stations to hold). Otherwise the fight carries on next turn.</li>
              <li><b>Repairs</b>: a ship that did not fight repairs 5% of its hull a turn in deep space, 15% in your own system, 35% where you have a Spaceport.</li>
              <li>If you win and they have nothing armed left in their system, a 3-turn siege takes the whole system.</li>
              <li>Not yet: experience and ranks, attacking a single planet, retreat orders you give yourself.</li>
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
