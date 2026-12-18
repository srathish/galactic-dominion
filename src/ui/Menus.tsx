import { useEffect, useRef, useState } from "react";
import { useGame } from "../state/store";
import { deleteSave, downloadSave, listSaves, readSave, readSaveFile, renameSave, type SaveMeta } from "../state/saves";
import { GALAXY_SIZES, type GalaxyShape } from "../engine/generation/galaxy";
import { SCENARIOS } from "../engine/simulation/scenario";
import { formatYear } from "../engine/calendar/calendar";
import type { Speed } from "../engine/types";

const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};
const pop = (b: number) => (b >= 1 ? `${b.toFixed(2)}B` : `${Math.round(b * 1000)}M`);

/** Saves in this browser, newest first, with Load, Rename, Download and Delete. */
export function SaveList({ onLoaded, compact = false }: { onLoaded?: () => void; compact?: boolean }) {
  const [saves, setSaves] = useState<SaveMeta[] | null>(null), [confirm, setConfirm] = useState<string | null>(null), [editing, setEditing] = useState<string | null>(null), [draft, setDraft] = useState("");
  const savedAt = useGame(s => s.savedAt), current = useGame(s => s.currentSave);
  const refresh = () => void listSaves().then(setSaves);
  useEffect(refresh, [savedAt]);
  if (!saves) return <p className="muted">Reading saves…</p>;
  if (!saves.length) return <p className="muted">No saved games in this browser yet. The game also autosaves at the end of every turn.</p>;
  return (
    <ul className="save-list">{saves.map(m => (
      <li key={m.id} className={current?.id === m.id ? "on" : ""}>
        <div className="save-info">
          {editing === m.id
            ? <form onSubmit={e => { e.preventDefault(); void renameSave(m.id, draft.trim() || m.name).then(() => { setEditing(null); refresh(); }); }}><input autoFocus value={draft} onChange={e => setDraft(e.target.value)} aria-label="Save name" maxLength={60} /><button className="btn tiny">Rename</button></form>
            : <b>{m.name}{m.auto && <span className="tag">Auto</span>}{current?.id === m.id && <span className="tag gold">Playing</span>}</b>}
          <span>Turn {m.turn} · {formatYear(m.year)} · {m.era}</span>
          {!compact && <small>{m.civ} · {pop(m.population)} people · {m.worlds} world{m.worlds === 1 ? "" : "s"}, {m.systems} system{m.systems === 1 ? "" : "s"} · saved {ago(m.savedAt)}</small>}
          {compact && <small>Saved {ago(m.savedAt)}</small>}
        </div>
        <div className="save-acts">
          {confirm === m.id
            ? <><span className="neg">Delete for good?</span><button className="btn tiny bad" onClick={() => void deleteSave(m.id).then(() => { setConfirm(null); refresh(); })}>Delete</button><button className="btn tiny" onClick={() => setConfirm(null)}>Keep</button></>
            : <><button className="btn gold tiny" onClick={() => void useGame.getState().loadSlot(m.id).then(ok => ok && onLoaded?.())}>Load</button>
              {!m.auto && <button className="btn tiny" onClick={() => { setEditing(m.id); setDraft(m.name); }}>Rename</button>}
              <button className="btn tiny" title="Download this save as a file" onClick={() => void readSave(m.id).then(g => g && downloadSave(g, m.name))}>Download</button>
              <button className="btn tiny" onClick={() => setConfirm(m.id)} aria-label={`Delete ${m.name}`}>Delete</button></>}
        </div>
      </li>))}
    </ul>
  );
}

/** Opens a save file downloaded earlier. */
function OpenFile({ onLoaded }: { onLoaded?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  return <>
    <button className="btn" onClick={() => input.current?.click()}>Open a save file…</button>
    <input ref={input} type="file" accept=".json,application/json" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const g = await readSaveFile(f); if (!g) { useGame.getState().say("That file is not a Galactic Dominion save, or it is from an older version."); return; } await useGame.getState().openGame(g, null); onLoaded?.(); }} />
  </>;
}

function NewGameForm() {
  const [size, setSize] = useState("small"), [shape, setShape] = useState<GalaxyShape>("spiral"), [speed, setSpeed] = useState<Speed>("standard"), [seed, setSeed] = useState(() => String(Math.floor(Math.random() * 1e6)));
  return (
    <div className="newgame">
      <label>Galaxy size<select value={size} onChange={e => setSize(e.target.value)}>{Object.entries(GALAXY_SIZES).map(([k, v]) => <option key={k} value={k}>{v.name}: {v.systems} stars</option>)}</select></label>
      <label>Galaxy shape<select value={shape} onChange={e => setShape(e.target.value as GalaxyShape)}><option value="spiral">Spiral</option><option value="ring">Ring</option><option value="elliptical">Elliptical</option></select></label>
      <label>Game speed<select value={speed} onChange={e => setSpeed(e.target.value as Speed)}><option value="quick">Quick</option><option value="standard">Standard</option><option value="epic">Epic</option><option value="marathon">Marathon</option><option value="endless">Endless sandbox</option></select></label>
      <label>Seed<span className="seed"><input value={seed} onChange={e => setSeed(e.target.value.replace(/\D/g, "").slice(0, 9))} inputMode="numeric" aria-label="Seed" /><button type="button" className="btn tiny" onClick={() => setSeed(String(Math.floor(Math.random() * 1e6)))}>Random</button></span></label>
      <p className="muted">The same seed and settings always make the same galaxy. You start on Earth in 2026.</p>
      <button className="btn gold big" onClick={() => void useGame.getState().beginNew(Number(seed) || 2026, { galaxy: size, shape, speed })}>Begin</button>
    </div>
  );
}

