// Dragging ships to a destination. Press on one of your ships (on the map or in a list) and drag: once the pointer
// has moved a few pixels the drag starts, the camera stops panning, and the world or star nearest the pointer on
// screen becomes the target. Scroll while dragging to zoom out to the galaxy and drop on another star.
// Releasing gives the order; Escape cancels. A right-click on a world or star sends the selected ships there.
import { useEffect } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { useGame } from "../state/store";
import { bodyWorld, starWorld, systemStarWorld } from "./Space";

let armed: { ships: number[]; x: number; y: number } | null = null;
/** Called on pointer down over a ship: the drag begins only if the pointer then moves. */
export function armDrag(ships: number[], x: number, y: number) { armed = ships.length ? { ships, x, y } : null; }

const v = new THREE.Vector3(), PICK = 70;
export function ShipDrag() {
  const { camera, gl } = useThree(), controls = useThree(s => s.controls) as unknown as { enabled: boolean } | null;
  useEffect(() => {
    const rect = () => gl.domElement.getBoundingClientRect();
    /** The world or star whose drawn position is nearest the pointer, within PICK pixels. */
    const pick = (cx: number, cy: number): { sys: number; body: number | null } | null => {
      const st = useGame.getState(), g = st.game, r = rect(); let best: { sys: number; body: number | null } | null = null, bd = PICK;
      const test = (p: THREE.Vector3, t: { sys: number; body: number | null }, slack = 0) => {
        v.copy(p).project(camera); if (v.z > 1) return; const x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height, d = Math.hypot(x - cx, y - cy) - slack;
        if (d < bd) { bd = d; best = t; }
      };
      if (st.scale === "system") {
        for (const id of g.systems[st.system].bodies) { const b = g.bodies[id], p = bodyWorld.get(id); if (b.type !== "belt" && p) test(p, { sys: st.system, body: id }); }
        test(systemStarWorld, { sys: st.system, body: null }, 18);
      } else if (st.scale === "galaxy") {
        for (const s of g.systems) { const p = starWorld.get(s.id); if (s.seen && p) test(p, { sys: s.id, body: null }); }
      }
      // a name plate under the pointer wins
      const el = document.elementFromPoint(cx, cy)?.closest?.("[data-key]") as HTMLElement | null, key = el?.dataset.key ?? "";
      if (/^b\d+$/.test(key)) { const id = +key.slice(1); return { sys: g.bodies[id].system, body: id }; }
      if (/^s\d+$/.test(key)) return { sys: +key.slice(1), body: null };
      return best;
    };
    const move = (e: PointerEvent) => {
      const st = useGame.getState();
      if (!st.drag && armed && Math.hypot(e.clientX - armed.x, e.clientY - armed.y) > 7) { st.setDrag({ ships: armed.ships, x0: armed.x, y0: armed.y, x: e.clientX, y: e.clientY }); st.setTip(null); if (controls) controls.enabled = false; }
      const d = useGame.getState().drag; if (!d) return;
      st.setDrag({ ...d, x: e.clientX, y: e.clientY }); st.setDragTarget(pick(e.clientX, e.clientY));
    };
    const end = () => {
      armed = null; const st = useGame.getState(), d = st.drag; if (!d) return;
      const t = st.dragTarget; st.setDrag(null); st.setDragTarget(null); if (controls) controls.enabled = true;
      if (t) st.orderShips(d.ships, t.sys, t.body);
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && useGame.getState().drag) { e.stopImmediatePropagation(); armed = null; useGame.getState().setDrag(null); useGame.getState().setDragTarget(null); if (controls) controls.enabled = true; } };
    // right-drag rotates the camera, so only a right-click that stays put gives an order
    let rightAt: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => { if (e.button === 2) rightAt = { x: e.clientX, y: e.clientY }; };
    const context = (e: MouseEvent) => {
      const st = useGame.getState(); if (st.scale === "surface" || !st.selectedShips.length) return;
      if (!rightAt || Math.hypot(e.clientX - rightAt.x, e.clientY - rightAt.y) > 6) { e.preventDefault(); return; }
      if (!(e.target as HTMLElement)?.closest?.("canvas, #labels")) return;
      const t = pick(e.clientX, e.clientY); if (!t) return; e.preventDefault(); st.orderShips(st.selectedShips, t.sys, t.body);
    };
    addEventListener("pointerdown", down, true); addEventListener("pointermove", move); addEventListener("pointerup", end); addEventListener("pointercancel", end); addEventListener("keydown", key, true); addEventListener("contextmenu", context);
    return () => { removeEventListener("pointerdown", down, true); removeEventListener("pointermove", move); removeEventListener("pointerup", end); removeEventListener("pointercancel", end); removeEventListener("keydown", key, true); removeEventListener("contextmenu", context); };
  }, [camera, gl, controls]);
  return null;
}
