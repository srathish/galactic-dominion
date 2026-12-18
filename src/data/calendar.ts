import type { Speed } from "../engine/types";

/** Nonlinear calendar. Each era covers a span of years in a number of turns; tune here to rebalance. */
export interface Era { name: string; from: number; to: number; turns: number; }
export const ERAS: Era[] = [
  { name: "Modern Humanity", from: 2026, to: 2050, turns: 15 },
  { name: "Space Age", from: 2050, to: 2200, turns: 30 },
  { name: "Interplanetary Age", from: 2200, to: 2500, turns: 35 },
  { name: "Interstellar Age", from: 2500, to: 5000, turns: 45 },
  { name: "Galactic Expansion", from: 5000, to: 15000, turns: 50 },
  { name: "Galactic Civilization", from: 15000, to: 50000, turns: 55 },
  { name: "Megastructure Age", from: 50000, to: 100000, turns: 55 },
  { name: "Post-Biological Age", from: 100000, to: 250000, turns: 55 },
  { name: "Cosmic Engineering", from: 250000, to: 500000, turns: 55 },
  { name: "Transcendence", from: 500000, to: 1002026, turns: 55 }
];
export const SPEED_FACTOR: Record<Speed, number> = { quick: 0.6, standard: 1, epic: 1.5, marathon: 2.5, endless: 1 };
/** Research and construction costs scale with speed so pacing stays proportional. */
export const SPEED_COST: Record<Speed, number> = { quick: 0.67, standard: 1, epic: 1.5, marathon: 2.5, endless: 1 };
