import { useMemo, useState } from "react";
import { TECH_LIST, TECHS, TRACKS, type TechDef, type Track } from "../data/technologies";
import { researchPath, techAvailable, techCost } from "../engine/turns/turn";
import { useGame } from "../state/store";

const COL_W = 214, NODE_W = 178, NODE_H = 40, ROW_H = 50, LEFT = 196;
/** Lays the web out as one band per research track and one column per tier. */
function layout() {
  const pos: Record<string, { x: number; y: number }> = {}, bands: { track: Track; y: number; h: number }[] = []; let y = 12;
  for (const track of TRACKS) {
    const list = TECH_LIST.filter(t => t.track === track), perTier: Record<number, TechDef[]> = {};
    for (const t of list) (perTier[t.tier] ??= []).push(t);
    const rows = Math.max(1, ...Object.values(perTier).map(a => a.length)), h = rows * ROW_H + 10;
    for (const tier in perTier) perTier[tier].forEach((t, i) => { pos[t.id] = { x: LEFT + (t.tier - 1) * COL_W, y: y + 5 + i * ROW_H + ((rows - perTier[tier].length) * ROW_H) / 2 }; });
    bands.push({ track, y, h }); y += h;
  }
  return { pos, bands, height: y + 12, width: LEFT + 7 * COL_W };
}

