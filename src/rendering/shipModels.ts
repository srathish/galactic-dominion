// Ship models for the star system view, built from simple parts so hundreds can be instanced cheaply.
// Each kind has a hull (neutral metal, shaded by vertex colour) and trim (painted in the owner's colour and lit,
// for stripes, windows and engine glow). Ships face +Z, the direction they fly.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Part = [THREE.BufferGeometry, string];
const paint = (geo: THREE.BufferGeometry, color: string) => {
  const g = geo.index ? geo.toNonIndexed() : geo, c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute("color", new THREE.BufferAttribute(a, 3)); g.deleteAttribute("uv"); return g;
};
const merge = (parts: Part[]) => { const g = mergeGeometries(parts.map(([geo, c]) => paint(geo, c)))!; g.computeBoundingSphere(); return g; };
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r1: number, r2: number, len: number, seg: number, x = 0, y = 0, z = 0) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateX(Math.PI / 2).translate(x, y, z);
const cone = (r: number, len: number, seg: number, z = 0) => new THREE.ConeGeometry(r, len, seg).rotateX(Math.PI / 2).translate(0, 0, z);

const HULL = "#c9d1dc", DARK = "#59616e", PANEL = "#2a3d66", GOLD = "#c8a050";
const WHITE = "#ffffff";

export interface ShipModel { hull: THREE.BufferGeometry; trim: THREE.BufferGeometry }

/** Unmanned probe: a small bus, a dish, two solar wings and an antenna. */
function probe(): ShipModel {
  return {
    hull: merge([[cyl(0.16, 0.2, 0.5, 6), GOLD], [cone(0.26, 0.12, 14, 0.34).rotateX(Math.PI), HULL], [box(0.9, 0.02, 0.22, 0.62, 0, -0.02), PANEL], [box(0.9, 0.02, 0.22, -0.62, 0, -0.02), PANEL], [box(0.05, 0.05, 0.3, 0.18, 0, 0), DARK], [box(0.05, 0.05, 0.3, -0.18, 0, 0), DARK], [cyl(0.012, 0.012, 0.5, 4, 0, 0.12, 0.3), DARK]]),
    trim: merge([[cyl(0.07, 0.1, 0.08, 8, 0, 0, -0.3), WHITE], [box(0.06, 0.06, 0.06, 0, 0.12, 0.56), WHITE]])
  };
}
/** Colony ship: a long spine, a turning habitat ring, a nose capsule, cargo pods and three engines. */
function colony(): ShipModel {
  const ring = new THREE.TorusGeometry(0.46, 0.07, 8, 28);
  return {
    hull: merge([[cyl(0.1, 0.1, 1.9, 8), DARK], [cyl(0.2, 0.26, 0.5, 10, 0, 0, 0.95), HULL], [cone(0.2, 0.3, 10, 1.35), HULL], [ring, HULL],
      [box(0.92, 0.05, 0.06), DARK], [box(0.06, 0.92, 0.06), DARK],
      [cyl(0.14, 0.14, 0.42, 8, 0.24, 0, -0.45), HULL], [cyl(0.14, 0.14, 0.42, 8, -0.24, 0, -0.45), HULL], [cyl(0.14, 0.14, 0.42, 8, 0, 0.24, -0.45), HULL],
      [cyl(0.24, 0.3, 0.3, 10, 0, 0, -0.95), DARK]]),
    trim: merge([[new THREE.TorusGeometry(0.46, 0.035, 6, 28).translate(0, 0, 0.002), WHITE], [cyl(0.1, 0.13, 0.08, 10, 0.12, 0, -1.14), WHITE], [cyl(0.1, 0.13, 0.08, 10, -0.12, 0, -1.14), WHITE], [cyl(0.1, 0.13, 0.08, 10, 0, 0.14, -1.14), WHITE], [box(0.3, 0.05, 0.12, 0, 0.21, 1.0), WHITE]])
  };
}
/** Constructor: an open truss frame with a crane arm, stacked containers and a tug at the back. */
function builder(): ShipModel {
  const truss: Part[] = []; for (const [x, y] of [[0.32, 0.18], [-0.32, 0.18], [0.32, -0.18], [-0.32, -0.18]] as const) truss.push([box(0.06, 0.06, 1.3, x, y, 0), DARK]);
  for (const z of [-0.6, 0, 0.6]) { truss.push([box(0.7, 0.05, 0.05, 0, 0.18, z), DARK], [box(0.7, 0.05, 0.05, 0, -0.18, z), DARK], [box(0.05, 0.4, 0.05, 0.32, 0, z), DARK], [box(0.05, 0.4, 0.05, -0.32, 0, z), DARK]); }
  return {
    hull: merge([...truss, [box(0.26, 0.24, 0.32, 0.1, 0, 0.25), GOLD], [box(0.26, 0.24, 0.32, -0.14, 0, -0.2), HULL], [box(0.3, 0.3, 0.4, 0, 0, 0.82), HULL],
      [box(0.06, 0.06, 0.8, 0, 0.42, 0.25).rotateX(-0.5), DARK], [box(0.05, 0.3, 0.05, 0, 0.5, 0.58), DARK], [cyl(0.18, 0.22, 0.3, 8, 0, 0, -0.82), DARK]]),
    trim: merge([[box(0.22, 0.06, 0.02, 0, 0.06, 1.03), WHITE], [cyl(0.12, 0.15, 0.06, 8, 0, 0, -0.99), WHITE], [box(0.32, 0.03, 0.42, 0, 0.16, 0.82), WHITE]])
  };
}
/** Warship: an armoured wedge hull with a raised bridge, side nacelles, turrets and a bank of engines. */
function warship(): ShipModel {
  const wedge = new THREE.ConeGeometry(0.5, 1.6, 4).rotateY(Math.PI / 4).scale(1, 0.38, 1).rotateX(Math.PI / 2);
  const turrets: Part[] = []; for (const z of [0.15, -0.15]) turrets.push([new THREE.CylinderGeometry(0.07, 0.08, 0.06, 8).translate(0, 0.17, z), DARK], [box(0.03, 0.03, 0.26, 0.03, 0.19, z + 0.13), DARK], [box(0.03, 0.03, 0.26, -0.03, 0.19, z + 0.13), DARK]);
  return {
    hull: merge([[wedge, HULL], [box(0.62, 0.16, 0.7, 0, 0, -0.45), HULL], [box(0.2, 0.2, 0.34, 0, 0.17, -0.42), HULL], [box(0.12, 0.08, 0.16, 0, 0.3, -0.38), DARK],
      [cyl(0.09, 0.1, 0.9, 8, 0.42, -0.02, -0.35), DARK], [cyl(0.09, 0.1, 0.9, 8, -0.42, -0.02, -0.35), DARK], ...turrets, [box(0.5, 0.14, 0.12, 0, 0, -0.84), DARK]]),
    trim: merge([[box(0.66, 0.02, 0.12, 0, 0.085, -0.25), WHITE], [box(0.14, 0.03, 0.03, 0, 0.28, -0.25), WHITE],
      [cyl(0.07, 0.07, 0.05, 8, 0.42, -0.02, -0.82), WHITE], [cyl(0.07, 0.07, 0.05, 8, -0.42, -0.02, -0.82), WHITE], [box(0.4, 0.08, 0.04, 0, 0, -0.91), WHITE]])
  };
}
export const SHIP_MODELS = { probe, colony, builder, war: warship };
/** Hull class to model size: a corvette is small, a dreadnought is several times larger. */
export const warScale = (hp: number) => 0.7 + 0.32 * Math.log2(Math.max(1, hp / 30) + 1);
