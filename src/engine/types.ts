/** Core simulation types. Everything here is plain JSON so saves and replays stay simple. */
export type YieldKey = "food" | "production" | "credits" | "science" | "energy" | "minerals" | "culture" | "influence";
export type Yields = Record<YieldKey, number>;
export const YIELD_KEYS: YieldKey[] = ["food", "production", "credits", "science", "energy", "minerals", "culture", "influence"];
export const zeroYields = (): Yields => ({ food: 0, production: 0, credits: 0, science: 0, energy: 0, minerals: 0, culture: 0, influence: 0 });

export type Terrain = "deepOcean" | "ocean" | "coast" | "plains" | "grassland" | "forest" | "jungle" | "desert" | "hills" | "mountains" | "tundra" | "ice" | "regolith" | "dust" | "lava" | "toxic";
export type ResourceId = "minerals" | "uranium" | "rareEarths" | "hydrocarbons" | "fertile" | "fish" | "biocompounds" | "helium3" | "waterIce" | "exotic";
export type DistrictId = "residential" | "commercial" | "industrial" | "agricultural" | "scientific" | "energy" | "cultural" | "aerospace" | "government" | "terraformer" | "military" | "robotics" | "quantum";
export type Speed = "quick" | "standard" | "epic" | "marathon" | "endless";
export type WorldKind = "terran" | "barren" | "desert" | "ice" | "ocean" | "volcanic" | "toxic" | "ring";
export type BodyType = WorldKind | "gas" | "belt";
export type StarClass = "G" | "K" | "M" | "F" | "A" | "B" | "neutron" | "blackhole";
export type Focus = "balanced" | "research" | "industrial" | "military" | "agricultural" | "commercial" | "growth" | "terraforming" | "extraction";

