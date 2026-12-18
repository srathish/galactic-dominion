import type { DistrictId, Yields } from "../engine/types";

export type Track = "Propulsion" | "Energy" | "AI & Computing" | "Biology" | "Military" | "Planetary Engineering" | "Megastructures" | "Spacetime" | "Economics" | "Culture & Diplomacy" | "Materials" | "Exploration";
export const TRACKS: Track[] = ["Propulsion", "Energy", "AI & Computing", "Biology", "Military", "Planetary Engineering", "Megastructures", "Spacetime", "Economics", "Culture & Diplomacy", "Materials", "Exploration"];
export interface TechEffect { mult?: Partial<Yields>; unlocks?: DistrictId[]; revealHidden?: boolean; growth?: number; buildCost?: number; stability?: number; housing?: number; }
export interface TechDef { id: string; name: string; track: Track; tier: number; pre: string[]; cost: number; desc: string; effect?: TechEffect; future?: boolean; }
export const TIER_COST = [0, 80, 270, 800, 2600, 10000, 38000, 150000];
const T = (id: string, name: string, track: Track, tier: number, pre: string[], desc: string, effect?: TechEffect): TechDef => ({ id, name, track, tier, pre, cost: TIER_COST[tier], desc, effect });

/** The web. Many effects are simple multipliers; the rest are checked by id in the engine (travel, hulls, megastructures, colonization). */
export const TECH_LIST: TechDef[] = [
  T("reusableRockets", "Reusable rockets", "Propulsion", 1, [], "Unlocks the Spaceport, probes and in-system flight.", { unlocks: ["aerospace"] }),
  T("ionPropulsion", "Ion propulsion", "Propulsion", 2, ["reusableRockets"], "Flights inside a star system take 1 turn instead of 2."),
  T("orbitalLaunch", "Orbital launch systems", "Propulsion", 2, ["reusableRockets"], "+15% influence. Ships cost 10% less.", { mult: { influence: 1.15 } }),
  T("fusionPropulsion", "Fusion propulsion", "Propulsion", 3, ["ionPropulsion", "nuclearFusion"], "Needed for every interstellar drive. Ships cost 10% less to run."),
  T("generationShips", "Generation ships", "Propulsion", 4, ["fusionPropulsion", "advancedMedicine"], "Slow sub-light travel to nearby stars. Cheap, reliable, needs no infrastructure."),
  T("hyperspace", "Hyperspace navigation", "Propulsion", 4, ["fusionPropulsion", "deepSpaceProbes"], "Fast travel along hyperspace lanes, one turn per lane."),
  T("warpDrive", "Warp drive", "Propulsion", 4, ["fusionPropulsion", "quantumCommunication"], "Free-form jumps to any star in range. Ships cost more energy to run."),
  T("antimatterPropulsion", "Antimatter propulsion", "Propulsion", 5, ["warpDrive"], "Warp range and speed +60%."),
  T("quantumTransport", "Quantum transportation", "Propulsion", 6, ["antimatterPropulsion", "artificialWormholes"], "Supply reaches every colony at no cost. +20% credits.", { mult: { credits: 1.2 } }),

  T("advancedSolar", "Advanced solar power", "Energy", 1, [], "+15% energy.", { mult: { energy: 1.15 } }),
  T("nuclearFusion", "Nuclear fusion", "Energy", 3, ["advancedSolar", "advancedAlloys"], "+30% energy.", { mult: { energy: 1.3 } }),
  T("orbitalSolar", "Orbital solar arrays", "Energy", 4, ["nuclearFusion", "orbitalStations"], "+25% energy. The road to Type I.", { mult: { energy: 1.25 } }),
  T("dysonSwarm", "Dyson swarm", "Energy", 5, ["orbitalSolar"], "Unlocks the Dyson swarm megastructure."),
  T("dysonSphere", "Dyson sphere", "Energy", 6, ["dysonSwarm", "programmableMatter"], "Unlocks the Dyson sphere. The road to Type II."),
  T("blackHoleEnergy", "Black hole energy", "Energy", 6, ["dysonSwarm", "wormholeStabilization"], "Unlocks the Black hole reactor and the Artificial star."),

  T("machineLearning", "Machine learning", "AI & Computing", 1, [], "+10% science.", { mult: { science: 1.1 } }),
  T("autonomousRobotics", "Autonomous robotics", "AI & Computing", 2, ["machineLearning"], "+10% production. Unlocks the Robotics works.", { mult: { production: 1.1 }, unlocks: ["robotics"] }),
  T("automatedManufacturing", "Automated manufacturing", "AI & Computing", 3, ["autonomousRobotics"], "Districts cost 15% less.", { buildCost: 0.85 }),
  T("quantumComputing", "Quantum computing", "AI & Computing", 3, ["machineLearning", "quantumCommunication"], "Unlocks the Quantum laboratory.", { unlocks: ["quantum"] }),
  T("agi", "Artificial general intelligence", "AI & Computing", 4, ["automatedManufacturing", "quantumComputing"], "+15% science. Opens AI government and the machine paths.", { mult: { science: 1.15 } }),
  T("syntheticCivilization", "Synthetic civilization", "AI & Computing", 5, ["agi"], "Opens the Synthetic ascension path."),
  T("matrioshkaBrains", "Matrioshka brains", "AI & Computing", 6, ["syntheticCivilization", "dysonSwarm"], "Unlocks the Matrioshka brain megastructure."),

  T("advancedMedicine", "Advanced medicine", "Biology", 1, [], "Settlements grow 25% faster.", { growth: 1.25 }),
  T("geneticEngineering", "Genetic engineering", "Biology", 2, ["advancedMedicine"], "+10% food.", { mult: { food: 1.1 } }),
  T("environmentalAdaptation", "Environmental adaptation", "Biology", 3, ["geneticEngineering"], "Hostile worlds hold 40% more people."),
  T("cyberneticHumanity", "Cybernetic humanity", "Biology", 4, ["geneticEngineering", "agi"], "Opens the Cybernetic ascension path."),
  T("biologicalAscension", "Biological ascension", "Biology", 5, ["environmentalAdaptation", "cyberneticHumanity"], "Opens the Biological ascension path."),

  T("orbitalDefense", "Orbital defense", "Military", 2, ["reusableRockets"], "+4 stability. Unlocks the Defense base and the Corvette.", { stability: 4, unlocks: ["military"] }),
  T("railguns", "Railguns", "Military", 3, ["orbitalDefense", "advancedAlloys"], "Kinetic weapons, strong against shields. Unlocks the Frigate."),
  T("guidedMissiles", "Guided missiles", "Military", 3, ["orbitalDefense", "machineLearning"], "Missiles hit hard but are stopped by point defense. Unlocks point defense."),
  T("laserWeapons", "Laser weapons", "Military", 4, ["railguns", "nuclearFusion"], "Lasers, strong against armor. Unlocks the Destroyer."),
  T("energyShields", "Energy shields", "Military", 4, ["railguns", "quantumCommunication"], "Regenerating shields. Unlocks the Cruiser."),
  T("capitalShips", "Capital ships", "Military", 5, ["laserWeapons", "energyShields"], "Unlocks the Battleship and the Carrier."),
  T("plasmaWeapons", "Plasma weapons", "Military", 5, ["laserWeapons"], "Heavy weapons with no weakness. Unlocks stealth hulls."),
  T("antimatterWeapons", "Antimatter weapons", "Military", 6, ["capitalShips", "plasmaWeapons"], "The strongest weapons. Unlocks the Dreadnought and the Titan."),
  T("planetaryShields", "Planetary shields", "Military", 5, ["energyShields"], "Your systems take twice as long to besiege. +5 stability.", { stability: 5 }),

  T("automatedMining", "Automated mining", "Planetary Engineering", 1, [], "+25% minerals.", { mult: { minerals: 1.25 } }),
  T("advancedAgriculture", "Advanced agriculture", "Planetary Engineering", 1, [], "+15% food.", { mult: { food: 1.15 } }),
  T("environmentalControl", "Environmental control", "Planetary Engineering", 2, ["advancedAgriculture"], "+10% housing and +3 stability.", { housing: 1.1, stability: 3 }),
  T("pressurizedHabitats", "Pressurized habitats", "Planetary Engineering", 2, ["reusableRockets"], "Colonize barren and frozen worlds such as the Moon."),
  T("enclosedAgriculture", "Enclosed agriculture", "Planetary Engineering", 2, ["advancedAgriculture"], "Colonize desert worlds such as Mars."),
  T("extremeEnvironments", "Extreme environments", "Planetary Engineering", 3, ["pressurizedHabitats", "advancedAlloys"], "Colonize volcanic and toxic worlds."),
  T("floatingHabitats", "Floating habitats", "Planetary Engineering", 3, ["pressurizedHabitats", "environmentalControl"], "Colonize ocean worlds."),
  T("terraforming", "Terraforming", "Planetary Engineering", 4, ["extremeEnvironments", "nuclearFusion"], "Unlocks the Terraforming plant.", { unlocks: ["terraformer"] }),

  T("orbitalStations", "Orbital stations", "Megastructures", 3, ["orbitalLaunch"], "Unlocks constructor ships and outposts on gas giants, belts and bare rocks."),
  T("spaceElevator", "Space elevator", "Megastructures", 4, ["orbitalStations", "graphene"], "Unlocks the Space elevator."),
  T("orbitalRings", "Orbital rings", "Megastructures", 5, ["spaceElevator"], "Unlocks the Orbital ring."),
  T("galacticShipyards", "Galactic shipyards", "Megastructures", 5, ["spaceElevator", "automatedManufacturing"], "Unlocks the Galactic shipyard."),
  T("ringworlds", "Ringworlds", "Megastructures", 6, ["orbitalRings", "programmableMatter"], "Unlocks the Ringworld, a new world to settle."),
  T("stellarEngines", "Stellar engines", "Megastructures", 6, ["orbitalRings", "dysonSwarm"], "Unlocks the Stellar engine."),

  T("advancedPhysics", "Advanced physics", "Spacetime", 1, [], "+5% science. The root of spacetime research.", { mult: { science: 1.05 } }),
  T("quantumCommunication", "Quantum communication", "Spacetime", 2, ["advancedPhysics", "machineLearning"], "+10% credits and influence.", { mult: { credits: 1.1, influence: 1.1 } }),
  T("exoticMatter", "Exotic matter", "Spacetime", 3, ["quantumCommunication"], "+10% science. Needed for all wormhole work.", { mult: { science: 1.1 } }),
  T("wormholeDetection", "Wormhole detection", "Spacetime", 4, ["exoticMatter", "deepSpaceProbes"], "Find natural wormholes in systems you explore. Unstable ones damage ships."),
  T("wormholeStabilization", "Wormhole stabilization", "Spacetime", 5, ["wormholeDetection"], "Natural wormholes become safe, one-turn routes."),
  T("artificialWormholes", "Artificial wormholes", "Spacetime", 5, ["wormholeStabilization"], "Constructors can build gates. Any two of your gates are one turn apart."),
  T("wormholeNexus", "Wormhole nexus", "Spacetime", 6, ["artificialWormholes"], "Unlocks the Wormhole nexus megastructure."),
  T("dimensionalTravel", "Dimensional travel", "Spacetime", 6, ["artificialWormholes", "exoticMatter"], "Opens the Dimensional ascension path."),
  T("artificialUniverses", "Artificial universes", "Spacetime", 7, ["dimensionalTravel", "blackHoleEnergy"], "Unlocks the Genesis gate, which creates a new universe."),

  T("globalTrade", "Global trade", "Economics", 1, [], "+15% credits.", { mult: { credits: 1.15 } }),
  T("orbitalCommerce", "Orbital commerce", "Economics", 3, ["globalTrade", "orbitalLaunch"], "+15% credits. Supply capacity +20.", { mult: { credits: 1.15 } }),
  T("interplanetaryBanking", "Interplanetary banking", "Economics", 4, ["orbitalCommerce"], "+20% credits. Supply capacity +40.", { mult: { credits: 1.2 } }),
  T("galacticMarkets", "Galactic markets", "Economics", 5, ["interplanetaryBanking", "universalTranslation"], "+25% credits. Trade agreements pay double.", { mult: { credits: 1.25 } }),
  T("postScarcity", "Post-scarcity economics", "Economics", 6, ["galacticMarkets", "automatedManufacturing"], "+8 stability. Districts cost 20% less.", { stability: 8, buildCost: 0.8 }),

  T("advancedCommunication", "Advanced communication", "Culture & Diplomacy", 1, [], "+20% culture and influence.", { mult: { culture: 1.2, influence: 1.2 } }),
  T("universalTranslation", "Universal translation", "Culture & Diplomacy", 3, ["advancedCommunication", "machineLearning"], "Needed to sign treaties with other civilizations."),
  T("interstellarDiplomacy", "Interstellar diplomacy", "Culture & Diplomacy", 4, ["universalTranslation"], "Trust grows faster. +20% influence.", { mult: { influence: 1.2 } }),
  T("galacticLaw", "Galactic law", "Culture & Diplomacy", 5, ["interstellarDiplomacy"], "Propose sanctions in the Galactic Council. Your votes count 50% more."),
  T("collectiveConsciousness", "Collective consciousness", "Culture & Diplomacy", 5, ["interstellarDiplomacy", "agi"], "Opens the Collective path and Hive mind government."),
  T("galacticUnification", "Galactic unification", "Culture & Diplomacy", 6, ["galacticLaw"], "+30% culture. Your Council votes count double.", { mult: { culture: 1.3 } }),

  T("advancedAlloys", "Advanced alloys", "Materials", 1, [], "Districts cost 10% less.", { buildCost: 0.9 }),
  T("graphene", "Graphene", "Materials", 2, ["advancedAlloys"], "+8% production.", { mult: { production: 1.08 } }),
  T("nanotechnology", "Nanotechnology", "Materials", 3, ["graphene", "autonomousRobotics"], "Ships have 15% more hull."),
  T("programmableMatter", "Programmable matter", "Materials", 5, ["nanotechnology", "exoticMatter"], "Megastructure stages cost 20% less."),
  T("neutronium", "Neutronium", "Materials", 6, ["programmableMatter"], "Ships have 30% more hull."),

  T("advancedTelescopes", "Advanced telescopes", "Exploration", 1, [], "+5% science. See stars within 42 light-years.", { mult: { science: 1.05 } }),
  T("planetaryScanners", "Planetary scanners", "Exploration", 2, ["advancedTelescopes"], "Reveals hidden uranium and rare earth deposits.", { revealHidden: true }),
  T("deepSpaceProbes", "Deep-space probes", "Exploration", 3, ["planetaryScanners", "ionPropulsion"], "See stars within 62 light-years."),
  T("alienSignalDetection", "Alien signal detection", "Exploration", 3, ["advancedTelescopes", "advancedCommunication"], "Make contact with any civilization whose stars you can see."),
  T("gravitationalSensors", "Gravitational sensors", "Exploration", 4, ["deepSpaceProbes", "advancedPhysics"], "See stars within 100 light-years."),
  T("galacticSurveillance", "Galactic surveillance", "Exploration", 6, ["gravitationalSensors", "quantumComputing"], "See the whole galaxy."),
  T("unifiedTheory", "Unified theory of everything", "Exploration", 7, ["galacticSurveillance", "neutronium", "quantumTransport"], "The civilization-defining discovery. Completing it is a Scientific victory.")
];
export const TECHS: Record<string, TechDef> = Object.fromEntries(TECH_LIST.map(t => [t.id, t]));