/** The main menu, over a darkened view of the map. */
export function TitleScreen() {
  const [view, setView] = useState<"main" | "new" | "load" | "jump">("main"), [latest, setLatest] = useState<SaveMeta | null | undefined>(undefined);
  const playing = useGame(s => s.game.turn > 1 || s.currentSave !== null);
  useEffect(() => { void listSaves().then(l => setLatest(l[0] ?? null)); }, [view]);
  const st = useGame.getState();
  return (
    <div className="title-screen">
      <div className="title-card">
        <header className="title-head"><p className="title-kicker">A turn-based strategy game, from Earth to the stars</p><h1>Galactic Dominion</h1></header>
        {view === "main" && <nav className="title-menu">
          {playing && <button className="btn gold big" onClick={() => st.play()}>Return to game</button>}
          {latest && <button className={"btn big" + (playing ? "" : " gold")} onClick={() => void st.loadSlot(latest.id)}>Continue<small>{latest.name} · turn {latest.turn} · {formatYear(latest.year)} · {ago(latest.savedAt)}</small></button>}
          <button className={"btn big" + (!latest && !playing ? " gold" : "")} onClick={() => setView("new")}>New game</button>
          <button className="btn big" onClick={() => setView("load")} disabled={latest === null}>Load game{latest === null && <small>No saves yet</small>}</button>
          <button className="btn big" onClick={() => setView("jump")}>Jump ahead<small>Start from a later age, played for you</small></button>
        </nav>}
        {view !== "main" && <button className="btn tiny back" onClick={() => setView("main")}>‹ Back</button>}
        {view === "new" && <><h2>New game</h2><NewGameForm /></>}
        {view === "load" && <><h2>Load game</h2><SaveList /><div className="row"><OpenFile /></div></>}
        {view === "jump" && <><h2>Jump ahead</h2><p className="muted">The built-in governor plays the early turns so you can try the later stages. It takes a few seconds.</p>
          <div className="rows">{Object.entries(SCENARIOS).map(([k, sc]) => <button key={k} className="btn choice" onClick={() => void st.beginScenario(k)}><b>{sc.name}</b><small>{sc.note}</small></button>)}</div></>}
        <p className="title-foot muted">Saves are kept in this browser. Download a save file to keep it safe or move it to another device.</p>
      </div>
    </div>
  );
}

const TIPS = ["Set a research goal and the tech web picks each step for you.", "Ships on Auto choose their own orders: probes explore, colony ships settle.", "Press F for the ships list, R for research, G for the galaxy.", "Hover anything on the map to see what it is and what it does.", "Each era changes how your cities look."];
export function LoadingScreen() {
  const text = useGame(s => s.loading), [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  if (!text) return null;
  return <div className="loading-screen" role="status" aria-live="polite"><div className="orbit"><span /><span /><span /></div><h2>{text}…</h2><p className="muted">{tip}</p></div>;
}

/** In-game: save into the current slot or a new one, load, or go back to the main menu. */
export function SaveSection() {
  const st = useGame.getState(), game = useGame(s => s.game), current = useGame(s => s.currentSave);
  const [name, setName] = useState(""), defaultName = `${game.civs[0]?.name ?? "Game"}, turn ${game.turn}`;
  return (
    <>
      <div className="row">
        <button className="btn gold" onClick={() => void st.save()}>{current ? `Save to "${current.name}"` : "Save"}</button>
        <form className="row" onSubmit={e => { e.preventDefault(); void st.saveAs(name || defaultName); setName(""); }}><input value={name} onChange={e => setName(e.target.value)} placeholder={defaultName} aria-label="New save name" maxLength={60} /><button className="btn">Save as new</button></form>
      </div>
      <p className="muted">Ctrl+S (⌘S on a Mac) saves too. The game autosaves every turn.</p>
      <h3>Load</h3>
      <SaveList compact onLoaded={() => st.setPanel(null)} />
      <div className="row"><button className="btn" onClick={() => downloadSave(game, current?.name ?? defaultName)}>Download this game as a file</button><OpenFile onLoaded={() => st.setPanel(null)} /><button className="btn" onClick={() => st.toTitle()}>Main menu</button></div>
    </>
  );
}
