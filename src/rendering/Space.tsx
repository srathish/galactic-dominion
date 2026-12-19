import * as THREE from "three";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { HULLS, STAR } from "../data/space";
import { hash2 } from "../engine/rng";
import { awaitingDeparture, designOf, galaxyName, inSystemTurns, shipStats } from "../engine/space/space";
import type { Body, GameState, Ship, World } from "../engine/types";
import { galaxyOf } from "../engine/types";
import { galaxyBearing } from "../engine/generation/galaxies";
import { useGame } from "../state/store";
import { disposeMesh, instanced, type Inst } from "./field";
import { labelPos } from "./labels";
import { armDrag } from "./ShipDrag";
import { SHIP_MODELS, warScale } from "./shipModels";
import { fleetShipTip, anomalyTip, bodyTip, defenseTip, gateTip, hoverTip, megaTip, naturalRingTip, starTip } from "./tips";
import { discoveredSystems, inSystemProgress, moonRadius } from "./zoom";

const TILE_RGB: Record<string, string> = { deepOcean: "#12395c", ocean: "#1c5478", coast: "#3b8f9a", plains: "#a3ad62", grassland: "#73a64e", forest: "#4f7d3c", jungle: "#3c7a3e", desert: "#dcc183", hills: "#8e9460", mountains: "#857b6e", tundra: "#a8ad97", ice: "#eef3f8", regolith: "#8d8d92", dust: "#b5673f", lava: "#5a2a1c", toxic: "#8a9a3c" };
const TYPE_RGB: Record<string, [string, string]> = { terran: ["#3b7fa8", "#6fa24a"], ocean: ["#1c5478", "#3b8f9a"], desert: ["#b5673f", "#d9a066"], barren: ["#77777c", "#a1a1a6"], ice: ["#cfe4f2", "#f4f8fb"], volcanic: ["#3a1c14", "#c9482a"], toxic: ["#6f7d2c", "#b4c24a"], gas: ["#c9a36b", "#e8d3a8"], belt: ["#6b6258", "#8c8377"], ring: ["#73a64e", "#3b7fa8"] };
/** A small map texture for a planet: its real surface if it has one, otherwise a pattern for its type. */
function bodyTexture(b: Body, w: World | null): THREE.CanvasTexture {
  const cv = document.createElement("canvas"); cv.width = 128; cv.height = 64; const ctx = cv.getContext("2d")!;
  if (w) { const sx = 128 / w.cols, sy = 64 / w.rows; for (const t of w.tiles) { ctx.fillStyle = TILE_RGB[t.terrain] ?? "#888"; ctx.fillRect(t.col * sx, t.row * sy, sx + 1, sy + 1); if (t.urban || t.district) { ctx.fillStyle = "rgba(255,230,170,.8)"; ctx.fillRect(t.col * sx, t.row * sy, sx, sy); } } }
  else { const [a, c] = TYPE_RGB[b.type] ?? TYPE_RGB.barren, ca = new THREE.Color(a), cb = new THREE.Color(c), col = new THREE.Color();
    for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) { const n = b.type === "gas" ? 0.5 + 0.5 * Math.sin(y * 0.9 + hash2(y, 3, b.seed) * 3) : hash2(x >> 2, y >> 2, b.seed) * 0.6 + hash2(x, y, b.seed + 1) * 0.4; col.copy(ca).lerp(cb, n); ctx.fillStyle = "#" + col.getHexString(); ctx.fillRect(x * 2, y * 2, 2, 2); } }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}
export function Starfield() {
  const geo = useMemo(() => { const pos: number[] = []; for (let i = 0; i < 2600; i++) { const u = hash2(i, 1, 9) * 2 - 1, a = hash2(i, 2, 9) * 6.283, r = Math.sqrt(1 - u * u); pos.push(r * Math.cos(a) * 420, u * 420, r * Math.sin(a) * 420); } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); return g; }, []);
  useEffect(() => () => { geo.dispose(); }, [geo]);
  return <points geometry={geo}><pointsMaterial color="#cfe0ff" size={1.3} sizeAttenuation={false} transparent opacity={0.8} depthWrite={false} fog={false} /></points>;
}
const orbitR = (b: Body) => 7 + b.orbit * 4.4, bodyR = (b: Body) => (b.type === "gas" ? 1.9 : b.type === "belt" ? 0 : 0.55 + b.size * 0.22);

function hullRole(game: GameState, design: string): "probe" | "colony" | "war" | "builder" {
  const hull = design.startsWith("ai:") ? design.slice(3) : game.designs.find(d => d.id === design)?.hull ?? "probe";
  const role = HULLS[hull]?.role ?? "probe";
  return role === "scout" ? "probe" : role === "constructor" ? "builder" : role === "colony" ? "colony" : role === "war" ? "war" : "probe";
}
/** One star system: the star, its worlds on their orbits, ships, outposts and megastructures. */
/** World-space position of each planet and moon in the system view, refreshed every frame, so the camera can tell which one the cursor is over. */
export const bodyWorld = new Map<number, THREE.Vector3>();
/** World-space position of each charted star in the galaxy view. */
export const starWorld = new Map<number, THREE.Vector3>();
/** Where the current system's star is drawn, for dragging ships onto it. */
export const systemStarWorld = new THREE.Vector3();

