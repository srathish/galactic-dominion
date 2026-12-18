import * as THREE from "three";
import { SQ3, neighbors, tileCenter, worldToTile } from "../engine/hex";
import { hash2 } from "../engine/rng";
import type { Tile, World } from "../engine/types";

/** Corner offsets of a pointy-top hex of size 1, clockwise from the upper right when seen from above. */
export const CORNER: [number, number][] = [[SQ3 / 2, -0.5], [SQ3 / 2, 0.5], [0, 1], [-SQ3 / 2, 0.5], [-SQ3 / 2, -0.5], [0, -1]];

export function tileHeight(t: Tile): number {
  if (t.elevation < 0) return Math.max(-1.15, t.elevation * 1.35) - 0.05;
  return 0.07 + Math.pow(t.elevation, 1.4) * 2.3 + (t.terrain === "mountains" ? 0.25 : 0) - (t.river ? 0.03 : 0);
}

/** The shared height model of the map: tile centres, shared corners, and a height lookup for placing things on the ground. */
export interface Field {
  cols: number; rows: number; seed: number;
  cx: Float32Array; cz: Float32Array; cy: Float32Array;
  cornerIndex: Int32Array;        // 6 per tile, index into corner arrays
  cornerX: number[]; cornerY: number[]; cornerZ: number[]; cornerTiles: number[][];
  heightAt(x: number, z: number): number;
  top(tile: number): number;
  halfW: number; halfH: number;
}
export function buildField(g: Pick<World, "cols" | "rows" | "tiles" | "seed">): Field {
  const { cols, rows, tiles } = g, n = cols * rows, cx = new Float32Array(n), cz = new Float32Array(n), cy = new Float32Array(n);
  for (const t of tiles) { const [x, z] = tileCenter(t.col, t.row, cols, rows); cx[t.id] = x; cz[t.id] = z; cy[t.id] = tileHeight(t) + (t.elevation >= 0 ? (hash2(t.id, 91, g.seed) - 0.5) * 0.05 : 0); }
  const cornerIndex = new Int32Array(n * 6), cornerX: number[] = [], cornerY: number[] = [], cornerZ: number[] = [], cornerTiles: number[][] = [], lookup = new Map<string, number>();
  for (let id = 0; id < n; id++) {
    const around = [id, ...neighbors(id, cols, rows)];
    for (let k = 0; k < 6; k++) {
      const x = cx[id] + CORNER[k][0], z = cz[id] + CORNER[k][1], key = Math.round(x * 50) + "," + Math.round(z * 50);
      let idx = lookup.get(key);
      if (idx === undefined) {
        const share = around.filter(j => Math.hypot(cx[j] - x, cz[j] - z) < 1.05); let y = 0; for (const j of share) y += cy[j];
        idx = cornerX.length; lookup.set(key, idx); cornerX.push(x); cornerZ.push(z); cornerY.push(y / share.length); cornerTiles.push(share);
      }
      cornerIndex[id * 6 + k] = idx;
    }
  }
  const heightAt = (x: number, z: number): number => {
    const id = worldToTile(x, z, cols, rows); if (id < 0) return -1;
    const dx = x - cx[id], dz = z - cz[id]; let ang = Math.atan2(dz, dx) + Math.PI / 6; if (ang < 0) ang += Math.PI * 2;
    const k = Math.min(5, Math.floor(ang / (Math.PI / 3))), k1 = (k + 1) % 6;
    const ax = CORNER[k][0], az = CORNER[k][1], bx = CORNER[k1][0], bz = CORNER[k1][1], det = ax * bz - az * bx;
    const a = (dx * bz - dz * bx) / det, b = (ax * dz - az * dx) / det;
    return cy[id] + a * (cornerY[cornerIndex[id * 6 + k]] - cy[id]) + b * (cornerY[cornerIndex[id * 6 + k1]] - cy[id]);
  };
  const top = (id: number) => { let m = cy[id]; for (let k = 0; k < 6; k++) m = Math.max(m, cornerY[cornerIndex[id * 6 + k]]); return m; };
  return { cols, rows, seed: g.seed, cx, cz, cy, cornerIndex, cornerX, cornerY, cornerZ, cornerTiles, heightAt, top, halfW: (SQ3 * cols) / 2, halfH: (1.5 * rows) / 2 };
}

