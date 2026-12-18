import { StrictMode, useCallback, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { HULLS, WEAPONS, DEFENSES } from "../../src/data/space";
import { HULL_STRENGTH } from "../../src/data/combat";
import { fight, odds, roster, stage, threeTurnOdds, matchups, RANK_NAMES, WAR_HULLS, type Group, type Setup } from "./sim";
import { XP } from "../../src/data/combat";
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
      <select value={g.rank ?? 0} onChange={e => onChange({ ...g, rank: +e.target.value })} aria-label="Rank">{RANK_NAMES.map((r, i) => <option key={r} value={i}>{r}</option>)}</select>
      <input type="number" min={1} max={30} value={g.count} onChange={e => onChange({ ...g, count: Math.max(1, Math.min(30, +e.target.value || 1)) })} aria-label="How many" />
      <button className="x" onClick={onRemove} aria-label="Remove">×</button>
      <small>{h.name}: base strength {HULL_STRENGTH[g.hull]}. {h.note}{g.rank ? ` ${RANK_NAMES[g.rank]}: ${XP.ranks[g.rank - 1]} XP, +${g.rank * 15}% strength.` : ""}</small>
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
  const winText = result.winner === "attacker" ? (result.retreated ? "You win and capture ships" : "You win") : result.winner === "defender" ? (result.retreated ? "They win and capture ships" : "The defender wins") : result.winner === "draw" ? "Undecided this turn" : "No battle: neither side can fight";
  const three = useMemo(() => threeTurnOdds(s), [s]), table = useMemo(() => matchups(s), [s]);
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
          <div className={"outcome " + result.winner}><b>{winText}</b><span>You lost {result.aLost} of {result.log.a.length} · they lost {result.bLost} of {result.log.b.length} · {result.rounds} round{result.rounds === 1 ? "" : "s"} · {result.shots} shots, {result.kills} kills</span>
            {result.log.xpGained && <span className="muted">Experience: your survivors gained {Math.round(result.log.xpGained.a.reduce((x, y) => x + y, 0) / Math.max(1, result.log.a.filter(u => u.ship).length))} XP each on average.</span>}
            {result.retreated > 0 && <span>The winner captured {result.retreated} ship{result.retreated === 1 ? "" : "s"}: unarmed ones, and warships boarded under 25 HP.</span>}
            {result.winner === "draw" && <span className="muted">Both sides are still standing. In the game the battle carries on next turn, with the damage kept.</span>}
            {result.winner === "attacker" && s.ownsSystem && <span>Next: with nothing armed of theirs left, a 3-turn siege would take the system.</span>}</div>
          <table className="rounds"><thead><tr><th>Round</th><th>Your damage</th><th>Their damage</th><th>Your hull left</th><th>Their hull left</th></tr></thead>
            <tbody>{result.log.hpAfterRound.map((h, i) => { const a = h.a.reduce((x, y) => x + y, 0), b = h.b.reduce((x, y) => x + y, 0), dA = result.log.shots.filter(x => x.round === i && x.side === "a").reduce((t, x) => t + x.dmg, 0), dB = result.log.shots.filter(x => x.round === i && x.side === "b").reduce((t, x) => t + x.dmg, 0);
              return <tr key={i} className={round === i + 1 ? "on" : ""}><td>{i + 1}</td><td>{dA}</td><td>{dB}</td><td>{a} / {Math.round(result.aHp0)}</td><td>{b} / {Math.round(result.bHp0)}</td></tr>; })}</tbody></table>
        </main>
        <aside className="results">
          <section><h3>This turn (500 battles)</h3>
            {!mc ? <button className="btn gold wide" onClick={() => setMc(odds(s, 500))}>Fight it 500 times</button> : <>
              <div className="bars"><i className="att" style={{ width: pct(mc.att) }} /><i className="draw" style={{ width: pct(mc.draw) }} /><i className="def" style={{ width: pct(mc.def) }} /></div>
              <p><b className="good">You win {pct(mc.att)}</b> · draw {pct(mc.draw)} · <b className="bad">they win {pct(mc.def)}</b></p>
              <p className="muted">This turn only. On average you lose {mc.aLost.toFixed(1)} ships and they lose {mc.bLost.toFixed(1)}. Ships were captured in {pct(mc.retreats)} of battles. "Draw" means both still stand; it carries on next turn.</p>
              <button className="btn small" onClick={() => setMc(odds(s, 500))}>Run again</button></>}
          </section>
          <section><h3>Within 3 turns</h3>
            <div className="bars"><i className="att" style={{ width: pct(three.aWin) }} /><i className="draw" style={{ width: pct(three.open) }} /><i className="def" style={{ width: pct(three.bWin) }} /></div>
            <p><b className="good">You win {pct(three.aWin)}</b> · still fighting {pct(three.open)} · <b className="bad">they win {pct(three.bWin)}</b></p>
            <p className="muted">This is the chance the game shows when you drag ships onto an enemy. You lose about {three.aLost.toFixed(1)} ships; they lose about {three.bLost.toFixed(1)}.</p>
          </section>
          <section><h3>Combat preview</h3>
            <table className="mini"><thead><tr><th>Yours vs theirs</th><th>You deal</th><th>You take</th></tr></thead><tbody>
              {table.map((r, i) => <tr key={i}><td>{r.a} ({r.aAtk}) vs {r.b} ({r.bDef})</td><td className="good">{r.dealt || "–"}</td><td className="bad">{r.taken || "–"}</td></tr>)}</tbody></table>
            <p className="muted">Expected HP per shot before the 80–120% roll, like Civ's combat preview. Strength in brackets: yours when firing, theirs when defending.</p>
          </section>
          <section><h3>Units as the game sees them</h3>
            {(["a", "b"] as const).map(k => <div key={k} className="roster"><b>{k === "a" ? "You" : "Rival"}</b>{units[k].length === 0 && <span className="muted">Nothing.</span>}
              {Object.values(units[k].reduce((m, u) => { const key = `${u.name}|${u.hp}|${u.atk}|${u.weapon}|${u.defense}`; (m[key] ??= { ...u, n: 0 }).n++; return m; }, {} as Record<string, typeof units.a[number] & { n: number }>)).map((u, i) =>
                <span key={i}>{u.n}× {u.name}{u.rank ? ` (${RANK_NAMES[u.rank]})` : ""}: {u.hp} HP, strength {u.atk} firing / {u.def} defending{u.weapon ? `, ${WEAPONS[u.weapon].name.toLowerCase()}` : ""}{u.defense ? `, ${DEFENSES[u.defense].name.toLowerCase()}` : ""}</span>)}</div>)}
          </section>
          <section className="rules"><h3>Current rules</h3>
            <ol>
              <li>Modelled on <b>Civilization V</b>. Every ship has <b>100 HP</b> (stations 200) and a <b>Combat Strength</b>. Each hull class sets a base strength: corvette 12, frigate 18, destroyer 26, cruiser 38, carrier 44, battleship 56, dreadnought 90.</li>
              <li>Bonuses are percentages that <b>add together</b>: arms technology +12% per level above 1 (yours: +0.5 level per Military technology), rank +15% each, weapon (missiles +10, lasers +5, plasma +20, antimatter +35, none −20) when firing, defence (armour +20, shields +15, point defence +10, stealth +30) when defending, +15% defending a system you own, flanking +10% per extra ship already firing at the same target (up to +30%).</li>
              <li>Counters: railguns +25% vs shields and −15% vs armour; lasers +25% vs armour and −15% vs shields; missiles −40% vs point defence (carriers ignore it).</li>
              <li><b>Damage</b> per shot = 30 × Civ's ratio multiplier × a roll of 80–120%. At 1.5:1 strength the stronger side deals about 39 and takes about 23; at 2:1 about 52 and 17; at 3:1 about 91 and 10. A ship that is hurt deals up to a third less.</li>
              <li>Three rounds per turn, both sides at once. About 65% of shots focus on the enemy closest to dying.</li>
              <li><b>No withdrawing.</b> A side with nothing armed left, or under half the other's strength (and no stations), is beaten: the winner <b>captures</b> its unarmed ships and boards its warships under 25 HP. The rest fight on next turn.</li>
              <li><b>Experience</b>: +5 per round a ship fires, +3 when fired at, +10 per kill. Ranks at 10, 30, 60, 100 and 150 XP (Regular, Veteran, Elite, Ace, Legend), each +15% strength.</li>
              <li><b>Healing</b> per turn without fighting or flying between stars: 10 HP in the field, 20 in your own system, 25 at a Spaceport. Shields restore 6 HP each round in battle.</li>
              <li>If you win and they have nothing armed left in their system, a 3-turn siege takes the whole system.</li>
              <li>Not yet: choosing promotions, fortifying, admirals, attacking a single planet.</li>
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