export function SystemScene({ game, systemId, centerBody = null, centerT = 1, showLabels = true }: { game: GameState; systemId: number; centerBody?: number | null; centerT?: number; showLabels?: boolean }) {
  const sys = game.systems[systemId], star = STAR[sys.star], bodies = sys.bodies.map(i => game.bodies[i]), selected = useGame(s => s.selectedBody);
  const texKey = bodies.map(b => b.id + ":" + (b.world !== null ? game.worlds[b.world].tiles.filter(t => t.district || t.urban).length + Math.floor(game.worlds[b.world].terraform * 8) : "x")).join(",");
  const textures = useMemo(() => new Map(bodies.map(b => [b.id, bodyTexture(b, b.world !== null ? game.worlds[b.world] : null)])), [texKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => textures.forEach(t => t.dispose()), [textures]);
  const groups = useRef(new Map<number, THREE.Group>()), pos = useRef(new Map<number, THREE.Vector3>()), clock = useRef(0), ring = useRef<THREE.Mesh>(null), root = useRef<THREE.Group>(null);
  const ships = game.ships.filter(s => s.sys === systemId && (!s.transit || awaitingDeparture(s)));
  const shipKey = ships.map(s => s.id + hullRole(game, s.design) + ":" + s.civ).join(",");
  const fleets = useMemo(() => {
    const buckets: Record<"probe" | "colony" | "war" | "builder", Ship[]> = { probe: [], colony: [], war: [], builder: [] };
    for (const s of ships) buckets[hullRole(game, s.design)].push(s);
    // each kind: a metal hull model, plus trim (stripes, windows, engines) lit in the owner's colour
    const hullMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.5, emissive: "#9fb4d0", emissiveIntensity: 0.08 });
    const make = (kind: keyof typeof SHIP_MODELS, list: Ship[]) => { const model = SHIP_MODELS[kind]();
      return { hull: instanced(model.hull, hullMat(), list.map(() => ({ p: [0, 0, 0], s: [1, 1, 1], c: "#ffffff" })), false, false),
        trim: instanced(model.trim, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), list.map(s => ({ p: [0, 0, 0], s: [1, 1, 1], c: game.civs[s.civ]?.color ?? "#fff" })), false, false) }; };
    const probe = make("probe", buckets.probe), colony = make("colony", buckets.colony), war = make("war", buckets.war), builder = make("builder", buckets.builder);
    for (const t of [probe, colony, war, builder]) t.trim.raycast = () => {};
    return {
      probe: probe.hull, colony: colony.hull, war: war.hull, builder: builder.hull,
      trim: { probe: probe.trim, colony: colony.trim, war: war.trim, builder: builder.trim },
      size: new Map(buckets.war.map(s => [s.id, warScale(HULLS[designOf(game, s.design).hull].hp)])),
      lists: buckets
    };
  }, [shipKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { for (const k of ["probe", "colony", "war", "builder"] as const) { disposeMesh(fleets[k]); disposeMesh(fleets.trim[k]); } }, [fleets]);
  // Ships on the map: hover says what one is and does; clicking one of yours selects it for orders.
  const shipAt = (k: "probe" | "colony" | "war" | "builder", e: ThreeEvent<PointerEvent | MouseEvent>) => (e.instanceId !== undefined ? fleets.lists[k][e.instanceId] : undefined);
  const shipHandlers = (k: "probe" | "colony" | "war" | "builder") => ({
    onPointerMove: (e: ThreeEvent<PointerEvent>) => { const s = shipAt(k, e); if (!s) return; e.stopPropagation(); const g = useGame.getState().game, live = g.ships.find(x => x.id === s.id); if (live) useGame.getState().setTip(fleetShipTip(g, live)); document.body.style.cursor = live?.civ === 0 ? "pointer" : ""; },
    onPointerOut: () => { useGame.getState().setTip(null); document.body.style.cursor = ""; },
    onPointerDown: (e: ThreeEvent<PointerEvent>) => { if (e.button !== 0) return; const s = shipAt(k, e); if (!s || s.civ !== 0) return; e.stopPropagation(); const u = useGame.getState(); armDrag(u.selectedShips.includes(s.id) ? u.selectedShips : [s.id], e.nativeEvent.clientX, e.nativeEvent.clientY); },
    onClick: (e: ThreeEvent<MouseEvent>) => { const s = shipAt(k, e); if (!s) return; e.stopPropagation(); const u = useGame.getState(), live = u.game.ships.find(x => x.id === s.id); if (!live || live.civ !== 0) return; if (live.body !== null) u.selectBody(live.body); u.selectShips([live.id]); }
  });
  const belt = useMemo(() => { const items: Inst[] = []; for (const b of bodies) if (b.type === "belt") for (let i = 0; i < 260; i++) { const a = hash2(i, 1, b.seed) * 6.283, r = orbitR(b) + (hash2(i, 2, b.seed) - 0.5) * 2.2, s = 0.08 + hash2(i, 3, b.seed) * 0.16; items.push({ p: [Math.cos(a) * r, (hash2(i, 4, b.seed) - 0.5) * 0.5, Math.sin(a) * r], s: [s, s * 0.7, s], ry: a, c: "#8c8377" }); } return instanced(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), items, false); }, [systemId]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = useMemo(() => new THREE.Matrix4(), []), q = useMemo(() => new THREE.Quaternion(), []), sc = useMemo(() => new THREE.Vector3(1, 1, 1), []), p = useMemo(() => new THREE.Vector3(), []), look = useMemo(() => new THREE.Object3D(), []), goal = useMemo(() => new THREE.Vector3(), []);
  const shown = useRef(new Map<number, THREE.Vector3>()), stamps = useRef(new Map<number, { eta: number; t: number }>());
  const placeBody = (b: Body, t: number) => {
    const v = pos.current.get(b.id) ?? new THREE.Vector3();
    if (b.parent !== null) {
      const pp = pos.current.get(b.parent); if (!pp) return;
      const rad = moonRadius(b.id, b.size, b.seed), spin = t * (1.6 + (b.id % 5) * 0.17) + b.id;
      v.set(pp.x + Math.cos(spin) * rad, Math.sin(spin * 0.7) * 0.12, pp.z + Math.sin(spin) * rad);
    } else { const a = hash2(b.id, 5, game.seed) * 6.283 + t / Math.sqrt(b.orbit + 1); v.set(Math.cos(a) * orbitR(b), 0, Math.sin(a) * orbitR(b)); }
    pos.current.set(b.id, v); groups.current.get(b.id)?.position.copy(v);
    if (!showLabels) labelPos.delete("b" + b.id);
  };
  useFrame((_, dt) => {
    clock.current += dt; const t = clock.current * 0.04;
    for (const b of bodies) if (b.parent === null) placeBody(b, t);
    for (const b of bodies) if (b.parent !== null) placeBody(b, t);
    const count: Record<string, number> = {};
    for (const key of ["probe", "colony", "war", "builder"] as const) fleets.lists[key].forEach((s, i) => {
      const at = s.body !== null ? pos.current.get(s.body) : null, to = s.destBody !== null ? pos.current.get(s.destBody) : null, slot = String(s.body ?? "edge" + s.civ), n = (count[slot] = (count[slot] ?? 0) + 1);
      if (at) p.set(at.x + Math.cos(n * 1.3) * (bodyR(game.bodies[s.body!]) + 0.9), 0.5 + (n % 3) * 0.3, at.z + Math.sin(n * 1.3) * (bodyR(game.bodies[s.body!]) + 0.9));
      else { const a = s.civ * 1.7 + 0.6 + n * 0.32, r = 5.2 + (n % 3) * 0.7; p.set(Math.cos(a) * r, 1.0 + (n % 2) * 0.4, Math.sin(a) * r); } // ships at the star hold a loose formation around it, not a line
      goal.copy(p);
      if (to && at) {
        const trip = Math.max(1, s.inSysEta, s.civ === 0 ? inSystemTurns(game) : 1);
        const rec = stamps.current.get(s.id); if (!rec || rec.eta !== s.inSysEta) stamps.current.set(s.id, { eta: s.inSysEta, t: clock.current });
        const creep = Math.min(0.85, (clock.current - (stamps.current.get(s.id)?.t ?? clock.current)) / 5) / trip;
        goal.copy(at).lerp(to, Math.min(0.96, inSystemProgress(s.inSysEta, trip) + creep));
        look.position.copy(goal); look.lookAt(to); q.copy(look.quaternion);
      } else { look.position.copy(goal); look.lookAt(0, 0, 0); q.copy(look.quaternion); }
      let cur = shown.current.get(s.id); if (!cur) { cur = goal.clone(); shown.current.set(s.id, cur); }
      cur.lerp(goal, 0.18);
      const k = (fleets.size.get(s.id) ?? 1) * 0.7; sc.set(k, k, k); m.compose(cur, q, sc); fleets[key].setMatrixAt(i, m); fleets.trim[key].setMatrixAt(i, m);
    });
    for (const key of ["probe", "colony", "war", "builder"] as const) { fleets[key].instanceMatrix.needsUpdate = true; fleets.trim[key].instanceMatrix.needsUpdate = true; if (fleets[key].count) fleets[key].computeBoundingSphere(); } // keep the hit area with the ships so they can be clicked
    if (root.current) {
      const e = centerBody !== null ? pos.current.get(centerBody) : null;
      if (e) root.current.position.set(-e.x * (1 - centerT), -e.y * (1 - centerT), -e.z * (1 - centerT)); else root.current.position.set(0, 0, 0);
    }
    if (root.current && showLabels) { root.current.updateMatrixWorld(); for (const b of bodies) { const v = pos.current.get(b.id); if (!v) continue; const lp = labelPos.get("b" + b.id) ?? new THREE.Vector3(); lp.set(v.x, bodyR(b) + (b.parent !== null ? 0.7 : 0.9), v.z); root.current.localToWorld(lp); labelPos.set("b" + b.id, lp); } }
    for (const b of bodies) { if (b.type === "belt") continue; const g = groups.current.get(b.id); if (!g) continue; const w = bodyWorld.get(b.id) ?? new THREE.Vector3(); g.getWorldPosition(w); bodyWorld.set(b.id, w); }
    if (root.current) root.current.getWorldPosition(systemStarWorld);
    if (ring.current) { const v = selected !== null ? pos.current.get(selected) : null; ring.current.visible = !!v; if (v) { ring.current.position.copy(v); ring.current.rotation.z += dt; } }
  });
  useEffect(() => () => { for (const b of bodies) { labelPos.delete("b" + b.id); bodyWorld.delete(b.id); } }, [systemId]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (e: ThreeEvent<MouseEvent>, id: number | null) => {
    e.stopPropagation(); if (e.delta > 5) return; const st = useGame.getState();
    if (st.moveMode && st.selectedShips.length) { if (st.dispatch({ type: "moveShips", ships: st.selectedShips, sys: systemId, body: id })) { st.setMoveMode(false); st.say(id !== null ? `Course set for ${game.bodies[id].name}.` : "Ships will hold near the star."); } return; }
    st.selectBody(id);
  };
  const megas = sys.megas, stage = (id: string) => megas.find(x => x.id === id)?.stage ?? 0, dead = sys.star === "blackhole";
  const swarm = useMemo(() => { const n = (stage("dysonSwarm") + stage("dysonSphere") * 2) * 90, items: Inst[] = []; for (let i = 0; i < n; i++) { const u = hash2(i, 1, 4) * 2 - 1, a = hash2(i, 2, 4) * 6.283, r = Math.sqrt(1 - u * u) * 4.6; items.push({ p: [r * Math.cos(a), u * 4.6 * 0.5, r * Math.sin(a)], s: [0.14, 0.14, 0.02], ry: a, c: "#ffd27a" }); } return instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: "#ffd98a" }), items, false); }, [stage("dysonSwarm"), stage("dysonSphere")]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => disposeMesh(belt), [belt]);
  useEffect(() => () => disposeMesh(swarm), [swarm]);
  const defenses = sys.owner === null ? 0 : sys.owner === 0 ? 2 + Math.floor(game.research.known.length / 18) : 2 + Math.round((game.civs[sys.owner]?.tech ?? 1) * 2);
  return (
    <group ref={root}>
      <ambientLight intensity={0.22} /><pointLight position={[0, 0, 0]} intensity={dead ? 0.6 : 3.2} decay={0} color={star.color} />
      <mesh onClick={e => pick(e, null)} {...hoverTip(() => starTip(game, sys))}><sphereGeometry args={[2.3 * star.size, 32, 20]} /><meshBasicMaterial color={dead ? "#050208" : star.color} fog={false} /></mesh>
      <mesh><sphereGeometry args={[3.4 * star.size, 32, 20]} /><meshBasicMaterial color={star.color} transparent opacity={dead ? 0.5 : 0.16} side={THREE.BackSide} depthWrite={false} blending={THREE.AdditiveBlending} /></mesh>
      {dead && <mesh rotation-x={Math.PI / 2.3}><torusGeometry args={[4.2, 0.9, 2, 64]} /><meshBasicMaterial color="#ff9a4d" transparent opacity={0.7} /></mesh>}
      {bodies.filter(b => b.parent === null).map(b => <mesh key={"o" + b.id} rotation-x={Math.PI / 2}><ringGeometry args={[orbitR(b) - 0.03, orbitR(b) + 0.03, 128]} /><meshBasicMaterial color="#7fa0d0" transparent opacity={b.type === "belt" ? 0 : 0.22} side={THREE.DoubleSide} depthWrite={false} /></mesh>)}
      {bodies.filter(b => b.type !== "belt").map(b => (
        <group key={b.id} ref={g => { if (g) groups.current.set(b.id, g); else groups.current.delete(b.id); }}>
          <mesh {...hoverTip(() => bodyTip(game, b))} onClick={e => pick(e, b.id)} onDoubleClick={e => { e.stopPropagation(); if (b.world !== null && game.worlds[b.world].owner === 0) useGame.getState().goTo("surface", b.world); }}><sphereGeometry args={[bodyR(b), 32, 20]} /><meshStandardMaterial map={textures.get(b.id)} roughness={0.9} /></mesh>
          {(b.type === "terran" || b.type === "ocean" || b.type === "toxic" || b.type === "ring") && <mesh><sphereGeometry args={[bodyR(b) * 1.07, 24, 16]} /><meshBasicMaterial color={b.type === "toxic" ? "#c9d36a" : "#8fc4ff"} transparent opacity={0.18} side={THREE.BackSide} depthWrite={false} /></mesh>}
          {b.type === "gas" && b.size >= 4 && b.orbit % 2 === 1 && <mesh rotation-x={Math.PI / 2.4} {...hoverTip(() => naturalRingTip(b))}><ringGeometry args={[bodyR(b) * 1.35, bodyR(b) * 2.1, 64]} /><meshBasicMaterial color="#d9c59a" transparent opacity={0.55} side={THREE.DoubleSide} /></mesh>}
          {b.owner !== null && <mesh rotation-x={Math.PI / 2}><ringGeometry args={[bodyR(b) + 0.32, bodyR(b) + 0.42, 48]} /><meshBasicMaterial color={game.civs[b.owner]?.color ?? "#fff"} side={THREE.DoubleSide} /></mesh>}
          {b.outpost && <mesh position={[bodyR(b) + 0.55, 0.35, 0]} {...hoverTip(() => ({ title: "Outpost", kind: b.name, lines: [b.owner === 0 ? "A small station that claims this world and adds its resources to your empire." : "A small station that claims this world for its owner."] }))}><boxGeometry args={[0.3, 0.12, 0.5]} /><meshStandardMaterial color="#d6dbe3" emissive="#7fb0e6" emissiveIntensity={0.4} /></mesh>}
          {megas.filter(x => x.body === b.id && x.stage > 0).map(x => x.id === "orbitalRing" ? <mesh key={x.id} rotation-x={Math.PI / 2} {...hoverTip(() => megaTip(game, sys, x.id))}><torusGeometry args={[bodyR(b) * 1.5, 0.05, 8, 64, (Math.PI * 2 * x.stage) / 3]} /><meshStandardMaterial color="#e6edf7" emissive="#ffe9b0" emissiveIntensity={0.5} /></mesh> : <mesh key={x.id} position={[0, bodyR(b) + 0.9, 0]} {...hoverTip(() => megaTip(game, sys, x.id))}><cylinderGeometry args={[0.03, 0.03, 1.8, 6]} /><meshStandardMaterial color="#e6edf7" emissive="#ffe9b0" emissiveIntensity={0.6} /></mesh>)}
        </group>
      ))}
      <primitive object={belt} />{(["probe", "colony", "war", "builder"] as const).map(k => <group key={k}><primitive object={fleets[k]} {...shipHandlers(k)} /><primitive object={fleets.trim[k]} /></group>)}<primitive object={swarm} {...hoverTip(() => megaTip(game, sys, "dysonSwarm"))} />
      {defenses > 0 && <group>{Array.from({ length: Math.min(7, defenses) }, (_, i) => { const a = (i / Math.min(7, defenses)) * Math.PI * 2, r = 4.4; return <mesh key={i} position={[Math.cos(a) * r, 0.35, Math.sin(a) * r]} rotation={[0, -a, 0]} {...hoverTip(() => defenseTip(game, sys))}><boxGeometry args={[0.22, 0.08, 0.36]} /><meshStandardMaterial color={game.civs[sys.owner!]?.color ?? "#c9d4e4"} emissive={game.civs[sys.owner!]?.color ?? "#9bb4d0"} emissiveIntensity={0.25} /></mesh>; })}</group>}
      {stage("dysonSphere") > 0 && <mesh {...hoverTip(() => megaTip(game, sys, "dysonSphere"))}><icosahedronGeometry args={[5.2, 2]} /><meshBasicMaterial color="#ffcf70" wireframe transparent opacity={0.15 + stage("dysonSphere") * 0.15} /></mesh>}
      {stage("matrioshka") > 0 && [6.2, 7, 7.8, 8.6].slice(0, stage("matrioshka")).map(r => <mesh key={r} {...hoverTip(() => megaTip(game, sys, "matrioshka"))}><icosahedronGeometry args={[r, 1]} /><meshBasicMaterial color="#7fe0ff" wireframe transparent opacity={0.25} /></mesh>)}
      {megas.some(x => x.id === "ringworld" && x.stage > 0) && <mesh rotation-x={Math.PI / 2} {...hoverTip(() => megaTip(game, sys, "ringworld"))}><torusGeometry args={[7 + 2.5 * 4.4, 0.35, 6, 160, (Math.PI * 2 * stage("ringworld")) / 5]} /><meshStandardMaterial color="#6fa24a" emissive="#2f6a3a" emissiveIntensity={0.4} /></mesh>}
      {stage("stellarEngine") > 0 && <mesh position={[0, -4.5, 0]} {...hoverTip(() => megaTip(game, sys, "stellarEngine"))}><coneGeometry args={[3.5, 2.5, 24, 1, true]} /><meshBasicMaterial color="#ffb86b" wireframe transparent opacity={0.5} /></mesh>}
      {(sys.gate || megas.some(x => x.id === "nexus" || x.id === "genesisGate")) && <mesh position={[0, 2, -(orbitR(bodies[bodies.length - 1] ?? ({ orbit: 3 } as Body)) + 5)]} {...hoverTip(() => gateTip(game, sys))}><torusGeometry args={[megas.some(x => x.id === "genesisGate") ? 3 : 1.6, 0.16, 10, 48]} /><meshBasicMaterial color={megas.some(x => x.id === "genesisGate") ? "#ff7ae0" : "#b58cff"} /></mesh>}
      {megas.some(x => x.id === "artificialStar" && x.stage > 0) && <mesh position={[18, 3, -14]} {...hoverTip(() => megaTip(game, sys, "artificialStar"))}><sphereGeometry args={[0.9, 20, 14]} /><meshBasicMaterial color="#fff1c9" /></mesh>}
      <mesh ref={ring} rotation-x={Math.PI / 2} visible={false}><torusGeometry args={[2.6, 0.045, 6, 6]} /><meshBasicMaterial color="#ffd978" /></mesh>
      <Starfield />
    </group>
  );
}

