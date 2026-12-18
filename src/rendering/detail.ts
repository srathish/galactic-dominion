// Surface detail added to the game's materials: painterly ground with dry patches and fine relief,
// foliage clumps that are darker underneath, banded rock, buildings shaded where they meet the ground.
// Everything is worked out in the shader from 3D noise, so no texture images are needed.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const NOISE_GLSL = /* glsl */ `
vec3 gd_mod289(vec3 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 gd_mod289(vec4 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 gd_permute(vec4 x){ return gd_mod289(((x * 34.0) + 1.0) * x); }
float snoise(vec3 v){
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0); const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy)); vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz); vec3 l = 1.0 - g; vec3 i1 = min(g.xyz, l.zxy); vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx; vec3 x2 = x0 - i2 + C.yyy; vec3 x3 = x0 - D.yyy;
  i = gd_mod289(i);
  vec4 p = gd_permute(gd_permute(gd_permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  vec3 ns = 0.142857142857 * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z); vec4 x_ = floor(j * ns.z); vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy; vec4 y = y_ * ns.x + ns.yyyy; vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy); vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0; vec4 s1 = floor(b1) * 2.0 + 1.0; vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy; vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x); vec3 p1 = vec3(a0.zw, h.y); vec3 p2 = vec3(a1.xy, h.z); vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = 1.79284291400159 - 0.85373472095314 * vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0); m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}`;

function chain<T extends THREE.Material>(mat: T, key: string, fn: (sh: THREE.WebGLProgramParametersWithUniforms) => void): T {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (sh, r) => { prev(sh, r); fn(sh); };
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => prevKey() + "|" + key;
  return mat;
}

/** Ground: colour variation at several scales, dry olive-gold patches on green land, bare earth flecks and fine relief. Map units: one tile is about one unit. */
export function groundDetail<T extends THREE.Material>(mat: T): T {
  return chain(mat, "ground", sh => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGround;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround = position;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vGround;\n" + NOISE_GLSL)
      .replace("#include <color_fragment>", `#include <color_fragment>
      {
        vec3 q = vec3(vGround.x, vGround.y * 0.5, vGround.z);
        float n1 = snoise(q * 0.55), n2 = snoise(q * 2.2), n3 = snoise(q * 7.5), n4 = snoise(q * 24.0);
        vec3 c = diffuseColor.rgb;
        float green = clamp((c.g - max(c.r, c.b)) * 7.0, 0.0, 1.0);
        float dry = smoothstep(0.1, 0.65, snoise(q * 0.32 + 7.0) * 0.65 + n1 * 0.35);
        c = mix(c, c * vec3(1.32, 1.08, 0.58), dry * green * 0.5);
        float bare = smoothstep(0.5, 0.85, n2 * 0.6 + n3 * 0.4) * green;
        c = mix(c, vec3(0.3, 0.23, 0.13), bare * 0.22);
        float rocky = 1.0 - green;
        diffuseColor.rgb = c * (1.0 + n1 * 0.07 + n2 * 0.08 + n3 * (0.05 + rocky * 0.05) + n4 * 0.025);
      }`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      {
        vec3 qb = vec3(vGround.x, vGround.y * 0.5, vGround.z);
        float bh = snoise(qb * 5.0) * 0.5 + snoise(qb * 14.0) * 0.32 + snoise(qb * 38.0) * 0.18;
        vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
        vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
        vec3 grad = sign(det) * (dFdx(bh) * r1 + dFdy(bh) * r2);
        normal = normalize(abs(det) * normal - grad * 0.025);
      }`);
  });
}

/** Props, in each model's own coordinates. */
export function propDetail<T extends THREE.Material>(mat: T, kind: "foliage" | "rock" | "building"): T {
  return chain(mat, "prop-" + kind, sh => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLocal;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLocal = position;");
    const body = kind === "foliage"
      ? "float n = snoise(vLocal * 6.0) * 0.6 + snoise(vLocal * 15.0) * 0.4; diffuseColor.rgb *= (0.8 + 0.32 * n) * mix(0.5, 1.12, smoothstep(-0.45, 0.6, vLocal.y));"
      : kind === "rock"
        ? "float st = sin(vLocal.y * 20.0 + snoise(vLocal * 2.5) * 2.5) * 0.5 + 0.5; float n = snoise(vLocal * 8.0); diffuseColor.rgb *= (0.8 + 0.16 * st + 0.14 * n) * mix(0.6, 1.06, smoothstep(-0.5, 0.45, vLocal.y));"
        : "diffuseColor.rgb *= mix(0.66, 1.0, smoothstep(-0.5, -0.1, vLocal.y)) * (0.95 + 0.05 * snoise(vLocal * 20.0));";
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vLocal;\n" + NOISE_GLSL).replace("#include <color_fragment>", "#include <color_fragment>\n" + body);
  });
}

/** Three stacked cones on a short trunk, base at y = 0, about 1 unit tall. */
export function coniferGeometry(): THREE.BufferGeometry {
  const parts = ([[0.42, 0.5, 0.32], [0.33, 0.45, 0.6], [0.22, 0.4, 0.84]] as const).map(([r, h, y]) => new THREE.ConeGeometry(r, h, 7).translate(0, y, 0).toNonIndexed());
  parts.push(new THREE.CylinderGeometry(0.06, 0.07, 0.2, 5).translate(0, 0.08, 0).toNonIndexed());
  return mergeGeometries(parts)!;
}

/** Push each vertex in or out by smooth noise, for lumpy canopies and craggy rock. */
export function lumpy(geo: THREE.BufferGeometry, seed: number, amount: number, keepApex = false): THREE.BufferGeometry {
  const p = geo.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  const n = (x: number, y: number, z: number) => Math.sin(x * 3.1 + seed) * Math.cos(y * 2.7 - seed * 0.7) * Math.sin(z * 3.3 + seed * 1.3) + 0.5 * Math.sin(x * 7.3 + y * 5.1 + z * 6.7 + seed * 2.1);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (keepApex && v.y > 0.49) continue; const k = 1 + n(v.x * 2, v.y * 2, v.z * 2) * amount * 0.6; p.setXYZ(i, v.x * k, keepApex ? v.y : v.y * k, v.z * k); }
  geo.computeVertexNormals(); return geo;
}
