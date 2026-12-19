// The 3D view of the fleet lab: star, planets with owner rings and stations, detailed ships, order lines, and the
// end-of-turn playback (flight, then the battle: shots, damage, explosions, captures, planets changing hands).
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Billboard, Line, OrbitControls, Stars } from "@react-three/drei";
import { shipModel, stationModel, type Era } from "../../src/rendering/shipModels2";
import type { Fight, Lab, LabShip, Planet } from "./model";

export const SIDE_COLOR = { you: "#f0c766", foe: "#ff5d5d" };
const WEAPON_COLOR: Record<string, string> = { kinetic: "#ffe08a", missiles: "#ff9a4a", laser: "#7fe7ff", plasma: "#8cff9a", antimatter: "#ff7aff" };
const geoCache = new Map<string, ReturnType<typeof shipModel>>();
const modelFor = (hull: string, era: Era) => { const k = hull + era; if (!geoCache.has(k)) geoCache.set(k, hull === "station" ? stationModel(era) : shipModel(hull, era)); return geoCache.get(k)!; };
const SCALE = 0.95;

/** Playback of one end of turn: 0..1 flight, then battle rounds. */
export interface Playback { from: Lab; to: Lab; t0: number; }
export const FLIGHT = 1.3, ROUND = 0.95;
export const playbackLength = (p: Playback) => FLIGHT + Math.max(0, ...p.to.fights.map(f => f.log.hpAfterRound.length)) * ROUND + (p.to.fights.length ? 1.4 : 0.2);

export const stationPos = (p: Planet, i: number, n: number) => { const a = (i / Math.max(1, n)) * Math.PI * 2 + 0.6; return { x: p.x + Math.cos(a) * (p.r + 1.3), z: p.z + Math.sin(a) * (p.r + 1.3) }; };

function ShipMesh({ s, era, selected, hovered, pos, color, onDown, onOver, onOut, heading, hpShown }: { s: LabShip; era: Era; selected: boolean; hovered: boolean; pos: THREE.Vector3; color: string; heading: number; hpShown: number;
  onDown: (e: ThreeEvent<PointerEvent>) => void; onOver: () => void; onOut: () => void }) {
  const m = modelFor(s.hull, era), hullMat = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.38 }), []), trimMat = useMemo(() => new THREE.MeshBasicMaterial({ vertexColors: true, color, toneMapped: false }), [color]);
  const g = useRef<THREE.Group>(null);
  useFrame(() => { if (g.current) { g.current.position.copy(pos); g.current.rotation.y = THREE.MathUtils.lerp(g.current.rotation.y, heading, 0.15); } });
  const alive = hpShown > 0;
  return (
    <group ref={g} position={pos} rotation={[0, heading, 0]} visible={alive}>
      <group scale={SCALE} onPointerDown={onDown} onPointerOver={e => { e.stopPropagation(); onOver(); }} onPointerOut={onOut}>
        <mesh geometry={m.hull} material={hullMat} castShadow />
        <mesh geometry={m.trim} material={trimMat} />
        {/* an invisible, larger hit area so small ships are easy to grab */}
        <mesh visible={false}><sphereGeometry args={[Math.max(0.7, m.length * 0.55), 8, 6]} /></mesh>
      </group>
      {/* a ring in the side's colour under every ship; brighter when selected or hovered */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.25, 0]}><ringGeometry args={[m.length * SCALE * 0.6, m.length * SCALE * 0.6 + (selected ? 0.12 : 0.06), 32]} /><meshBasicMaterial color={selected ? "#ffffff" : color} transparent opacity={selected ? 0.95 : hovered ? 0.8 : 0.45} toneMapped={false} /></mesh>
      {/* HP bar */}
      <Billboard position={[0, 1.1, 0]}>
        <mesh><planeGeometry args={[1, 0.11]} /><meshBasicMaterial color="#1a2030" transparent opacity={0.7} depthTest={false} /></mesh>
        <mesh position={[-(1 - hpShown / 100) / 2, 0, 0.001]} scale={[Math.max(0.001, hpShown / 100), 1, 1]}><planeGeometry args={[1, 0.09]} /><meshBasicMaterial color={hpShown > 50 ? (s.side === "you" ? "#7fd6a0" : "#ff9b8b") : hpShown > 25 ? "#e2b24a" : "#ff5d5d"} depthTest={false} /></mesh>
      </Billboard>
    </group>
  );
}

