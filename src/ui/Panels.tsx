import { useMemo, useState } from "react";
import { useGame } from "../state/store";
import { computeEconomy, ecoOf, empireMods, kardashev, shipCost, worldHabit } from "../engine/economy/economy";
import { gameCalendar, formatYear } from "../engine/calendar/calendar";
import { MARKET_RATE } from "../engine/commands/commands";
import { civPower, civSystems, DIPLO_ACTIONS, effectiveTrust, peacePrice, playerPower } from "../engine/diplomacy/diplomacy";
import { canGoInterstellar, inSystemTurns, knows, sensorRange, shipStats } from "../engine/space/space";
import { cultureGoal, DIPLOMATIC_MIN_TURN, VICTORIES } from "../engine/victory/victory";
import { GALAXY_SIZES, type GalaxyShape } from "../engine/generation/galaxy";
import { SCENARIOS } from "../engine/simulation/scenario";
import { BODY, CIVS, DEFENSES, DISCOVERIES, EVOLUTIONS, GOVERNMENTS, HULLS, MEGAS, WEAPONS } from "../data/space";
import { ADVICE } from "../data/advice";
import { ColonyFleet } from "./ColonyFleet";
import { YIELD_KEYS, type GameState, type Speed } from "../engine/types";
import { audioSettings, setMusic, setVolume } from "../state/audio";
import { Dot, fmt, formatPopulation, Modal, signed } from "./common";
import { TechWeb } from "./TechWeb";

