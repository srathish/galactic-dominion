import * as THREE from "three";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { neighbors, worldToTile } from "../engine/hex";
import { hash2 } from "../engine/rng";
import { TERRAIN } from "../data/terrain";
import type { SurfaceView as GameState } from "../engine/types";
import { disposeMesh, groundColor, groundPath, instanced, ribbon, type Field, type Inst } from "./field";
import { coniferGeometry, groundDetail, lumpy, propDetail } from "./detail";

/** Number that changes whenever a tile is built on, so ground colour and trees refresh. */
export const developedKey = (g: GameState) => { let k = 0; for (const t of g.tiles) if (t.urban || t.district) k += 1 + (t.id % 7); return k; };

export function Terrain({ field, game, devKey, onPick, onFocus, onHover }: { field: Field; game: GameState; devKey: number; onPick(tile: number): void; onFocus(tile: number): void; onHover(tile: number | null): void }) {
  const n = field.cols * field.rows;
  // Each hex is split into 24 triangles (centre, an inner ring, shared corners and shared edge midpoints) so the ground has relief and colour variation.
  const built = useMemo(() => {
    const pos: number[] = [], idx: number[] = [], owners: number[][] = [], mids = new Map<string, number>();
    const amp = (id: number) => { const t = game.tiles[id]; return t.elevation < 0 ? 0 : t.terrain === "mountains" ? 0.24 : t.terrain === "hills" ? 0.13 : t.terrain === "forest" || t.terrain === "jungle" || t.terrain === "lava" ? 0.06 : 0.035; };
    const jig = (x: number, z: number) => (hash2(Math.round(x * 40), Math.round(z * 40), field.seed) - 0.5) * 2;
    const add = (x: number, y: number, z: number, own: number[]) => { pos.push(x, y, z); owners.push(own); return owners.length - 1; };
    const corner = field.cornerX.map((x, i) => add(x, field.cornerY[i], field.cornerZ[i], field.cornerTiles[i]));
    const tri = (a: number, b: number, c: number) => { const ux = pos[b * 3] - pos[a * 3], uz = pos[b * 3 + 2] - pos[a * 3 + 2], vx = pos[c * 3] - pos[a * 3], vz = pos[c * 3 + 2] - pos[a * 3 + 2]; if (uz * vx - ux * vz >= 0) idx.push(a, b, c); else idx.push(a, c, b); };
    for (let id = 0; id < n; id++) {
      const cx = field.cx[id], cz = field.cz[id], cy = field.cy[id], a = amp(id), c = add(cx, cy + jig(cx, cz) * a * 0.5, cz, [id]), inner: number[] = [], P: number[] = [], M: number[] = [];
      for (let k = 0; k < 6; k++) { const ci = field.cornerIndex[id * 6 + k]; P.push(corner[ci]); const x = (cx + field.cornerX[ci]) / 2, z = (cz + field.cornerZ[ci]) / 2; inner.push(add(x, (cy + field.cornerY[ci]) / 2 + jig(x, z) * a, z, [id])); }
      for (let k = 0; k < 6; k++) {
        const ca = field.cornerIndex[id * 6 + k], cb = field.cornerIndex[id * 6 + ((k + 1) % 6)], key = ca < cb ? ca + ":" + cb : cb + ":" + ca; let m = mids.get(key);
        if (m === undefined) { const share = field.cornerTiles[ca].filter(t => field.cornerTiles[cb].includes(t)), x = (field.cornerX[ca] + field.cornerX[cb]) / 2, z = (field.cornerZ[ca] + field.cornerZ[cb]) / 2; m = add(x, (field.cornerY[ca] + field.cornerY[cb]) / 2 + jig(x, z) * Math.min(...share.map(amp)), z, share); mids.set(key, m); }
        M.push(m);
      }
      for (let k = 0; k < 6; k++) { const k1 = (k + 1) % 6; tri(c, inner[k], inner[k1]); tri(inner[k], P[k], M[k]); tri(inner[k], M[k], inner[k1]); tri(inner[k1], M[k], P[k1]); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(pos.length), 3)); g.setIndex(idx); g.computeVertexNormals(); return { geo: g, owners };
  }, [field, n]); // eslint-disable-line react-hooks/exhaustive-deps
  const geo = built.geo;
  useEffect(() => {
    const col = geo.getAttribute("color") as THREE.BufferAttribute, p = geo.getAttribute("position") as THREE.BufferAttribute, tc: THREE.Color[] = [], c = new THREE.Color();
    for (const t of game.tiles) { const coastal = t.elevation >= 0 && neighbors(t.id, field.cols, field.rows).some(v => game.tiles[v].elevation < 0); tc.push(groundColor(t, field.cy[t.id], field.seed, coastal)); }
    built.owners.forEach((own, v) => {
      let r = 0, g = 0, b = 0, top = -9; for (const j of own) { r += tc[j].r; g += tc[j].g; b += tc[j].b; top = Math.max(top, field.cy[j]); }
      const y = p.getY(v), x = p.getX(v), z = p.getZ(v), land = y > 0.02;
      const slope = land ? Math.max(0, top - y) : 0;
      const shade = Math.max(0.72, Math.min(1.14, 1 + (y - top) * 0.38)) * (land ? 1 - Math.min(0.28, slope * 0.5) : 1) * (land ? 0.88 + hash2(Math.round(x * 9), Math.round(z * 9), field.seed + 3) * 0.24 : 1) * (land ? 0.93 + hash2(Math.round(x * 3.4), Math.round(z * 3.4), field.seed + 4) * 0.14 : 1) * (land ? 0.96 + hash2(Math.round(x * 14), Math.round(z * 14), field.seed + 8) * 0.08 : 1);
      c.setRGB((r / own.length) * shade, (g / own.length) * shade, (b / own.length) * shade);
      if (land && y < 0.45) c.lerp(new THREE.Color("#a9bdd0"), (0.45 - Math.max(0, y)) * 0.22);
      col.setXYZ(v, c.r, c.g, c.b);
    });
    col.needsUpdate = true;
  }, [geo, devKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { built.geo.dispose(); }, [built]);
  const groundMat = useMemo(() => groundDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 })), []);
  useEffect(() => () => groundMat.dispose(), [groundMat]);
  const grid = useMemo(() => {
    const pts: number[] = [], seen = new Set<string>();
    for (let id = 0; id < n; id++) { if (game.tiles[id].terrain === "deepOcean") continue; for (let k = 0; k < 6; k++) { const a = field.cornerIndex[id * 6 + k], b = field.cornerIndex[id * 6 + ((k + 1) % 6)], key = a < b ? a + ":" + b : b + ":" + a; if (seen.has(key)) continue; seen.add(key); pts.push(field.cornerX[a], Math.max(0.01, field.cornerY[a]) + 0.05, field.cornerZ[a], field.cornerX[b], Math.max(0.01, field.cornerY[b]) + 0.05, field.cornerZ[b]); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)); return g;
  }, [field]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { grid.dispose(); }, [grid]);
  const tileOf = (e: ThreeEvent<MouseEvent | PointerEvent>) => worldToTile(e.point.x, e.point.z, field.cols, field.rows);
  return (
    <group>
      <mesh geometry={geo} receiveShadow castShadow
        onClick={e => { e.stopPropagation(); if (e.delta > 5) return; const t = tileOf(e); if (t >= 0) onPick(t); }}
        onDoubleClick={e => { e.stopPropagation(); const t = tileOf(e); if (t >= 0) onFocus(t); }}
        onPointerMove={e => { const t = tileOf(e); onHover(t >= 0 ? t : null); }} onPointerOut={() => onHover(null)}>
        <primitive object={groundMat} attach="material" />
      </mesh>
      <lineSegments geometry={grid}><lineBasicMaterial color="#0c1a24" transparent opacity={0.09} depthWrite={false} /></lineSegments>
    </group>
  );
}