const C = (hex: string) => new THREE.Color(hex);
const LAND: Record<string, THREE.Color> = { plains: C("#c4b565"), grassland: C("#6fb043"), forest: C("#3f7d33"), jungle: C("#2e7f3a"), desert: C("#e6c47a"), hills: C("#9c9a56"), mountains: C("#8b8073"), tundra: C("#aab39c"), ice: C("#eef3f8"), regolith: C("#8f8f94"), dust: C("#b8683f"), lava: C("#4a241a"), toxic: C("#8c9a3e") };
const SAND = C("#ecdca0"), SHALLOW = C("#58c4b8"), DEEP = C("#0c2c52"), SNOW = C("#f4f7fb"), ROCK = C("#7a7067"), URBAN = C("#b9b2a4");
/** Ground colour of a tile before blending with its neighbours. */
export function groundColor(t: Tile, y: number, seed: number, coastal: boolean): THREE.Color {
  const c = new THREE.Color();
  if (t.elevation < 0) { const d = Math.min(1, -y / 0.9); c.copy(SAND).lerp(SHALLOW, Math.min(1, d * 2.2)); if (d > 0.35) c.lerp(DEEP, (d - 0.35) / 0.65); return c; }
  c.copy(LAND[t.terrain] ?? LAND.plains);
  if (t.terrain === "mountains") c.lerp(ROCK, 0.4);
  if ((t.terrain === "mountains" || t.terrain === "hills") && t.moisture >= 0 && (t.elevation > 0.9 || t.temperature < 0.2)) c.lerp(SNOW, t.terrain === "mountains" ? 0.75 : 0.35);
  if (t.terrain === "lava" && t.elevation < 0.2) c.lerp(C("#d9552a"), 0.5);
  if (coastal && t.elevation < 0.22 && t.terrain !== "ice") c.lerp(SAND, t.elevation < 0.08 ? 0.78 : 0.42);
  if (t.urban || t.district) c.lerp(URBAN, t.urban ? 0.55 : 0.25);
  const v = (hash2(t.id, 5, seed) - 0.5) * 0.12; c.offsetHSL(v * 0.08, 0, v);
  return c;
}
/** A flat ribbon that follows a list of points, for roads and rivers. */
export function ribbon(points: THREE.Vector3[], width: (t: number) => number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], n = points.length;
  for (let i = 0; i < n; i++) {
    const p = points[i], a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
    let dx = b.x - a.x, dz = b.z - a.z; const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len; const w = width(i / (n - 1)) / 2;
    pos.push(p.x - dz * w, p.y, p.z + dx * w, p.x + dz * w, p.y, p.z - dx * w); uv.push(0, i * 0.35, 1, i * 0.35);
    if (i < n - 1) { const o = i * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals(); return geo;
}
/** Smooth path through tile centres that hugs the ground. */
export function groundPath(field: Field, tilesOnPath: number[], lift: number, perTile = 8): THREE.Vector3[] {
  if (tilesOnPath.length < 2) return [];
  const curve = new THREE.CatmullRomCurve3(tilesOnPath.map(id => new THREE.Vector3(field.cx[id], 0, field.cz[id])), false, "catmullrom", 0.5);
  return curve.getPoints(tilesOnPath.length * perTile).map(p => { p.y = Math.max(0.012, field.heightAt(p.x, p.z)) + lift; return p; });
}
export interface Inst { p: [number, number, number]; s: [number, number, number]; ry?: number; rx?: number; c: THREE.ColorRepresentation; }
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
/** One draw call for many copies of a shape, each with its own place, size and colour. */
export function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, items: Inst[], shadows = true, cull = true): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length)); mesh.count = items.length;
  items.forEach((it, i) => { _e.set(it.rx ?? 0, it.ry ?? 0, 0, "YXZ"); _q.setFromEuler(_e); _m.compose(_p.set(...it.p), _q, _s.set(...it.s)); mesh.setMatrixAt(i, _m); mesh.setColorAt(i, _c.set(it.c)); });
  mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = shadows; mesh.receiveShadow = shadows;
  // Static batches get a bounding sphere around every instance so the camera can cull them. Moving batches opt out; a sphere baked from the first frame would hide them.
  if (cull && items.length) {
    const box = new THREE.Box3(); let pad = 0.5;
    for (const it of items) { pad = Math.max(pad, it.s[0], it.s[1], it.s[2]); box.expandByPoint(new THREE.Vector3(it.p[0], it.p[1], it.p[2])); }
    const sphere = box.getBoundingSphere(new THREE.Sphere()); sphere.radius += pad; geo.boundingSphere = sphere; mesh.frustumCulled = true;
  } else mesh.frustumCulled = false;
  return mesh;
}
export function disposeMesh(mesh: THREE.Object3D | null | undefined) {
  if (!mesh) return;
  const m = mesh as THREE.Mesh;
  m.geometry?.dispose?.();
  const mat = m.material as THREE.Material | THREE.Material[] | undefined;
  if (Array.isArray(mat)) mat.forEach(x => x.dispose()); else mat?.dispose?.();
  // InstancedMesh.dispose frees the instance buffer. Object3D.dispose does not free geometry or materials.
  mesh.dispose?.();
}