export interface Tile {
  id: number; col: number; row: number;
  elevation: number; temperature: number; moisture: number;
  terrain: Terrain; habitability: number;
  river: boolean; road: boolean;
  resource: ResourceId | null; resourceHidden: boolean;
  owner: number | null;   // settlement index on this world
  district: DistrictId | null;
  urban: boolean; landmass: number;
}
export interface QueueItem { kind: "district" | "ship" | "settler" | "upgrade"; district?: DistrictId; tile?: number; design?: string; label: string; progress: number; cost: number; /** Minerals charged when this was queued. Cancel refunds this figure, which already includes a space-elevator discount. */ minerals?: number; /** a ship that goes on Auto as soon as it is built */ auto?: boolean; }
export interface Settlement {
  id: number; name: string; tile: number; capital: boolean;
  population: number; baseHousing: number; border: number; queue: QueueItem[];
  /** How far this city has densified, from 1 (houses) up to the technology ceiling. */
  density: number;
  governor: { mode: "manual" | "assisted" | "auto"; focus: Focus };
}
/** One playable planetary surface. */
export interface World {
  id: number; body: number; kind: WorldKind; seed: number;
  cols: number; rows: number; tiles: Tile[]; rivers: number[][]; roads: number[][];
  settlements: Settlement[]; terraform: number; owner: number;
}
export interface Body {
  id: number; system: number; name: string; type: BodyType; orbit: number; size: number;
  parent: number | null; world: number | null; owner: number | null; outpost: boolean; surveyed: boolean; seed: number;
}
export interface Mega { id: string; body: number | null; stage: number; progress: number; done: boolean; }
export interface StarSystem {
  id: number; name: string; x: number; y: number; star: StarClass;
  bodies: number[]; lanes: number[];
  wormhole: number | null; wormholeKnown: boolean;
  owner: number | null; explored: boolean; seen: boolean;
  anomaly: string | null; megas: Mega[]; gate: boolean; siege: number; siegeBy: number | null;
  /** Which galaxy this star is in. Missing means the home galaxy (0). Every galaxy has its own map; x and y are local to it. */
  galaxy?: number;
  /** The star at the far end of an intergalactic rift here, in another galaxy. */
  rift?: number | null;
}
/** One galaxy of the campaign. The first is the home galaxy. */
export interface Galaxy { id: number; name: string; }
export const galaxyOf = (s: { galaxy?: number } | undefined | null): number => s?.galaxy ?? 0;
export interface ShipDesign { id: string; name: string; hull: string; weapon: string | null; defense: string | null; engine: number; }
export interface Hop { sys: number; turns: number; via: string; }
export interface Ship {
  id: number; civ: number; design: string; hp: number;
  sys: number; body: number | null; route: Hop[]; eta: number; transit: boolean;
  destBody: number | null; inSysEta: number;
  /** Colony ships found a settlement on arrival. auto lets any player ship choose its own orders. */
  settle?: boolean; auto?: boolean;
  /** the last turn this ship fought; ships that fought do not repair that turn */
  fought?: number;
  /** combat experience; ranks at 10, 30, 60, 100 and 150 */
  xp?: number;
  /** A standing order to conquer this civilization: the ship keeps moving on its systems, one after another, until it is gone. */
  /** On a standing campaign: the civilization to conquer, or -(galaxy + 1) for every enemy in that galaxy. */
  campaign?: number | null;
  /** An order given while the ship was between stars: where it goes as soon as it arrives. */
  next?: { sys: number; body: number | null } | null;
}
export interface Civ {
  id: number; key: string; name: string; color: string; human: boolean; alive: boolean; dormant: boolean;
  aggr: number; sci: number; trade: number; expand: number;
  home: number; tech: number; economy: number;
  contact: boolean; trust: number; status: "peace" | "war" | "alliance" | "vassal";
  treaties: { trade: boolean; research: boolean; nap: boolean; borders: boolean };
  warSince: number; wars: number[]; grievance: number;
}
export interface Note { turn: number; text: string; kind: "info" | "good" | "warn"; }
export interface BattleReport { turn: number; sys: number; a: number; b: number; rounds: { aHp: number; bHp: number; aDmg: number; bDmg: number }[]; aLost: number; bLost: number; winner: number | null; /** ships of the beaten side taken by the winner */ captured?: number; }
export type Command =
  | { type: "setResearch"; tech: string }
  | { type: "setResearchGoal"; tech: string | null }
  | { type: "queueDistrict"; world: number; settlement: number; district: DistrictId; tile: number }
  | { type: "queueShip"; world: number; settlement: number; design: string; auto?: boolean }
  | { type: "queueSettler"; world: number; settlement: number }
  | { type: "cancelQueue"; world: number; settlement: number; index: number }
  | { type: "setGovernor"; world: number; settlement: number; mode: "manual" | "assisted" | "auto"; focus: Focus }
  | { type: "moveShips"; ships: number[]; sys: number; body: number | null }
  | { type: "sendColonists"; ships: number[]; body: number }
  | { type: "autoColony"; ships: number[]; on: boolean }
  | { type: "autoShip"; ships: number[]; on: boolean }
  | { type: "stopShips"; ships: number[] }
  | { type: "campaign"; ships: number[]; civ: number | null; galaxy?: number }
  | { type: "shipAction"; ship: number; action: "colonize" | "outpost" | "gate" | "scrap" }
  | { type: "startMega"; sys: number; body: number | null; mega: string }
  | { type: "saveDesign"; design: ShipDesign }
  | { type: "setGovernment"; gov: string }
  | { type: "chooseEvolution"; path: string }
  | { type: "diplomacy"; civ: number; action: string }
  | { type: "resolveEvent"; choice: number }
  | { type: "upgradeDensity"; world: number; settlement: number }
  | { type: "rush"; world: number; settlement: number }
  | { type: "market"; minerals: number }
  | { type: "buyTile"; world: number; settlement: number; tile: number }
  | { type: "councilVote"; support: boolean }
  | { type: "endTurn" };
export interface GameState {
  version: number; seed: number; speed: Speed; turn: number;
  worlds: World[]; bodies: Body[]; systems: StarSystem[]; ships: Ship[]; designs: ShipDesign[]; civs: Civ[];
  /** Every galaxy in the campaign, the home galaxy first. Added to older saves when they load. */
  galaxies?: Galaxy[];
  stock: { credits: number; minerals: number; culture: number; influence: number };
  income: Yields;
  /** goal: a technology further down the web; research then works through everything it needs, cheapest step first. */
  research: { current: string | null; progress: number; known: string[]; goal?: string | null };
  government: string; evolution: string | null; ascension: number;
  globalPopulation: number; stability: number; baseEnergy: number;
  event: { id: string; data: number } | null; fired: string[];
  council: { formed: boolean; nextVote: number; leader: number | null; proposal: { kind: string; target: number } | null };
  crisis: { warned: boolean; active: boolean; defeated: boolean; civ: number | null };
  battles: BattleReport[]; discoveries: string[]; victories: string[]; defeated: boolean; econLead: number;
  notes: Note[]; log: Command[]; stats: Record<string, number>; uid: number;
}
/** A game with one world's surface fields spread on top, which is what the surface renderer and tile rules read. */
export type SurfaceView = GameState & World;
export const surfaceView = (g: GameState, world: number): SurfaceView => ({ ...g, ...g.worlds[world] });
export const SAVE_VERSION = 2;