const WATER_VERT = /* glsl */ `varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const WATER_FRAG = /* glsl */ `
uniform float uTime; uniform vec3 uSun; uniform vec3 uFog; uniform sampler2D uDepth; uniform vec2 uHalf; varying vec3 vWorld;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float waves(vec2 p){ return noise(p*0.9 + vec2(uTime*0.25, uTime*0.18)) * 0.6 + noise(p*2.3 - vec2(uTime*0.35, uTime*0.22)) * 0.3 + noise(p*5.5 + vec2(uTime*0.6, -uTime*0.4)) * 0.1; }
void main(){
  vec2 p = vWorld.xz; float e = 0.12;
  float h = waves(p), hx = waves(p + vec2(e,0.0)), hz = waves(p + vec2(0.0,e));
  vec3 n = normalize(vec3((h-hx)*1.2, 1.0, (h-hz)*1.2));
  vec3 v = normalize(cameraPosition - vWorld);
  // how deep the sea floor is here, read from a small map of the terrain
  vec2 uv = (p + uHalf) / (2.0 * uHalf);
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  float depth = mix(1.0, max(0.0, -(texture2D(uDepth, uv).r * 2.0 - 1.0)), inside);
  vec3 shallow = vec3(0.12, 0.66, 0.70), mid = vec3(0.03, 0.34, 0.58), deep = vec3(0.01, 0.09, 0.27);
  vec3 base = mix(shallow, mid, smoothstep(0.0, 0.16, depth)); base = mix(base, deep, smoothstep(0.12, 0.6, depth));
  base *= 0.9 + h * 0.2;
  float fres = pow(1.0 - max(dot(v, n), 0.0), 3.0);
  vec3 col = mix(base, vec3(0.55, 0.74, 0.92), fres * 0.5);
  col += vec3(1.0, 0.95, 0.85) * pow(max(dot(reflect(-normalize(uSun), n), v), 0.0), 140.0) * 1.2;
  // surf where the water meets the land
  float shore = (1.0 - smoothstep(0.0, 0.11, depth)) * inside;
  float foam = shore * smoothstep(0.35, 0.8, noise(p * 3.0 + vec2(uTime * 0.3, 0.0)) + 0.35 * sin(depth * 160.0 - uTime * 1.6));
  col = mix(col, vec3(0.95, 0.98, 1.0), clamp(foam, 0.0, 0.7));
  float dist = length(cameraPosition - vWorld);
  col = mix(col, uFog, smoothstep(70.0, 190.0, dist));
  gl_FragColor = vec4(col, mix(0.55, 0.97, smoothstep(0.0, 0.22, depth)) + fres * 0.1);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export function Water({ field, game, fog }: { field: Field; game: GameState; fog: string }) {
  const depth = useMemo(() => { const data = new Uint8Array(field.cols * field.rows); for (const t of game.tiles) data[t.id] = Math.round(Math.max(0, Math.min(1, (t.elevation + 1) / 2)) * 255); const tex = new THREE.DataTexture(data, field.cols, field.rows, THREE.RedFormat, THREE.UnsignedByteType); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true; return tex; }, [field]); // eslint-disable-line react-hooks/exhaustive-deps
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0.5, 0.75, 0.33) }, uFog: { value: new THREE.Color(fog) }, uDepth: { value: depth }, uHalf: { value: new THREE.Vector2(field.halfW, field.halfH) } } }), [depth, field]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { mat.uniforms.uFog.value.set(fog); }, [fog, mat]);
  useFrame((_, dt) => { mat.uniforms.uTime.value += dt; });
  useEffect(() => () => { mat.dispose(); depth.dispose(); }, [mat, depth]);
  return <mesh rotation-x={-Math.PI / 2} position-y={0} material={mat} renderOrder={2}><planeGeometry args={[field.halfW * 2 + 260, field.halfH * 2 + 260]} /></mesh>;
}