/** The galaxy map: every star you can see, lanes, wormholes, borders and fleets. Unseen stars are omitted entirely, including from the dust. */
export function GalaxyScene({ game, showLabels = true }: { game: GameState; showLabels?: boolean }) {
  // one galaxy at a time: the one the current system is in. Every galaxy has its own map coordinates.
  const viewGal = galaxyOf(game.systems[useGame(s => s.system)]), inView = (id: number) => galaxyOf(game.systems[id]) === viewGal;
  const selected = useGame(s => s.selectedSystem), seen = useMemo(() => discoveredSystems(game.systems).filter(s => galaxyOf(s) === viewGal), [game, viewGal]);
  const key = seen.map(s => s.id + (s.explored ? "e" : "") + (s.owner ?? "")).join(",");
  const stars = useMemo(() => instanced(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ fog: false }), seen.map(s => { const st = STAR[s.star], r = (s.explored ? 0.95 : 0.6) * st.size; return { p: [s.x, 0, s.y], s: [r, r, r], c: new THREE.Color(st.color).multiplyScalar(s.explored ? 1 : 0.5) }; }), false), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const halos = useMemo(() => instanced(new THREE.RingGeometry(1.5, 2.6, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }), seen.filter(s => s.owner !== null).map(s => ({ p: [s.x, -0.1, s.y], s: [1, 1, 1], c: game.civs[s.owner!]?.color ?? "#fff" })), false), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const lines = useMemo(() => {
    const lane: number[] = [], worm: number[] = [];
    for (const s of seen) { for (const l of s.lanes) if (l > s.id && game.systems[l].seen) lane.push(s.x, 0, s.y, game.systems[l].x, 0, game.systems[l].y); if (s.wormhole !== null && s.wormholeKnown && s.wormhole > s.id) worm.push(s.x, 0.4, s.y, game.systems[s.wormhole].x, 0.4, game.systems[s.wormhole].y); }
    // the planned path of every enemy fleet that is on the move
    const threat: number[] = [];
    for (const sh of game.ships) { const c = game.civs[sh.civ]; if (!c || c.human || c.status !== "war" || !c.contact || !sh.route.length) continue; let from = game.systems[sh.sys], fx = from.x, fy = from.y;
      if (!inView(sh.sys) || sh.route.some(h => !inView(h.sys))) continue;
      if (sh.transit) { const to = game.systems[sh.route[0].sys], f = 1 - sh.eta / Math.max(1, sh.route[0].turns); fx = from.x + (to.x - from.x) * f; fy = from.y + (to.y - from.y) * f; }
      for (const h of sh.route) { const t = game.systems[h.sys]; threat.push(fx, 0.9, fy, t.x, 0.9, t.y); fx = t.x; fy = t.y; from = t; } }
    const a = new THREE.BufferGeometry(); a.setAttribute("position", new THREE.Float32BufferAttribute(lane, 3)); const b = new THREE.BufferGeometry(); b.setAttribute("position", new THREE.Float32BufferAttribute(worm, 3)); const c2 = new THREE.BufferGeometry(); c2.setAttribute("position", new THREE.Float32BufferAttribute(threat, 3)); return [a, b, c2];
  }, [game, viewGal]); // eslint-disable-line react-hooks/exhaustive-deps
  const dust = useMemo(() => { const pos: number[] = []; for (const s of seen) for (let i = 0; i < 8; i++) pos.push(s.x + (hash2(s.id, i, 1) - 0.5) * 7, (hash2(s.id, i, 2) - 0.5) * 2.2 - 1.2, s.y + (hash2(s.id, i, 3) - 0.5) * 7); const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); return g; }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const fleets = useMemo(() => {
    const items: Inst[] = [], by = new Map<string, number>();
    for (const sh of game.ships) { const s = game.systems[sh.sys]; if (!inView(sh.sys) || (!s.seen && sh.civ !== 0)) continue;
      if (sh.transit && sh.route[0]) { const foe = sh.civ !== 0 && game.civs[sh.civ]?.status === "war" && game.civs[sh.civ]?.contact; if (sh.civ !== 0 && !foe) continue; const to0 = game.systems[sh.route[0].sys], to = inView(to0.id) ? to0 : s, f = 1 - sh.eta / Math.max(1, sh.route[0].turns); items.push({ p: [s.x + (to.x - s.x) * f, 1.2, s.y + (to.y - s.y) * f], s: foe ? [1.1, 1.6, 1.1] : [0.7, 0.7, 0.7], c: foe ? game.civs[sh.civ].color : "#ffe9a8" }); continue; }
      const k = sh.sys + ":" + sh.civ; by.set(k, (by.get(k) ?? 0) + (shipStats(game, sh).atk > 0 ? 1 : 0.4)); }
    for (const [k, n] of by) { const [sid, civ] = k.split(":").map(Number), s = game.systems[sid], r = 0.7 + Math.min(1.2, n * 0.12); items.push({ p: [s.x + (civ === 0 ? 1.6 : -1.6 - (civ % 3) * 0.5), 1.6, s.y - 1.2], s: [r, r * 1.4, r], c: game.civs[civ]?.color ?? "#fff" }); }
    return instanced(new THREE.ConeGeometry(0.5, 1, 4), new THREE.MeshBasicMaterial({ fog: false }), items, false);
  }, [game, viewGal]); // eslint-disable-line react-hooks/exhaustive-deps
  const gateList = seen.filter(s => s.gate || (s.anomaly && s.explored));
  const gates = useMemo(() => instanced(new THREE.TorusGeometry(1.9, 0.12, 6, 20).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#b58cff" }), seen.filter(s => s.gate || (s.anomaly && s.explored)).map(s => ({ p: [s.x, 0.2, s.y], s: [1, 1, 1], c: s.gate ? "#b58cff" : "#7fe0ff" })), false), [key, game.systems.filter(s => s.gate).length]); // eslint-disable-line react-hooks/exhaustive-deps
  // the other galaxies, far off in the direction each one lies
  const beyond = (game.galaxies ?? []).filter(x => x.id !== viewGal).map(x => { const [dx, dy] = galaxyBearing(game.seed, viewGal, x.id); return { id: x.id, name: x.name, x: dx * 168, y: dy * 168, known: x.id === 0 || game.systems.some(s => s.seen && galaxyOf(s) === x.id) }; });
  const gRoot = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = gRoot.current; if (!g) return; g.updateMatrixWorld();
    for (const b of beyond) { const lp = labelPos.get("g" + b.id) ?? new THREE.Vector3(); lp.set(b.x, 6, b.y); g.localToWorld(lp); if (showLabels) labelPos.set("g" + b.id, lp); else labelPos.delete("g" + b.id); }
    for (const s of seen) {
      const w = starWorld.get(s.id) ?? new THREE.Vector3(); w.set(s.x, 0, s.y); g.localToWorld(w); starWorld.set(s.id, w);
      if (showLabels && (s.explored || s.owner !== null || s.id === selected)) { const lp = labelPos.get("s" + s.id) ?? new THREE.Vector3(); lp.set(s.x, 1.6, s.y); g.localToWorld(lp); labelPos.set("s" + s.id, lp); } else labelPos.delete("s" + s.id);
    }
  });
  useEffect(() => () => { for (const s of game.systems) { labelPos.delete("s" + s.id); starWorld.delete(s.id); } for (const x of game.galaxies ?? []) labelPos.delete("g" + x.id); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => disposeMesh(stars), [stars]);
  useEffect(() => () => disposeMesh(halos), [halos]);
  useEffect(() => () => disposeMesh(fleets), [fleets]);
  useEffect(() => () => disposeMesh(gates), [gates]);
  useEffect(() => () => { lines.forEach(g => g.dispose()); }, [lines]);
  useEffect(() => () => { dust.dispose(); }, [dust]);
  const sel = selected !== null && inView(selected) ? game.systems[selected] : null, ring = useRef<THREE.Mesh>(null);
  const rifts = seen.filter(s => s.rift != null && (s.explored || game.systems[s.rift].explored));
  useFrame((_, dt) => { if (ring.current) ring.current.rotation.y += dt * 0.8; });
  const pick = (e: ThreeEvent<MouseEvent>, enter: boolean) => {
    e.stopPropagation(); if (e.delta > 5 || e.instanceId === undefined) return; const s = seen[e.instanceId], st = useGame.getState(); if (!s) return;
    if (enter) { st.goTo("system", s.id); return; }
    if (st.moveMode && st.selectedShips.length) { if (st.dispatch({ type: "moveShips", ships: st.selectedShips, sys: s.id, body: null })) { st.setMoveMode(false); st.say(`Course set for ${s.name}.`); } return; }
    st.selectSystem(s.id);
  };
  const rift0 = game.crisis.active && game.crisis.civ !== null ? game.systems[game.civs[game.crisis.civ].home] : null, rift = rift0 && inView(rift0.id) ? rift0 : null;
  return (
    <group ref={gRoot}>
      <primitive object={stars} onPointerMove={(e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); const s = e.instanceId !== undefined ? seen[e.instanceId] : null; useGame.getState().setTip(s ? starTip(game, s) : null); }} onPointerOut={() => useGame.getState().setTip(null)} onClick={(e: ThreeEvent<MouseEvent>) => pick(e, false)} onDoubleClick={(e: ThreeEvent<MouseEvent>) => pick(e, true)} />
      <primitive object={halos} /><primitive object={fleets} /><primitive object={gates} onPointerMove={(e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); const s = e.instanceId !== undefined ? gateList[e.instanceId] : null; useGame.getState().setTip(s ? (s.gate ? gateTip(game, s) : anomalyTip(s)) : null); }} onPointerOut={() => useGame.getState().setTip(null)} />
      <lineSegments geometry={lines[0]}><lineBasicMaterial color="#6f93c9" transparent opacity={game.research.known.includes("hyperspace") ? 0.5 : 0.16} depthWrite={false} /></lineSegments>
      <lineSegments geometry={lines[1]}><lineBasicMaterial color="#c58af9" transparent opacity={0.9} /></lineSegments>
      <lineSegments geometry={lines[2]}><lineBasicMaterial color="#ff5a5a" transparent opacity={0.95} depthTest={false} /></lineSegments>
      <points geometry={dust}><pointsMaterial color="#5f7fb8" size={1.6} sizeAttenuation={false} transparent opacity={0.28} depthWrite={false} /></points>
      {sel && <mesh ref={ring} position={[sel.x, 0, sel.y]}><torusGeometry args={[3.2, 0.12, 6, 6]} /><meshBasicMaterial color="#ffd978" /></mesh>}
      {beyond.map(b => <group key={"gal" + b.id} position={[b.x, -2, b.y]} onClick={e => { e.stopPropagation(); if (e.delta <= 5) useGame.getState().viewGalaxy(b.id); }}
        {...hoverTip(() => ({ title: b.name, kind: "Another galaxy", lines: [b.known ? "Click to look at its map." : "Nothing there has been found yet. Chart the star with the rift on this side of the galaxy.", "Ships reach it through the rift, not by flying across."] }))}>
        <mesh rotation-x={-Math.PI / 2}><circleGeometry args={[20, 40]} /><meshBasicMaterial color={b.known ? "#9fc0ff" : "#5a6a90"} transparent opacity={0.16} blending={THREE.AdditiveBlending} depthWrite={false} fog={false} /></mesh>
        <mesh rotation-x={-Math.PI / 2} position-y={0.2}><circleGeometry args={[9, 32]} /><meshBasicMaterial color={b.known ? "#e8f0ff" : "#8090b0"} transparent opacity={0.3} blending={THREE.AdditiveBlending} depthWrite={false} fog={false} /></mesh>
      </group>)}
      {rifts.map(s => <mesh key={"rift" + s.id} position={[s.x, 0.3, s.y]} rotation-x={Math.PI / 2} onDoubleClick={e => { e.stopPropagation(); useGame.getState().viewGalaxy(galaxyOf(game.systems[s.rift!])); }}
        {...hoverTip(() => ({ title: "Intergalactic rift", kind: s.name, lines: [`Leads to ${game.systems[s.rift!].name} in ${galaxyName(game, galaxyOf(game.systems[s.rift!]))}.`, "Order ships to that star and they cross here. Double-click to look at that galaxy."] }))}><torusGeometry args={[2.6, 0.22, 8, 28]} /><meshBasicMaterial color="#5df2e0" fog={false} /></mesh>)}
      {rift && <mesh position={[rift.x, 0, rift.y]}><sphereGeometry args={[3.5, 20, 14]} /><meshBasicMaterial color="#ff3df2" transparent opacity={0.35} blending={THREE.AdditiveBlending} depthWrite={false} /></mesh>}
      <Starfield />
    </group>
  );
}
