// Combat numbers, modelled on Civilization V: every ship has a Combat Strength (CS) and 100 HP, damage depends on the
// ratio of the two sides' strength, percentage bonuses add up, ships gain experience and ranks, and they heal when resting.

/** Base Combat Strength by hull. Each new hull class is a big step, like Civ's unit lines across the eras. */
export const HULL_STRENGTH: Record<string, number> = {
  probe: 3, scout: 6, colony: 5, builder: 5,
  corvette: 12, frigate: 18, destroyer: 26, cruiser: 38, carrier: 44, battleship: 56, dreadnought: 90
};
/** Percentage bonuses to strength when firing, by weapon. A warship with no weapon fires at -20%. */
export const WEAPON_BONUS: Record<string, number> = { kinetic: 0, missiles: 10, laser: 5, plasma: 20, antimatter: 35, none: -20 };
/** Percentage bonuses to strength when being fired at, by defence. */
export const DEFENSE_BONUS: Record<string, number> = { armor: 20, shields: 15, pd: 10, stealth: 30, none: 0 };
/** Weapon against defence: extra percentage when it counters, a penalty when it is countered. */
export const COUNTERS: Record<string, Partial<Record<string, number>>> = {
  kinetic: { shields: 25, armor: -15 }, laser: { armor: 25, shields: -15 }, missiles: { pd: -40 }
};
export const COMBAT_RULES = {
  hp: 100, stationHp: 200,
  /** damage at equal strength, before the 80-120% roll */
  baseDamage: 30, rollLow: 0.8, rollHigh: 1.2,
  /** a ship at 0 HP left would deal this much less damage (scaled by how hurt it is) */
  woundedPenalty: 0.33,
  roundsPerTurn: 3,
  /** share of shots aimed at the side's focus target (the enemy closest to dying) */
  focus: 0.65,
  /** +% per military level above 1; levels run 1 to 6 */
  armsPerLevel: 12,
  /** +% for each rank above Green */
  rankBonus: 15,
  /** +% defending in a system you own */
  homeGround: 15,
  /** +% per other ship of yours that already fired at the same target this round, up to the cap */
  flanking: 10, flankingCap: 30,
  /** shields recover this many HP each round */
  shieldRegen: 6,
  /** a side whose strength falls below this share of the other's is beaten: its ships under captureHp HP are boarded and captured */
  beatenBelow: 0.5, captureHp: 25,
  /** station strength before arms bonuses */
  stationStrength: 24
};
/** Experience: per round a ship fires, per round it is fired at, and per kill. Ranks at these totals. */
export const XP = { fire: 5, defend: 3, kill: 10, ranks: [10, 30, 60, 100, 150] };
export const RANK_NAMES = ["Green", "Regular", "Veteran", "Elite", "Ace", "Legend"];
export const rankOf = (xp = 0) => XP.ranks.filter(t => xp >= t).length;
/** HP healed per turn by a ship that did not fight or travel between stars. */
export const HEAL = { field: 10, owned: 20, spaceport: 25 };

/** Civ V's damage multiplier for the stronger side; the weaker side's damage is divided by it. */
export const ratioMultiplier = (me: number, opp: number) => { const r = Math.max(me, opp) / Math.max(0.01, Math.min(me, opp)); return (Math.pow((r + 3) / 4, 4) + 1) / 2; };
/** Expected damage (before the roll and wounds) from a shot at strength `me` against `opp`. */
export const expectedDamage = (me: number, opp: number) => { const m = ratioMultiplier(me, opp); return COMBAT_RULES.baseDamage * (me >= opp ? m : 1 / m); };
