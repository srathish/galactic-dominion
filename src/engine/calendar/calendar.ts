import { ERAS, SPEED_FACTOR } from "../../data/calendar";
import type { Speed } from "../types";

/** Calendar year and era for a turn. Turn 1 is 2026. Past the last era the final rate continues. */
export function calendar(turn: number, speed: Speed): { year: number; era: string; eraIndex: number } {
  let t = Math.max(0, turn - 1); const f = SPEED_FACTOR[speed];
  for (let i = 0; i < ERAS.length; i++) {
    const e = ERAS[i], span = Math.max(1, Math.round(e.turns * f));
    if (t < span || i === ERAS.length - 1) return { year: Math.round(e.from + ((e.to - e.from) * t) / span), era: e.name, eraIndex: i };
    t -= span;
  }
  return { year: 2026, era: ERAS[0].name, eraIndex: 0 };
}
export function formatYear(y: number): string { return y < 10000 ? `${y} CE` : `${y.toLocaleString("en-US")} CE`; }
