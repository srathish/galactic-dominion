import type { ReactNode } from "react";
import { useGame } from "../state/store";
import { YIELD_KEYS, type Yields } from "../engine/types";

export const fmt = (n: number) => Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1) + "M" : Math.abs(n) >= 10000 ? (n / 1000).toFixed(1) + "k" : Math.abs(n) >= 100 ? n.toFixed(0) : n.toFixed(1).replace(/\.0$/, "");
/** Population is stored in billions and always matches the people living in your settlements. */
export const formatPopulation = (billions: number) => billions < 1 ? `${Math.round(billions * 1000)}M` : `${billions.toFixed(2)}B`;
export const signed = (n: number) => (n >= 0 ? "+" : "−") + fmt(Math.abs(n));
const ICON: Record<string, string> = {
  ships: "M12 2l4 8v6l4 3v2l-6-1.5V21h-4v-1.5L4 21v-2l4-3v-6l4-8z",
  credits: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zm-1 4h2v2h2v2h-4v1h4v5h-2v2h-2v-2H9v-2h4v-1H9V9h2V7z", energy: "M13 2L4 14h6l-1 8 9-12h-6l1-8z", minerals: "M12 2l7 6-3 13H8L5 8l7-6z",
  food: "M12 2c5 3 7 7 7 11a7 7 0 0 1-6 6.9V22h-2v-2.1A7 7 0 0 1 5 13c0-4 2-8 7-11z", production: "M3 21V9l6 4V9l6 4V4h4v17H3z", science: "M9 2h6v2h-1v5.5l5 9A2 2 0 0 1 17.2 21H6.8A2 2 0 0 1 5 18.5l5-9V4H9V2z",
  culture: "M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 16.9l-6.1 3.5 1.5-6.8L2.2 9l6.9-.7L12 2z", influence: "M12 2a10 10 0 1 0 0 20a10 10 0 0 0 0-20zm0 3a7 7 0 1 1 0 14a7 7 0 0 1 0-14zm0 3a4 4 0 1 0 0 8a4 4 0 0 0 0-8z",
  population: "M8 11a3 3 0 1 1 0-6a3 3 0 0 1 0 6zm8 0a3 3 0 1 1 0-6a3 3 0 0 1 0 6zM2 20v-1c0-3 2.7-5 6-5s6 2 6 5v1H2zm14 0v-1c0-1.5-.5-2.9-1.4-4H16c3.3 0 6 1.7 6 4v1h-6z", stability: "M12 2l8 3v6c0 5-3.4 9.4-8 11c-4.6-1.6-8-6-8-11V5l8-3z",
  empire: "M3 18h18v2H3v-2zm0-2l1.5-9 4.5 4 3-6 3 6 4.5-4L21 16H3z", research: "M9 2h6v2h-1v5.5l5 9A2 2 0 0 1 17.2 21H6.8A2 2 0 0 1 5 18.5l5-9V4H9V2z", economy: "M4 20V10h3v10H4zm6.5 0V4h3v16h-3zM17 20v-7h3v7h-3z",
  government: "M12 2l9 5v2H3V7l9-5zM5 11h2v7H5v-7zm4 0h2v7H9v-7zm4 0h2v7h-2v-7zm4 0h2v7h-2v-7zM3 20h18v2H3v-2z", diplomacy: "M9 5a7 7 0 1 0 0 14a7 7 0 0 0 0-14zm6 0a7 7 0 0 1 0 14a9 9 0 0 0 0-14z",
  military: "M12 2l8 4v6c0 5-3.5 8.5-8 10c-4.5-1.5-8-5-8-10V6l8-4zm0 5l-4 4 1.4 1.4L12 9.8l2.6 2.6L16 11l-4-4z", exploration: "M12 2a10 10 0 1 0 0 20a10 10 0 0 0 0-20zm4 6l-2.5 6.5L7 17l2.5-6.5L16 8z",
  system: "M4 6h10v2H4V6zm12 0h4v2h-4V6zM4 11h4v2H4v-2zm6 0h10v2H10v-2zM4 16h12v2H4v-2zm14 0h2v2h-2v-2z", help: "M12 2a10 10 0 1 0 0 20a10 10 0 0 0 0-20zm-1 5h2v7h-2V7zm0 9h2v2h-2v-2z"
};
export const Icon = ({ name }: { name: string }) => <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d={ICON[name] ?? ICON.help} fill="currentColor" fillRule="evenodd" /></svg>;
export function YieldLine({ y }: { y: Partial<Yields> }) { const parts = YIELD_KEYS.filter(k => (y[k] ?? 0) !== 0).map(k => `${signed(y[k]!)} ${k}`); return <span>{parts.length ? parts.join(", ") : "No yield"}</span>; }
export function Modal({ title, children, wide, locked }: { title: string; children: ReactNode; wide?: boolean; locked?: boolean }) {
  return <div className="modal" onClick={e => { if (!locked && e.target === e.currentTarget) useGame.getState().setPanel(null); }}><div className={"sheet" + (wide ? " wide" : "")} role="dialog" aria-modal="true" aria-label={title}><header><h2>{title}</h2>{!locked && <button className="btn" onClick={() => useGame.getState().setPanel(null)}>Close</button>}</header>{children}</div></div>;
}
export const Dot = ({ color }: { color: string }) => <i className="dot" style={{ background: color }} />;
