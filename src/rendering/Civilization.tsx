import { densityLevel } from "../engine/economy/economy";
import * as THREE from "three";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { hexDistance, neighbors } from "../engine/hex";
import { hash2 } from "../engine/rng";
import { DISTRICTS } from "../data/districts";
import { RESOURCES } from "../data/terrain";
import { adjacencyBonus, districtAllowed } from "../engine/economy/economy";
import type { DistrictId, SurfaceView as GameState } from "../engine/types";
import { labelPos } from "./labels";
import { useGame } from "../state/store";
import type { Layer } from "../state/store";
import { CORNER, instanced, type Field, type Inst } from "./field";

/** Standard material whose walls get a procedural grid of windows, some lit, computed in world space so every tower differs. */
function windowMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.2 });
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWPos; varying vec3 vWNorm;").replace("#include <begin_vertex>", `#include <begin_vertex>
      vec4 wp4 = vec4(transformed, 1.0); vec3 wn = normal;
      #ifdef USE_INSTANCING
        wp4 = instanceMatrix * wp4; wn = mat3(instanceMatrix) * wn;
      #endif
      vWPos = (modelMatrix * wp4).xyz; vWNorm = normalize(mat3(modelMatrix) * wn);`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWPos; varying vec3 vWNorm;\nfloat whash(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1))) * 43758.5453); }").replace("#include <color_fragment>", `#include <color_fragment>
      float wside = step(abs(vWNorm.y), 0.5);
      vec2 wuv = vec2(dot(vWPos.xz, vec2(vWNorm.z, -vWNorm.x)) * 24.0, vWPos.y * 30.0);
      vec2 wf = fract(wuv);
      float win = wside * step(0.2, wf.x) * step(wf.x, 0.8) * step(0.28, wf.y) * step(wf.y, 0.78);
      float lit = step(0.7, whash(floor(wuv)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.15, 0.23), win * 0.85);`).replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(1.0, 0.82, 0.55) * win * lit * 0.5;`);
  };
  return mat;
}
const FUTURE_WALLS = ["#e9eef4", "#cfe3ee", "#a8d4ea", "#dbe2ea", "#8fc6e6", "#f2f5f8"];
const TOWER_COLORS = ["#aeb6c2", "#8f9aa8", "#c9c3b6", "#7f8c99", "#b9c0ca", "#d2cfc8", "#9aa7b4"];
const WALLS = ["#efe6d4", "#e2d5bd", "#d6ccba", "#f3ecdf", "#cdbfa8", "#e8dccb"], ROOFS = ["#b8553a", "#a84c35", "#c46a45", "#8f5a47", "#5f6f7a", "#b0603f", "#9c4a36"];
/** Each ascension path restyles the skyline. */
const PATH_COLORS: Record<string, string[]> = { synthetic: ["#39424f", "#4d5a6b", "#2c3340", "#5f7fa8"], cybernetic: ["#5f8f96", "#7fb0b0", "#48707a", "#9ac4c9"], biological: ["#7fa870", "#9cc08a", "#5f8f5a", "#c9d6b0"], collective: ["#b08fd0", "#8f7ab8", "#c9b0e0"], dimensional: ["#d0a0d8", "#a8c0f0", "#f0d0f0"], traditional: ["#d8c8a8", "#c9b28a", "#e6dcc8", "#b8a888"] };
type Parts = { box: Inst[]; cyl: Inst[]; cone4: Inst[]; cone12: Inst[]; sphere: Inst[]; taper: Inst[]; tower: Inst[] };
const emptyParts = (): Parts => ({ box: [], cyl: [], cone4: [], cone12: [], sphere: [], taper: [], tower: [] });

