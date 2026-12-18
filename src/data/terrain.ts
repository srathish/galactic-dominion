import type { Terrain, Yields, ResourceId } from "../engine/types";

type Y = Partial<Yields>;
export interface TerrainDef { name: string; yields: Y; moveCost: number; habitability: number; water: boolean; buildable: boolean; }
export const TERRAIN: Record<Terrain, TerrainDef> = {
  deepOcean: { name: "Deep ocean", yields: { food: 1 }, moveCost: 2, habitability: 0, water: true, buildable: false },
  ocean: { name: "Ocean", yields: { food: 1, credits: 1 }, moveCost: 1, habitability: 0, water: true, buildable: false },
  coast: { name: "Coastal waters", yields: { food: 2, credits: 1 }, moveCost: 1, habitability: 0.1, water: true, buildable: false },
  plains: { name: "Plains", yields: { food: 2, production: 1 }, moveCost: 1, habitability: 0.85, water: false, buildable: true },
  grassland: { name: "Grassland", yields: { food: 3 }, moveCost: 1, habitability: 1, water: false, buildable: true },
  forest: { name: "Forest", yields: { food: 1, production: 2 }, moveCost: 2, habitability: 0.7, water: false, buildable: true },
  jungle: { name: "Rainforest", yields: { food: 2, science: 1 }, moveCost: 2, habitability: 0.5, water: false, buildable: true },
  desert: { name: "Desert", yields: { energy: 1 }, moveCost: 1, habitability: 0.25, water: false, buildable: true },
  hills: { name: "Hills", yields: { production: 2, minerals: 1 }, moveCost: 2, habitability: 0.6, water: false, buildable: true },
  mountains: { name: "Mountains", yields: { minerals: 2, science: 1 }, moveCost: 4, habitability: 0.1, water: false, buildable: false },
  tundra: { name: "Tundra", yields: { food: 1 }, moveCost: 1, habitability: 0.3, water: false, buildable: true },
  ice: { name: "Ice cap", yields: {}, moveCost: 3, habitability: 0.02, water: false, buildable: false },
  regolith: { name: "Regolith plain", yields: { minerals: 1 }, moveCost: 1, habitability: 0.05, water: false, buildable: true },
  dust: { name: "Dust plain", yields: { minerals: 1, energy: 1 }, moveCost: 1, habitability: 0.12, water: false, buildable: true },
  lava: { name: "Lava field", yields: { energy: 2, minerals: 1 }, moveCost: 2, habitability: 0.03, water: false, buildable: true },
  toxic: { name: "Toxic flats", yields: { science: 1 }, moveCost: 2, habitability: 0.04, water: false, buildable: true }
};
export interface ResourceDef { name: string; yields: Y; color: string; note: string; }
export const RESOURCES: Record<ResourceId, ResourceDef> = {
  minerals: { name: "Ore deposit", yields: { minerals: 3, production: 1 }, color: "#b9794a", note: "Iron, copper and bauxite." },
  uranium: { name: "Uranium", yields: { energy: 3, minerals: 1 }, color: "#8fd14f", note: "Fuel for fission. Boosts nearby energy districts." },
  rareEarths: { name: "Rare earths", yields: { science: 2, minerals: 2 }, color: "#c58af9", note: "Needed for electronics and, later, spacecraft." },
  hydrocarbons: { name: "Hydrocarbons", yields: { energy: 2, credits: 2 }, color: "#3b3b46", note: "Oil and gas reserves." },
  fertile: { name: "Fertile soil", yields: { food: 3 }, color: "#e6c84f", note: "Exceptional farmland." },
  fish: { name: "Fisheries", yields: { food: 3, credits: 1 }, color: "#7fd6e8", note: "Rich coastal waters." },
  biocompounds: { name: "Rare biology", yields: { science: 2, culture: 1 }, color: "#ff8fb1", note: "Unusual organisms of scientific value." },
  helium3: { name: "Helium-3", yields: { energy: 5 }, color: "#9fe8ff", note: "Fusion fuel, rare on Earth and common in regolith." },
  waterIce: { name: "Water ice", yields: { food: 3 }, color: "#dff3ff", note: "Water for crops and people on a dry world." },
  exotic: { name: "Exotic matter", yields: { science: 4, energy: 2 }, color: "#ff7ae0", note: "Needed for wormhole gates." }
};
