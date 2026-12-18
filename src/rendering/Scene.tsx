import * as THREE from "three";
import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { MapControls } from "@react-three/drei";
import { ShipDrag } from "./ShipDrag";
import { useGame } from "../state/store";
import { districtAllowed } from "../engine/economy/economy";
import { explorationReach } from "../engine/space/space";
import { surfaceView, type WorldKind } from "../engine/types";
import { buildField } from "./field";
import { Clouds, developedKey, Nature, Rivers, Roads, Terrain, Water } from "./World";
import { CityLabels, LaunchFx, Overlays, Settlements } from "./Civilization";
import { bodyWorld, GalaxyScene, starWorld, SystemScene } from "./Space";
import { LabelProjector } from "./labels";
import { altitudeDistance, contentScale, GALAXY_SWITCH, lodBlend, pinchAltitudeDelta, SURFACE_SWITCH, systemCenterT, zoomCeiling, zoomFrame } from "./zoom";

type Controls = { target: THREE.Vector3; update(): void; minDistance: number; maxDistance: number };
const SKY: Record<WorldKind, string> = { terran: "#a9c6e2", ring: "#a9c6e2", ocean: "#9cc4e4", barren: "#04060b", desert: "#d7b089", ice: "#cfe0ee", volcanic: "#3a221c", toxic: "#a3ad6c" };

function Sun({ low }: { low: boolean }) {
  const light = useRef<THREE.DirectionalLight>(null), controls = useThree(s => s.controls) as unknown as Controls | null;
  useFrame(() => { const l = light.current; if (!l || !controls) return; l.position.set(controls.target.x + 30, 52, controls.target.z + 20); l.target.position.copy(controls.target); l.target.updateMatrixWorld(); });
  const size = low ? 2048 : 4096;
  // Wide enough that Earth's edges stay inside the shadow map when the view pulls back.
  return <directionalLight ref={light} castShadow intensity={2.45} color="#fff0d4" shadow-mapSize={[size, size]} shadow-bias={-0.0004} shadow-normalBias={0.045}><orthographicCamera attach="shadow-camera" args={[-110, 110, 110, -110, 0.5, 280]} /></directionalLight>;
}

function ZoomLayer({ scale, mode, children }: { scale: number; mode: "world" | "local"; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current; if (!g) return;
    const S = Math.max(0.001, scale), p = zoomFrame;
    if (mode === "world" && S > 0.995) { g.position.set(0, 0, 0); g.scale.set(1, 1, 1); return; }
    g.scale.setScalar(S);
    if (mode === "world") g.position.set(p.x * (1 - S), p.y * (1 - S), p.z * (1 - S));
    else g.position.set(p.x, p.y, p.z);
  });
  return <group ref={ref}>{children}</group>;
}

