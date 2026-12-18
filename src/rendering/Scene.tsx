import * as THREE from "three";
import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { MapControls } from "@react-three/drei";
import { useGame } from "../state/store";
import { districtAllowed } from "../engine/economy/economy";
import { surfaceView, type WorldKind } from "../engine/types";
import { buildField } from "./field";
import { Clouds, developedKey, Nature, Rivers, Roads, Terrain, Water } from "./World";
import { CityLabels, LaunchFx, Overlays, Settlements } from "./Civilization";
import { GalaxyScene, SystemScene } from "./Space";
import { LabelProjector } from "./labels";

type Controls = { target: THREE.Vector3; update(): void; minDistance: number; maxDistance: number };
const SKY: Record<WorldKind, string> = { terran: "#a9c6e2", ring: "#a9c6e2", ocean: "#9cc4e4", barren: "#04060b", desert: "#d7b089", ice: "#cfe0ee", volcanic: "#3a221c", toxic: "#a3ad6c" };

function Sun({ low }: { low: boolean }) {
  const light = useRef<THREE.DirectionalLight>(null), controls = useThree(s => s.controls) as unknown as Controls | null;
  useFrame(() => { const l = light.current; if (!l || !controls) return; l.position.set(controls.target.x + 26, 40, controls.target.z + 17); l.target.position.copy(controls.target); l.target.updateMatrixWorld(); });
  const size = low ? 2048 : 4096;
  return <directionalLight ref={light} castShadow intensity={3.1} color="#ffeccd" shadow-mapSize={[size, size]} shadow-bias={-0.0005} shadow-normalBias={0.04}><orthographicCamera attach="shadow-camera" args={[-36, 36, 36, -36, 1, 120]} /></directionalLight>;
}

interface RigProps { resetKey: string; start: THREE.Vector3; offset: [number, number, number]; halfW: number; halfH: number; min: number; max: number; zoomDist: number; resolve(tile: number): THREE.Vector3 | null; }
/** Strategy camera shared by every scale: drag to pan, wheel to zoom, right or middle drag to rotate and tilt, WASD and Q/E. */
function CameraRig({ resetKey, start, offset, halfW, halfH, min, max, zoomDist, resolve }: RigProps) {
  const { camera } = useThree(), controls = useThree(s => s.controls) as unknown as Controls | null, focus = useGame(s => s.focus);
  const keys = useRef(new Set<string>()), anim = useRef<{ to: THREE.Vector3; dist: number | null; t: number } | null>(null), started = useRef("");
  useEffect(() => {
    const down = (e: KeyboardEvent) => { const tag = (e.target as HTMLElement)?.tagName; if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return; keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase()), blur = () => keys.current.clear();
    addEventListener("keydown", down); addEventListener("keyup", up); addEventListener("blur", blur);
    return () => { removeEventListener("keydown", down); removeEventListener("keyup", up); removeEventListener("blur", blur); };
  }, []);
  useEffect(() => { if (!controls || started.current === resetKey) return; started.current = resetKey; anim.current = null; controls.minDistance = min; controls.maxDistance = max; controls.target.copy(start); camera.position.set(start.x + offset[0] * 1.9, offset[1] * 1.9, start.z + offset[2] * 1.9); controls.update(); anim.current = { to: start.clone(), dist: Math.hypot(...offset), t: 0 }; }, [controls, resetKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!focus) return; const to = focus.kind === "tile" ? resolve(focus.tile) : new THREE.Vector3(focus.x, 0, focus.z); if (to) anim.current = { to, dist: focus.zoom ? zoomDist : null, t: 0 }; }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const fwd = useMemo(() => new THREE.Vector3(), []), right = useMemo(() => new THREE.Vector3(), []), move = useMemo(() => new THREE.Vector3(), []), off = useMemo(() => new THREE.Vector3(), []), up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  useFrame((_, dt) => {
    if (!controls) return; const k = keys.current, dist = camera.position.distanceTo(controls.target);
    camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize(); right.crossVectors(fwd, up); move.set(0, 0, 0);
    if (k.has("w") || k.has("arrowup")) move.add(fwd); if (k.has("s") || k.has("arrowdown")) move.sub(fwd); if (k.has("d") || k.has("arrowright")) move.add(right); if (k.has("a") || k.has("arrowleft")) move.sub(right);
    if (move.lengthSq() > 0) { move.normalize().multiplyScalar(dt * dist * 0.9); controls.target.add(move); camera.position.add(move); anim.current = null; }
    const spin = (k.has("q") ? 1 : 0) - (k.has("e") ? 1 : 0);
    if (spin) { off.copy(camera.position).sub(controls.target).applyAxisAngle(up, spin * dt * 1.4); camera.position.copy(controls.target).add(off); }
    const a = anim.current;
    if (a) { a.t = Math.min(1, a.t + dt * 1.3); const ease = Math.min(1, dt * 4.5);
      move.copy(a.to).sub(controls.target).multiplyScalar(ease); controls.target.add(move); camera.position.add(move);
      if (a.dist !== null) { off.copy(camera.position).sub(controls.target); off.setLength(off.length() + (a.dist - off.length()) * Math.min(1, dt * 3.5)); camera.position.copy(controls.target).add(off); }
      if (a.t >= 1) anim.current = null; }
    const cx = THREE.MathUtils.clamp(controls.target.x, -halfW, halfW), cz = THREE.MathUtils.clamp(controls.target.z, -halfH, halfH);
    if (cx !== controls.target.x || cz !== controls.target.z) { camera.position.x += cx - controls.target.x; camera.position.z += cz - controls.target.z; controls.target.x = cx; controls.target.z = cz; }
  });
  return <MapControls makeDefault enableDamping dampingFactor={0.14} minDistance={min} maxDistance={max} minPolarAngle={0.15} maxPolarAngle={1.25} zoomToCursor screenSpacePanning={false}
    mouseButtons={{ LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE }} touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE }} />;
}