/** Cities, districts, construction sites, plus the smoke and turbines that move. */
/** Publishes where each city's name plate should sit. */
export function CityLabels({ field, game }: { field: Field; game: GameState }) {
  useEffect(() => { for (const s of game.settlements) labelPos.set(`c${game.id}:${s.id}`, new THREE.Vector3(field.cx[s.tile], field.top(s.tile) + 1.9, field.cz[s.tile])); return () => { for (const s of game.settlements) labelPos.delete(`c${game.id}:${s.id}`); }; }, [field, game.settlements.length, game.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
/** A rocket lifting off from the spaceport when a ship is launched. */
export function LaunchFx({ field, game }: { field: Field; game: GameState }) {
  const n = useGame(s => s.launchFx), group = useRef<THREE.Group>(null), start = useRef(-1), seen = useRef(n);
  useFrame(({ clock }) => {
    const g = group.current; if (!g) return;
    if (seen.current !== n) { seen.current = n; if (game.stats.launchWorld === game.id) { start.current = clock.elapsedTime; const t = game.stats.launchTile; g.position.set(field.cx[t], field.top(t) + 0.3, field.cz[t]); } }
    const dt = start.current < 0 ? -1 : clock.elapsedTime - start.current; g.visible = dt >= 0 && dt < 5;
    if (g.visible) { const up = dt < 0.6 ? 0 : Math.pow(dt - 0.6, 2.2) * 1.4; g.children[0].position.y = up; g.children[1].scale.setScalar(1 + dt * 0.9); (g.children[1] as THREE.Mesh).position.y = Math.min(up * 0.25, 1.2); }
  });
  return (
    <group ref={group} visible={false}>
      <group>
        <mesh position-y={0.3}><cylinderGeometry args={[0.07, 0.07, 0.5, 10]} /><meshStandardMaterial color="#f4f6f8" /></mesh>
        <mesh position-y={0.62}><coneGeometry args={[0.07, 0.16, 10]} /><meshStandardMaterial color="#d8452f" /></mesh>
        <mesh position-y={-0.12} rotation-x={Math.PI}><coneGeometry args={[0.09, 0.5, 10]} /><meshBasicMaterial color="#ffd27a" transparent opacity={0.9} /></mesh>
        <pointLight color="#ffb060" intensity={3} distance={6} />
      </group>
      <mesh><icosahedronGeometry args={[0.35, 1]} /><meshStandardMaterial color="#eef1f3" transparent opacity={0.55} depthWrite={false} roughness={1} /></mesh>
    </group>
  );
}

export function Settlements({ field, game }: { field: Field; game: GameState }) {
  const key = useMemo(() => game.id + (game.evolution ?? "") + densityLevel(game.research.known) + game.tiles.map(t => (t.urban ? "u" : "") + (t.district ?? "")).join("|") + game.settlements.map(s => Math.floor(s.population / 6) + ":" + s.queue.map(q => q.tile).join(",")).join("|"), [game]);
  const built = useMemo(() => {
    const dens = densityLevel(game.research.known), P = emptyParts(), smoke: [number, number, number][] = [], turbines: [number, number, number][] = [], R = (id: number, k: number) => hash2(id, k, field.seed + 5);
    for (const t of game.tiles) {
      const x0 = field.cx[t.id], z0 = field.cz[t.id], rot = R(t.id, 1) * Math.PI * 2, cs = Math.cos(rot), sn = Math.sin(rot);
      const at = (lx: number, lz: number): [number, number, number] => { const x = x0 + lx * cs - lz * sn, z = z0 + lx * sn + lz * cs; return [x, field.heightAt(x, z), z]; };
      const add = (kind: keyof Parts, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, c: THREE.ColorRepresentation, ry = 0, rx = 0) => { const [x, y, z] = at(lx, lz); P[kind].push({ p: [x, y + ly, z], s: [sx, sy, sz], ry: -rot + ry, rx, c }); };
      if (t.urban) {
        const s = game.settlements[t.owner!]; if (!s) continue; const d = hexDistance(t.id, s.tile, field.cols), scale = Math.min(3.4, (0.75 + Math.log2(1 + s.population / 30) * 0.42) * (1 + (dens - 1) * 0.3));
        // dense low-rise blocks with warm roofs, rising to towers in the middle of the capital tile
        for (let gx = -4; gx <= 4; gx++) for (let gz = -4; gz <= 4; gz++) {
          const lx = gx * 0.18 + (R(t.id, 90 + gx * 11 + gz) - 0.5) * 0.03, lz = gz * 0.18 + (R(t.id, 95 + gx * 11 + gz) - 0.5) * 0.03; if (Math.hypot(lx, lz) > 0.82 || gx === 0 || gz === 0 || R(t.id, 100 + gx * 11 + gz) < 0.1) continue;
          const r = R(t.id, 200 + gx * 11 + gz), core = Math.max(0, 1 - Math.hypot(lx, lz) / 0.55), w = 0.115 + R(t.id, 300 + gx * 11 + gz) * 0.04, ry = (R(t.id, 350 + gx * 11 + gz) - 0.5) * 0.25;
          const h = (d === 0 ? 0.07 + r * 0.12 + core * core * (0.25 + r * 0.6) : 0.05 + r * (d === 1 ? 0.16 : 0.1)) * scale, pal = (game.evolution && PATH_COLORS[game.evolution]) || (dens >= 3 ? FUTURE_WALLS : h > 0.3 ? TOWER_COLORS : WALLS);
          add("tower", lx, h / 2, lz, w, h, w, pal[Math.floor(R(t.id, 400 + gx * 11 + gz) * pal.length)], ry);
          if (h <= 0.3 && !game.evolution && dens < 3) add("cone4", lx, h + 0.03, lz, w * 1.12, 0.06, w * 1.12, ROOFS[Math.floor(R(t.id, 450 + gx * 11 + gz) * ROOFS.length)], ry + Math.PI / 4);
          else if (h > 0.6) add("box", lx, h + 0.03, lz, w * 0.4, 0.06, w * 0.4, "#59616b");
          if (h > 0.85) add("cyl", lx, h + 0.16, lz, 0.012, 0.22, 0.012, "#d7dbe0");
        }
      }
      const queued = game.settlements.some(s => s.queue.some(q => q.tile === t.id));
      if (queued) { for (const [lx, lz] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) add("box", lx, 0.13, lz, 0.03, 0.26, 0.03, "#e6b93a"); add("box", 0, 0.27, -0.4, 0.83, 0.03, 0.03, "#e6b93a"); add("box", 0, 0.27, 0.4, 0.83, 0.03, 0.03, "#e6b93a"); add("box", 0.1, 0.3, 0, 0.035, 0.6, 0.035, "#d0492f"); add("box", 0.25, 0.58, 0, 0.5, 0.03, 0.03, "#d0492f"); add("box", 0, 0.03, 0, 0.6, 0.06, 0.5, "#8b8478"); }
      // Later eras restyle the districts: clean white-and-glass from the fusion age on, and far-future forms once the densest housing arrives.
      const far = dens >= 5, HULL = "#e9eef4", GLOW = far ? "#8ff3ff" : "#63d4e6", DARK = "#2f3a4a", v = R(t.id, 77);
      if (dens >= 3 && t.district && ["commercial", "industrial", "agricultural", "scientific", "energy", "cultural", "aerospace"].includes(t.district)) {
        if (t.district === "commercial") {
          if (far) { const h = 2.1 + v * 0.9; add("taper", 0, h / 2, 0, 0.5, h, 0.5, "#bfe3f2"); add("cyl", 0, h * 0.55, 0, 0.95, 0.05, 0.95, GLOW); add("cyl", 0, h * 0.8, 0, 0.62, 0.04, 0.62, HULL); add("cyl", 0, h + 0.2, 0, 0.014, 0.4, 0.014, HULL); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + v * 6, hh = 0.5 + R(t.id, 30 + i) * 0.7; add("tower", Math.cos(a) * 0.62, hh / 2, Math.sin(a) * 0.62, 0.2, hh, 0.2, "#9fd0e6"); } }
          else { for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + v * 6, r = i === 0 ? 0 : 0.5, h = i === 0 ? 1.5 + v * 0.5 : 0.6 + R(t.id, 30 + i) * 0.7; add("tower", Math.cos(a) * r, h / 2, Math.sin(a) * r, 0.22, h, 0.22, ["#8fc6e6", "#a8d4ea", "#79b0d8"][i % 3]); add("box", Math.cos(a) * r, h + 0.02, Math.sin(a) * r, 0.12, 0.04, 0.12, HULL); } add("cyl", 0, 0.5, 0, 1.1, 0.03, 1.1, GLOW); add("cyl", 0, 0.012, 0, 1.2, 0.024, 1.2, "#c8ced6"); }
        } else if (t.district === "industrial") {
          if (far) { add("cyl", 0, 0.04, 0, 1.3, 0.08, 1.3, DARK); add("cyl", 0, 0.09, 0, 0.9, 0.03, 0.9, GLOW); add("sphere", 0, 0.42, 0, 0.5, 0.5, 0.5, "#ffb766"); for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.78; add("taper", Math.cos(a) * 0.55, 0.35, Math.sin(a) * 0.55, 0.12, 0.7, 0.12, HULL); add("sphere", Math.cos(a) * 0.55, 0.72, Math.sin(a) * 0.55, 0.09, 0.09, 0.09, GLOW); } }
          else { add("box", -0.22, 0.11, -0.28, 0.75, 0.22, 0.32, HULL); add("box", -0.22, 0.11, 0.22, 0.75, 0.22, 0.32, "#dbe2ea"); add("box", -0.22, 0.225, -0.28, 0.75, 0.02, 0.1, GLOW); add("box", -0.22, 0.225, 0.22, 0.75, 0.02, 0.1, GLOW); add("sphere", 0.48, 0.02, -0.2, 0.42, 0.34, 0.42, "#cfd8e2"); add("cyl", 0.48, 0.2, 0.4, 0.26, 0.4, 0.26, "#b9c4d0"); add("cyl", 0.48, 0.41, 0.4, 0.2, 0.03, 0.2, GLOW); }
        } else if (t.district === "agricultural") {
          if (far) { for (const [lx, lz, s] of [[-0.3, -0.2, 0.75], [0.4, 0.25, 0.55], [-0.15, 0.5, 0.4]] as const) { add("sphere", lx, 0.02, lz, s, s * 0.75, s, "#bfeccb"); add("cyl", lx, 0.03, lz, s * 1.06, 0.05, s * 1.06, HULL); add("sphere", lx, 0.02, lz, s * 0.6, s * 0.3, s * 0.6, "#3f9a45"); } add("cyl", 0.5, 0.3, -0.5, 0.03, 0.6, 0.03, HULL); add("sphere", 0.5, 0.62, -0.5, 0.1, 0.1, 0.1, GLOW); }
          else { for (let i = 0; i < 4; i++) { const lx = (i % 2 ? 0.3 : -0.3), lz = (i < 2 ? -0.3 : 0.3), h = 0.6 + R(t.id, 40 + i) * 0.4; add("box", lx, h / 2, lz, 0.34, h, 0.34, "#d8efe0"); for (let k = 1; k <= 4; k++) add("box", lx, (h * k) / 5, lz, 0.36, 0.035, 0.36, "#4fa552"); add("box", lx, h + 0.015, lz, 0.36, 0.03, 0.36, HULL); } for (let i = -1; i <= 1; i++) add("box", i * 0.22, 0.012, -0.72, 0.2, 0.02, 0.2, ["#8fb14f", "#7da347", "#c9b458"][i + 1]); }
        } else if (t.district === "scientific") {
          if (far) { add("cyl", 0, 0.04, 0, 1.1, 0.08, 1.1, DARK); add("cyl", 0, 0.09, 0, 0.75, 0.03, 0.75, GLOW); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + v * 6; add("taper", Math.cos(a) * 0.45, 0.4, Math.sin(a) * 0.45, 0.1, 0.8, 0.1, HULL); } add("sphere", 0, 1.0, 0, 0.5, 0.5, 0.5, "#dff6ff"); add("cyl", 0, 1.0, 0, 0.78, 0.025, 0.78, GLOW); }
          else { add("sphere", -0.2, 0.02, -0.1, 0.7, 0.55, 0.7, HULL); add("cyl", -0.2, 0.06, -0.1, 0.76, 0.05, 0.76, GLOW); add("tower", 0.45, 0.4, 0.35, 0.2, 0.8, 0.2, "#a8d4ea"); add("cyl", 0.5, 0.2, -0.4, 0.03, 0.4, 0.03, "#8b96a6"); add("cone12", 0.5, 0.46, -0.4, 0.4, 0.14, 0.4, HULL, 0, Math.PI + 0.5); add("cyl", -0.55, 0.5, 0.5, 0.016, 1.0, 0.016, HULL); add("sphere", -0.55, 1.02, 0.5, 0.06, 0.06, 0.06, GLOW); }
        } else if (t.district === "energy") {
          if (far) { add("cyl", 0, 0.04, 0, 1.2, 0.08, 1.2, DARK); add("taper", 0, 0.75, 0, 0.28, 1.5, 0.28, HULL); add("sphere", 0, 1.62, 0, 0.36, 0.36, 0.36, "#fff2a8"); add("cyl", 0, 1.62, 0, 0.6, 0.02, 0.6, GLOW); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; add("box", Math.cos(a) * 0.48, 0.14, Math.sin(a) * 0.48, 0.3, 0.012, 0.2, "#2c5fa8", -a, -0.5); } }
          else { add("cyl", 0, 0.14, 0, 1.15, 0.28, 1.15, HULL); add("cyl", 0, 0.29, 0, 0.7, 0.03, 0.7, DARK); add("sphere", 0, 0.3, 0, 0.5, 0.4, 0.5, "#ffd27a"); add("cyl", 0, 0.16, 0, 1.2, 0.04, 1.2, GLOW); for (const [lx, lz] of [[0.62, 0.55], [-0.62, -0.55]]) { add("box", lx, 0.1, lz, 0.22, 0.2, 0.22, "#cfd8e2"); add("cyl", lx, 0.32, lz, 0.02, 0.26, 0.02, HULL); } }
        } else if (t.district === "cultural") {
          add("cyl", -0.15, 0.05, -0.1, 0.95, 0.1, 0.8, HULL); add("sphere", -0.15, 0.08, -0.1, 0.7, far ? 0.6 : 0.4, 0.58, far ? "#d9c8ff" : "#cfe6f2"); add("cyl", -0.15, 0.11, -0.1, 0.98, 0.02, 0.84, GLOW);
          add("taper", 0.55, far ? 0.6 : 0.4, 0.45, 0.1, far ? 1.2 : 0.8, 0.1, far ? "#f1dcff" : HULL); add("sphere", 0.55, (far ? 1.2 : 0.8) + 0.06, 0.45, 0.1, 0.1, 0.1, far ? "#ffb0f0" : GLOW); add("sphere", -0.6, 0.1, 0.52, 0.18, 0.18, 0.18, "#4f9f4a");
        } else {
          add("cyl", 0, 0.03, 0, 1.25, 0.06, 1.25, far ? DARK : "#59606a"); add("cyl", 0, 0.065, 0, 0.9, 0.02, 0.9, GLOW);
          if (far) { add("taper", 0, 0.3, 0, 0.6, 0.6, 0.6, HULL); add("cyl", 0, 3.4, 0, 0.035, 6.2, 0.035, "#dfe8f0"); add("box", 0, 1.5 + v, 0, 0.12, 0.16, 0.12, GLOW); add("cyl", 0, 0.62, 0, 0.7, 0.03, 0.7, GLOW); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5; add("cyl", Math.cos(a) * 0.5, 0.09, Math.sin(a) * 0.5, 0.22, 0.03, 0.22, "#8c9199"); add("taper", Math.cos(a) * 0.5, 0.2, Math.sin(a) * 0.5, 0.1, 0.22, 0.07, HULL); } }
          else { add("box", 0, 0.34, 0, 0.09, 0.03, 1.15, "#aab4c0", 0, -0.5); add("box", 0, 0.16, 0.28, 0.05, 0.32, 0.05, "#8c96a2"); add("taper", -0.35, 0.36, -0.1, 0.16, 0.6, 0.16, HULL); add("cone12", -0.35, 0.74, -0.1, 0.12, 0.18, 0.12, GLOW); add("box", -0.35, 0.14, -0.1, 0.42, 0.02, 0.14, HULL); add("tower", 0.45, 0.3, -0.35, 0.16, 0.6, 0.16, "#a8d4ea"); add("cyl", 0.45, 0.63, -0.35, 0.26, 0.05, 0.26, HULL); add("sphere", 0.5, 0.09, 0.45, 0.2, 0.2, 0.2, HULL); }
        }
      } else
      switch (t.district as DistrictId | null) {
        case "residential": {
          const WALL = ["#efe6d6", "#e2d7c4", "#f3eee6"], GLASS = (game.evolution && PATH_COLORS[game.evolution]) || TOWER_COLORS;
          if (dens === 1) { for (let i = 0; i < 12; i++) { const lx = ((i % 4) - 1.5) * 0.3, lz = (Math.floor(i / 4) - 1) * 0.36 + (R(t.id, 20 + i) - 0.5) * 0.06; add("box", lx, 0.05, lz, 0.16, 0.1, 0.13, WALL[i % 3]); add("cone4", lx, 0.135, lz, 0.2, 0.08, 0.17, ["#a4553e", "#8a5a48", "#6f7c86"][i % 3], Math.PI / 4); } add("tower", 0.55, 0.16, 0.0, 0.14, 0.32, 0.14, "#d8d2c6"); }
          else if (dens === 2) { for (let i = 0; i < 8; i++) { const lx = ((i % 4) - 1.5) * 0.32, lz = (Math.floor(i / 4) - 0.5) * 0.62, h = 0.24 + R(t.id, 20 + i) * 0.14; add("tower", lx, h / 2, lz, 0.2, h, 0.34, WALL[i % 3]); add("box", lx, h + 0.012, lz, 0.21, 0.024, 0.35, "#8f8a80"); } }
          else if (dens === 3) { for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + R(t.id, 30) * 6, rad = i === 0 ? 0 : 0.52, lx = Math.cos(a) * rad, lz = Math.sin(a) * rad, h = (i === 0 ? 0.95 : 0.5) + R(t.id, 20 + i) * 0.35; add("tower", lx, h / 2, lz, 0.2, h, 0.2, GLASS[i % GLASS.length]); add("box", lx, h + 0.02, lz, 0.1, 0.04, 0.1, "#59616b"); } }
          else if (dens === 4) { for (let i = 0; i < 4; i++) { const lx = (i % 2 ? 0.38 : -0.38), lz = (i < 2 ? -0.38 : 0.38), h = 1.1 + R(t.id, 20 + i) * 0.7; add("tower", lx, h * 0.3, lz, 0.4, h * 0.6, 0.4, GLASS[i % GLASS.length]); add("tower", lx, h * 0.8, lz, 0.27, h * 0.4, 0.27, GLASS[(i + 1) % GLASS.length]); add("cyl", lx, h + 0.15, lz, 0.014, 0.3, 0.014, "#d7dbe0"); } add("box", 0, 0.5, 0, 0.8, 0.05, 0.08, "#9aa3ad"); add("box", 0, 0.5, 0, 0.08, 0.05, 0.8, "#9aa3ad"); }
          else { const k = Math.floor(v * 3), hs = 0.8 + R(t.id, 78) * 0.6, g0 = GLASS[Math.floor(R(t.id, 79) * GLASS.length)], g1 = GLASS[Math.floor(R(t.id, 80) * GLASS.length)];
            if (k === 0) { add("tower", 0, 0.3 * hs, 0, 1.15, 0.6 * hs, 1.15, g0); add("tower", 0, 0.85 * hs, 0, 0.82, 0.5 * hs, 0.82, g1); add("tower", 0, 1.35 * hs, 0, 0.5, 0.5 * hs, 0.5, g0); add("sphere", 0, 1.62 * hs, 0, 0.42, 0.3, 0.42, "#4f9f4a"); for (const [lx, lz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) add("sphere", lx, 0.62 * hs, lz, 0.2, 0.12, 0.2, "#4f9f4a"); }
            else if (k === 1) { const h = 1.9 * hs; add("cyl", 0, h / 2, 0, 0.62, h, 0.62, "#dfe9f2"); for (let i = 1; i <= 3; i++) { add("cyl", 0, (h * i) / 4, 0, 0.95 - i * 0.1, 0.05, 0.95 - i * 0.1, HULL); add("cyl", 0, (h * i) / 4 + 0.04, 0, 0.9 - i * 0.1, 0.03, 0.9 - i * 0.1, "#4f9f4a"); } add("sphere", 0, h, 0, 0.62, 0.4, 0.62, GLOW); add("cyl", 0, h + 0.4, 0, 0.014, 0.5, 0.014, HULL); }
            else { const h = 1.6 * hs; add("tower", -0.3, h / 2, 0, 0.28, h, 0.95, g0); add("tower", 0.3, h * 0.42, 0, 0.28, h * 0.84, 0.95, g1); add("box", 0, h * 0.5, 0.2, 0.36, 0.06, 0.2, HULL); add("box", 0, h * 0.72, -0.25, 0.36, 0.06, 0.2, HULL); add("box", -0.3, h + 0.03, 0, 0.3, 0.06, 0.97, "#4f9f4a"); add("box", 0.3, h * 0.84 + 0.03, 0, 0.3, 0.06, 0.97, "#4f9f4a"); add("cyl", 0, 0.03, 0, 1.3, 0.06, 1.3, HULL); } }
          if (dens < 5) { add("sphere", -0.66, 0.09, 0.1, 0.16, 0.16, 0.16, "#4f8f3f"); add("sphere", 0.66, 0.08, -0.3, 0.13, 0.13, 0.13, "#4f8f3f"); } break; }
        case "commercial":
          for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2, r = i === 0 ? 0 : 0.42, h = i === 0 ? 0.75 : 0.3 + R(t.id, 30 + i) * 0.3; add("tower", Math.cos(a) * r, h / 2, Math.sin(a) * r, 0.2, h, 0.2, ["#9fc0e6", "#b8c7d8", "#8fb0d6"][i % 3]); }
          add("cyl", 0, 0.012, 0, 1.05, 0.024, 1.05, "#b9b6ae"); break;
        case "industrial":
          add("box", -0.25, 0.08, -0.25, 0.6, 0.16, 0.28, "#9a8f84"); add("box", -0.25, 0.08, 0.2, 0.6, 0.16, 0.28, "#857b72"); add("box", 0.38, 0.06, 0.38, 0.32, 0.12, 0.3, "#a59d93");
          add("box", -0.25, 0.175, -0.25, 0.6, 0.03, 0.14, "#6b635c"); add("box", -0.25, 0.175, 0.2, 0.6, 0.03, 0.14, "#6b635c");
          for (const [lx, lz] of [[0.35, -0.3], [0.52, -0.12]]) { add("taper", lx, 0.28, lz, 0.09, 0.56, 0.09, "#b7b1a8"); add("cyl", lx, 0.5, lz, 0.07, 0.05, 0.07, "#c4452f"); const [x, y, z] = at(lx, lz); smoke.push([x, y + 0.58, z]); }
          add("cyl", 0.1, 0.07, -0.55, 0.2, 0.14, 0.2, "#c9c5bd"); add("cyl", -0.2, 0.07, -0.6, 0.2, 0.14, 0.2, "#c9c5bd"); break;
        case "agricultural":
          for (let i = -3; i <= 3; i++) add("box", i * 0.2, 0.012, -0.12, 0.18, 0.02, 0.95, ["#c9b458", "#8fb14f", "#7da347", "#d6c36b"][(i + 3) % 4]);
          add("box", 0.45, 0.07, 0.55, 0.26, 0.14, 0.18, "#a5412f"); add("cone4", 0.45, 0.18, 0.55, 0.32, 0.09, 0.24, "#6d4a3a", Math.PI / 4); add("cyl", 0.2, 0.13, 0.6, 0.1, 0.26, 0.1, "#d9d6cf"); add("sphere", 0.2, 0.26, 0.6, 0.1, 0.08, 0.1, "#bfbcb5"); break;
        case "scientific":
          add("sphere", -0.2, 0.02, -0.1, 0.55, 0.45, 0.55, "#e9eef5"); add("box", 0.35, 0.09, 0.25, 0.4, 0.18, 0.26, "#cfd8e6"); add("box", 0.3, 0.07, -0.42, 0.3, 0.14, 0.22, "#b8c6dc"); add("tower", -0.45, 0.18, 0.45, 0.16, 0.36, 0.16, "#a9bbd6");
          add("cyl", 0.55, 0.12, -0.1, 0.03, 0.24, 0.03, "#8b96a6"); add("cone12", 0.55, 0.28, -0.1, 0.26, 0.1, 0.26, "#eef2f7", 0, Math.PI + 0.5); break;
        case "energy":
          for (let i = 0; i < 9; i++) add("box", ((i % 3) - 1) * 0.3 - 0.25, 0.05, (Math.floor(i / 3) - 1) * 0.26 + 0.25, 0.26, 0.012, 0.16, "#1f3f72", 0, -0.45);
          add("taper", 0.48, 0.22, -0.4, 0.34, 0.44, 0.34, "#d9d6d0"); add("taper", 0.12, 0.19, -0.55, 0.28, 0.38, 0.28, "#cfccc6"); { const [x, y, z] = at(0.48, -0.4); smoke.push([x, y + 0.46, z]); }
          for (const [lx, lz] of [[-0.6, -0.45], [0.62, 0.3]]) { add("cyl", lx, 0.3, lz, 0.022, 0.6, 0.022, "#f1f3f5"); const [x, y, z] = at(lx, lz); turbines.push([x, y + 0.6, z]); } break;
        case "cultural":
          add("cyl", -0.2, 0.06, -0.15, 0.72, 0.12, 0.6, "#d9d2c4"); add("cyl", -0.2, 0.125, -0.15, 0.5, 0.02, 0.4, "#5f9a4a"); add("box", 0.42, 0.09, 0.38, 0.36, 0.18, 0.26, "#efe7d8"); add("cone4", 0.42, 0.23, 0.38, 0.42, 0.1, 0.32, "#b8684c", Math.PI / 4);
          for (let i = 0; i < 4; i++) add("cyl", 0.3 + i * 0.08, 0.09, 0.53, 0.025, 0.18, 0.025, "#f6f1e6"); add("sphere", -0.55, 0.1, 0.5, 0.18, 0.18, 0.18, "#4f8f3f"); break;
        case "aerospace":
          add("cyl", 0, 0.02, 0, 0.7, 0.04, 0.7, "#5b6068"); add("cyl", 0, 0.045, 0, 0.3, 0.02, 0.3, "#8c9199");
          add("cyl", 0, 0.34, 0, 0.09, 0.56, 0.09, "#f4f6f8"); add("cone12", 0, 0.7, 0, 0.09, 0.16, 0.09, "#d8452f"); add("cyl", 0, 0.1, 0, 0.11, 0.08, 0.11, "#3a3f47");
          for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; add("box", Math.cos(a) * 0.07, 0.12, Math.sin(a) * 0.07, 0.02, 0.12, 0.08, "#d8452f", -a); }
          add("box", 0.17, 0.33, 0, 0.05, 0.66, 0.05, "#c9582f"); add("box", 0.1, 0.5, 0, 0.14, 0.025, 0.03, "#c9582f"); add("box", -0.5, 0.09, 0.45, 0.4, 0.18, 0.3, "#c7ccd3"); add("sphere", 0.5, 0.09, 0.48, 0.18, 0.18, 0.18, "#f0f2f4"); add("sphere", 0.62, 0.08, 0.26, 0.15, 0.15, 0.15, "#f0f2f4"); break;
        case "terraformer":
          add("taper", 0, 0.4, 0, 0.4, 0.8, 0.4, "#cfe8e0"); add("cyl", 0, 0.5, 0, 0.5, 0.04, 0.5, "#6fd0b0"); add("cyl", 0, 0.7, 0, 0.36, 0.04, 0.36, "#6fd0b0"); add("box", 0.5, 0.08, 0.4, 0.3, 0.16, 0.24, "#b9c7c2"); add("box", -0.5, 0.06, -0.4, 0.28, 0.12, 0.22, "#b9c7c2"); { const [x, y, z] = at(0, 0); smoke.push([x, y + 0.85, z]); } break;
        case "military":
          add("box", 0, 0.06, 0, 0.7, 0.12, 0.5, "#6b7166"); add("cyl", -0.35, 0.16, 0.3, 0.2, 0.1, 0.2, "#565c52"); add("cyl", 0.35, 0.16, -0.3, 0.2, 0.1, 0.2, "#565c52"); add("box", -0.35, 0.24, 0.42, 0.04, 0.04, 0.3, "#3d423a"); add("box", 0.35, 0.24, -0.18, 0.04, 0.04, 0.3, "#3d423a");
          add("cyl", 0.45, 0.2, 0.4, 0.03, 0.4, 0.03, "#8b96a6"); add("cone12", 0.45, 0.42, 0.4, 0.3, 0.1, 0.3, "#c9d0d8", 0, Math.PI + 0.6); add("box", -0.5, 0.05, -0.45, 0.3, 0.1, 0.2, "#7d8478"); break;
        case "robotics":
          add("box", -0.2, 0.09, 0, 0.7, 0.18, 0.4, "#7f8fa3"); add("box", -0.2, 0.19, 0, 0.7, 0.02, 0.44, "#3f6fb0"); add("box", 0.45, 0.07, 0.4, 0.3, 0.14, 0.3, "#93a3b8"); add("cyl", 0.4, 0.2, -0.4, 0.04, 0.4, 0.04, "#e6b93a"); add("box", 0.28, 0.4, -0.4, 0.3, 0.035, 0.035, "#e6b93a"); add("cyl", -0.55, 0.06, 0.5, 0.18, 0.12, 0.18, "#c9c5bd"); break;
        case "quantum":
          add("cyl", 0, 0.03, 0, 1.1, 0.06, 1.1, "#3a4558"); add("cyl", 0, 0.07, 0, 0.8, 0.03, 0.8, "#6fe0ff"); add("box", 0, 0.2, 0, 0.26, 0.3, 0.26, "#e6f6ff"); add("sphere", 0, 0.45, 0, 0.2, 0.2, 0.2, "#9fefff"); add("box", 0.55, 0.08, 0.5, 0.26, 0.16, 0.22, "#cfd8e6"); add("box", -0.55, 0.08, -0.5, 0.26, 0.16, 0.22, "#cfd8e6"); break;
        case "government":
          add("box", 0, 0.07, 0, 0.8, 0.14, 0.5, "#efe9db"); add("box", 0, 0.17, 0, 0.5, 0.08, 0.36, "#e6dfcf"); add("cyl", 0, 0.27, 0, 0.26, 0.14, 0.26, "#f3eee2"); add("sphere", 0, 0.35, 0, 0.26, 0.24, 0.26, "#e2b24a"); add("cyl", 0, 0.52, 0, 0.012, 0.16, 0.012, "#f6f1e6");
          for (let i = -3; i <= 3; i++) add("cyl", i * 0.1, 0.1, 0.27, 0.025, 0.2, 0.025, "#fbf8f0"); add("cyl", 0, 0.012, 0.55, 0.5, 0.024, 0.3, "#cfc9bb"); break;
      }
    }
    const std = (o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ roughness: 0.8, ...o });
    const meshes = [instanced(new THREE.BoxGeometry(1, 1, 1), std(), P.box), instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 14), std(), P.cyl), instanced(new THREE.ConeGeometry(0.7, 1, 4), std(), P.cone4), instanced(new THREE.ConeGeometry(0.5, 1, 14), std(), P.cone12),
      instanced(new THREE.SphereGeometry(0.5, 16, 10), std({ roughness: 0.6 }), P.sphere), instanced(new THREE.CylinderGeometry(0.32, 0.5, 1, 14), std(), P.taper), instanced(new THREE.BoxGeometry(1, 1, 1), windowMaterial(), P.tower)];
    const puffs: Inst[] = []; smoke.forEach(() => { for (let i = 0; i < 6; i++) puffs.push({ p: [0, -5, 0], s: [0.1, 0.1, 0.1], c: "#e9edf0" }); });
    const smokeMesh = instanced(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshStandardMaterial({ color: "#eef1f3", transparent: true, opacity: 0.55, depthWrite: false, roughness: 1 }), puffs, false);
    const blades: Inst[] = []; turbines.forEach(() => { for (let i = 0; i < 3; i++) blades.push({ p: [0, -5, 0], s: [0.02, 0.22, 0.012], c: "#ffffff" }); });
    const bladeMesh = instanced(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), std(), blades, false);
    return { meshes, smoke, smokeMesh, turbines, bladeMesh };
  }, [field, key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { for (const m of [...built.meshes, built.smokeMesh, built.bladeMesh]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }, [built]);
  const clock = useRef(0), m = useMemo(() => new THREE.Matrix4(), []), q = useMemo(() => new THREE.Quaternion(), []), v = useMemo(() => new THREE.Vector3(), []), s = useMemo(() => new THREE.Vector3(), []), e = useMemo(() => new THREE.Euler(), []);
  useFrame((_, dt) => {
    clock.current += dt; const t = clock.current;
    built.smoke.forEach((p, i) => { for (let k = 0; k < 6; k++) { const f = (t * 0.22 + k / 6 + i * 0.37) % 1, sc = 0.06 + f * 0.22; m.compose(v.set(p[0] + f * 0.35, p[1] + f * 0.75, p[2] + Math.sin(f * 5 + i) * 0.04), q.identity(), s.set(sc, sc, sc)); built.smokeMesh.setMatrixAt(i * 6 + k, m); } });
    built.smokeMesh.instanceMatrix.needsUpdate = true;
    built.turbines.forEach((p, i) => { for (let k = 0; k < 3; k++) { q.setFromEuler(e.set(0, 0, t * 1.6 + (k * Math.PI * 2) / 3 + i)); m.compose(v.set(p[0], p[1], p[2] + 0.03), q, s.set(0.02, 0.22, 0.012)); built.bladeMesh.setMatrixAt(i * 3 + k, m); } });
    built.bladeMesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      {built.meshes.map((mesh, i) => <primitive key={i} object={mesh} />)}
      <primitive object={built.smokeMesh} /><primitive object={built.bladeMesh} />
    </group>
  );
}

/** Flat hex laid on the ground of one tile, as triangle-fan vertices. */
function hexFan(field: Field, id: number, lift: number, inset = 1): number[] {
  const out: number[] = [], cx = field.cx[id], cz = field.cz[id], cy = Math.max(0.01, field.cy[id]) + lift;
  for (let k = 0; k < 6; k++) { const a = field.cornerIndex[id * 6 + ((k + 1) % 6)], b = field.cornerIndex[id * 6 + k];
    out.push(cx, cy, cz, cx + (field.cornerX[a] - cx) * inset, Math.max(0.01, field.cornerY[a]) + lift, cz + (field.cornerZ[a] - cz) * inset, cx + (field.cornerX[b] - cx) * inset, Math.max(0.01, field.cornerY[b]) + lift, cz + (field.cornerZ[b] - cz) * inset); }
  return out;
}

/** Territory borders, map layers, resource markers, selection, hover and valid build sites. */
export function Overlays({ field, game, layer, selected, hover, placing, placingFor }: { field: Field; game: GameState; layer: Layer; selected: number | null; hover: number | null; placing: DistrictId | null; placingFor: number | null }) {
  const ownerKey = useMemo(() => game.tiles.reduce((a, t) => a + (t.owner === null ? 0 : (t.owner + 1) * ((t.id % 13) + 1)), 0), [game]);
  const borders = useMemo(() => {
    const pos: number[] = [];
    for (const t of game.tiles) {
      if (t.owner === null || t.owner < 0) continue; const cx = field.cx[t.id], cz = field.cz[t.id];
      for (let k = 0; k < 6; k++) {
        const ax = cx + CORNER[k][0], az = cz + CORNER[k][1], bx = cx + CORNER[(k + 1) % 6][0], bz = cz + CORNER[(k + 1) % 6][1], mx = (ax + bx) / 2, mz = (az + bz) / 2;
        const other = neighbors(t.id, field.cols, field.rows).find(v => Math.hypot(field.cx[v] - (2 * mx - cx), field.cz[v] - (2 * mz - cz)) < 0.2);
        if (other !== undefined && game.tiles[other].owner === t.owner) continue;
        const ya = Math.max(0.01, field.cornerY[field.cornerIndex[t.id * 6 + k]]) + 0.05, yb = Math.max(0.01, field.cornerY[field.cornerIndex[t.id * 6 + ((k + 1) % 6)]]) + 0.07, w = 0.13;
        const iax = ax + (cx - ax) * w, iaz = az + (cz - az) * w, ibx = bx + (cx - bx) * w, ibz = bz + (cz - bz) * w;
        pos.push(ax, ya, az, bx, yb, bz, ibx, yb, ibz, ax, ya, az, ibx, yb, ibz, iax, ya, iaz);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); return g;
  }, [field, ownerKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const tint = useMemo(() => {
    if (layer === "none") return null; const pos: number[] = [], col: number[] = [], c = new THREE.Color(), owners = ["#e2b24a", "#5fb0e8", "#e07a9a"];
    for (const t of game.tiles) {
      let a = 0;
      if (layer === "ownership") { if (t.owner === null) continue; c.set(owners[t.owner % 3]); a = 0.5; }
      else if (layer === "resources") { if (!t.resource || t.resourceHidden) continue; c.set(RESOURCES[t.resource].color); a = 0.75; }
      else { if (t.elevation < 0) continue; c.setHSL(t.habitability * 0.33, 0.75, 0.5); a = 0.5; }
      const fan = hexFan(field, t.id, 0.04, 0.94); pos.push(...fan); for (let i = 0; i < fan.length / 3; i++) col.push(c.r, c.g, c.b, a);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4)); return g;
  }, [field, layer, ownerKey, game.research.known.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const resKey = game.tiles.reduce((a, t) => a + (t.resource && !t.resourceHidden ? 1 : 0), 0);
  const markers = useMemo(() => {
    const items: Inst[] = []; for (const t of game.tiles) if (t.resource && !t.resourceHidden && !t.district && !t.urban) items.push({ p: [field.cx[t.id] + 0.45, Math.max(0, field.cy[t.id]) + 0.3, field.cz[t.id] - 0.3], s: [0.16, 0.24, 0.16], c: RESOURCES[t.resource].color });
    return instanced(new THREE.OctahedronGeometry(0.5), new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.4, emissive: "#ffffff", emissiveIntensity: 0.08 }), items);
  }, [field, resKey, game.tiles.filter(t => t.district || t.urban).length]); // eslint-disable-line react-hooks/exhaustive-deps
  const sites = useMemo(() => {
    if (!placing || placingFor === null || placingFor < 0) return null; const pos: number[] = [], col: number[] = [];
    for (const t of game.tiles) { if (t.owner !== placingFor || !districtAllowed(game, t.id, placing, game.research.known) || game.settlements.some(s => s.queue.some(q => q.tile === t.id))) continue;
      const b = adjacencyBonus(game, t.id, placing).yields; let score = 0; for (const k in b) score += (b as Record<string, number>)[k];
      const fan = hexFan(field, t.id, 0.06, 0.9); pos.push(...fan); for (let i = 0; i < fan.length / 3; i++) col.push(0.35, 0.9, 0.55, Math.min(0.85, 0.3 + score * 0.12)); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4)); return g;
  }, [field, game, placing, placingFor]);
  const ringGeo = useMemo(() => new THREE.RingGeometry(0.8, 0.97, 6, 1).rotateX(-Math.PI / 2).rotateY(Math.PI / 6), []);
  const selMat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => { if (selMat.current) selMat.current.opacity = 0.65 + Math.sin(clock.elapsedTime * 4) * 0.25; });
  const ringAt = (id: number): [number, number, number] => [field.cx[id], Math.max(0.02, field.top(id)) + 0.07, field.cz[id]];
  return (
    <group>
      <mesh geometry={borders} renderOrder={3}><meshBasicMaterial color="#d6ebff" transparent opacity={0.92} depthWrite={false} side={THREE.DoubleSide} /></mesh>
      {tint && <mesh geometry={tint} renderOrder={3}><meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} /></mesh>}
      {sites && <mesh geometry={sites} renderOrder={4}><meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} /></mesh>}
      <primitive object={markers} />
      {hover !== null && hover !== selected && <mesh geometry={ringGeo} position={ringAt(hover)} renderOrder={6}><meshBasicMaterial color="#ffffff" transparent opacity={0.45} depthTest={false} /></mesh>}
      {selected !== null && <mesh geometry={ringGeo} position={ringAt(selected)} scale={1.04} renderOrder={7}><meshBasicMaterial ref={selMat} color="#ffd978" transparent opacity={0.9} depthTest={false} /></mesh>}
    </group>
  );
}