interface RigProps { resetKey: string; start: THREE.Vector3; offset: [number, number, number]; halfW: number; halfH: number; resolve(tile: number): THREE.Vector3 | null; }
/** One camera for every scale. The wheel changes altitude; distance follows a logarithmic curve. Pan and orbit stay free. */
function CameraRig({ resetKey, start, offset, halfW, halfH, resolve }: RigProps) {
  const { camera: cam, gl } = useThree(), camera = cam as THREE.PerspectiveCamera, controls = useThree(s => s.controls) as unknown as Controls | null, focus = useGame(s => s.focus);
  const keys = useRef(new Set<string>()), anim = useRef<{ to: THREE.Vector3; t: number } | null>(null), started = useRef("");
  useEffect(() => {
    const down = (e: KeyboardEvent) => { const tag = (e.target as HTMLElement)?.tagName; if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return; keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase()), blur = () => keys.current.clear();
    addEventListener("keydown", down); addEventListener("keyup", up); addEventListener("blur", blur);
    return () => { removeEventListener("keydown", down); removeEventListener("keyup", up); removeEventListener("blur", blur); };
  }, []);
  useEffect(() => {
    const el = gl.domElement;
    let pinch = 0;
    const gap = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const st = useGame.getState();
      const step = Math.min(0.16, Math.abs(e.deltaY) / 650) || 0.06;
      // Scrolling in from space heads for the planet under the cursor, not always the home world.
      // Scrolling in heads for the star or planet under the cursor.
      if (e.deltaY < 0 && st.altitude >= SURFACE_SWITCH) {
        const galaxy = st.altitude >= GALAXY_SWITCH, pool = galaxy ? starWorld : bodyWorld;
        const r = el.getBoundingClientRect(), mx = ((e.clientX - r.left) / r.width) * 2 - 1, my = -((e.clientY - r.top) / r.height) * 2 + 1, pv = new THREE.Vector3();
        let best: number | null = null, bd = galaxy ? 0.22 : 0.3;
        for (const [id, w] of pool) { pv.copy(w).project(camera); if (pv.z < -1 || pv.z > 1) continue; const d = Math.hypot(pv.x - mx, (pv.y - my) * (r.height / r.width)); if (d < bd) { bd = d; best = id; } }
        if (best !== null) {
          if (galaxy) { if (st.focusSystem !== best) { st.setFocusSystem(best); const w = starWorld.get(best)!; anim.current = { to: new THREE.Vector3(w.x, 0, w.z), t: 0 }; } }
          else st.setFocusBody(best);
        }
      }
      st.setAltitude(st.altitude + Math.sign(e.deltaY) * step);
    };
    // MapControls keeps enableZoom off so its dolly cannot fight the altitude lock. A two-finger pinch writes altitude directly.
    const onTouchStart = (e: TouchEvent) => { if (e.touches.length === 2) pinch = gap(e); };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || pinch <= 0) return;
      e.preventDefault();
      const dist = gap(e), step = pinchAltitudeDelta(pinch, dist); pinch = dist;
      if (step === 0) return;
      const st = useGame.getState();
      st.setAltitude(st.altitude + step);
    };
    const onTouchEnd = (e: TouchEvent) => { if (e.touches.length < 2) pinch = 0; };
    el.addEventListener("wheel", onWheel, { passive: false });
    // Name plates sit on top of the map; scrolling over one should zoom as if over the map beneath it.
    const onPlateWheel = (e: WheelEvent) => { if ((e.target as HTMLElement)?.closest?.("#labels")) onWheel(e); };
    window.addEventListener("wheel", onPlateWheel, { passive: false });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd);
    el.addEventListener("touchcancel", onTouchEnd);
    return () => {
      el.removeEventListener("wheel", onWheel); window.removeEventListener("wheel", onPlateWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [gl]);
  useEffect(() => {
    if (!controls || started.current === resetKey) return;
    started.current = resetKey; anim.current = null; zoomFrame.frozen = false;
    controls.minDistance = 8; controls.maxDistance = 520;
    controls.target.copy(start); zoomFrame.x = start.x; zoomFrame.y = start.y; zoomFrame.z = start.z;
    const dir = new THREE.Vector3(offset[0], offset[1], offset[2]).normalize();
    camera.position.copy(start).add(dir.multiplyScalar(altitudeDistance(useGame.getState().altitude)));
    controls.update();
  }, [controls, resetKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!focus) return;
    const to = focus.kind === "tile" ? resolve(focus.tile) : new THREE.Vector3(focus.x, focus.kind === "point" ? 0 : 0, focus.z);
    if (!to) return;
    anim.current = { to, t: 0 };
    if (focus.zoom) useGame.getState().setAltitude(0.14);
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  // Entering a different star system: the new system is drawn at the anchor point, so bring the camera back over it.
  const systemId = useGame(s => s.system), lastSystem = useRef(systemId);
  useEffect(() => {
    if (!controls || lastSystem.current === systemId) return; lastSystem.current = systemId; anim.current = null;
    const dx = zoomFrame.x - controls.target.x, dz = zoomFrame.z - controls.target.z;
    controls.target.x += dx; controls.target.z += dz; camera.position.x += dx; camera.position.z += dz; controls.update();
  }, [systemId, controls]); // eslint-disable-line react-hooks/exhaustive-deps
  const fwd = useMemo(() => new THREE.Vector3(), []), right = useMemo(() => new THREE.Vector3(), []), move = useMemo(() => new THREE.Vector3(), []), off = useMemo(() => new THREE.Vector3(), []), up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  useFrame((_, dt) => {
    if (!controls) return;
    const st = useGame.getState();
    if (st.altitudeGoal !== null) {
      const next = st.altitude + (st.altitudeGoal - st.altitude) * Math.min(1, dt * 2.5);
      if (Math.abs(st.altitudeGoal - next) < 0.02) st.setAltitude(st.altitudeGoal, true); else st.setAltitude(next, true);
    }
    const alt = useGame.getState().altitude, scales = contentScale(alt);
    const k = keys.current, dist = camera.position.distanceTo(controls.target);
    camera.getWorldDirection(fwd); fwd.y = 0; if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1); fwd.normalize(); right.crossVectors(fwd, up); move.set(0, 0, 0);
    if (k.has("w") || k.has("arrowup")) move.add(fwd); if (k.has("s") || k.has("arrowdown")) move.sub(fwd); if (k.has("d") || k.has("arrowright")) move.add(right); if (k.has("a") || k.has("arrowleft")) move.sub(right);
    if (move.lengthSq() > 0) { move.normalize().multiplyScalar(dt * dist * 0.9); controls.target.add(move); camera.position.add(move); anim.current = null; }
    const spin = (k.has("q") ? 1 : 0) - (k.has("e") ? 1 : 0);
    if (spin) { off.copy(camera.position).sub(controls.target).applyAxisAngle(up, spin * dt * 1.4); camera.position.copy(controls.target).add(off); }
    const a = anim.current;
    if (a) {
      a.t = Math.min(1, a.t + dt * 1.3); const ease = Math.min(1, dt * 4.5);
      move.copy(a.to).sub(controls.target).multiplyScalar(ease); controls.target.add(move); camera.position.add(move);
      if (a.t >= 1) anim.current = null;
    }
    if (alt < SURFACE_SWITCH) {
      if (zoomFrame.frozen) {
        const onMap = Math.abs(controls.target.x) <= halfW + 8 && Math.abs(controls.target.z) <= halfH + 8;
        if (!onMap) {
          const destX = Math.abs(zoomFrame.x) <= halfW + 8 ? zoomFrame.x : start.x, destZ = Math.abs(zoomFrame.z) <= halfH + 8 ? zoomFrame.z : start.z;
          camera.position.x += destX - controls.target.x; camera.position.z += destZ - controls.target.z;
          controls.target.x = destX; controls.target.z = destZ;
        }
        zoomFrame.frozen = false;
      }
      const cx = THREE.MathUtils.clamp(controls.target.x, -halfW, halfW), cz = THREE.MathUtils.clamp(controls.target.z, -halfH, halfH);
      if (cx !== controls.target.x || cz !== controls.target.z) { camera.position.x += cx - controls.target.x; camera.position.z += cz - controls.target.z; controls.target.x = cx; controls.target.z = cz; }
      zoomFrame.x = controls.target.x; zoomFrame.y = controls.target.y; zoomFrame.z = controls.target.z;
    } else {
      if (!zoomFrame.frozen) { zoomFrame.x = controls.target.x; zoomFrame.y = controls.target.y; zoomFrame.z = controls.target.z; zoomFrame.frozen = true; }
      const span = alt < 2.25 ? 85 : 170, dx = controls.target.x - zoomFrame.x, dz = controls.target.z - zoomFrame.z, d = Math.hypot(dx, dz);
      if (d > span) {
        const nx = zoomFrame.x + dx * span / d, nz = zoomFrame.z + dz * span / d;
        camera.position.x += nx - controls.target.x; camera.position.z += nz - controls.target.z; controls.target.x = nx; controls.target.z = nz;
      }
    }
    // Lock altitude after pan and orbit. This stays at the default priority: a positive useFrame
    // priority tells R3F to skip its own gl.render, which left the canvas blank.
    off.copy(camera.position).sub(controls.target);
    if (off.lengthSq() < 1e-4) off.set(offset[0], offset[1], offset[2]);
    const altitudeDist = altitudeDistance(useGame.getState().altitude);
    off.setLength(altitudeDist);
    camera.position.copy(controls.target).add(off);
    // Keep depth resolution tight at every altitude. A fixed near of 0.35 against a far of 4000
    // wastes precision once the camera pulls back to the system and the galaxy.
    const near = Math.max(0.08, altitudeDist / 800), far = Math.max(900, altitudeDist * 40);
    if (Math.abs(camera.near - near) > near * 0.05 || Math.abs(camera.far - far) > far * 0.05) {
      camera.near = near; camera.far = far; camera.updateProjectionMatrix();
    }
  });
  return <MapControls makeDefault enableZoom={false} enableDamping dampingFactor={0.14} minDistance={8} maxDistance={520} minPolarAngle={0.15} maxPolarAngle={1.25} zoomToCursor={false} screenSpacePanning={false}
    mouseButtons={{ LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE }} touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE }} />;
}