export function TechWeb() {
  const game = useGame(s => s.game), dispatch = useGame(s => s.dispatch);
  const { pos, bands, height, width } = useMemo(layout, []);
  const [query, setQuery] = useState(""), [track, setTrack] = useState<Track | "All">("All"), [picked, setPicked] = useState<string | null>(game.research.current);
  const known = new Set(game.research.known), sci = Math.max(0.1, game.income.science);
  const chain = useMemo(() => { const s = new Set<string>(); const walk = (id: string) => { if (s.has(id)) return; s.add(id); TECHS[id].pre.forEach(walk); }; if (picked) walk(picked); return s; }, [picked]);
  const matches = (t: TechDef) => (track === "All" || t.track === track) && (!query || (t.name + " " + t.desc).toLowerCase().includes(query.toLowerCase()));
  const state = (t: TechDef) => known.has(t.id) ? "known" : game.research.current === t.id ? "current" : t.future ? "future" : techAvailable(game, t.id) ? "open" : "locked";
  const sel = picked ? TECHS[picked] : null, selState = sel ? state(sel) : null;
  // the first thing you can research right now on the way to a locked technology
  const stepTo = (id: string): string | null => { const seen = new Set<string>(), walk = (x: string): string | null => { if (seen.has(x) || known.has(x)) return null; seen.add(x); if (techAvailable(game, x)) return x; for (const p of TECHS[x].pre) { const r = walk(p); if (r) return r; } return null; }; return walk(id); };
  const goal = game.research.goal ?? null, goalLeft = goal ? researchPath(game, goal) : [];
  const path = sel ? researchPath(game, sel.id) : [], pathTurns = Math.max(1, Math.ceil((path.reduce((n, id) => n + techCost(game, id), 0) - game.research.progress) / Math.max(1, sci)));
  const next = sel && selState === "locked" ? stepTo(sel.id) : null, missing = sel ? sel.pre.filter(p => !known.has(p)).map(p => TECHS[p].name) : [];
  return (
    <div className="techweb">
      <div className="tech-tools">
        <input id="tech-search" type="search" placeholder="Search technologies" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search technologies" />
        <select id="tech-track" value={track} onChange={e => setTrack(e.target.value as Track | "All")} aria-label="Filter by track"><option>All</option>{TRACKS.map(t => <option key={t}>{t}</option>)}</select>
        <span className="legend"><i className="k known" />Known<i className="k open" />Available<i className="k locked" />Needs prerequisites</span>
      </div>
      <div className="avail"><span className="muted">{game.research.current ? "Researching " + TECHS[game.research.current].name + ". " : ""}Available now:</span>{TECH_LIST.filter(t => techAvailable(game, t.id)).sort((x, y) => x.tier - y.tier).map(t => <button key={t.id} className={"chip" + (picked === t.id ? " on" : "")} onClick={() => setPicked(t.id)}>{t.name} <small>T{t.tier}</small></button>)}{!TECH_LIST.some(t => techAvailable(game, t.id)) && <span className="muted">nothing, everything is researched.</span>}</div>
      <div className="tech-scroll">
        <svg width={width} height={height} role="img" aria-label="Technology web">
          {bands.map((b, i) => <g key={b.track}><rect x={0} y={b.y} width={width} height={b.h} fill={i % 2 ? "rgba(255,255,255,0.025)" : "transparent"} /><text x={12} y={b.y + b.h / 2 + 4} className="band">{b.track}</text></g>)}
          {[1, 2, 3, 4, 5, 6, 7].map(t => <text key={t} x={LEFT + (t - 1) * COL_W + NODE_W / 2} y={10} className="tier" textAnchor="middle">Tier {t}</text>)}
          {TECH_LIST.flatMap(t => t.pre.map(p => { const a = pos[p], b = pos[t.id], x1 = a.x + NODE_W, y1 = a.y + NODE_H / 2, x2 = b.x, y2 = b.y + NODE_H / 2, mid = (x1 + x2) / 2, on = chain.has(t.id) && chain.has(p);
            return <path key={p + t.id} d={`M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`} className={"edge" + (on ? " on" : "") + (known.has(p) ? " done" : "")} />; }))}
          {TECH_LIST.map(t => { const p = pos[t.id], st = state(t), dim = !matches(t);
            return (
              <g key={t.id} transform={`translate(${p.x},${p.y})`} className={`node ${st}${dim ? " dim" : ""}${picked === t.id ? " picked" : ""}${chain.has(t.id) ? " chain" : ""}`} onClick={() => setPicked(t.id)} tabIndex={0} role="button" aria-label={`${t.name}, ${st}`} onKeyDown={e => { if (e.key === "Enter") setPicked(t.id); }}>
                <rect width={NODE_W} height={NODE_H} rx={6} />
                <text x={10} y={17} className="nm">{t.name}</text>
                <text x={10} y={32} className="sub">{st === "known" ? "Researched" : st === "future" ? "Later milestone" : st === "current" ? `Researching, ${Math.max(1, Math.ceil((techCost(game, t.id) - game.research.progress) / sci))} turns` : `${techCost(game, t.id)} science`}</text>
              </g>
            ); })}
        </svg>
      </div>
      <div className="tech-preview">
        {goal && <p className="tech-goal">Goal: <b>{TECHS[goal].name}</b>, {goalLeft.length} {goalLeft.length === 1 ? "tech" : "techs"} to go{game.research.current ? `, now ${TECHS[game.research.current].name}` : ""}. <button className="btn tiny" onClick={() => { setPicked(goal); }}>Show</button> <button className="btn tiny" onClick={() => dispatch({ type: "setResearchGoal", tech: null })}>Clear goal</button></p>}
        {sel ? (<>
          <div><h3>{sel.name}</h3><p className="muted">{sel.track} · Tier {sel.tier}{sel.pre.length ? " · Needs " + sel.pre.map(p => TECHS[p].name).join(", ") : ""}</p><p>{sel.desc}</p>{selState === "locked" && <p className="neg">You still need: {missing.join(", ")}.{next ? ` The quickest first step is ${TECHS[next].name}.` : ""}</p>}</div>
          {selState === "locked" && next
            ? <div className="row">
                <button className="btn gold" onClick={() => dispatch({ type: "setResearchGoal", tech: sel.id })} title="Research everything this needs, in order, then this">{game.research.goal === sel.id ? "Goal set" : `Research the whole path (${path.length} techs, about ${pathTurns} turns at today's science)`}</button>
                <button className="btn" onClick={() => { dispatch({ type: "setResearch", tech: next }); setPicked(next); }}>Only {TECHS[next].name}</button>
              </div>
            : <button className="btn gold" disabled={selState !== "open"} onClick={() => dispatch({ type: "setResearch", tech: sel.id })}>{selState === "known" ? "Already researched" : selState === "current" ? "Researching now" : selState === "locked" ? "Prerequisites missing" : `Research (${Math.max(1, Math.ceil(techCost(game, sel.id) / sci))} turns)`}</button>}
        </>) : <p className="muted">Select a technology to see what it does. Lines show what each one needs.</p>}
      </div>
    </div>
  );
}
