import { fbm, hash2 } from "../rng";
import { hexDistance, neighbors, within } from "../hex";
import { TERRAIN } from "../../data/terrain";
import type { DistrictId, Focus, ResourceId, Settlement, Terrain, Tile, World, WorldKind } from "../types";
import { districtAllowed, adjacencyBonus } from "../economy/economy";

const DIMS = [[26, 16], [26, 16], [34, 22], [44, 28], [56, 36]];
const WATER: Record<WorldKind, number> = { terran: 0.52, ring: 0.42, ocean: 0.8, barren: 0, desert: 0, ice: 0, volcanic: 0, toxic: 0 };
const FLOOR: Record<WorldKind, Terrain> = { terran: "plains", ring: "plains", ocean: "plains", barren: "regolith", desert: "dust", ice: "tundra", volcanic: "lava", toxic: "toxic" };

function classify(kind: WorldKind, e: number, temp: number, moist: number): Terrain {
  if (WATER[kind] > 0) {
    if (e < -0.28) return "deepOcean"; if (e < -0.07) return "ocean"; if (e < 0) return "coast";
    if (temp < 0.1) return "ice"; if (e > 0.62) return "mountains"; if (e > 0.42) return "hills"; if (temp < 0.22) return "tundra";
    if (moist < 0.3 && temp > 0.5) return "desert"; if (moist > 0.58 && temp > 0.72) return "jungle"; if (moist > 0.5) return "forest"; if (moist > 0.36) return "grassland"; return "plains";
  }
  if (e > 0.72) return "mountains"; if (e > 0.52) return "hills";
  if (kind === "ice") return temp < 0.55 ? "ice" : "tundra";
  if (kind === "desert" && temp < 0.14) return "ice";
  if (kind === "volcanic") return e < 0.3 ? "lava" : "regolith";
  if (kind === "toxic") return moist > 0.5 ? "toxic" : "desert";
  return FLOOR[kind];
}
function deposit(t: Tile, roll: number): ResourceId | null {
  switch (t.terrain) {
    case "hills": case "mountains": return roll < 0.13 ? "minerals" : roll < 0.18 ? "uranium" : roll < 0.23 ? "rareEarths" : null;
    case "desert": return roll < 0.1 ? "hydrocarbons" : roll < 0.14 ? "uranium" : null;
    case "grassland": case "plains": return roll < 0.07 ? "fertile" : roll < 0.09 ? "hydrocarbons" : null;
    case "coast": return roll < 0.1 ? "fish" : null;
    case "forest": case "jungle": return roll < 0.05 ? "biocompounds" : null;
    case "tundra": return roll < 0.06 ? "rareEarths" : roll < 0.14 ? "waterIce" : null;
    case "regolith": return roll < 0.07 ? "helium3" : roll < 0.11 ? "waterIce" : roll < 0.15 ? "minerals" : null;
    case "dust": return roll < 0.06 ? "waterIce" : roll < 0.12 ? "minerals" : roll < 0.14 ? "uranium" : null;
    case "lava": return roll < 0.1 ? "minerals" : roll < 0.13 ? "exotic" : null;
    case "toxic": return roll < 0.08 ? "biocompounds" : roll < 0.1 ? "exotic" : null;
    default: return null;
  }
}

