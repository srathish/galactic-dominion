// More than one galaxy. The home galaxy is generated with the campaign; the others are added after it, each with its own
// stars, lanes and civilizations, on its own map. A rift links one rim star of the home galaxy to one star of each other galaxy.
import { hash2, mulberry32 } from "../rng";
import { generateGalaxy, type GalaxyShape } from "./galaxy";
import { AI_CLASSES, spawnShip } from "../space/space";
import { settleChance, settleOne } from "../diplomacy/diplomacy";
import { galaxyOf, type Civ, type GameState, type StarSystem } from "../types";

export const HOME_GALAXY = "Milky Way";
/** The galaxies beyond the first, in the order they are added. */
export const OTHER_GALAXIES: { name: string; shape: GalaxyShape }[] = [
  { name: "Andromeda", shape: "spiral" }, { name: "Triangulum", shape: "elliptical" }, { name: "Centaurus A", shape: "ring" }
];
/** The same kinds of civilization appear in every galaxy under their own names. */
const CIV_NAMES: Record<string, string[]> = {
  varkhan: ["Kaldari Hegemony", "Drask Imperium", "Morvath Warhost"], aetherian: ["Sunward Covenant", "Lumen Accord", "Halcyon Synod"],
  khepri: ["Oro Mercantile League", "Tessari Combine", "Brass Exchange"], sylari: ["Verdant Chorus", "Mycel Garden", "Thornwake Union"],
  ascendant: ["The Lattice Sovereignty", "The Cogitant", "The Iron Recursion"], orinth: ["The Echo Fold", "The Veyra Lattice", "The Quiet Fold"],
  thalassic: ["The Tidewake Assembly", "The Brine Courts", "The Pelagic Concord"], meridian: ["The Sleeping Archive", "The Ashen Wardens", "The Last Vigil"],
  voruun: ["The Skarn Brood", "The Chitin Tide", "The Hunger Bloom"], ilmari: ["Outrider Free States", "Novan League", "Farhaven Compact"]
};
const SYL_A = ["Ka", "Ne", "Tor", "Vey", "Lir", "Osk", "Myr", "Dra", "Hal", "Ixi", "Qua", "Sen", "Ulm", "Zor", "Bel", "Cae"], SYL_B = ["thar", "nix", "lune", "mir", "dros", "vael", "kesh", "onn", "ria", "tys", "gard", "phis", "wen", "zul"];

/** Where the galaxies lie relative to each other: the home galaxy in the middle, the others around it, each in its own direction. */
export function galaxyPlace(seed: number, id: number): [number, number] {
  if (id === 0) return [0, 0]; const a = hash2(seed, 77, 0x9a1) * 6.283 + (id - 1) * (6.283 / OTHER_GALAXIES.length); return [Math.cos(a), Math.sin(a)];
}
/** The direction, as a unit vector on the map, in which one galaxy lies as seen from another. */
export function galaxyBearing(seed: number, from: number, to: number): [number, number] {
  const a = galaxyPlace(seed, from), b = galaxyPlace(seed, to), dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d];
}
export const galaxySystems = (g: GameState, galaxy: number): StarSystem[] => g.systems.filter(s => galaxyOf(s) === galaxy);

/** Makes sure the campaign has its other galaxies. New games get them at the start; a save from before they existed gets them
 *  when it loads, with their civilizations grown to match the turn the save has reached. Returns true if any were added. */
export function ensureGalaxies(g: GameState): boolean {
  if (g.galaxies?.length) return false;
  g.galaxies = [{ id: 0, name: HOME_GALAXY }];
  OTHER_GALAXIES.forEach((def, i) => addGalaxy(g, i + 1, def.name, def.shape));
  return true;
}