const KARDASHEV = [["Type 0", "Modern humanity"], ["Type I", "Harness planetary-scale energy"], ["Type II", "Harness stellar-scale energy"], ["Type III", "Harness galactic-scale energy"], ["Type IV", "Manipulate universe-scale energy (speculative)"], ["Type V", "Transcend individual universes (speculative)"]];
function Empire({ game }: { game: GameState }) {
  const eco = useMemo(() => computeEconomy(game), [game]), k = kardashev(game, eco), st = useGame.getState(), mods = empireMods(game);
  const megasDone = game.systems.flatMap(s => (s.owner === 0 ? s.megas.filter(m => m.done) : [])), rivals = game.civs.filter(c => !c.human && !c.dormant && c.key !== "voidborn");
  const progress: Record<string, string> = {
    domination: `${rivals.filter(c => !c.alive || c.status === "vassal").length} of ${rivals.length} civilizations subdued`, scientific: knows(game, "unifiedTheory") ? "Done" : `${game.research.known.length} technologies known`,
    economic: knows(game, "galacticMarkets") ? `${game.econLead} of 30 turns in the lead` : "Needs Galactic markets", diplomatic: game.council.formed ? `${game.council.leader === 0 ? "You lead the Council" : "Not leading"}. Next vote on turn ${game.council.nextVote}. two-thirds of the vote, from turn ${DIPLOMATIC_MIN_TURN}${game.turn < DIPLOMATIC_MIN_TURN ? ` (${DIPLOMATIC_MIN_TURN - game.turn} to go)` : ""}` : "No Council yet: meet three civilizations",
    cultural: `${fmt(game.stock.culture)} of ${fmt(cultureGoal(game))} culture`, ascension: game.evolution && game.evolution !== "traditional" ? `${game.ascension.toFixed(0)}% transformed` : "Choose an ascension path first",
    megastructure: `${megasDone.length} of 3 finished${megasDone.some(m => m.id === "dysonSphere") ? "" : ", no Dyson sphere yet"}`, dimensional: megasDone.some(m => m.id === "genesisGate") ? "Done" : "Needs the Genesis gate", survival: game.crisis.defeated ? "Done" : game.crisis.active ? "The Voidborn are here" : "No crisis yet"
  };
  return (
    <Modal title="Empire overview">
      <p>The Terran Commonwealth, {formatYear(gameCalendar(game).year)}. A {GOVERNMENTS[game.government].name.toLowerCase()} of {formatPopulation(game.globalPopulation)} living in {eco.settlements.length} settlements across {game.worlds.filter(w => w.owner === 0).length} worlds.</p>
      <h3>Civilization scale</h3>
      <div className="kscale"><div className="ktrack"><i style={{ left: `${Math.min(100, (k / 5) * 100)}%` }} /></div><ol>{KARDASHEV.map(([a, b], i) => <li key={a} className={Math.floor(k) === i ? "here" : ""}><b>{a}</b><span>{b}</span></li>)}</ol></div>
      <p className="muted">You are Type {k.toFixed(2)}. Energy output and energy megastructures raise it.</p>
      <h3>Worlds</h3>
      <table className="tbl"><thead><tr><th>Settlement</th><th>World</th><th>People</th><th>Housing</th><th>Food</th><th>Production</th><th>Science</th><th /></tr></thead><tbody>{game.worlds.filter(w => w.owner === 0).flatMap(w => w.settlements.map(s => { const e = ecoOf(eco, w.id, s.id); return <tr key={w.id + "-" + s.id}><td>{s.name}</td><td>{game.bodies[w.body].name}{w.kind !== "terran" && w.kind !== "ring" ? ` (${Math.round(worldHabit(w, mods) * 100)}%)` : ""}</td><td>{s.population.toFixed(1)}M</td><td>{e.housing.toFixed(0)}M</td><td className={e.foodNet < 0 ? "neg" : ""}>{signed(e.foodNet)}</td><td>{fmt(e.production)}</td><td>{fmt(e.yields.science)}</td><td><button className="btn tiny" onClick={() => { st.goTo("surface", w.id); useGame.getState().select(s.tile); useGame.getState().focusTile(s.tile, true); st.setPanel(null); }}>Visit</button></td></tr>; }))}</tbody></table>
      <h3>What humanity becomes</h3>
      {game.evolution ? <p><b>{EVOLUTIONS[game.evolution].name}.</b> {EVOLUTIONS[game.evolution].note}{game.evolution !== "traditional" ? ` Transformation ${game.ascension.toFixed(0)}% complete.` : ""}</p> : (
        <div className="rows">{Object.entries(EVOLUTIONS).map(([id, e]) => { const open = e.requires ? knows(game, e.requires) : game.turn >= 40; return <button key={id} className="btn choice" disabled={!open} onClick={() => st.dispatch({ type: "chooseEvolution", path: id })}><b>{e.name}</b><small>{e.note} {open ? "This choice is permanent." : e.requires ? `Research ${e.requires.replace(/([A-Z])/g, " $1").toLowerCase()} first.` : "Opens on turn 40."}</small></button>; })}</div>)}
      <h3>Victories</h3>
      <ul className="paths">{Object.entries(VICTORIES).map(([id, v]) => <li key={id} className={game.victories.includes(id) ? "here" : ""}><b>{v.name}{game.victories.includes(id) ? " ✓" : ""}</b><span>{v.how}</span><span className="pos">{progress[id]}</span></li>)}</ul>
    </Modal>
  );
}
function Economy({ game }: { game: GameState }) {
  const eco = useMemo(() => computeEconomy(game), [game]), st = useGame.getState(), list = eco.settlements.slice(0, 6);
  return (
    <Modal title="Economy" wide>
      <div className="scrollx"><table className="tbl"><thead><tr><th>Per turn</th>{list.map(e => <th key={e.world + "-" + e.id}>{game.worlds[e.world].settlements[e.id].name}</th>)}<th>Empire</th></tr></thead><tbody>
        {YIELD_KEYS.map(k => <tr key={k}><td>{k[0].toUpperCase() + k.slice(1)}</td>{list.map(e => <td key={e.world + "-" + e.id}>{fmt(e.yields[k])}</td>)}<td className={eco.net[k] < 0 ? "neg" : ""}>{signed(eco.net[k])}</td></tr>)}
      </tbody></table></div>
      {eco.settlements.length > 6 && <p className="muted">Showing the first six of {eco.settlements.length} settlements. Empire overview lists them all.</p>}
      <dl className="kv"><dt>Ship upkeep</dt><dd>{signed(-eco.upkeep)} credits</dd><dt>Treaties and tribute</dt><dd>{signed(eco.treatyCredits)} credits</dd>
        <dt>Food shipped to colonies</dt><dd>{fmt(eco.supply.shipped)} of {fmt(eco.supply.need)} needed, capacity {Number.isFinite(eco.supply.capacity) ? fmt(eco.supply.capacity) : "unlimited"}, costing {fmt(eco.supply.cost)} credits</dd></dl>
      {eco.net.energy < 0 && <p className="advice">Energy shortage: production and science are cut by {(eco.energyPenalty * 100).toFixed(0)}%. {ADVICE.energy}</p>}
      {eco.net.food < 0 && <p className="advice">Food shortage. {ADVICE.food}</p>}
      {eco.supply.need > eco.supply.shipped + 0.5 && <p className="advice">Colonies are going hungry. {ADVICE.supply}</p>}
      {eco.net.credits < 0 && <p className="advice">You are losing credits each turn. {ADVICE.credits}</p>}
      {eco.net.minerals < 8 && <p className="advice">Mineral income is low. {ADVICE.minerals}</p>}
      <h3>Market</h3>
      <p className="muted">Buy minerals at {MARKET_RATE} credits each.</p>
      <div className="row">{[50, 150, 500].map(n => <button key={n} className="btn" disabled={game.stock.credits < n * MARKET_RATE} onClick={() => st.dispatch({ type: "market", minerals: n })}>Buy {n} minerals for {Math.ceil(n * MARKET_RATE)} credits</button>)}</div>
    </Modal>
  );
}
function Government({ game }: { game: GameState }) {
  const st = useGame.getState();
  return (
    <Modal title="Government">
      <p>Current system: <b>{GOVERNMENTS[game.government].name}</b>. {GOVERNMENTS[game.government].note} Changing costs 60 influence and 8 stability. You have {fmt(game.stock.influence)} influence.</p>
      {game.stock.influence < 60 && <p className="advice">Not enough influence to reform. {ADVICE.influence}</p>}
      <div className="rows">{Object.entries(GOVERNMENTS).map(([id, g]) => { const locked = g.requires && !knows(game, g.requires), cur = id === game.government; return <button key={id} className={"btn choice" + (cur ? " on" : "")} disabled={!!locked || cur || game.stock.influence < 60} onClick={() => st.dispatch({ type: "setGovernment", gov: id })}><b>{g.name}{cur ? " (current)" : ""}</b><small>{g.note}{locked ? ` Research ${g.requires!.replace(/([A-Z])/g, " $1").toLowerCase()} first.` : ""}</small></button>; })}</div>
      <p className="muted">Stability {game.stability.toFixed(0)}%. {game.stability < 50 ? ADVICE.stability : "Low stability brings demands for independence."}</p>
    </Modal>
  );
}
function Diplomacy({ game }: { game: GameState }) {
  const st = useGame.getState(), met = game.civs.filter(c => !c.human && c.contact), [open, setOpen] = useState<number | null>(met[0]?.id ?? null), pp = playerPower(game), translate = knows(game, "universalTranslation");
  return (
    <Modal title="Diplomacy" wide>
      {!translate && <p className="advice">You can talk, give gifts and fight, but treaties need Universal translation. Research it in the Culture and Diplomacy row.</p>}
      <p className="muted">{game.council.formed ? `Galactic Council: ${game.council.leader === null ? "no leader yet" : game.council.leader === 0 ? "you lead it" : game.civs[game.council.leader].name + " leads it"}. Next vote on turn ${game.council.nextVote}. You need two-thirds of the vote, weighted by star systems, and the Council will not elect you before turn ${DIPLOMATIC_MIN_TURN}. Civilizations that trust you above 30 vote for you.` : `A Galactic Council forms once you have met three civilizations. Leading it with two-thirds of the vote from turn ${DIPLOMATIC_MIN_TURN} is a diplomatic victory.`}</p>
      <div className="civs">{met.map(c => { const trust = effectiveTrust(game, c), def = CIVS.find(d => d.key === c.key), power = civPower(game, c);
        return (
          <div key={c.id} className={"civ" + (open === c.id ? " open" : "")}>
            <button className="civ-head" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}><Dot color={c.color} /><b>{c.name}</b><span className={c.status === "war" ? "neg" : c.status === "peace" ? "muted" : "pos"}>{!c.alive ? (c.status === "vassal" ? "Part of your empire" : "Destroyed") : c.status === "war" ? "At war" : c.status === "alliance" ? "Ally" : c.status === "vassal" ? "Your vassal" : "At peace"}</span><span className="trust"><i style={{ width: `${(trust + 100) / 2}%`, background: trust < 0 ? "var(--bad)" : "var(--good)" }} /></span><span className="num">{Math.round(trust)}</span></button>
            {open === c.id && c.alive && (<div className="civ-body">
              <p>{def?.blurb ?? "Invaders from outside the galaxy."} Type {c.tech.toFixed(1)}, {civSystems(game, c.id).length} star systems, military {power > pp * 1.5 ? "far stronger than yours" : power > pp * 1.1 ? "stronger than yours" : power > pp * 0.7 ? "about equal to yours" : "weaker than yours"}.</p>
              <div className="row"><button className="btn" onClick={() => { const h = game.systems[c.home]; h.seen ? (st.goTo("galaxy"), useGame.getState().selectSystem(c.home), useGame.getState().focusPoint(h.x, h.y, true), st.setPanel(null)) : st.say("You have not located their home system yet. Explore toward them or use Espionage."); }}>Show their home on the map</button>
                {game.ships.some(x => x.civ === c.id) && <span className="muted">{game.ships.filter(x => x.civ === c.id).length} ships known{c.status === "war" ? `, ${game.ships.filter(x => x.civ === c.id && x.route.length).length} on the move` : ""}.</span>}</div>
              {c.status === "war" && <p className="advice">At war for {game.turn - c.warSince} turns. Propose peace is free and works after 8 turns if they are not clearly winning. Buy peace ends it now. If you become much stronger, Demand submission makes them a vassal.</p>}
              {(c.status === "alliance" || c.status === "vassal") && <p className="advice">{trust >= 75 ? "They trust you enough to join the Commonwealth if invited." : `They would join the Commonwealth at trust 75 (now ${Math.round(trust)}).`}</p>}
              <p className="muted">Treaties: {[c.treaties.trade && "trade", c.treaties.research && "research", c.treaties.nap && "non-aggression", c.treaties.borders && "open borders"].filter(Boolean).join(", ") || "none"}.</p>
              <div className="build">{Object.entries(DIPLO_ACTIONS).filter(([id]) => (id === "peace" || id === "reparations" ? c.status === "war" : id === "war" ? c.status !== "war" : id === "tribute" ? c.status !== "vassal" : id === "integrate" ? c.status === "alliance" || c.status === "vassal" : c.status !== "war" || id === "gift" || id === "spy")).map(([id, a]) => <button key={id} className={"btn build-btn" + (id === "war" ? " danger" : "")} onClick={() => st.dispatch({ type: "diplomacy", civ: c.id, action: id })} title={a.note}><span><b>{a.label}{id === "reparations" ? `: ${peacePrice(c)} credits` : ""}</b><small>{a.note}</small></span></button>)}</div>
            </div>)}
          </div>); })}</div>
    </Modal>
  );
}
function Military({ game }: { game: GameState }) {
  const st = useGame.getState(), mods = empireMods(game), mine = game.ships.filter(s => s.civ === 0), hulls = Object.values(HULLS).filter(h => h.role === "war" && knows(game, h.requires));
  const [hull, setHull] = useState(hulls[hulls.length - 1]?.id ?? "corvette"), [weapon, setWeapon] = useState("kinetic"), [defense, setDefense] = useState("armor"), [name, setName] = useState("");
  const weapons = Object.entries(WEAPONS).filter(([, w]) => knows(game, w.requires)), defenses = Object.entries(DEFENSES).filter(([, d]) => knows(game, d.requires));
  return (
    <Modal title="Military" wide>
      <h3>Fleet</h3>
      {mine.length === 0 && <p className="muted">No ships. Build them in a city that has a Spaceport.</p>}
      <table className="tbl"><thead><tr><th>Ship</th><th>Where</th><th>Hull</th><th>Attack</th><th /></tr></thead><tbody>{mine.slice(0, 40).map(s => { const x = shipStats(game, s); return <tr key={s.id}><td>{x.name}</td><td>{s.transit ? `In transit, ${s.eta} turns` : s.body !== null ? game.bodies[s.body].name : game.systems[s.sys].name}</td><td>{s.hp} of {x.maxHp}</td><td>{x.atk.toFixed(0)}</td><td><button className="btn tiny" onClick={() => { st.selectShips([s.id]); st.goTo(s.transit ? "galaxy" : "system", s.sys); useGame.getState().selectSystem(s.sys); if (s.body !== null) useGame.getState().selectBody(s.body); st.setPanel(null); }}>Go to</button></td></tr>; })}</tbody></table>
      <h3>Ship designer</h3>
      {hulls.length === 0 ? <p className="advice">No warship hulls yet. Research Orbital defense for the Corvette, then Railguns for the Frigate.</p> : (<>
        <div className="row">
          <select id="d-hull" value={hull} onChange={e => setHull(e.target.value)} aria-label="Hull">{hulls.map(h => <option key={h.id} value={h.id}>{h.name}: hull {h.hp}, attack {h.atk}</option>)}</select>
          <select id="d-weapon" value={weapon} onChange={e => setWeapon(e.target.value)} aria-label="Weapon">{weapons.length === 0 && <option value="">No weapons researched</option>}{weapons.map(([id, w]) => <option key={id} value={id}>{w.name}</option>)}</select>
          <select id="d-defense" value={defense} onChange={e => setDefense(e.target.value)} aria-label="Defense">{defenses.length === 0 && <option value="">No defenses researched</option>}{defenses.map(([id, d]) => <option key={id} value={id}>{d.name}</option>)}</select>
          <input id="d-name" type="text" placeholder="Design name" value={name} maxLength={28} onChange={e => setName(e.target.value)} aria-label="Design name" />
          <button className="btn gold" onClick={() => { if (st.dispatch({ type: "saveDesign", design: { id: "", name, hull, weapon: weapons.some(w => w[0] === weapon) ? weapon : null, defense: defenses.some(d => d[0] === defense) ? defense : null, engine: 1 } })) { st.say(`Design saved. Build it in any city with a Spaceport.`); setName(""); } }}>Save design</button>
        </div>
        <p className="muted">{DEFENSES[defense]?.note ?? ""} Railguns beat shields, lasers beat armor, missiles are stopped by point defense.</p></>)}
      <div className="build">{game.designs.filter(d => HULLS[d.hull].role === "war").map(d => { const c = shipCost(game, d.id, mods); return <div key={d.id} className="btn build-btn static"><span><b>{d.name}</b><small>{HULLS[d.hull].name}, {d.weapon ? WEAPONS[d.weapon].name : "unarmed"}, {d.defense ? DEFENSES[d.defense].name : "no defense"} · {c.production} production, {c.minerals} minerals</small></span></div>; })}</div>
      <h3>Recent battles</h3>
      {game.battles.length === 0 && <p className="muted">None yet.</p>}
      {game.battles.slice(0, 6).map((b, i) => <div key={i} className="battle"><p><b>{game.systems[b.sys].name}, turn {b.turn}:</b> <Dot color={game.civs[b.a].color} />{game.civs[b.a].name} lost {b.aLost}; <Dot color={game.civs[b.b].color} />{game.civs[b.b].name} lost {b.bLost}. {b.winner === null ? "Undecided." : game.civs[b.winner].name + " held the field."}</p>
        <div className="rounds">{b.rounds.map((r, j) => <span key={j} title={`Round ${j + 1}`}><i style={{ height: `${Math.min(100, (r.aHp / Math.max(1, b.rounds[0].aHp + b.rounds[0].bDmg)) * 100)}%`, background: game.civs[b.a].color }} /><i style={{ height: `${Math.min(100, (r.bHp / Math.max(1, b.rounds[0].bHp + b.rounds[0].aDmg)) * 100)}%`, background: game.civs[b.b].color }} /></span>)}</div></div>)}
    </Modal>
  );
}
function Exploration({ game }: { game: GameState }) {
  const seen = game.systems.filter(s => s.seen).length, explored = game.systems.filter(s => s.explored).length, range = sensorRange(game), drives = [knows(game, "generationShips") && "sub-light generation ships (slow, short range)", knows(game, "hyperspace") && "hyperspace lanes (one turn per lane)", knows(game, "warpDrive") && "warp drive (any star in range)", knows(game, "wormholeDetection") && (knows(game, "wormholeStabilization") ? "stable wormholes" : "unstable wormholes"), knows(game, "artificialWormholes") && "wormhole gates"].filter(Boolean);
  return (
    <Modal title="Exploration">
      <dl className="kv"><dt>Stars seen</dt><dd>{seen} of {game.systems.length}</dd><dt>Systems explored</dt><dd>{explored}</dd><dt>Sensor range</dt><dd>{range > 1e6 ? "The whole galaxy" : range + " light-years"}</dd><dt>Flights inside a system</dt><dd>{inSystemTurns(game)} turn{inSystemTurns(game) === 1 ? "" : "s"}</dd><dt>Interstellar travel</dt><dd>{drives.length ? drives.join("; ") : "None yet"}</dd></dl>
      {!canGoInterstellar(game) && <p className="advice">To leave the solar system, research Generation ships, Hyperspace navigation or Warp drive. All three need Fusion propulsion first.</p>}
      {!knows(game, "reusableRockets") && <p className="advice">Research Reusable rockets and build a Spaceport to launch your first probe.</p>}
      <h3>Colony ships</h3>
      <ColonyFleet game={game} />
      <h3>Solar system</h3>
      <ul className="paths">{game.systems[0].bodies.map(i => game.bodies[i]).map(b => <li key={b.id}><b>{b.name}</b><span>{b.surveyed ? BODY[b.type].name : "Not surveyed: send a probe"}</span><span className="pos">{b.owner === 0 ? (b.outpost ? "Outpost" : b.world !== null ? "Settled" : "Yours") : ""}</span></li>)}</ul>
      <h3>Discoveries</h3>
      {game.discoveries.length === 0 ? <p className="muted">Nothing yet. About a third of unclaimed star systems hide something.</p> : <ul className="paths">{game.discoveries.map((d, i) => <li key={i}><b>{DISCOVERIES[d].name}</b><span>{DISCOVERIES[d].text}</span></li>)}</ul>}
      <h3>Megastructures you can build</h3>
      <ul className="paths">{Object.values(MEGAS).filter(m => knows(game, m.requires)).map(m => <li key={m.id}><b>{m.name}</b><span>{m.note}</span></li>)}{!Object.values(MEGAS).some(m => knows(game, m.requires)) && <li><span>None yet.</span></li>}</ul>
    </Modal>
  );
}
function SystemMenu({ game }: { game: GameState }) {
  const st = useGame.getState(), low = useGame(s => s.lowQuality), large = useGame(s => s.largeText), savedAt = useGame(s => s.savedAt);
  const [size, setSize] = useState("tiny"), [shape, setShape] = useState<GalaxyShape>("spiral"), [speed, setSpeed] = useState<Speed>("standard"), [, bump] = useState(0);
  return (
    <Modal title="Save, load and settings">
      <div className="row"><button className="btn gold" onClick={() => void st.save()}>Save game</button><button className="btn" onClick={() => void st.load()}>Load game</button><button className="btn" onClick={() => void st.load("autosave")}>Load autosave</button></div>
      <p className="muted">{savedAt ? `Last saved ${new Date(savedAt).toLocaleTimeString()}.` : "The game autosaves every turn in this browser."} Seed {game.seed}.</p>
      <h3>New game</h3>
      <div className="row">
        <select id="ng-size" value={size} onChange={e => setSize(e.target.value)} aria-label="Galaxy size">{Object.entries(GALAXY_SIZES).map(([k, v]) => <option key={k} value={k}>{v.name}: {v.systems} stars</option>)}</select>
        <select id="ng-shape" value={shape} onChange={e => setShape(e.target.value as GalaxyShape)} aria-label="Galaxy shape"><option value="spiral">Spiral</option><option value="ring">Ring</option><option value="elliptical">Elliptical</option></select>
        <select id="ng-speed" value={speed} onChange={e => setSpeed(e.target.value as Speed)} aria-label="Game speed"><option value="quick">Quick</option><option value="standard">Standard</option><option value="epic">Epic</option><option value="marathon">Marathon</option><option value="endless">Endless sandbox</option></select>
      </div>
      <div className="row"><button className="btn" onClick={() => st.startNew(2026, { galaxy: size, shape, speed })}>Start (seed 2026)</button><button className="btn" onClick={() => st.startNew(Math.floor(Math.random() * 1e6), { galaxy: size, shape, speed })}>Start with a random seed</button></div>
      <h3>Jump ahead</h3>
      <p className="muted">Load a game the built-in governor has already played, to try the later stages. It takes a few seconds to prepare and replaces the current game.</p>
      <div className="rows">{Object.entries(SCENARIOS).map(([k, sc]) => <button key={k} className="btn choice" onClick={() => st.startScenario(k)}><b>{sc.name}</b><small>{sc.note}</small></button>)}</div>
      <h3>Graphics and text</h3>
      <div className="row"><button className={"chip" + (!low ? " on" : "")} onClick={() => st.setLowQuality(false)}>High detail</button><button className={"chip" + (low ? " on" : "")} onClick={() => st.setLowQuality(true)}>Low detail (faster)</button><button className={"chip" + (large ? " on" : "")} onClick={() => st.setLargeText(!large)}>Larger text</button></div>
      <h3>Sound</h3>
      <div className="row"><button className={"chip" + (audioSettings.sfx ? " on" : "")} onClick={() => { audioSettings.sfx = !audioSettings.sfx; bump(n => n + 1); }}>Sound effects</button><button className={"chip" + (audioSettings.music ? " on" : "")} onClick={() => { setMusic(!audioSettings.music); bump(n => n + 1); }}>Music</button>
        <label className="vol">Volume <input id="vol" type="range" min={0} max={1} step={0.05} defaultValue={audioSettings.volume} onChange={e => setVolume(Number(e.target.value))} /></label></div>
    </Modal>
  );
}
export function Panels({ game }: { game: GameState }) {
  const panel = useGame(s => s.panel);
  if (panel === "research") return <Modal title="Technology web" wide><TechWeb /></Modal>;
  if (panel === "empire") return <Empire game={game} />; if (panel === "economy") return <Economy game={game} />; if (panel === "government") return <Government game={game} />;
  if (panel === "diplomacy") return <Diplomacy game={game} />; if (panel === "military") return <Military game={game} />; if (panel === "exploration") return <Exploration game={game} />; if (panel === "system") return <SystemMenu game={game} />;
  if (panel === "help") return (
    <Modal title="Controls">
      <dl className="kv keys"><dt>Drag, or W A S D</dt><dd>Move the camera</dd><dt>Mouse wheel or two-finger pinch</dt><dd>Zoom continuously, from the surface out through orbit and the star system to the stars you have discovered</dd><dt>Right or middle drag, Q and E</dt><dd>Rotate and tilt</dd><dt>Click</dt><dd>Select a tile, city, world or star</dd><dt>Double-click</dt><dd>Fly to a tile, land on a world, or enter a star system</dd><dt>Space</dt><dd>End turn</dd><dt>R</dt><dd>Technology web</dd><dt>G</dt><dd>Galaxy map</dd><dt>Escape</dt><dd>Cancel, close, deselect, then go up one scale</dd></dl>
      <p>The bar under the resources jumps between the galaxy, the current star system and a world's surface. The scroll wheel moves through the same journey without a cut. Unexplored space stays dark. Ships are built in cities with a Spaceport and are ordered from the system and galaxy views: tick a ship, press Move, click a destination.</p>
      <p>The goal box above the minimap always shows the next thing to try.</p>
    </Modal>);
  return null;
}
