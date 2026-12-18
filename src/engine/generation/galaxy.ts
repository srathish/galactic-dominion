import { hash2, mulberry32 } from "../rng";
import { CIVS } from "../../data/space";
import type { Body, BodyType, Civ, StarClass, StarSystem } from "../types";

export const GALAXY_SIZES: Record<string, { name: string; systems: number; civs: number }> = { tiny: { name: "Tiny", systems: 50, civs: 5 }, small: { name: "Small", systems: 100, civs: 7 }, medium: { name: "Medium", systems: 250, civs: 9 } };
export type GalaxyShape = "spiral" | "ring" | "elliptical";
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];
const PRE = ["Al", "Bran", "Ces", "Dov", "Er", "Fen", "Gal", "Hes", "Iv", "Jor", "Kel", "Lum", "Mor", "Nyx", "Or", "Pel", "Quil", "Rhe", "Sar", "Tol", "Ul", "Ves", "Wyn", "Xan", "Yar", "Zeph", "Ash", "Cin", "Dusk", "Em", "Thal", "Vor", "Ky", "Sol"];
const SUF = ["dery", "noch", "sa", "vane", "isth", "moor", "dris", "pera", "arn", "row", "da", "ara", "dane", "ia", "rery", "las", "lon", "ve", "kand", "mere", "on", "is", "os", "une", "eth", "ix", "ar", "ion"];

