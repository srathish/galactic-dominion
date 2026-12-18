import type { DistrictId, Terrain, Yields, ResourceId } from "../engine/types";

export interface AdjRule { per: keyof Yields; amount: number; terrain?: Terrain[]; district?: DistrictId[]; resource?: ResourceId[]; river?: boolean; road?: boolean; label: string; }
export interface DistrictDef {
  id: DistrictId; name: string; blurb: string;
  cost: number; minerals: number; upkeepEnergy: number; upkeepCredits: number;
  yields: Partial<Yields>; housing?: number; stability?: number;
  adjacency: AdjRule[]; requires?: string; flatOnly?: boolean; perSettlement?: number; buildable: boolean;
  color: string;
}
export const DISTRICTS: Record<DistrictId, DistrictDef> = {
  residential: { id: "residential", name: "Residential district", blurb: "Housing for 6 million, multiplied by how dense this city has become. A city holds at most six of these; after that it densifies in place instead of spreading.", cost: 60, minerals: 20, upkeepEnergy: 1, upkeepCredits: 0, yields: { credits: 2 }, housing: 6,
    adjacency: [{ per: "credits", amount: 1, district: ["commercial", "cultural"], label: "next to commercial or cultural districts" }], perSettlement: 6, buildable: true, color: "#d9c7a3" },
  commercial: { id: "commercial", name: "Commercial district", blurb: "Offices, markets and finance.", cost: 80, minerals: 30, upkeepEnergy: 2, upkeepCredits: 0, yields: { credits: 6 },
    adjacency: [{ per: "credits", amount: 1, district: ["residential"], label: "next to residential districts" }, { per: "credits", amount: 1, terrain: ["coast", "ocean"], label: "next to the sea" }, { per: "credits", amount: 1, road: true, label: "next to roads" }], buildable: true, color: "#7fb4e8" },
  industrial: { id: "industrial", name: "Industrial district", blurb: "Factories that speed up all construction.", cost: 90, minerals: 40, upkeepEnergy: 3, upkeepCredits: 0, yields: { production: 5 },
    adjacency: [{ per: "production", amount: 1, terrain: ["hills", "mountains"], label: "next to hills or mountains" }, { per: "production", amount: 2, resource: ["minerals", "rareEarths"], label: "next to ore or rare earths" }], buildable: true, color: "#b98a5e" },
  agricultural: { id: "agricultural", name: "Agricultural district", blurb: "Intensive farms and food processing.", cost: 50, minerals: 10, upkeepEnergy: 1, upkeepCredits: 0, yields: { food: 6 },
    adjacency: [{ per: "food", amount: 1, river: true, label: "next to rivers" }, { per: "food", amount: 1, terrain: ["grassland"], label: "next to grassland" }, { per: "food", amount: 2, resource: ["fertile"], label: "next to fertile soil" }], buildable: true, color: "#9ccf6a" },
  scientific: { id: "scientific", name: "Research campus", blurb: "Universities and laboratories.", cost: 100, minerals: 40, upkeepEnergy: 2, upkeepCredits: 2, yields: { science: 5 },
    adjacency: [{ per: "science", amount: 1, terrain: ["mountains", "forest", "jungle"], label: "next to mountains or forest" }, { per: "science", amount: 2, resource: ["rareEarths", "biocompounds"], label: "next to rare earths or rare biology" }], buildable: true, color: "#9d8cf2" },
  energy: { id: "energy", name: "Energy district", blurb: "Solar, wind and nuclear generation.", cost: 90, minerals: 50, upkeepEnergy: 0, upkeepCredits: 1, yields: { energy: 10 },
    adjacency: [{ per: "energy", amount: 2, terrain: ["desert", "coast"], label: "next to desert or coast" }, { per: "energy", amount: 3, resource: ["uranium", "hydrocarbons"], label: "next to uranium or hydrocarbons" }], buildable: true, color: "#f2c14e" },
  cultural: { id: "cultural", name: "Cultural district", blurb: "Museums, media and public life. Steadies the population.", cost: 80, minerals: 20, upkeepEnergy: 1, upkeepCredits: 1, yields: { culture: 4 }, stability: 2,
    adjacency: [{ per: "culture", amount: 1, river: true, label: "next to rivers" }, { per: "culture", amount: 1, district: ["residential"], label: "next to residential districts" }], buildable: true, color: "#e88fb4" },
  aerospace: { id: "aerospace", name: "Spaceport", blurb: "Launch complex. The first step off the planet.", cost: 110, minerals: 70, upkeepEnergy: 4, upkeepCredits: 3, yields: { science: 3, influence: 2 },
    adjacency: [{ per: "science", amount: 1, district: ["scientific", "industrial"], label: "next to a research campus or industry" }], requires: "reusableRockets", flatOnly: true, perSettlement: 1, buildable: true, color: "#e6edf7" },
  terraformer: { id: "terraformer", name: "Terraforming plant", blurb: "Slowly turns a hostile world green. Each plant speeds it up.", cost: 220, minerals: 120, upkeepEnergy: 6, upkeepCredits: 2, yields: {}, adjacency: [], requires: "terraforming", buildable: true, color: "#6fd0b0" },
  military: { id: "military", name: "Defense base", blurb: "Orbital guns that fight for this system, and a steadier population.", cost: 140, minerals: 70, upkeepEnergy: 3, upkeepCredits: 2, yields: { influence: 1 }, stability: 2, adjacency: [], requires: "orbitalDefense", perSettlement: 1, buildable: true, color: "#c96b5a" },
  robotics: { id: "robotics", name: "Robotics works", blurb: "Automated industry that needs few workers.", cost: 150, minerals: 80, upkeepEnergy: 5, upkeepCredits: 1, yields: { production: 9 },
    adjacency: [{ per: "production", amount: 2, district: ["industrial"], label: "next to industry" }], requires: "autonomousRobotics", buildable: true, color: "#8fa3b8" },
  quantum: { id: "quantum", name: "Quantum laboratory", blurb: "Frontier physics. Large research output.", cost: 260, minerals: 120, upkeepEnergy: 8, upkeepCredits: 4, yields: { science: 14 },
    adjacency: [{ per: "science", amount: 2, district: ["scientific"], label: "next to a research campus" }], requires: "quantumComputing", perSettlement: 1, buildable: true, color: "#6fe0ff" },
  government: { id: "government", name: "Planetary government", blurb: "Seat of the unified administration.", cost: 0, minerals: 0, upkeepEnergy: 1, upkeepCredits: 0, yields: { influence: 3, culture: 1 }, stability: 3, adjacency: [], buildable: false, color: "#f0d58a" }
};
export const DISTRICT_ORDER: DistrictId[] = ["residential", "commercial", "industrial", "agricultural", "scientific", "energy", "cultural", "aerospace", "military", "robotics", "quantum", "terraformer"];