function SurfaceScene({ low }: { low: boolean }) {
  const game = useGame(s => s.game), worldId = useGame(s => s.world), selected = useGame(s => s.selectedTile), hover = useGame(s => s.hoverTile), layer = useGame(s => s.layer), placing = useGame(s => s.placing);
  const view = useMemo(() => surfaceView(game, worldId), [game, worldId]);
  const field = useMemo(() => buildField(view), [view.seed, worldId, Math.floor(view.terraform * 20)]); // eslint-disable-line react-hooks/exhaustive-deps
  const devKey = useMemo(() => developedKey(view) + Math.floor(view.terraform * 200), [view]);
  const placingFor = selected !== null ? view.tiles[selected]?.owner ?? null : null, wet = view.kind === "terran" || view.kind === "ocean" || view.kind === "ring", sky = SKY[view.kind];
  const home = view.settlements[0]?.tile ?? Math.floor(view.tiles.length / 2 + view.cols / 2);
  const onPick = (tile: number) => {
    const st = useGame.getState(), w = st.game.worlds[st.world];
    if (st.placing) { const owner = st.selectedTile !== null ? w.tiles[st.selectedTile].owner : null;
      if (owner !== null && owner >= 0 && w.tiles[tile].owner === owner && districtAllowed(w, tile, st.placing, st.game.research.known)) { if (st.dispatch({ type: "queueDistrict", world: w.id, settlement: owner, district: st.placing, tile })) st.setPlacing(null); }
      else st.say("Pick one of the highlighted tiles, or press Escape to cancel."); return; }
    st.select(tile);
  };
  return (
    <>
      <color attach="background" args={[sky]} /><fog attach="fog" args={[sky, view.kind === "barren" ? 120 : 70, view.kind === "barren" ? 400 : 190]} />
      <hemisphereLight args={[view.kind === "barren" ? "#8a93a8" : "#d4e6ff", view.kind === "desert" ? "#8a5a3a" : "#5a6a42", view.kind === "barren" ? 0.45 : 0.9]} /><Sun low={low} />
      <CameraRig resetKey={"surface" + worldId + game.seed} start={new THREE.Vector3(field.cx[home], 0.3, field.cz[home])} offset={[-3, 16, 11]} halfW={field.halfW} halfH={field.halfH} min={5} max={85} zoomDist={15} resolve={t => (field.cx[t] === undefined ? null : new THREE.Vector3(field.cx[t], Math.max(0, field.cy[t]), field.cz[t]))} />
      <Terrain field={field} game={view} devKey={devKey} onPick={onPick} onFocus={t => useGame.getState().focusTile(t, true)} onHover={t => useGame.getState().setHover(t)} />
      {wet && <Water field={field} game={view} />}{wet && <Rivers field={field} game={view} />}<Roads field={field} game={view} />
      <Nature field={field} game={view} devKey={devKey} /><Settlements field={field} game={view} /><CityLabels field={field} game={view} /><LaunchFx field={field} game={view} />
      {view.kind !== "barren" && <Clouds field={field} />}
      <Overlays field={field} game={view} layer={layer} selected={selected} hover={hover} placing={placing} placingFor={placingFor} />
    </>
  );
}
function SystemRoot() {
  const game = useGame(s => s.game), system = useGame(s => s.system);
  return (<><color attach="background" args={["#03050a"]} /><fog attach="fog" args={["#03050a", 300, 900]} />
    <CameraRig resetKey={"system" + system + game.seed} start={new THREE.Vector3(0, 0, 0)} offset={[0, 30, 40]} halfW={70} halfH={70} min={6} max={190} zoomDist={14} resolve={() => null} />
    <SystemScene game={game} systemId={system} /></>);
}
function GalaxyRoot() {
  const game = useGame(s => s.game), system = useGame(s => s.system), s = game.systems[system];
  return (<><color attach="background" args={["#020308"]} /><fog attach="fog" args={["#020308", 400, 1200]} />
    <CameraRig resetKey={"galaxy" + game.seed} start={new THREE.Vector3(s.x, 0, s.y)} offset={[0, 150, 80]} halfW={125} halfH={125} min={14} max={360} zoomDist={45} resolve={() => null} />
    <GalaxyScene game={game} /></>);
}
export function Scene() {
  const low = useGame(s => s.lowQuality), scale = useGame(s => s.scale);
  return (
    <Canvas shadows="soft" dpr={low ? 1 : [1, 2]} camera={{ fov: 36, near: 0.5, far: 1600, position: [0, 20, 24] }} gl={{ antialias: true, powerPreference: "high-performance" }}>
      {scale === "surface" ? <SurfaceScene low={low} /> : scale === "system" ? <SystemRoot /> : <GalaxyRoot />}
      <LabelProjector />
    </Canvas>
  );
}
