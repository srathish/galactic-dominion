import { ERAS, SPEED_FACTOR } from "../../data/calendar";
import { TECHS } from "../../data/technologies";
import type { GameState, Speed } from "../types";

/** Years are worked out on a smooth curve through the era boundaries (2050 at the end of the first era, 2100 at the
 *  end of the second, and so on). The curve runs through log(year - 1900), so the first decades pass about a year a
 *  turn and the pace then speeds up a little every turn instead of jumping when an era changes. */
const OFFSET = 1900;
const curves = new Map<number, { t: number[]; y: number[]; m: number[] }>();
function curve(f: number) {
  let c = curves.get(f); if (c) return c;
  const t = [0], y = [Math.log(ERAS[0].from - OFFSET)]; let acc = 0;
  for (const e of ERAS) { acc += Math.max(1, Math.round(e.turns * f)); t.push(acc); y.push(Math.log(e.to - OFFSET)); }
  // Monotone cubic (Fritsch-Carlson) slopes keep the curve rising without overshoot.
  const n = t.length, d = t.slice(0, -1).map((_, i) => (y[i + 1] - y[i]) / (t[i + 1] - t[i])), m = new Array<number>(n);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (3 * (d[i - 1] + d[i])) / ((2 * d[i] + d[i - 1]) / d[i - 1] + (d[i] + 2 * d[i - 1]) / d[i]);
  c = { t, y, m }; curves.set(f, c); return c;
}
function yearAt(x: number, f: number): number {
  const { t, y, m } = curve(f), n = t.length;
  if (x <= 0) return ERAS[0].from;
  if (x >= t[n - 1]) { const last = Math.exp(y[n - 1]) + OFFSET, rate = (last - (Math.exp(y[n - 2]) + OFFSET)) / (t[n - 1] - t[n - 2]); return last + (x - t[n - 1]) * rate; }
  let i = 0; while (x > t[i + 1]) i++;
  const h = t[i + 1] - t[i], s = (x - t[i]) / h, s2 = s * s, s3 = s2 * s;
  const v = (2 * s3 - 3 * s2 + 1) * y[i] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * y[i + 1] + (s3 - s2) * h * m[i + 1];
  return Math.exp(v) + OFFSET;
}

/** Calendar year for a turn, and the era that year falls in. Turn 1 is 2026. */
export function calendar(turn: number, speed: Speed): { year: number; era: string; eraIndex: number } {
  const f = SPEED_FACTOR[speed], year = Math.round(yearAt(Math.max(0, turn - 1), f));
  let eraIndex = ERAS.findIndex(e => year < e.to); if (eraIndex < 0) eraIndex = ERAS.length - 1;
  return { year, era: ERAS[eraIndex].name, eraIndex };
}

/** Era earned by what the civilization has done, in the order of ERAS. */
export function milestoneEra(g: GameState, calendarEra = 0): number {
  const st = g.stats as Record<string, number | undefined>, ownSystems = g.systems.filter(s => s.owner === 0);
  const tierKnown = (tier: number) => g.research.known.some(id => (TECHS[id]?.tier ?? 0) >= tier);
  const done = (ids: string[]) => ownSystems.some(s => s.megas.some(m => m.done && ids.includes(m.id)));
  const steps = [
    true,                                                                         // Modern Humanity
    st.firstLaunch !== undefined,                                                 // Space Age: first launch
    st.firstColony !== undefined,                                                 // Interplanetary Age: first colony beyond Earth
    st.firstInterstellar !== undefined,                                           // Interstellar Age: first ship reaches another star
    ownSystems.length >= 4,                                                       // Galactic Expansion: four star systems
    g.council.formed && tierKnown(5),                                             // Galactic Civilization: the Council meets and tier 5 research begins
    ownSystems.some(s => s.megas.some(m => m.done)),                              // Megastructure Age: first finished megastructure
    tierKnown(6),                                                                 // Post-Biological Age: tier 6 research
    done(["dysonSphere", "matrioshka", "ringworld", "stellarEngine"]),            // Cosmic Engineering: a star-scale megastructure
    tierKnown(7)                                                                  // Transcendence: tier 7 research
  ];
  // Eras come in order. A step counts once it is achieved, or once the calendar has reached that era anyway,
  // so a milestone that never happens (a small empire, say) does not hold back the ones after it.
  let i = 0; while (i + 1 < steps.length && (steps[i + 1] || calendarEra >= i + 1)) i++;
  return i;
}

/** What the game shows: the calendar year, and the era from milestones. Reaching milestones early moves the era ahead
 *  of the date; the calendar fills in any milestone that has not happened, so the era is never behind the date. */
export function gameCalendar(g: GameState): { year: number; era: string; eraIndex: number } {
  const c = calendar(g.turn, g.speed), eraIndex = milestoneEra(g, c.eraIndex);
  return { year: c.year, era: ERAS[eraIndex].name, eraIndex };
}

export function formatYear(y: number): string { return y < 10000 ? `${y} CE` : `${y.toLocaleString("en-US")} CE`; }