/** Builds the galaxy: stars, hyperspace lanes, wormholes, planets, our solar system and the other civilizations. */
export function generateGalaxy(seed: number, sizeKey: string, shape: GalaxyShape): { systems: StarSystem[]; bodies: Body[]; civs: Civ[] } {
  const size = GALAXY_SIZES[sizeKey] ?? GALAXY_SIZES.tiny, n = size.systems, rand = mulberry32(seed ^ 0x9e3779b9), R = 100, pts: [number, number][] = [];
  const minDist = 150 / Math.sqrt(n);
  for (let tries = 0; pts.length < n && tries < 60000; tries++) {
    let x = 0, y = 0;
    if (shape === "spiral") { const arm = Math.floor(rand() * 3), r = 8 + Math.pow(rand(), 0.75) * (R - 8), a = arm * 2.094 + Math.log(r / 8) / 0.42 + (rand() - 0.5) * (0.9 - r / 200); x = r * Math.cos(a); y = r * Math.sin(a); if (rand() < 0.12) { const rr = rand() * 16, aa = rand() * 6.283; x = rr * Math.cos(aa); y = rr * Math.sin(aa); } }
    else if (shape === "ring") { const r = 62 + (rand() - 0.5) * 34, a = rand() * 6.283; x = r * Math.cos(a); y = r * Math.sin(a); }
    else { const r = Math.sqrt(rand()) * R, a = rand() * 6.283; x = r * Math.cos(a) * 1.15; y = r * Math.sin(a) * 0.8; }
    if (pts.every(p => Math.hypot(p[0] - x, p[1] - y) >= minDist)) pts.push([x, y]);
  }
  // our Sun is the star closest to a point a little over half way out
  const sa = rand() * 6.283, target: [number, number] = [58 * Math.cos(sa), 58 * Math.sin(sa)];
  let sol = 0; pts.forEach((p, i) => { if (Math.hypot(p[0] - target[0], p[1] - target[1]) < Math.hypot(pts[sol][0] - target[0], pts[sol][1] - target[1])) sol = i; });
  [pts[0], pts[sol]] = [pts[sol], pts[0]];
  const N = pts.length, D = (i: number, j: number) => Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]), names = new Set<string>(["Sol"]);
  const classes: [StarClass, number][] = [["M", 0.34], ["K", 0.2], ["G", 0.2], ["F", 0.1], ["A", 0.06], ["B", 0.03], ["neutron", 0.035], ["blackhole", 0.035]];
  const systems: StarSystem[] = pts.map((p, id) => {
    let name = "Sol"; if (id) { do name = PRE[Math.floor(rand() * PRE.length)] + SUF[Math.floor(rand() * SUF.length)]; while (names.has(name)); names.add(name); }
    let roll = rand(), star: StarClass = "G"; if (id) for (const [c, w] of classes) { if (roll < w) { star = c; break; } roll -= w; }
    return { id, name, x: p[0], y: p[1], star, bodies: [], lanes: [], wormhole: null, wormholeKnown: false, owner: null, explored: id === 0, seen: id === 0, anomaly: null, megas: [], gate: false, siege: 0, siegeBy: null };
  });
  const link = (a: number, b: number) => { if (a !== b && !systems[a].lanes.includes(b)) { systems[a].lanes.push(b); systems[b].lanes.push(a); } };
  for (let i = 0; i < N; i++) { const near = [...Array(N).keys()].filter(j => j !== i).sort((a, b) => D(i, a) - D(i, b)); link(i, near[0]); link(i, near[1]); if (rand() < 0.35) link(i, near[2]); }
  const root = Array.from({ length: N }, (_, i) => i), find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
  for (const s of systems) for (const l of s.lanes) root[find(s.id)] = find(l);
  for (;;) { let best: [number, number, number] | null = null; for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if (find(i) !== find(j) && (!best || D(i, j) < best[2])) best = [i, j, D(i, j)]; if (!best) break; link(best[0], best[1]); root[find(best[0])] = find(best[1]); }
  for (let k = 0, made = 0; made < Math.max(2, Math.floor(N / 14)) && k < 400; k++) { const a = 1 + Math.floor(rand() * (N - 1)), b = 1 + Math.floor(rand() * (N - 1)); if (a !== b && D(a, b) > 70 && systems[a].wormhole === null && systems[b].wormhole === null) { systems[a].wormhole = b; systems[b].wormhole = a; made++; } }

  const bodies: Body[] = [];
  const addBody = (system: number, name: string, type: BodyType, orbit: number, size: number, parent: number | null = null): Body => { const b: Body = { id: bodies.length, system, name, type, orbit, size, parent, world: null, owner: null, outpost: false, surveyed: false, seed: (seed * 31 + bodies.length * 977) | 0 }; bodies.push(b); systems[system].bodies.push(b.id); return b; };
  addBody(0, "Mercury", "volcanic", 1, 1); addBody(0, "Venus", "toxic", 2, 3);
  const earth = addBody(0, "Earth", "terran", 3, 4); earth.world = 0; earth.owner = 0; earth.surveyed = true;
  addBody(0, "Moon", "barren", 3, 1, earth.id); addBody(0, "Mars", "desert", 4, 2); addBody(0, "Asteroid belt", "belt", 5, 2);
  addBody(0, "Jupiter", "gas", 6, 4); addBody(0, "Saturn", "gas", 7, 4); addBody(0, "Uranus", "gas", 8, 3); addBody(0, "Neptune", "gas", 9, 3);
  systems[0].owner = 0;
  for (let s = 1; s < N; s++) {
    const st = systems[s], dead = st.star === "blackhole" || st.star === "neutron", count = dead ? Math.floor(rand() * 3) : 2 + Math.floor(rand() * 5), mild = "GKF".includes(st.star);
    for (let o = 0; o < count; o++) {
      const z = o / Math.max(1, count - 1), roll = rand(); let type: BodyType;
      if (dead) type = roll < 0.5 ? "barren" : roll < 0.8 ? "belt" : "ice";
      else if (z < 0.3) type = roll < 0.4 ? "volcanic" : roll < 0.75 ? "barren" : "desert";
      else if (z < 0.65) type = roll < (mild ? 0.32 : 0.12) ? "terran" : roll < 0.5 ? "ocean" : roll < 0.7 ? "desert" : roll < 0.85 ? "toxic" : "barren";
      else type = roll < 0.45 ? "gas" : roll < 0.7 ? "ice" : roll < 0.85 ? "belt" : "barren";
      addBody(s, `${st.name} ${ROMAN[o]}`, type, o + 1, type === "gas" ? 4 : type === "belt" ? 2 : 1 + Math.floor(rand() * 4));
    }
    if (rand() < 0.3) st.anomaly = ["derelict", "archive", "ruins", "dormantAI", "lostGate", "artifact", "signal", "station"][Math.floor(rand() * 8)];
  }
  // civilizations: homes spread far from the Sun and from each other
  const civs: Civ[] = [{ id: 0, key: "terran", name: "Terran Commonwealth", color: "#e2b24a", human: true, alive: true, dormant: false, aggr: 0, sci: 0, trade: 0, expand: 0, home: 0, tech: 0.73, economy: 100, contact: true, trust: 0, status: "peace", treaties: { trade: false, research: false, nap: false, borders: false }, warSince: 0, wars: [], grievance: 0 }];
  const homes = [0], order = CIVS.slice().sort((a, b) => hash2(a.key.length, a.key.charCodeAt(1), seed) - hash2(b.key.length, b.key.charCodeAt(1), seed)).slice(0, Math.min(size.civs, CIVS.length));
  if (!order.some(c => c.dormant) && N >= 50) order[order.length - 1] = CIVS.find(c => c.dormant)!;
  for (const def of order) {
    let bi = -1, bd = -1; for (let i = 1; i < N; i++) { if (homes.includes(i) || systems[i].star === "blackhole" || systems[i].star === "neutron") continue; const d = Math.min(...homes.map(h => D(i, h))) * (i === 0 ? 1 : 1) - (D(i, 0) < 34 ? 60 : 0); if (d > bd) { bd = d; bi = i; } }
    if (bi < 0) break; homes.push(bi); const id = civs.length, st = systems[bi];
    civs.push({ id, key: def.key, name: def.name, color: def.color, human: false, alive: true, dormant: !!def.dormant, aggr: def.aggr, sci: def.sci, trade: def.trade, expand: def.expand, home: bi, tech: def.k0, economy: 60 + def.k0 * 90, contact: false, trust: Math.round(10 - def.aggr * 30 + def.trade * 10), status: "peace", treaties: { trade: false, research: false, nap: false, borders: false }, warSince: 0, wars: [], grievance: 0 });
    st.owner = id; st.anomaly = null;
    let homeBody = st.bodies.map(b => bodies[b]).find(b => b.type === "terran" || b.type === "ocean");
    if (!homeBody) { if (st.bodies.length) { homeBody = bodies[st.bodies[Math.min(1, st.bodies.length - 1)]]; homeBody.type = def.key === "thalassic" ? "ocean" : "terran"; homeBody.size = 4; } else homeBody = addBody(bi, `${st.name} I`, "terran", 1, 4); }
    homeBody.owner = id; homeBody.name = `${def.name.split(" ").slice(-2, -1)[0] ?? st.name} Prime`;
    const extra = Math.round((def.k0 - 0.6) * 5), near = [...Array(N).keys()].filter(j => j && systems[j].owner === null).sort((a, b) => D(bi, a) - D(bi, b));
    for (const j of near.slice(0, Math.max(0, extra))) if (D(j, 0) > 30) systems[j].owner = id;
  }
  return { systems, bodies, civs };
}