/** Builds one planetary surface from a seed. No settlements yet. */
export function makeSurface(id: number, body: number, seed: number, kind: WorldKind, size: number): World {
  const [cols, rows] = DIMS[Math.max(1, Math.min(4, size))], n = cols * rows, raw = new Float64Array(n), sx = cols / 56, sy = rows / 36;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const nx = (c + 0.5 * (r & 1)) / cols, ny = r / rows, edge = WATER[kind] > 0 && kind !== "ring" ? Math.pow(Math.max(Math.abs(nx - 0.5), Math.abs(ny - 0.5)) * 2, 3) * 0.55 : 0;
    raw[r * cols + c] = fbm(nx * 2.2 * sx, ny * 1.6 * sy, seed, 2) * 0.6 + fbm(nx * 6 * sx, ny * 4.5 * sy, seed + 7, 4) * 0.4 - edge;
  }
  const sorted = Float64Array.from(raw).sort(), wet = WATER[kind] > 0, sea = wet ? sorted[Math.floor(n * WATER[kind])] : sorted[0];
  const top = sorted[n - 1] - sea, tiles: Tile[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const id2 = r * cols + c, nx = c / cols, ny = r / rows, d = raw[id2] - sea;
    const e = d >= 0 ? Math.pow(d / top, wet ? 0.85 : 1) : Math.max(-1, d * 4);
    const base = kind === "ice" ? 0.25 : kind === "volcanic" ? 0.9 : kind === "barren" ? 0.4 : ny * 1.1;
    const temperature = Math.max(0, Math.min(1, (kind === "desert" ? 0.15 + Math.sin(ny * Math.PI) * 0.4 : base) - Math.max(0, e) * 0.4 + (fbm(nx * 5, ny * 5, seed + 31, 3) - 0.5) * 0.25));
    const moisture = Math.max(0, Math.min(1, fbm(nx * 4 + 9, ny * 4, seed + 57, 4) * 1.15 - 0.05));
    const terrain = classify(kind, e, temperature, moisture);
    const t: Tile = { id: id2, col: c, row: r, elevation: e, temperature, moisture, terrain, habitability: TERRAIN[terrain].habitability, river: false, road: false, resource: null, resourceHidden: false, owner: null, district: null, urban: false, landmass: -1 };
    t.resource = deposit(t, hash2(id2, 11, seed)); t.resourceHidden = (t.resource === "uranium" || t.resource === "rareEarths" || t.resource === "exotic") && hash2(id2, 12, seed) < 0.6;
    tiles.push(t);
  }
  const nb = (i: number) => neighbors(i, cols, rows), isLand = (t: Tile) => !TERRAIN[t.terrain].water;
  let masses = 0;
  for (const t of tiles) { if (!isLand(t) || t.landmass >= 0) continue; const q = [t.id]; t.landmass = masses;
    while (q.length) { const u = q.pop()!; for (const v of nb(u)) if (isLand(tiles[v]) && tiles[v].landmass < 0) { tiles[v].landmass = masses; q.push(v); } } masses++; }
  const rivers: number[][] = [];
  if (wet) {
    const sources = tiles.filter(t => (t.terrain === "mountains" || t.terrain === "hills") && t.moisture > 0.35).sort((a, b) => hash2(a.id, 3, seed) - hash2(b.id, 3, seed));
    for (const s of sources) {
      if (rivers.length >= Math.ceil(n / 220)) break; if (s.river || nb(s.id).some(v => tiles[v].river)) continue;
      const path = [s.id], seen = new Set(path); let cur = s.id, ok = false;
      for (let step = 0; step < 60; step++) { const next = nb(cur).filter(v => !seen.has(v)).sort((a, b) => tiles[a].elevation - tiles[b].elevation)[0]; if (next === undefined) break; path.push(next); seen.add(next); if (!isLand(tiles[next]) || tiles[next].river) { ok = true; break; } cur = next; }
      if (ok && path.length >= 4) { rivers.push(path); for (const i of path) if (isLand(tiles[i])) tiles[i].river = true; }
    }
  }
  return { id, body, kind, seed, cols, rows, tiles, rivers, roads: [], settlements: [], terraform: 0, owner: 0 };
}