const RIVER_FRAG = /* glsl */ `
uniform float uTime; varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
void main(){
  float flow = noise(vec2(vUv.x*3.0, vUv.y*5.0 - uTime*1.6));
  vec3 col = mix(vec3(0.10,0.42,0.55), vec3(0.42,0.72,0.82), flow*0.7);
  float edge = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
  gl_FragColor = vec4(col, 0.92 * edge);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export function Rivers({ field, game }: { field: Field; game: GameState }) {
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`, fragmentShader: RIVER_FRAG, transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 } }, polygonOffset: true, polygonOffsetFactor: -4 }), []);
  const geos = useMemo(() => game.rivers.map(r => ribbon(groundPath(field, r, 0.03, 10), t => 0.08 + Math.pow(t, 0.45) * 0.78)), [field]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { geos.forEach(g => g.dispose()); }, [geos]);
  useEffect(() => () => { mat.dispose(); }, [mat]);
  useFrame((_, dt) => { mat.uniforms.uTime.value += dt; });
  return <group>{geos.map((g, i) => <mesh key={i} geometry={g} material={mat} renderOrder={1} />)}</group>;
}

/** Roads with a centre line, and small vehicles driving along them. */
export function Roads({ field, game }: { field: Field; game: GameState }) {
  const paths = useMemo(() => game.roads.map(r => groundPath(field, r, 0.035, 10)), [field]); // eslint-disable-line react-hooks/exhaustive-deps
  const geos = useMemo(() => paths.map(p => [ribbon(p, () => 0.2), ribbon(p.map(v => v.clone().setY(v.y + 0.006)), () => 0.022)] as const), [paths]);
  useEffect(() => () => { geos.forEach(([a, b]) => { a.dispose(); b.dispose(); }); }, [geos]);
  const cars = useMemo(() => {
    const items: Inst[] = [], meta: { path: number; off: number; dir: number }[] = [];
    paths.forEach((p, i) => { const count = Math.max(4, Math.floor(p.length / 14)); for (let k = 0; k < count; k++) { items.push({ p: [0, -5, 0], s: [0.05, 0.03, 0.09], c: k % 2 ? "#fff3cf" : "#ffb3a8" }); meta.push({ path: i, off: hash2(i, k, 77), dir: k % 2 ? 1 : -1 }); } });
    const mesh = instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#ffe9b0", emissiveIntensity: 0.35 }), items, false, false);
    return { mesh, meta };
  }, [paths]);
  const m = useMemo(() => new THREE.Matrix4(), []), q = useMemo(() => new THREE.Quaternion(), []), up = useMemo(() => new THREE.Vector3(0, 1, 0), []), s = useMemo(() => new THREE.Vector3(0.05, 0.03, 0.09), []), pos = useMemo(() => new THREE.Vector3(), []);
  const time = useRef(0);
  useEffect(() => () => disposeMesh(cars.mesh), [cars]);
  useFrame((_, dt) => {
    time.current += dt;
    cars.meta.forEach((c, i) => {
      const p = paths[c.path]; if (p.length < 2) return; let t = (c.off + c.dir * time.current * (2.2 / p.length)) % 1; if (t < 0) t += 1;
      const f = t * (p.length - 1), a = Math.floor(f), b = Math.min(p.length - 1, a + 1), w = f - a, dx = p[b].x - p[a].x, dz = p[b].z - p[a].z, len = Math.hypot(dx, dz) || 1, side = c.dir * 0.045;
      pos.set(p[a].x + dx * w - (dz / len) * side, p[a].y + (p[b].y - p[a].y) * w + 0.02, p[a].z + dz * w + (dx / len) * side);
      q.setFromAxisAngle(up, Math.atan2(dx, dz)); m.compose(pos, q, s); cars.mesh.setMatrixAt(i, m);
    });
    cars.mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      {geos.map(([road, line], i) => (
        <group key={i}>
          <mesh geometry={road} receiveShadow><meshStandardMaterial color="#3a3d43" roughness={0.95} polygonOffset polygonOffsetFactor={-6} /></mesh>
          <mesh geometry={line}><meshBasicMaterial color="#e9e2c4" polygonOffset polygonOffsetFactor={-8} /></mesh>
        </group>
      ))}
      <primitive object={cars.mesh} />
    </group>
  );
}

/** Forests, lone trees, mountain peaks, countryside villages and farmland outside the player's districts. */
export function Nature({ field, game, devKey }: { field: Field; game: GameState; devKey: number }) {
  const meshes = useMemo(() => {
    const conifer: Inst[] = [], broad: Inst[] = [], trunk: Inst[] = [], peak: Inst[] = [], snow: Inst[] = [], house: Inst[] = [], roof: Inst[] = [], farm: Inst[] = [], crag: Inst[] = [];
    const R = (id: number, k: number) => hash2(id, k, field.seed), alive = game.kind === "terran" || game.kind === "ocean" || game.kind === "ring", frosty = alive || game.kind === "ice" || game.kind === "desert";
    for (const t of game.tiles) {
      if (TERRAIN[t.terrain].water || t.urban || t.district) continue;
      const x0 = field.cx[t.id], z0 = field.cz[t.id];
      const scatter = (count: number, salt: number, fn: (x: number, y: number, z: number, i: number) => void) => { for (let i = 0; i < count; i++) { const a = R(t.id, salt + i * 3) * Math.PI * 2, r = Math.sqrt(R(t.id, salt + i * 3 + 1)) * 0.8, x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r; fn(x, field.heightAt(x, z), z, i); } };
      const tree = (x: number, y: number, z: number, i: number, salt: number) => {
        const h = 0.26 + R(t.id, salt + i) * 0.22;
        const cold = t.temperature < 0.45 || t.elevation > 0.5 || (t.terrain === "forest" && R(t.id, salt + i + 70) < 0.45);
        if (cold) { const c = new THREE.Color(["#264f29", "#2f5e2f", "#35683a", "#2a5530"][Math.floor(R(t.id, salt + i + 80) * 4)]).offsetHSL(0, 0, (R(t.id, salt + i + 50) - 0.5) * 0.08); conifer.push({ p: [x, y - 0.02, z], s: [h * 0.8, h * 1.45, h * 0.8], ry: R(t.id, salt + i + 90) * 6.28, c }); }
        else {
          trunk.push({ p: [x, y + h * 0.18, z], s: [0.035, h * 0.4, 0.035], c: "#5b4632" });
          const autumn = t.terrain !== "jungle" && t.temperature < 0.75 && R(t.id, salt + i + 95) < 0.2;
          const c = autumn ? new THREE.Color(["#c9a43a", "#d1b246", "#b8862c"][Math.floor(R(t.id, salt + i + 96) * 3)]) : new THREE.Color(t.terrain === "jungle" ? "#2a8a3c" : "#4c9a3a").offsetHSL((R(t.id, salt + i + 60) - 0.5) * 0.04, 0, (R(t.id, salt + i + 50) - 0.5) * 0.1);
          broad.push({ p: [x, y + h * 0.75, z], s: [h * 0.9, h * 0.8, h * 0.9], ry: R(t.id, salt + i + 91) * 6.28, c });
        }
      };
      if (t.terrain === "forest" || t.terrain === "jungle") scatter(t.terrain === "jungle" ? 24 : 22, 100, (x, y, z, i) => tree(x, y, z, i, 200));
      else if (t.terrain === "grassland" || t.terrain === "plains" || (t.terrain === "hills" && alive)) scatter(R(t.id, 9) < 0.5 ? 2 : 0, 300, (x, y, z, i) => tree(x, y, z, i, 400));
      if (t.terrain === "hills") scatter(3, 700, (x, y, z, i) => { const r = 0.1 + R(t.id, 710 + i) * 0.14; crag.push({ p: [x, y + r * 0.2, z], s: [r * 2, r * (1.4 + R(t.id, 720 + i)), r * 2], ry: R(t.id, 730 + i) * 6.28, c: new THREE.Color(R(t.id, 740 + i) < 0.5 ? "#8c877b" : "#9d8f70").offsetHSL(0, 0, (R(t.id, 750 + i) - 0.5) * 0.1) }); });
      if (t.terrain === "mountains") scatter(4, 560, (x, y, z, i) => { const r = 0.12 + R(t.id, 570 + i) * 0.12; crag.push({ p: [x, y + r * 0.1, z], s: [r * 2, r * 1.5, r * 2], ry: R(t.id, 580 + i) * 6.28, c: new THREE.Color("#857e70").offsetHSL(0, 0, (R(t.id, 590 + i) - 0.5) * 0.12) }); });
      if (t.terrain === "mountains") scatter(3, 500, (x, y, z, i) => {
        const h = 0.9 + R(t.id, 520 + i) * 1.1, w = 0.75 + R(t.id, 530 + i) * 0.45, ry = R(t.id, 540 + i) * 6.28;
        peak.push({ p: [x, y + h / 2 - 0.15, z], s: [w, h, w], ry, c: new THREE.Color("#7b7268").offsetHSL(0, 0, (R(t.id, 550 + i) - 0.5) * 0.1) });
        if (frosty && (h > 1.25 || t.temperature < 0.4)) snow.push({ p: [x, y + h * 0.75 - 0.15, z], s: [w * 0.5, h * 0.5, w * 0.5], ry, c: "#f5f8fc" });
      });
      // the rest of Earth is inhabited too: villages and farmland on good land outside the cities
      if (TERRAIN[t.terrain].buildable && t.terrain !== "forest" && t.terrain !== "jungle" && t.habitability > 0.5) {
        if (R(t.id, 600) < 0.16) scatter(4, 610, (x, y, z, i) => { const ry = R(t.id, 620 + i) * 3.14; house.push({ p: [x, y + 0.035, z], s: [0.11, 0.07, 0.085], ry, c: "#e8dfcf" }); roof.push({ p: [x, y + 0.095, z], s: [0.13, 0.06, 0.13], ry: ry + Math.PI / 4, c: i % 2 ? "#a4553e" : "#7d5a48" }); });
        if (R(t.id, 630) < 0.42 && t.terrain !== "hills") { const ry = R(t.id, 640) * 3.14; for (let i = -2; i <= 2; i++) { const x = x0 + Math.cos(ry) * i * 0.2, z = z0 - Math.sin(ry) * i * 0.2; farm.push({ p: [x, field.heightAt(x, z) + 0.012, z], s: [0.17, 0.012, 0.8], ry, c: ["#c9b458", "#8fb14f", "#b99a4e", "#7da347", "#d6c36b"][i + 2] }); } }
      }
    }
    const std = (o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
    return [
      instanced(coniferGeometry(), propDetail(std({ flatShading: true }), "foliage"), conifer), instanced(lumpy(new THREE.IcosahedronGeometry(0.5, 2), 4, 0.35), propDetail(std(), "foliage"), broad), instanced(new THREE.CylinderGeometry(0.5, 0.6, 1, 5), std(), trunk, false),
      instanced(lumpy(new THREE.ConeGeometry(0.5, 1, 9, 5).toNonIndexed(), 9, 0.5, true), propDetail(std({ flatShading: true }), "rock"), peak), instanced(lumpy(new THREE.ConeGeometry(0.5, 1, 9, 2).toNonIndexed(), 9, 0.4, true), std({ flatShading: true, roughness: 0.6 }), snow),
      instanced(new THREE.BoxGeometry(1, 1, 1, 1, 3, 1), propDetail(std(), "building"), house), instanced(new THREE.ConeGeometry(0.7, 1, 4), std(), roof), instanced(new THREE.BoxGeometry(1, 1, 1), std(), farm, false),
      instanced(lumpy(new THREE.IcosahedronGeometry(0.5, 1), 21, 0.7), propDetail(std({ flatShading: true }), "rock"), crag)
    ];
  }, [field, devKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => meshes.forEach(m => disposeMesh(m)), [meshes]);
  return <group>{meshes.map((m, i) => <primitive key={i} object={m} />)}</group>;
}

export function Clouds({ field }: { field: Field }) {
  const group = useRef<THREE.Group>(null);
  const mesh = useMemo(() => {
    const items: Inst[] = [];
    for (let c = 0; c < 9 * (field.cols / 56); c++) { const x = (hash2(c, 1, field.seed) - 0.5) * field.halfW * 2.4, z = (hash2(c, 2, field.seed) - 0.5) * field.halfH * 2.2, y = 9 + hash2(c, 3, field.seed) * 3, n = 5 + Math.floor(hash2(c, 4, field.seed) * 4);
      for (let i = 0; i < n; i++) { const s = 1.6 + hash2(c, 10 + i, field.seed) * 2.2; items.push({ p: [x + (hash2(c, 20 + i, field.seed) - 0.5) * 5, y + (hash2(c, 30 + i, field.seed) - 0.5) * 0.6, z + (hash2(c, 40 + i, field.seed) - 0.5) * 3], s: [s * 1.25, s * 0.72, s], c: "#ffffff" }); } }
    const m = instanced(new THREE.IcosahedronGeometry(0.5, 2), new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1, transparent: true, opacity: 0.7, depthWrite: false }), items); m.receiveShadow = false; m.renderOrder = 5; return m;
  }, [field]);
  useEffect(() => () => disposeMesh(mesh), [mesh]);
  useFrame((_, dt) => { if (!group.current) return; group.current.position.x += dt * 0.35; if (group.current.position.x > field.halfW * 0.6) group.current.position.x = -field.halfW * 0.6; });
  return <group ref={group}><primitive object={mesh} /></group>;
}
