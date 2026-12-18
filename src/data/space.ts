import type { BodyType, StarClass } from "../engine/types";

export const BODY: Record<BodyType, { name: string; colonize: string | null; note: string }> = {
  terran: { name: "Continental world", colonize: "", note: "Breathable air and open water." },
  ocean: { name: "Ocean world", colonize: "floatingHabitats", note: "Almost no land. Needs floating habitats." },
  desert: { name: "Desert world", colonize: "enclosedAgriculture", note: "Dry and thin-aired. Needs enclosed agriculture." },
  barren: { name: "Barren world", colonize: "pressurizedHabitats", note: "No air. Needs pressurized habitats." },
  ice: { name: "Frozen world", colonize: "pressurizedHabitats", note: "Deep cold. Needs pressurized habitats." },
  volcanic: { name: "Volcanic world", colonize: "extremeEnvironments", note: "Heat and lava. Needs extreme-environment engineering." },
  toxic: { name: "Toxic world", colonize: "extremeEnvironments", note: "Poisonous air. Needs extreme-environment engineering." },
  ring: { name: "Ringworld", colonize: "", note: "An artificial world built around a star." },
  gas: { name: "Gas giant", colonize: null, note: "Cannot be settled. An outpost harvests helium-3." },
  belt: { name: "Asteroid belt", colonize: null, note: "Cannot be settled. An outpost mines it." }
};
export const STAR: Record<StarClass, { name: string; color: string; size: number }> = {
  G: { name: "Yellow dwarf", color: "#ffe9a8", size: 1 }, K: { name: "Orange dwarf", color: "#ffc27a", size: 0.9 }, M: { name: "Red dwarf", color: "#ff8a66", size: 0.7 },
  F: { name: "Yellow-white star", color: "#fff6dc", size: 1.15 }, A: { name: "White star", color: "#dfe9ff", size: 1.3 }, B: { name: "Blue giant", color: "#a9c4ff", size: 1.6 },
  neutron: { name: "Neutron star", color: "#c9f3ff", size: 0.5 }, blackhole: { name: "Black hole", color: "#7a4dff", size: 0.8 }
};
export interface Hull { id: string; name: string; hp: number; atk: number; cost: number; minerals: number; requires: string; role: "probe" | "scout" | "colony" | "constructor" | "war"; note: string; }
export const HULLS: Record<string, Hull> = {
  probe: { id: "probe", name: "Probe", hp: 5, atk: 0, cost: 30, minerals: 10, requires: "reusableRockets", role: "probe", note: "Cheap unmanned explorer." },
  scout: { id: "scout", name: "Scout", hp: 18, atk: 0, cost: 80, minerals: 25, requires: "ionPropulsion", role: "scout", note: "Crewed explorer, tougher than a probe." },
  colony: { id: "colony", name: "Colony ship", hp: 25, atk: 0, cost: 170, minerals: 70, requires: "reusableRockets", role: "colony", note: "Founds a settlement on a surveyed world." },
  builder: { id: "builder", name: "Constructor", hp: 25, atk: 0, cost: 150, minerals: 80, requires: "orbitalStations", role: "constructor", note: "Builds outposts, gates and megastructures." },
  corvette: { id: "corvette", name: "Corvette", hp: 30, atk: 7, cost: 100, minerals: 40, requires: "orbitalDefense", role: "war", note: "Light patrol ship." },
  frigate: { id: "frigate", name: "Frigate", hp: 60, atk: 14, cost: 170, minerals: 70, requires: "railguns", role: "war", note: "The basic warship." },
  destroyer: { id: "destroyer", name: "Destroyer", hp: 110, atk: 26, cost: 290, minerals: 120, requires: "laserWeapons", role: "war", note: "Fast escort killer." },
  cruiser: { id: "cruiser", name: "Cruiser", hp: 200, atk: 46, cost: 480, minerals: 200, requires: "energyShields", role: "war", note: "Backbone of a fleet." },
  battleship: { id: "battleship", name: "Battleship", hp: 380, atk: 85, cost: 820, minerals: 340, requires: "capitalShips", role: "war", note: "Heavy line ship." },
  carrier: { id: "carrier", name: "Carrier", hp: 320, atk: 70, cost: 860, minerals: 330, requires: "capitalShips", role: "war", note: "Its fighters ignore point defense." },
  dreadnought: { id: "dreadnought", name: "Dreadnought", hp: 720, atk: 160, cost: 1500, minerals: 620, requires: "antimatterWeapons", role: "war", note: "A fleet in one hull." },
  titan: { id: "titan", name: "Titan", hp: 1500, atk: 320, cost: 3000, minerals: 1200, requires: "antimatterWeapons", role: "war", note: "The largest warship ever built." }
};
/** Weapon multipliers against each defense. Counters matter: lasers melt armor, slugs break shields, missiles die to point defense. */
export const WEAPONS: Record<string, { name: string; requires: string; dmg: number; cost: number; vs: Record<string, number> }> = {
  kinetic: { name: "Railguns", requires: "railguns", dmg: 1, cost: 0.1, vs: { armor: 0.7, shields: 1.5, pd: 1, stealth: 1 } },
  missiles: { name: "Missiles", requires: "guidedMissiles", dmg: 1.3, cost: 0.15, vs: { armor: 1, shields: 1, pd: 0.4, stealth: 0.8 } },
  laser: { name: "Lasers", requires: "laserWeapons", dmg: 1.1, cost: 0.2, vs: { armor: 1.5, shields: 0.7, pd: 1, stealth: 1 } },
  plasma: { name: "Plasma", requires: "plasmaWeapons", dmg: 1.5, cost: 0.35, vs: { armor: 1, shields: 1, pd: 1, stealth: 1 } },
  antimatter: { name: "Antimatter", requires: "antimatterWeapons", dmg: 2, cost: 0.6, vs: { armor: 1.1, shields: 1.1, pd: 1, stealth: 1 } }
};
export const DEFENSES: Record<string, { name: string; requires: string; hp: number; cost: number; note: string }> = {
  armor: { name: "Armor", requires: "advancedAlloys", hp: 1.4, cost: 0.15, note: "+40% hull. Weak to lasers." },
  pd: { name: "Point defense", requires: "guidedMissiles", hp: 1.15, cost: 0.15, note: "+15% hull. Stops most missiles." },
  shields: { name: "Shields", requires: "energyShields", hp: 1.35, cost: 0.25, note: "+35% hull, regenerates each round. Weak to railguns." },
  stealth: { name: "Stealth", requires: "plasmaWeapons", hp: 1.05, cost: 0.3, note: "Cannot be hit in the first round." }
};
export interface CivDef { key: string; name: string; blurb: string; color: string; aggr: number; sci: number; trade: number; expand: number; k0: number; dormant?: boolean; }
export const CIVS: CivDef[] = [
  { key: "varkhan", name: "Varkhan Dominion", blurb: "Aggressive military expansionists.", color: "#e0564f", aggr: 0.9, sci: 0.4, trade: 0.2, expand: 0.8, k0: 0.9 },
  { key: "aetherian", name: "Aetherian Concord", blurb: "Scientific and diplomatic specialists.", color: "#6fb7ff", aggr: 0.15, sci: 0.95, trade: 0.6, expand: 0.4, k0: 1.0 },
  { key: "khepri", name: "Khepri Consortium", blurb: "Commercial and resource-driven.", color: "#f0b54a", aggr: 0.35, sci: 0.5, trade: 0.95, expand: 0.6, k0: 0.85 },
  { key: "sylari", name: "Sylari Union", blurb: "Biological engineers and ecologists.", color: "#6fd08a", aggr: 0.25, sci: 0.7, trade: 0.5, expand: 0.5, k0: 0.8 },
  { key: "ascendant", name: "The Ascendant Network", blurb: "A synthetic machine intelligence.", color: "#b8c4d6", aggr: 0.55, sci: 0.85, trade: 0.3, expand: 0.7, k0: 1.2 },
  { key: "orinth", name: "The Orinth Continuum", blurb: "Spacetime and wormhole specialists.", color: "#c58af9", aggr: 0.3, sci: 0.9, trade: 0.4, expand: 0.35, k0: 1.3 },
  { key: "thalassic", name: "The Thalassic Assembly", blurb: "Ocean-dwelling explorers.", color: "#4fd0d0", aggr: 0.2, sci: 0.6, trade: 0.7, expand: 0.75, k0: 0.7 },
  { key: "meridian", name: "The Meridian Remnants", blurb: "An ancient civilization guarding lost technology.", color: "#f4e7b0", aggr: 0.5, sci: 0.1, trade: 0.1, expand: 0, k0: 2.3, dormant: true },
  { key: "voruun", name: "The Voruun Swarm", blurb: "A collective biological intelligence.", color: "#d77ab0", aggr: 0.8, sci: 0.3, trade: 0.05, expand: 0.95, k0: 0.75 },
  { key: "ilmari", name: "Ilmari Free Worlds", blurb: "A young federation of traders and settlers.", color: "#ff9d5c", aggr: 0.3, sci: 0.5, trade: 0.7, expand: 0.6, k0: 0.65 }
];
export const GOVERNMENTS: Record<string, { name: string; requires: string | null; note: string; mult: Partial<Record<string, number>>; stability: number; ships: number; trust: number }> = {
  democracy: { name: "Democracy", requires: null, note: "+10% science, +5 stability, ships cost 10% more.", mult: { science: 1.1 }, stability: 5, ships: 1.1, trust: 5 },
  republic: { name: "Republic", requires: null, note: "+10% credits, +10% influence.", mult: { credits: 1.1, influence: 1.1 }, stability: 2, ships: 1, trust: 3 },
  federation: { name: "Federation", requires: "universalTranslation", note: "+25% influence, +4 stability. Others trust you more.", mult: { influence: 1.25 }, stability: 4, ships: 1, trust: 10 },
  technocracy: { name: "Technocracy", requires: "machineLearning", note: "+20% science, -4 stability.", mult: { science: 1.2 }, stability: -4, ships: 1, trust: 0 },
  corporate: { name: "Corporate government", requires: "globalTrade", note: "+25% credits, -5 stability.", mult: { credits: 1.25 }, stability: -5, ships: 1, trust: 0 },
  dictatorship: { name: "Military dictatorship", requires: "orbitalDefense", note: "+15% production, ships cost 20% less, -8 stability. Others trust you less.", mult: { production: 1.15 }, stability: -8, ships: 0.8, trust: -12 },
  monarchy: { name: "Monarchy", requires: null, note: "+15% culture, +5 stability, -5% science.", mult: { culture: 1.15, science: 0.95 }, stability: 5, ships: 1, trust: 0 },
  theocracy: { name: "Theocracy", requires: null, note: "+25% culture, +8 stability, -10% science.", mult: { culture: 1.25, science: 0.9 }, stability: 8, ships: 1, trust: -3 },
  aiManaged: { name: "AI-managed government", requires: "agi", note: "+8% to production, science and credits, -20% influence.", mult: { production: 1.08, science: 1.08, credits: 1.08, influence: 0.8 }, stability: 0, ships: 1, trust: -3 },
  machine: { name: "Machine intelligence", requires: "syntheticCivilization", note: "+25% production, +10% science, -30% culture.", mult: { production: 1.25, science: 1.1, culture: 0.7 }, stability: 3, ships: 0.9, trust: -8 },
  hive: { name: "Hive mind", requires: "collectiveConsciousness", note: "+15 stability, +10% production, -40% influence.", mult: { production: 1.1, influence: 0.6 }, stability: 15, ships: 1, trust: -10 }
};
export const EVOLUTIONS: Record<string, { name: string; requires: string | null; note: string; mult: Partial<Record<string, number>>; food: number; energy: number; growth: number; hostile: number; stability: number }> = {
  traditional: { name: "Traditional humanity", requires: null, note: "Stay human. +10 stability, +30% culture and influence.", mult: { culture: 1.3, influence: 1.3 }, food: 1, energy: 1, growth: 1, hostile: 0, stability: 10 },
  biological: { name: "Biological ascension", requires: "biologicalAscension", note: "Grow 50% faster, +20% food, and live on hostile worlds as if they were mild.", mult: { food: 1.2 }, food: 1, energy: 1, growth: 1.5, hostile: 0.6, stability: 0 },
  cybernetic: { name: "Cybernetic ascension", requires: "cyberneticHumanity", note: "+20% production, +10% science, people use 15% more energy.", mult: { production: 1.2, science: 1.1 }, food: 1, energy: 1.15, growth: 1, hostile: 0.2, stability: 0 },
  synthetic: { name: "Synthetic ascension", requires: "syntheticCivilization", note: "Almost no food needed, +25% production, people use 60% more energy.", mult: { production: 1.25 }, food: 0.1, energy: 1.6, growth: 1, hostile: 0.8, stability: 0 },
  collective: { name: "Collective intelligence", requires: "collectiveConsciousness", note: "+25 stability, +15% science, -30% influence.", mult: { science: 1.15, influence: 0.7 }, food: 1, energy: 1, growth: 1, hostile: 0, stability: 25 },
  dimensional: { name: "Dimensional ascension", requires: "dimensionalTravel", note: "+40% science, people use 30% more energy.", mult: { science: 1.4 }, food: 1, energy: 1.3, growth: 1, hostile: 0.3, stability: 0 }
};
export interface MegaDef { id: string; name: string; requires: string; site: "planet" | "star" | "blackhole" | "any"; stages: number; credits: number; minerals: number; turns: number; note: string; per: Partial<Record<string, number>>; needs?: string; }
export const MEGAS: Record<string, MegaDef> = {
  spaceElevator: { id: "spaceElevator", name: "Space elevator", requires: "spaceElevator", site: "planet", stages: 2, credits: 350, minerals: 250, turns: 8, note: "Ships built in this system cost 25% less. +10 production per stage.", per: { production: 10 } },
  orbitalRing: { id: "orbitalRing", name: "Orbital ring", requires: "orbitalRings", site: "planet", stages: 3, credits: 600, minerals: 500, turns: 10, note: "+8 million housing and +6 production per stage.", per: { production: 6, housing: 8 } },
  dysonSwarm: { id: "dysonSwarm", name: "Dyson swarm", requires: "dysonSwarm", site: "star", stages: 5, credits: 700, minerals: 600, turns: 10, note: "+80 energy per stage.", per: { energy: 80 } },
  dysonSphere: { id: "dysonSphere", name: "Dyson sphere", requires: "dysonSphere", site: "star", stages: 4, credits: 3000, minerals: 2500, turns: 16, note: "+600 energy per stage. Needs a finished swarm here.", per: { energy: 600 }, needs: "dysonSwarm" },
  ringworld: { id: "ringworld", name: "Ringworld", requires: "ringworlds", site: "star", stages: 5, credits: 2500, minerals: 3000, turns: 16, note: "When finished, a vast new world appears here ready to settle.", per: {} },
  matrioshka: { id: "matrioshka", name: "Matrioshka brain", requires: "matrioshkaBrains", site: "star", stages: 4, credits: 2500, minerals: 2000, turns: 14, note: "+180 science per stage.", per: { science: 180 } },
  stellarEngine: { id: "stellarEngine", name: "Stellar engine", requires: "stellarEngines", site: "star", stages: 3, credits: 2000, minerals: 2000, turns: 16, note: "+12 influence and +10 culture per stage.", per: { influence: 12, culture: 10 } },
  nexus: { id: "nexus", name: "Wormhole nexus", requires: "wormholeNexus", site: "any", stages: 3, credits: 1800, minerals: 1200, turns: 12, note: "When finished, every system you own is one turn from every other.", per: { credits: 20 } },
  shipyard: { id: "shipyard", name: "Galactic shipyard", requires: "galacticShipyards", site: "any", stages: 3, credits: 900, minerals: 900, turns: 10, note: "All your ships cost 12% less per stage.", per: {} },
  blackHoleReactor: { id: "blackHoleReactor", name: "Black hole reactor", requires: "blackHoleEnergy", site: "blackhole", stages: 3, credits: 2200, minerals: 1800, turns: 14, note: "+700 energy per stage. Only at a black hole.", per: { energy: 700 } },
  artificialStar: { id: "artificialStar", name: "Artificial star", requires: "blackHoleEnergy", site: "any", stages: 3, credits: 1600, minerals: 1400, turns: 12, note: "+250 energy per stage.", per: { energy: 250 } },
  genesisGate: { id: "genesisGate", name: "Genesis gate", requires: "artificialUniverses", site: "any", stages: 5, credits: 5000, minerals: 4000, turns: 16, note: "Opens a stable artificial universe. Finishing it is a Dimensional victory.", per: {} }
};
export const DISCOVERIES: Record<string, { name: string; text: string }> = {
  derelict: { name: "Abandoned spacecraft", text: "A drifting hulk older than humanity. Its logs advance your research." },
  archive: { name: "Alien archive", text: "A sealed library. Decoding it completes a technology outright." },
  ruins: { name: "Ruined world", text: "Cities of a civilization that died long ago. Culture and science flow from the dig." },
  dormantAI: { name: "Dormant artificial intelligence", text: "A machine mind asleep in orbit. It can be woken." },
  lostGate: { name: "Lost wormhole gate", text: "A gate left by someone else. It still points somewhere." },
  artifact: { name: "Mysterious artifact", text: "No one agrees what it is. It can be studied or sold." },
  signal: { name: "Unidentified signal", text: "A repeating transmission. It points toward another civilization." },
  station: { name: "Ancient orbital station", text: "Intact and stocked. Its stores are yours." }
};