function siteScore(w: World, t: Tile): number {
  if (!TERRAIN[t.terrain].buildable || t.owner !== null) return -1;
  if (w.kind === "terran" && (t.terrain === "tundra" || t.terrain === "desert")) return -1;
  let s = 0;
  for (const i of within(t.id, 2, w.cols, w.rows)) { const x = w.tiles[i], y = TERRAIN[x.terrain].yields; if (x.owner !== null) s -= 2; s += (y.food ?? 0) + (y.production ?? 0) + (y.credits ?? 0) + (y.minerals ?? 0) * 0.5 + (x.river ? 1 : 0) + (x.resource ? 1.5 : 0) + (TERRAIN[x.terrain].buildable ? 0.5 : 0); }
  if (WATER[w.kind] > 0 && !neighbors(t.id, w.cols, w.rows).some(v => w.tiles[v].terrain === "coast") && !t.river) s -= 6;
  return s + hash2(t.id, 21, w.seed);
}
function route(w: World, a: number, b: number): number[] | null {
  const cost = (t: Tile) => (t.terrain === "mountains" ? 7 : t.terrain === "hills" ? 3 : t.terrain === "forest" || t.terrain === "jungle" || t.terrain === "lava" ? 2 : t.terrain === "ice" ? 5 : 1);
  const dist = new Map<number, number>([[a, 0]]), prev = new Map<number, number>(), open = [a];
  while (open.length) {
    open.sort((x, y) => dist.get(x)! - dist.get(y)!); const u = open.shift()!; if (u === b) break;
    for (const v of neighbors(u, w.cols, w.rows)) { const t = w.tiles[v]; if (TERRAIN[t.terrain].water) continue; const d = dist.get(u)! + cost(t) * (t.road ? 0.4 : 1) + (t.river ? 0.5 : 0); if (d < (dist.get(v) ?? Infinity)) { dist.set(v, d); prev.set(v, u); if (!open.includes(v)) open.push(v); } }
  }
  if (!prev.has(b)) return null; const path = [b]; while (path[0] !== a) path.unshift(prev.get(path[0])!); return path;
}
/** Founds a settlement on the best free site, claims its land and links it by road to the nearest neighbour. Returns null if the world is full. */
export function addSettlement(w: World, name: string, population: number, capital: boolean, minDist = 9): Settlement | null {
  const ranked = w.tiles.map(t => [t, siteScore(w, t)] as const).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  let site: Tile | null = null;
  for (let d = minDist; !site && d >= 4; d -= 2) site = ranked.find(([t]) => w.settlements.every(s => hexDistance(s.tile, t.id, w.cols) >= d))?.[0] ?? null;
  if (!site) return null;
  const s: Settlement = { id: w.settlements.length, name, tile: site.id, capital, population, baseHousing: Math.max(2, Math.round(population * 1.2)), border: 0, queue: [], density: 1, governor: { mode: "manual", focus: "balanced" as Focus } };
  w.settlements.push(s);
  for (const i of within(s.tile, 2, w.cols, w.rows)) if (w.tiles[i].owner === null) w.tiles[i].owner = s.id;
  w.tiles[s.tile].urban = true; w.tiles[s.tile].owner = s.id;
  const ring = neighbors(s.tile, w.cols, w.rows).filter(i => w.tiles[i].owner === s.id && TERRAIN[w.tiles[i].terrain].buildable).sort((x, y) => hash2(x, 41, w.seed) - hash2(y, 41, w.seed));
  for (const i of ring.slice(0, Math.min(6, Math.floor(population / 9)))) w.tiles[i].urban = true;
  const near = w.settlements.filter(o => o.id !== s.id && w.tiles[o.tile].landmass === site!.landmass).sort((a, b) => hexDistance(a.tile, s.tile, w.cols) - hexDistance(b.tile, s.tile, w.cols)).slice(0, capital ? 0 : 2);
  for (const o of near) { const p = route(w, o.tile, s.tile); if (p) { w.roads.push(p); for (const i of p) w.tiles[i].road = true; } }
  return s;
}
/** Earth in 2026: three established regions with their starting districts. */
export function makeEarth(seed: number): World {
  const w = makeSurface(0, 0, seed, "terran", 4), names = ["Unity", "Halcyon Bay", "Kestrel Ridge"], pops = [38, 24, 17];
  // keep the three regions on one landmass so roads can join them
  const sizes = new Map<number, number>(); for (const t of w.tiles) if (t.landmass >= 0) sizes.set(t.landmass, (sizes.get(t.landmass) ?? 0) + 1);
  const big = [...sizes.entries()].sort((a, b) => b[1] - a[1])[0][0], parked: Tile[] = [];
  for (const t of w.tiles) if (t.landmass >= 0 && t.landmass !== big && t.owner === null) { t.owner = -1; parked.push(t); }
  names.forEach((nm, i) => addSettlement(w, nm, pops[i], i === 0, 13));
  for (const t of parked) t.owner = null;
  const start: DistrictId[][] = [["government", "residential", "industrial", "energy", "agricultural", "scientific"], ["residential", "commercial", "energy", "agricultural"], ["residential", "industrial", "agricultural"]];
  w.settlements.forEach((s, i) => { for (const d of start[i]) { const spot = bestDistrictTile(w, s.id, d); if (spot >= 0) { w.tiles[spot].district = d; w.tiles[spot].urban = false; } } });
  return w;
}
/** The owned tile where this district would do best, or -1. */
export function bestDistrictTile(w: World, settlement: number, district: DistrictId, known: string[] | null = null): number {
  let best = -1, bestScore = -Infinity; const home = w.settlements[settlement].tile;
  for (const t of w.tiles) {
    if (t.owner !== settlement || !districtAllowed(w, t.id, district, known ?? [], known === null)) continue;
    const bonus = adjacencyBonus(w, t.id, district); let score = 0; for (const k in bonus.yields) score += (bonus.yields as Record<string, number>)[k];
    // Keep the organic core. Districts used to eat the urban ring because closer tiles scored higher and the urban penalty was tiny.
    score -= hexDistance(home, t.id, w.cols) * 0.35 + (t.resource ? 1.5 : 0) + (t.terrain === "forest" || t.terrain === "jungle" ? 0.3 : 0);
    if (t.urban) score -= 8; if (hexDistance(home, t.id, w.cols) <= 1) score -= 4;
    if (score > bestScore) { bestScore = score; best = t.id; }
  }
  return best;
}
