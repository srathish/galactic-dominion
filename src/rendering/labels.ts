import * as THREE from "three";
import { useFrame } from "@react-three/fiber";

/** Positions of things that carry a name plate. Scenes fill this each frame; the projector pins the matching DOM elements. */
export const labelPos = new Map<string, THREE.Vector3>();
const v = new THREE.Vector3();
export function LabelProjector() {
  useFrame(({ camera, size }) => {
    const layer = document.getElementById("labels"); if (!layer) return;
    for (const el of Array.from(layer.children) as HTMLElement[]) {
      const p = labelPos.get(el.dataset.key ?? ""); if (!p) { el.style.display = "none"; continue; }
      v.copy(p).project(camera);
      // NDC z outside [-1, 1] is behind the camera or past the far plane. Closer plates stack above farther ones.
      // The index stays inside the .labels layer (isolation: isolate). HUD chrome is a later stacking context.
      const show = v.z > -1 && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
      el.style.display = show ? "flex" : "none";
      if (show) { el.style.zIndex = String(20 - Math.round((v.z + 1) * 9)); el.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px)`; }
    }
  });
  return null;
}