function PlanetMesh({ p, owner, siege, onDown, onOver, onOut, flash }: { p: Planet; owner: Planet["owner"]; siege: number; flash: number; onDown: (e: ThreeEvent<PointerEvent>) => void; onOver: () => void; onOut: () => void }) {
  const ring = owner ? SIDE_COLOR[owner] : "#5d6b82";
  return (
    <group position={[p.x, 0, p.z]}>
      <mesh onPointerDown={onDown} onPointerOver={e => { e.stopPropagation(); onOver(); }} onPointerOut={onOut} castShadow receiveShadow><sphereGeometry args={[p.r, 40, 28]} /><meshStandardMaterial color={p.color} roughness={0.85} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[p.r + 0.35, p.r + 0.5, 64]} /><meshBasicMaterial color={ring} transparent opacity={0.85} toneMapped={false} /></mesh>
      {siege > 0 && <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[p.r + 0.6, p.r + 0.75, 64, 1, 0, (siege / 2) * Math.PI * 2]} /><meshBasicMaterial color="#f0c766" toneMapped={false} /></mesh>}
      {flash > 0 && <mesh scale={1 + (1 - flash) * 2.5}><sphereGeometry args={[p.r * 1.05, 24, 16]} /><meshBasicMaterial color="#ffe6a8" transparent opacity={flash * 0.6} toneMapped={false} /></mesh>}
    </group>
  );
}

function Station({ x, z, era, color, hp }: { x: number; z: number; era: Era; color: string; hp: number }) {
  const m = modelFor("station", era), r = useRef<THREE.Group>(null);
  useFrame((_, dt) => { if (r.current) r.current.rotation.y += dt * 0.3; });
  if (hp <= 0) return null;
  return <group ref={r} position={[x, 0.2, z]} scale={0.55}><mesh geometry={m.hull}><meshStandardMaterial vertexColors metalness={0.5} roughness={0.4} /></mesh><mesh geometry={m.trim}><meshBasicMaterial vertexColors color={color} toneMapped={false} /></mesh></group>;
}

/** Shots, damage numbers and explosions for the fights of a playback, drawn each frame from the clock. */
function BattleFx({ play, posOf, clock }: { play: Playback; posOf: (side: "a" | "b", f: Fight, i: number) => THREE.Vector3 | null; clock: React.MutableRefObject<number> }) {
  const group = useRef<THREE.Group>(null), { scene } = useThree();
  const fx = useMemo(() => {
    const items: { from: THREE.Vector3; to: THREE.Vector3; start: number; color: string; kill: boolean; dmg: number }[] = [];
    for (const f of play.to.fights) for (const s of f.log.shots) {
      const a = posOf(s.side, f, s.from), b = posOf(s.side === "a" ? "b" : "a", f, s.to); if (!a || !b) continue;
      items.push({ from: a.clone().setY(0.3), to: b.clone().setY(0.3), start: FLIGHT + s.round * ROUND + (s.from % 6) * 0.07 + (s.side === "b" ? 0.05 : 0), color: WEAPON_COLOR[s.weapon ?? "kinetic"] ?? "#ffe08a", kill: s.kill, dmg: s.dmg });
    }
    return items;
  }, [play, posOf]);
  const objs = useMemo(() => fx.map(f => {
    const bolt = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: f.color, toneMapped: false }));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 6), new THREE.MeshBasicMaterial({ color: f.color, transparent: true, toneMapped: false }));
    const boom = new THREE.Mesh(new THREE.SphereGeometry(f.kill ? 1.4 : 0.4, 16, 12), new THREE.MeshBasicMaterial({ color: f.kill ? "#ffb35a" : "#ffe6a8", transparent: true, toneMapped: false }));
    bolt.visible = beam.visible = boom.visible = false; return { bolt, beam, boom };
  }), [fx]);
  useEffect(() => { const g = group.current!; for (const o of objs) g.add(o.bolt, o.beam, o.boom); return () => { for (const o of objs) { g.remove(o.bolt, o.beam, o.boom); o.bolt.geometry.dispose(); o.beam.geometry.dispose(); o.boom.geometry.dispose(); } }; }, [objs, scene]);
  const tmp = useMemo(() => new THREE.Vector3(), []), up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  useFrame(() => {
    const t = clock.current;
    fx.forEach((f, i) => {
      const o = objs[i], k = (t - f.start) / 0.35, laser = f.color === WEAPON_COLOR.laser;
      o.bolt.visible = !laser && k > 0 && k < 1; o.beam.visible = laser && k > 0 && k < 0.8;
      if (o.bolt.visible) o.bolt.position.lerpVectors(f.from, f.to, k);
      if (o.beam.visible) { tmp.subVectors(f.to, f.from); const len = tmp.length(); o.beam.position.lerpVectors(f.from, f.to, 0.5); o.beam.scale.set(1, len, 1); o.beam.quaternion.setFromUnitVectors(up, tmp.normalize()); (o.beam.material as THREE.MeshBasicMaterial).opacity = 1 - k; }
      const b = (k - 1) / (f.kill ? 2.2 : 0.8); o.boom.visible = b > 0 && b < 1; if (o.boom.visible) { o.boom.position.copy(f.to); o.boom.scale.setScalar(0.4 + b * (f.kill ? 2.2 : 1)); (o.boom.material as THREE.MeshBasicMaterial).opacity = (1 - b) * 0.9; }
    });
  });
  return <group ref={group} />;
}