function Universe({ low }: { low: boolean }) {
  const focusBody = useGame(s => s.focusBody), game = useGame(s => s.game), worldId = useGame(s => s.world), altitude = useGame(s => s.altitude), selected = useGame(s => s.selectedTile), hover = useGame(s => s.hoverTile), layer = useGame(s => s.layer), placing = useGame(s => s.placing);
  const alt = Math.min(altitude, zoomCeiling(explorationReach(game)));
  const blend = lodBlend(alt), scales = contentScale(alt);
  const view = useMemo(() => surfaceView(game, worldId), [game, worldId]);
  const field = useMemo(() => buildField(view), [view.seed, worldId, Math.floor(view.terraform * 20)]); // eslint-disable-line react-hooks/exhaustive-deps
  const devKey = useMemo(() => developedKey(view) + Math.floor(view.terraform * 200), [view]);
  const placingFor = selected !== null ? view.tiles[selected]?.owner ?? null : null;
  const wet = view.kind === "terran" || view.kind === "ocean" || view.kind === "ring", sky = SKY[view.kind];
  const home = view.settlements[0]?.tile ?? Math.floor(view.tiles.length / 2 + view.cols / 2);
  const systemId = useGame(s => s.system), body = game.bodies[view.body], sys = game.systems[systemId] ?? game.systems[body.system];
  const fogColor = useMemo(() => {
    const c = new THREE.Color(sky);
    c.lerp(new THREE.Color("#071018"), 1 - blend.surface);
    c.lerp(new THREE.Color("#020308"), Math.min(1, blend.galaxy * 0.9 + blend.system * 0.55));
    return "#" + c.getHexString();
  }, [sky, alt]); // eslint-disable-line react-hooks/exhaustive-deps
  const fogNear = blend.surface > 0.5 ? 58 : 200 + alt * 30, fogFar = blend.surface > 0.5 ? 188 + alt * 20 : 760 + alt * 180;
  zoomFrame.galaxyScale = scales.galaxy; zoomFrame.systemX = sys.x; zoomFrame.systemZ = sys.y;
  const onPick = (tile: number) => {
    const st = useGame.getState(), w = st.game.worlds[st.world];
    if (st.placing) { const owner = st.selectedTile !== null ? w.tiles[st.selectedTile].owner : null;
      if (owner !== null && owner >= 0 && w.tiles[tile].owner === owner && districtAllowed(w, tile, st.placing, st.game.research.known)) { if (st.dispatch({ type: "queueDistrict", world: w.id, settlement: owner, district: st.placing, tile })) st.setPlacing(null); }
      else st.say("Pick one of the highlighted tiles, or press Escape to cancel."); return; }
    st.select(tile);
  };
  const showSurface = blend.surface > 0.03, showSystem = blend.orbit + blend.system > 0.03, showGalaxy = blend.galaxy > 0.03;
  return (
    <>
      <color attach="background" args={[fogColor]} /><fog attach="fog" args={[fogColor, fogNear, fogFar]} />
      {showSurface && <hemisphereLight args={[view.kind === "barren" ? "#8a93a8" : "#f0e2c8", view.kind === "desert" ? "#8a5a3a" : "#5d6b48", view.kind === "barren" ? 0.4 : 0.72]} />}
      {showSurface && <ambientLight intensity={0.16} color="#fff4e6" />}
      {showSurface && <directionalLight position={[-28, 18, -16]} intensity={0.28} color="#c9d7ef" />}
      {showSurface && <Sun low={low} />}
      <CameraRig resetKey={"view" + worldId + game.seed} start={new THREE.Vector3(field.cx[home], 0.3, field.cz[home])} offset={[-3, 16, 11]} halfW={field.halfW} halfH={field.halfH} resolve={t => (field.cx[t] === undefined ? null : new THREE.Vector3(field.cx[t], Math.max(0, field.cy[t]), field.cz[t]))} />
      {showSurface && (
        <ZoomLayer scale={scales.surface} mode="world">
          <Terrain field={field} game={view} devKey={devKey} onPick={onPick} onFocus={t => useGame.getState().focusTile(t, true)} onHover={t => useGame.getState().setHover(t)} />
          {wet && <Water field={field} game={view} fog={fogColor} />}{wet && <Rivers field={field} game={view} />}<Roads field={field} game={view} />
          <Nature field={field} game={view} devKey={devKey} /><Settlements field={field} game={view} />
          {blend.surface > 0.55 && <CityLabels field={field} game={view} />}
          <LaunchFx field={field} game={view} />
          {view.kind !== "barren" && <Clouds field={field} />}
          <Overlays field={field} game={view} layer={layer} selected={selected} hover={hover} placing={placing} placingFor={placingFor} />
        </ZoomLayer>
      )}
      {showSystem && (
        <ZoomLayer scale={scales.system} mode="local">
          <SystemScene game={game} systemId={sys.id} centerBody={focusBody !== null && game.bodies[focusBody]?.system === sys.id ? focusBody : body.system === sys.id ? view.body : null} centerT={systemCenterT(alt)} showLabels={blend.surface < 0.45 && blend.orbit + blend.system > 0.35} />
        </ZoomLayer>
      )}
      {showGalaxy && (
        <ZoomLayer scale={scales.galaxy} mode="local">
          <group position={[-sys.x, 0, -sys.y]}>
            <GalaxyScene game={game} showLabels={blend.galaxy > 0.55} />
          </group>
        </ZoomLayer>
      )}
    </>
  );
}