function addGalaxy(g: GameState, id: number, name: string, shape: GalaxyShape) {
  const seed = Math.floor(hash2(g.seed, id * 7919, 0x51ed) * 2 ** 31), rand = mulberry32(seed ^ 0x2545f491);
  const gen = generateGalaxy(seed, "tiny", shape), sysOff = g.systems.length, bodyOff = g.bodies.length, civOff = g.civs.length - 1;
  const civId = (old: number | null) => (old === null ? null : old === 0 ? null : old + civOff);
  // star names must be unique across the whole campaign: orders are given by name
  const taken = new Set(g.systems.map(s => s.name));
  for (const s of gen.systems) {
    if (s.id !== 0 && !taken.has(s.name)) { taken.add(s.name); continue; }
    const old = s.name; let fresh = old;
    do fresh = SYL_A[Math.floor(rand() * SYL_A.length)] + SYL_B[Math.floor(rand() * SYL_B.length)]; while (taken.has(fresh));
    taken.add(fresh); s.name = fresh;
    // the generator's copy of the Sun and its planets becomes an ordinary unclaimed system
    if (s.id === 0) s.bodies.forEach((b, i) => { gen.bodies[b].name = `${fresh} ${["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"][i] ?? i + 1}`; });
    else for (const b of s.bodies) if (gen.bodies[b].name.startsWith(old + " ")) gen.bodies[b].name = fresh + gen.bodies[b].name.slice(old.length);
  }
  for (const b of gen.bodies) g.bodies.push({ ...b, id: b.id + bodyOff, system: b.system + sysOff, parent: b.parent === null ? null : b.parent + bodyOff, world: null, owner: civId(b.owner), surveyed: false });
  for (const s of gen.systems) g.systems.push({ ...s, id: s.id + sysOff, bodies: s.bodies.map(b => b + bodyOff), lanes: s.lanes.map(l => l + sysOff), wormhole: s.wormhole === null ? null : s.wormhole + sysOff, owner: civId(s.owner), explored: false, seen: false, galaxy: id, rift: null });
  const fresh: Civ[] = [];
  for (const c of gen.civs.slice(1)) {
    const own = CIV_NAMES[c.key]?.[(id - 1) % 3] ?? `${c.name} of ${name}`, civ: Civ = { ...c, id: c.id + civOff, name: own, home: c.home + sysOff, wars: [] };
    const homeBody = g.systems[civ.home].bodies.map(b => g.bodies[b]).find(b => b.owner === civ.id); if (homeBody) homeBody.name = `${own.replace(/^The /, "").split(" ")[0]} Prime`;
    g.civs.push(civ); fresh.push(civ);
  }
  g.galaxies!.push({ id, name });
  // the rift: a rim star of the home galaxy, each galaxy in its own direction, to an unclaimed rim star of the new one
  // each end of the rift is on the side of its galaxy that faces the other one
  const [dx, dy] = galaxyBearing(g.seed, 0, id);
  const near = galaxySystems(g, 0).filter(s => s.id !== 0 && s.rift == null).sort((a, b) => (b.x * dx + b.y * dy) - (a.x * dx + a.y * dy) || a.id - b.id)[0];
  const there = galaxySystems(g, id), free = there.filter(s => s.owner === null), far = (free.length ? free : there).sort((a, b) => (a.x * dx + a.y * dy) - (b.x * dx + b.y * dy) || a.id - b.id)[0];
  if (near && far) { near.rift = far.id; far.rift = near.id; }
  if (g.turn > 1) for (const c of fresh) catchUp(g, c, id, g.turn - 1);
}

/** Brings a civilization that has just been added to where it would be after this many turns: technology, economy, territory, settled worlds and a fleet. */
function catchUp(g: GameState, c: Civ, galaxy: number, turns: number) {
  if (c.dormant) { for (let i = 0; i < 8; i++) spawnShip(g, c.id, "ai:" + AI_CLASSES[Math.max(0, Math.min(AI_CLASSES.length - 1, Math.floor((c.tech - 0.6) * 3.2)))], c.home, null); return; }
  const start = c.tech; c.tech = Math.min(3.2, c.tech + turns * (0.0008 + c.sci * 0.0012));
  c.economy *= Math.pow(1.004 + c.expand * 0.003 + c.trade * 0.002, turns);
  const local = galaxySystems(g, galaxy), rivals = g.civs.filter(x => !x.human && x.alive && galaxyOf(g.systems[x.home]) === galaxy).length, cap = Math.ceil(local.length / (rivals + 2));
  const mine = () => g.systems.filter(s => s.owner === c.id), home = g.systems[c.home];
  for (let n = Math.round(turns * (0.012 + c.expand * 0.028)); n > 0 && mine().length < cap; n--) {
    const cand = [...new Set(mine().flatMap(s => s.lanes))].map(i => g.systems[i]).filter(s => s.owner === null).sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y) || a.id - b.id)[0];
    if (!cand) break; cand.owner = c.id;
  }
  const average = { ...c, tech: (start + c.tech) / 2 };
  for (let n = Math.round(turns * settleChance(average, mine().length)); n > 0; n--) if (!settleOne(g, c, mine(), true)) break;
  const fleet = Math.min(Math.round(2 + mine().length * (0.6 + c.aggr)), Math.floor(turns / Math.max(2, Math.round(7 - c.aggr * 4))));
  for (let i = 0; i < fleet; i++) spawnShip(g, c.id, "ai:" + AI_CLASSES[Math.max(0, Math.min(AI_CLASSES.length - 1, Math.floor((c.tech - 0.6) * 3.2)))], c.home, null);
}