export interface SceneProps {
  lab: Lab; play: Playback | null; era: Era; selected: number[]; hover: { kind: "ship" | "planet"; id: number } | null;
  setHover: (h: SceneProps["hover"]) => void; onShipDown: (s: LabShip, e: ThreeEvent<PointerEvent>) => void; onPlanetDown: (p: Planet, e: ThreeEvent<PointerEvent>) => void;
  onGroundDown: (e: ThreeEvent<PointerEvent>) => void; dragLine: { from: THREE.Vector3; to: THREE.Vector3; hostile: boolean } | null;
  clock: React.MutableRefObject<number>; projector: React.MutableRefObject<((p: THREE.Vector3) => { x: number; y: number }) | null>; groundAt: React.MutableRefObject<((x: number, y: number) => THREE.Vector3 | null) | null>;
}
export function FleetScene(props: SceneProps) {
  const { lab, play, era, selected, hover, setHover, clock } = props, { camera, gl } = useThree();
  // screen <-> world helpers for the DOM layer (box select, drag targets)
  useEffect(() => {
    const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    props.projector.current = (p: THREE.Vector3) => { const v = p.clone().project(camera), r = gl.domElement.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; };
    props.groundAt.current = (x: number, y: number) => { const r = gl.domElement.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera); const out = new THREE.Vector3(); return ray.ray.intersectPlane(plane, out); };
  }, [camera, gl, props.projector, props.groundAt]);
  useFrame((_, dt) => { if (play) clock.current += dt; });
  const t = clock.current, view = play ? play.from : lab;
  // where each ship is drawn: during flight, between the two turns; afterwards, its new spot
  const shipPos = (s: LabShip) => {
    if (!play) return new THREE.Vector3(s.x, 0.3, s.z);
    const after = play.to.ships.find(x => x.id === s.id), k = Math.min(1, t / FLIGHT), e = k * k * (3 - 2 * k);
    const fromS = play.from.ships.find(x => x.id === s.id) ?? s, toX = after ? after.x : (fromS.x + (s.order && "x" in s.order ? 0 : 0)), toZ = after ? after.z : fromS.z;
    return new THREE.Vector3(fromS.x + (toX - fromS.x) * e, 0.3, fromS.z + (toZ - fromS.z) * e);
  };
  const posOf = useMemo(() => (side: "a" | "b", f: Fight, i: number) => {
    const id = (side === "a" ? f.aIds : f.bIds)[i]; if (id === undefined || id === null) return null;
    if (id < 0) { const p = play!.from.planets.find(pl => Math.hypot(pl.x - f.x, pl.z - f.z) < 0.01); if (!p) return null; const sp = stationPos(p, -1 - id, p.stations.length); return new THREE.Vector3(sp.x, 0.2, sp.z); }
    const after = play!.to.ships.find(x => x.id === id) ?? play!.from.ships.find(x => x.id === id); return after ? new THREE.Vector3(after.x, 0.3, after.z) : null;
  }, [play]);
  // HP shown during the battle: from the fight's per-round log
  const hpShown = (s: LabShip) => {
    if (!play) return s.hp; const after = play.to.ships.find(x => x.id === s.id);
    for (const f of play.to.fights) for (const side of ["a", "b"] as const) { const i = (side === "a" ? f.aIds : f.bIds).indexOf(s.id); if (i < 0) continue;
      const r = Math.floor((t - FLIGHT) / ROUND); if (r < 0) return play.from.ships.find(x => x.id === s.id)?.hp ?? s.hp; const rows = f.log.hpAfterRound; return rows.length ? rows[Math.min(r, rows.length - 1)][side][i] : s.hp; }
    return t < FLIGHT ? s.hp : after?.hp ?? 0;
  };
  const sideNow = (s: LabShip) => { if (!play) return s.side; const after = play.to.ships.find(x => x.id === s.id); return after && t > playbackLength(play) - 1.2 ? after.side : s.side; };
  const heading = (s: LabShip) => { const o = s.order; if (!o) return s.side === "you" ? Math.PI / 2 : -Math.PI / 2; const goal = o.kind === "move" ? o : o.kind === "attackShips" ? view.ships.find(x => x.id === o.target) : view.planets[(o as { planet: number }).planet]; return goal ? Math.atan2(goal.x - s.x, goal.z - s.z) : 0; };
  const planets = play && t > FLIGHT ? play.to.planets : view.planets;
  return (
    <>
      <color attach="background" args={["#02040a"]} /><Stars radius={140} depth={50} count={2500} factor={3} fade />
      <ambientLight intensity={0.25} /><pointLight position={[0, 2, 0]} intensity={600} distance={0} decay={1.6} color="#fff1d6" castShadow /><directionalLight position={[20, 30, 10]} intensity={0.6} />
      <mesh><sphereGeometry args={[2.6, 40, 30]} /><meshBasicMaterial color="#ffe9b0" toneMapped={false} /></mesh>
      <mesh scale={1.6}><sphereGeometry args={[2.6, 32, 24]} /><meshBasicMaterial color="#ffb347" transparent opacity={0.12} toneMapped={false} /></mesh>
      {view.planets.map(p => <mesh key={"o" + p.id} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[Math.hypot(p.x, p.z) - 0.02, Math.hypot(p.x, p.z) + 0.02, 128]} /><meshBasicMaterial color="#2a3550" transparent opacity={0.6} /></mesh>)}
      <mesh rotation={[-Math.PI / 2, 0, 0]} onPointerDown={props.onGroundDown}><planeGeometry args={[400, 400]} /><meshBasicMaterial visible={false} /></mesh>
      {planets.map(p => { const taken = play?.to.taken?.includes(p.id) && t > FLIGHT ? Math.max(0, 1 - (t - (playbackLength(play) - 1.4)) / 1.2) : 0;
        return <group key={p.id}><PlanetMesh p={p} owner={p.owner} siege={p.siege} flash={taken} onDown={e => props.onPlanetDown(p, e)} onOver={() => setHover({ kind: "planet", id: p.id })} onOut={() => setHover(null)} />
          {p.stations.map((hp, i) => { const sp = stationPos(p, i, p.stations.length), shown = play ? hpOfStation(play, p, i, t) : hp; return <Station key={i} x={sp.x} z={sp.z} era={era} color={p.owner ? SIDE_COLOR[p.owner] : "#999"} hp={shown} />; })}</group>; })}
      {view.ships.map(s => <ShipMesh key={s.id} s={s} era={era} selected={selected.includes(s.id)} hovered={hover?.kind === "ship" && hover.id === s.id} pos={shipPos(s)} color={SIDE_COLOR[sideNow(s)]} heading={heading(s)} hpShown={hpShown(s)}
        onDown={e => props.onShipDown(s, e)} onOver={() => setHover({ kind: "ship", id: s.id })} onOut={() => setHover(null)} />)}
      {!play && lab.ships.filter(s => s.order && s.side === "you").map(s => { const o = s.order!, goal = o.kind === "move" ? o : o.kind === "attackShips" ? lab.ships.find(x => x.id === o.target) : lab.planets[(o as { planet: number }).planet]; if (!goal) return null;
        return <Line key={"l" + s.id} points={[[s.x, 0.3, s.z], [goal.x, 0.3, goal.z]]} color={o.kind === "move" || o.kind === "orbit" ? "#f0c766" : "#ff6b6b"} lineWidth={1.5} dashed dashSize={0.5} gapSize={0.35} transparent opacity={0.8} />; })}
      {props.dragLine && <Line points={[props.dragLine.from, props.dragLine.to]} color={props.dragLine.hostile ? "#ff6b6b" : "#f0c766"} lineWidth={2.5} dashed dashSize={0.6} gapSize={0.3} />}
      {play && <BattleFx play={play} posOf={posOf} clock={clock} />}
      {play && play.to.fights.flatMap(f => f.captured).map(id => { const s = play.to.ships.find(x => x.id === id); if (!s || t < playbackLength(play) - 1.4) return null; const k = Math.min(1, (t - (playbackLength(play) - 1.4)) / 1.2);
        return <mesh key={"tb" + id} position={[s.x, 2.5, s.z]} scale={[1, 4.4, 1]}><cylinderGeometry args={[0.15, 0.6, 1, 16, 1, true]} /><meshBasicMaterial color="#f0c766" transparent opacity={(1 - k) * 0.5} side={THREE.DoubleSide} toneMapped={false} /></mesh>; })}
      <OrbitControls makeDefault enableDamping mouseButtons={{ LEFT: undefined as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }} minDistance={10} maxDistance={90} maxPolarAngle={1.35} />
    </>
  );
}
function hpOfStation(play: Playback, p: Planet, i: number, t: number) {
  const f = play.to.fights.find(x => Math.hypot(x.x - p.x, x.z - p.z) < 0.01); const before = play.from.planets[p.id]?.stations[i] ?? 0;
  if (!f) return t > FLIGHT ? (play.to.planets[p.id]?.stations[i] ?? 0) : before;
  for (const side of ["a", "b"] as const) { const k = (side === "a" ? f.aIds : f.bIds).indexOf(-1 - i); if (k < 0) continue; const r = Math.floor((t - FLIGHT) / ROUND); if (r < 0) return before; const rows = f.log.hpAfterRound; return rows.length ? rows[Math.min(r, rows.length - 1)][side][k] : before; }
  return before;
}