/** Draws the scene when nothing else has this frame.
 * R3F skips its own gl.render whenever any useFrame uses a positive priority — that is how
 * EffectComposer takes over the loop. A priority hook that never draws (the altitude lock used to)
 * leaves the canvas transparent, so the page background shows through and the map looks blank.
 * This runs after the priority-0 updates and draws only if no post-process pass already did. */
function PresentFrame() {
  const seen = useRef(0), softened = useRef(false);
  useFrame(({ gl, scene, camera }) => {
    if (gl.info.render.frame !== seen.current) { seen.current = gl.info.render.frame; return; }
    const draw = () => { gl.render(scene, camera); seen.current = gl.info.render.frame; };
    try {
      draw();
    } catch (err) {
      if (softened.current) { console.warn("WebGL present failed.", err); return; }
      softened.current = true;
      console.warn("WebGL present failed; drawing without shadows.", err);
      gl.shadowMap.enabled = false;
      try { draw(); } catch (err2) { console.warn("WebGL present failed.", err2); }
    }
  }, 1);
  return null;
}

export function Scene() {
  const low = useGame(s => s.lowQuality);
  return (
    <Canvas shadows={{ type: THREE.PCFShadowMap }} dpr={low ? 1 : [1, 2]} camera={{ fov: 36, near: 0.35, far: 4000, position: [0, 20, 24] }}
      gl={{ antialias: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: false }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05;
        const el = gl.domElement;
        el.addEventListener("webglcontextlost", e => e.preventDefault());
      }}>
      <Universe low={low} /><ShipDrag />
      <LabelProjector />
      <PresentFrame />
    </Canvas>
  );
}
