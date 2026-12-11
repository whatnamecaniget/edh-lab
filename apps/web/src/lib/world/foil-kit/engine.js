/*! The Prism Rainbow foil of holospot (https://github.com/dmitrykurash/holospot, commit 7ca9873), the only part
 * of the kit used here, bundled unchanged: build.cjs makes this file from what entry.ts names. Do not edit it.
 *
 * MIT License
 * 
 * Copyright (c) 2026 Dmitry Kurash
 * 
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * 
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * 
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

// engine/scene/uniforms.ts
import * as THREE from "three";
import { RectAreaLightTexturesLib } from "three/addons/lights/RectAreaLightTexturesLib.js";

// engine/types.ts
var SPD_IDS = ["equal", "daylight", "tungsten", "led", "triphosphor"];

// engine/physics/geometry.ts
var D2R = Math.PI / 180;
function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function scale(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}
function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function length(a) {
  return Math.hypot(a[0], a[1], a[2]);
}
function normalize(a) {
  const l = length(a);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
}
function column(m, c) {
  return [m[c], m[3 + c], m[6 + c]];
}
function padToDir(x, y) {
  const r0 = Math.hypot(x, y), r = Math.min(r0, 0.996);
  const k = r0 > 0 ? r / r0 : 0;
  return [x * k, y * k, Math.sqrt(1 - r * r)];
}
function sphereRadius(sizeDeg, distM) {
  return distM * Math.tan(0.5 * sizeDeg * D2R);
}
function lightAxes(dir) {
  const r = Math.hypot(dir[0], dir[1]);
  const phi = r < 1e-4 ? 0 : Math.atan2(dir[1], dir[0]);
  const ct = Math.sqrt(Math.max(1 - r * r, 0)), st = Math.min(r, 1);
  const cp = Math.cos(phi), sp = Math.sin(phi);
  return { eTheta: [ct * cp, ct * sp, -st], ePhi: [-sp, cp, 0] };
}
function rectHalfAxes(dir, widthDeg, lengthDeg, distM) {
  const { eTheta, ePhi } = lightAxes(dir);
  return { U: scale(eTheta, distM * Math.tan(0.5 * widthDeg * D2R)), W: scale(ePhi, distM * Math.tan(0.5 * lengthDeg * D2R)) };
}
function envPanel(thetaDeg, phiDeg, widthDeg, lengthDeg, edgeDeg, profile) {
  const th = thetaDeg * D2R, ph = phiDeg * D2R;
  const centre = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
  const { eTheta, ePhi } = lightAxes(centre);
  return { centre, eTheta, ePhi, halfU: 0.5 * widthDeg * D2R, halfW: 0.5 * lengthDeg * D2R, edgeRad: edgeDeg * D2R, profile };
}
var ENV_EDGE_DEG = 3;
var STUDIO_ENV_PANELS = {
  rimRight: envPanel(78, 0, 5, 60, ENV_EDGE_DEG, () => 1),
  rimLeft: envPanel(78, 180, 5, 60, ENV_EDGE_DEG, () => 1),
  fill: envPanel(62, 90, 60, 60, ENV_EDGE_DEG, (su, sw) => 1 + 0.15 * (1 - Math.min(su * su + sw * sw, 1))),
  scrim: envPanel(20, 90, 20, 50, ENV_EDGE_DEG, (su) => 0.75 + 0.25 * Math.min(Math.max(su, -1), 1))
};
function envLevels(a, bg) {
  const t = typeof bg === "number" ? Math.min(Math.max(bg, 0), 1) : bg === "white" ? 1 : 0;
  return {
    rims: a.rims,
    fill: t === 1 ? 1.5 * a.fill : (1 + 0.5 * t) * a.fill,
    scrim: a.scrim,
    cameraSide: t > 0 ? Math.max(a.cameraSide, 0.03 * t) : a.cameraSide,
    cameraTexture: a.cameraTexture,
    behind: 0.6 * t * a.backdrop
  };
}

// engine/spectral/cmf.ts
var LAMBDA_LO = 360;
var LAMBDA_HI = 830;
var QUAD_STEP = 0.5;
var QUAD_N = Math.round((LAMBDA_HI - LAMBDA_LO) / QUAD_STEP) + 1;
var QUAD_LAMBDA = new Float64Array(QUAD_N);
var QUAD_WEIGHT = new Float64Array(QUAD_N);
for (let i = 0; i < QUAD_N; i++) {
  QUAD_LAMBDA[i] = LAMBDA_LO + QUAD_STEP * i;
  QUAD_WEIGHT[i] = i === 0 || i === QUAD_N - 1 ? 0.5 * QUAD_STEP : QUAD_STEP;
}
var X_LOBES = [[0.362, 442, 0.0624, 0.0374], [1.056, 599.8, 0.0264, 0.0323], [-0.065, 501.1, 0.049, 0.0382]];
var Y_LOBES = [[0.821, 568.8, 0.0213, 0.0247], [0.286, 530.9, 0.0613, 0.0322]];
var Z_LOBES = [[1.217, 437, 0.0845, 0.0278], [0.681, 459, 0.0385, 0.0725]];
function lobeSum(l, lobes) {
  let s = 0;
  for (const [a, b, g, d] of lobes) {
    const t = (l - b) * (l < b ? g : d);
    s += a * Math.exp(-0.5 * t * t);
  }
  return s;
}
function xyzBar(lambdaNm) {
  return [lobeSum(lambdaNm, X_LOBES), lobeSum(lambdaNm, Y_LOBES), lobeSum(lambdaNm, Z_LOBES)];
}
var CMF_INTEGRALS = (() => {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < QUAD_N; i++) {
    const [a, b, c] = xyzBar(QUAD_LAMBDA[i]);
    x += QUAD_WEIGHT[i] * a;
    y += QUAD_WEIGHT[i] * b;
    z += QUAD_WEIGHT[i] * c;
  }
  return [x, y, z];
})();
function mat3MulVec(m, v) {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2]
  ];
}
function mat3Mul(a, b) {
  const r = new Array(9);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) r[3 * i + j] = a[3 * i] * b[j] + a[3 * i + 1] * b[3 + j] + a[3 * i + 2] * b[6 + j];
  }
  return r;
}
function mat3Inverse(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-300) throw new Error("mat3Inverse: singular matrix");
  const s = 1 / det;
  return [
    A * s,
    (c * h - b * i) * s,
    (b * f - c * e) * s,
    B * s,
    (a * i - c * g) * s,
    (c * d - a * f) * s,
    C * s,
    (b * g - a * h) * s,
    (a * e - b * d) * s
  ];
}
function diag3(v) {
  return [v[0], 0, 0, 0, v[1], 0, 0, 0, v[2]];
}
var D65_XY = [0.3127, 0.329];
var SRGB_PRIMARIES = [[0.64, 0.33], [0.3, 0.6], [0.15, 0.06]];
var P3_PRIMARIES = [[0.68, 0.32], [0.265, 0.69], [0.15, 0.06]];
function rgbToXyzMatrix(prim, white) {
  const col = ([x, y]) => [x / y, 1, (1 - x - y) / y];
  const r = col(prim[0]), g = col(prim[1]), b = col(prim[2]);
  const P = [r[0], g[0], b[0], r[1], g[1], b[1], r[2], g[2], b[2]];
  const S = mat3MulVec(mat3Inverse(P), col(white));
  return mat3Mul(P, diag3(S));
}
var M_SRGB_TO_XYZ = rgbToXyzMatrix(SRGB_PRIMARIES, D65_XY);
var M_XYZ_TO_SRGB = mat3Inverse(M_SRGB_TO_XYZ);
var WHITE_D65_XYZ = mat3MulVec(M_SRGB_TO_XYZ, [1, 1, 1]);
var M_BRADFORD = [0.8951, 0.2664, -0.1614, -0.7502, 1.7135, 0.0367, 0.0389, -0.0685, 1.0296];
var M_BRADFORD_E_TO_D65 = (() => {
  const cone = (w) => mat3MulVec(M_BRADFORD, w);
  const e = cone([1, 1, 1]), d = cone(WHITE_D65_XYZ);
  return mat3Mul(mat3Inverse(M_BRADFORD), mat3Mul(diag3([d[0] / e[0], d[1] / e[1], d[2] / e[2]]), M_BRADFORD));
})();
var M_E_TO_SRGB = mat3Mul(M_XYZ_TO_SRGB, M_BRADFORD_E_TO_D65);
var M_P3_TO_XYZ = rgbToXyzMatrix(P3_PRIMARIES, D65_XY);
var M_SRGB_TO_P3 = mat3Mul(mat3Inverse(M_P3_TO_XYZ), M_SRGB_TO_XYZ);
var M_P3_TO_SRGB = mat3Inverse(M_SRGB_TO_P3);
function rgbCmf(lambdaNm) {
  const [x, y, z] = xyzBar(lambdaNm);
  return mat3MulVec(M_E_TO_SRGB, [x / CMF_INTEGRALS[0], y / CMF_INTEGRALS[1], z / CMF_INTEGRALS[2]]);
}
var RGBCMF_QUAD = (() => {
  const a = new Float64Array(3 * QUAD_N);
  for (let i = 0; i < QUAD_N; i++) {
    const c = rgbCmf(QUAD_LAMBDA[i]);
    a[3 * i] = c[0];
    a[3 * i + 1] = c[1];
    a[3 * i + 2] = c[2];
  }
  return a;
})();

// engine/spectral/spd.ts
function smoothstep(edge0, edge1, x) {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
}
function rAl(lambdaNm) {
  return 0.889 - 125e-6 * (Math.min(Math.max(lambdaNm, 380), 780) - 450);
}
function tintT2(lambdaNm, t) {
  if (t.type === "clear") return 1;
  const s = smoothstep(t.edgeNm - t.widthNm, t.edgeNm + t.widthNm, lambdaNm);
  return t.floor + (1 - t.floor) * (t.type === "longpass" ? s : 1 - s);
}
function materialFactor(t) {
  const tt = { type: t.type, edgeNm: t.edgeNm, widthNm: t.widthNm, floor: t.floor };
  return (lambdaNm) => rAl(lambdaNm) * tintT2(lambdaNm, tt);
}
var PLANCK_C2 = 14388e3;
function planck(lambdaNm, T) {
  return Math.pow(lambdaNm, -5) / Math.expm1(PLANCK_C2 / (lambdaNm * T));
}
function gauss(l, l0, s) {
  const t = (l - l0) / s;
  return Math.exp(-0.5 * t * t);
}
var TRIPHOSPHOR_LINES = [
  [405, 0.12, 2.5],
  [436, 0.55, 2.5],
  [487, 0.12, 3],
  [546, 1, 3],
  [577, 0.15, 3],
  [611, 0.95, 4],
  [631, 0.12, 4]
];
function spdRaw(id, l) {
  switch (id) {
    case "equal":
      return 1;
    case "daylight":
      return planck(l, 5600);
    case "tungsten":
      return planck(l, 3200);
    case "led":
      return gauss(l, 452, 10) + 0.62 * gauss(l, 565, 52);
    case "triphosphor": {
      let s = 0.03;
      for (const [l0, a, sg] of TRIPHOSPHOR_LINES) s += a * gauss(l, l0, sg);
      return s;
    }
  }
}
var SPD_SCALE = (() => {
  const ids = ["equal", "daylight", "tungsten", "led", "triphosphor"];
  let iy = 0;
  const sy = {};
  for (const id of ids) sy[id] = 0;
  for (let i = 0; i < QUAD_N; i++) {
    const l = QUAD_LAMBDA[i], w = QUAD_WEIGHT[i] * xyzBar(l)[1];
    iy += w;
    for (const id of ids) sy[id] += w * spdRaw(id, l);
  }
  const out = {};
  for (const id of ids) out[id] = id === "equal" ? 1 : iy / sy[id];
  return out;
})();
function spd(id, lambdaNm) {
  return id === "equal" ? 1 : SPD_SCALE[id] * spdRaw(id, lambdaNm);
}
function foilRgb(id, rho) {
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < QUAD_N; i++) {
    const l = QUAD_LAMBDA[i], k = QUAD_WEIGHT[i] * spd(id, l) * rho(l);
    r += k * RGBCMF_QUAD[3 * i];
    g += k * RGBCMF_QUAD[3 * i + 1];
    b += k * RGBCMF_QUAD[3 * i + 2];
  }
  return [r, g, b];
}
var one = () => 1;
var SPD_RGB_CACHE = /* @__PURE__ */ new Map();
function spdRgb(id) {
  let c = SPD_RGB_CACHE.get(id);
  if (!c) {
    c = foilRgb(id, one);
    SPD_RGB_CACHE.set(id, c);
  }
  return c;
}

// engine/scene/lights.ts
var MAX_LIGHTS = 4;
var rgbCache = /* @__PURE__ */ new Map();
function lightRgb(id) {
  let c = rgbCache.get(id);
  if (!c) {
    c = spdRgb(id);
    rgbCache.set(id, c);
  }
  return c;
}
function rotate(q, v) {
  const [x, y, z] = v;
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  return [x + q.w * tx + (q.y * tz - q.z * ty), y + q.w * ty + (q.z * tx - q.x * tz), z + q.w * tz + (q.x * ty - q.y * tx)];
}
function emptyLightSet() {
  return {
    type: new Int32Array(MAX_LIGHTS),
    pos: new Float32Array(3 * MAX_LIGHTS),
    u: new Float32Array(3 * MAX_LIGHTS),
    w: new Float32Array(3 * MAX_LIGHTS),
    radius: new Float32Array(MAX_LIGHTS),
    rad: new Float32Array(MAX_LIGHTS),
    spd: new Int32Array(MAX_LIGHTS),
    rgb: new Float32Array(3 * MAX_LIGHTS).fill(1),
    key: -1,
    order: new Int32Array(MAX_LIGHTS).fill(-1)
  };
}
function spdIndex(id) {
  return Math.max(0, SPD_IDS.indexOf(id));
}
function setSphere(s, i, P, radiusM, rad, spd2) {
  s.type[i] = 1;
  s.pos.set(P, 3 * i);
  s.u.fill(0, 3 * i, 3 * i + 3);
  s.w.fill(0, 3 * i, 3 * i + 3);
  s.radius[i] = Math.max(radiusM, 1e-6);
  s.rad[i] = Math.max(rad, 0);
  s.spd[i] = spdIndex(spd2);
  s.rgb.set(lightRgb(spd2), 3 * i);
}
function studioSphere(s, i, l, QL) {
  const dir = padToDir(l.dir.x, l.dir.y);
  const P = rotate(QL, [dir[0] * l.distanceM, dir[1] * l.distanceM, dir[2] * l.distanceM]);
  setSphere(s, i, P, sphereRadius(l.sizeDeg, l.distanceM), l.radiance, l.spd);
}
function sphereIrradiance(s, i) {
  const x = s.pos[3 * i], y = s.pos[3 * i + 1], z = s.pos[3 * i + 2];
  const d = Math.hypot(x, y, z);
  if (d <= 0) return 0;
  const sa = Math.min(s.radius[i] / d, 0.999);
  return s.rad[i] * Math.PI * sa * sa * Math.max(z / d, 0);
}
function rectProjectedSolidAngle(P, U2, W) {
  const c = [
    [P[0] + U2[0] + W[0], P[1] + U2[1] + W[1], P[2] + U2[2] + W[2]],
    [P[0] + U2[0] - W[0], P[1] + U2[1] - W[1], P[2] + U2[2] - W[2]],
    [P[0] - U2[0] - W[0], P[1] - U2[1] - W[1], P[2] - U2[2] - W[2]],
    [P[0] - U2[0] + W[0], P[1] - U2[1] + W[1], P[2] - U2[2] + W[2]]
  ];
  const q = [];
  for (let k = 0; k < 4; k++) {
    const a = c[k], b = c[k + 1 & 3];
    if (a[2] >= 0) q.push(a);
    if (a[2] >= 0 !== b[2] >= 0) {
      const t = a[2] / (a[2] - b[2]);
      q.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0]);
    }
  }
  if (q.length < 3) return 0;
  let sum = 0;
  for (let k = 0; k < q.length; k++) {
    const a = q[k], b = q[(k + 1) % q.length];
    const la = Math.hypot(...a), lb = Math.hypot(...b);
    const ua = [a[0] / la, a[1] / la, a[2] / la], ub = [b[0] / lb, b[1] / lb, b[2] / lb];
    const cx = ua[1] * ub[2] - ua[2] * ub[1], cy = ua[2] * ub[0] - ua[0] * ub[2], cz = ua[0] * ub[1] - ua[1] * ub[0];
    const sn = Math.hypot(cx, cy, cz);
    if (sn < 1e-12) continue;
    const theta = Math.atan2(sn, ua[0] * ub[0] + ua[1] * ub[1] + ua[2] * ub[2]);
    sum += theta * (cz / sn);
  }
  return Math.abs(sum) / 2;
}
function rectIrradiance(s, i) {
  const P = [s.pos[3 * i], s.pos[3 * i + 1], s.pos[3 * i + 2]];
  const U2 = [s.u[3 * i], s.u[3 * i + 1], s.u[3 * i + 2]];
  const W = [s.w[3 * i], s.w[3 * i + 1], s.w[3 * i + 2]];
  return s.rad[i] * rectProjectedSolidAngle(P, U2, W);
}
function centreIrradiance(s, i) {
  return s.type[i] === 1 ? sphereIrradiance(s, i) : s.type[i] === 2 ? rectIrradiance(s, i) : 0;
}
function computeLights(studio, flash, _bg, QL, camPos, out = emptyLightSet()) {
  const s = out;
  s.type.fill(0);
  s.pos.fill(0);
  s.u.fill(0);
  s.w.fill(0);
  s.radius.fill(0);
  s.rad.fill(0);
  s.spd.fill(0);
  s.rgb.fill(1);
  const p = studio.panel;
  if (p.on && p.radiance > 0) {
    const dir = padToDir(p.dir.x, p.dir.y);
    const ax = rectHalfAxes(dir, p.widthDeg, p.lengthDeg, p.distanceM);
    s.type[0] = 2;
    s.pos.set(rotate(QL, [dir[0] * p.distanceM, dir[1] * p.distanceM, dir[2] * p.distanceM]), 0);
    s.u.set(rotate(QL, ax.U), 0);
    s.w.set(rotate(QL, ax.W), 0);
    s.rad[0] = p.radiance;
    s.spd[0] = spdIndex(p.spd);
    s.rgb.set(lightRgb(p.spd), 0);
  }
  if (studio.spotA.on && studio.spotA.radiance > 0) studioSphere(s, 1, studio.spotA, QL);
  if (studio.spotB.on && studio.spotB.radiance > 0) studioSphere(s, 2, studio.spotB, QL);
  const f = studio.flash;
  if (flash.mode === "flash") {
    if (f.radiance > 0) setSphere(s, 3, camPos, f.sizeMm / 2e3, f.radiance, f.spd);
  } else if (flash.mode === "light") {
    if (f.radiance > 0) {
      const dir = padToDir(flash.pad.x, flash.pad.y);
      setSphere(s, 3, [dir[0] * f.distanceM, dir[1] * f.distanceM, dir[2] * f.distanceM], f.sizeMm / 2e3, f.radiance, f.spd);
    }
  } else if (studio.spotC.on && studio.spotC.radiance > 0) {
    studioSphere(s, 3, studio.spotC, QL);
  }
  let key = -1, best = 0;
  const enabled = [];
  for (let i = 0; i < MAX_LIGHTS; i++) {
    if (s.type[i] === 0) continue;
    enabled.push(i);
    const E = centreIrradiance(s, i);
    if (E > best) {
      best = E;
      key = i;
    }
  }
  s.key = key;
  enabled.sort((a, b) => s.type[a] - s.type[b] || s.rad[b] - s.rad[a] || a - b);
  s.order.fill(-1);
  enabled.forEach((slot, k) => {
    s.order[k] = slot;
  });
  return s;
}
function applyLights(u, s) {
  const set = (name, src) => {
    const v = u[name]?.value;
    if (v && typeof v.set === "function") v.set(src);
  };
  set("uLightType", s.type);
  set("uLightPos", s.pos);
  set("uLightU", s.u);
  set("uLightW", s.w);
  set("uLightRadius", s.radius);
  set("uLightRad", s.rad);
  set("uLightSpd", s.spd);
  set("uLightRGB", s.rgb);
  set("uLightOrder", s.order);
  if (u.uKeyLight) u.uKeyLight.value = s.key;
}

// engine/scene/uniforms.ts
var INK_DEFAULTS = {
  uInkBorder: "#ece9e2",
  uInkText: "#1e1e1e",
  uInkPanel: "#f2efe8",
  uInkSubject: "#1f4a66",
  uInkSubjectRim: "#3f7aa0",
  uInkGold: "#e2b04a",
  uInkSpark: "#f4f1ea"
};
var BACK_COLOUR_DEFAULT = "#22304a";
var PRINT_MODE_INDEX = { none: 0, frame: 1, window: 2, art: 3 };
var NB_MAX = 8;
function linearColor(css, out = new THREE.Color()) {
  return out.set(css);
}
var texOf = /* @__PURE__ */ new WeakMap();
var ltc = null;
var bumpPlaceholder = null;
function bumpPlaceholders() {
  if (bumpPlaceholder) return bumpPlaceholder;
  const make = (format, n) => {
    const t = new THREE.DataTexture(new Uint16Array(n), 1, 1, format, THREE.HalfFloatType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.name = "bump-placeholder";
    t.needsUpdate = true;
    return t;
  };
  bumpPlaceholder = { mom: make(THREE.RGBAFormat, 4), cross: make(THREE.RedFormat, 1) };
  return bumpPlaceholder;
}
function createSharedUniforms(tex) {
  if (!ltc) ltc = RectAreaLightTexturesLib.init();
  const ink = (hex) => ({ value: linearColor(hex) });
  const u = {
    // card pose and geometry
    uCardRot: { value: new THREE.Matrix3() },
    uPrevCardRot: { value: new THREE.Matrix3() },
    uPrevModelMatrix: { value: new THREE.Matrix4() },
    // the Holo cloth's fold shadow (card.vert `aOcc`): 1 while the cloth is shown
    uOcc: { value: 0 },
    uCardSizeMm: { value: new THREE.Vector2(63, 88) },
    // period of p [mm] along U / V on closed objects (addendum A1: periodic cell patterns, relief.glsl); 0 = open
    uWrapMm: { value: new THREE.Vector2(0, 0) },
    uCornerMm: { value: 3 },
    uBowMm: { value: 0.5 },
    uBowAxis: { value: 0 },
    // lights (§4.3)
    uLightType: { value: new Int32Array(MAX_LIGHTS) },
    uLightOrder: { value: new Int32Array(MAX_LIGHTS).fill(-1) },
    uLightPos: { value: new Float32Array(3 * MAX_LIGHTS) },
    uPrevLightPos: { value: new Float32Array(3 * MAX_LIGHTS) },
    uLightU: { value: new Float32Array(3 * MAX_LIGHTS) },
    uLightW: { value: new Float32Array(3 * MAX_LIGHTS) },
    uLightRadius: { value: new Float32Array(MAX_LIGHTS).fill(0.01) },
    uLightRad: { value: new Float32Array(MAX_LIGHTS) },
    uLightSpd: { value: new Int32Array(MAX_LIGHTS) },
    uLightRGB: { value: new Float32Array(3 * MAX_LIGHTS).fill(1) },
    uEtaOrd: { value: new Float32Array(4 * 3 * MAX_LIGHTS).fill(1) },
    uEtaMir: { value: new Float32Array(4 * MAX_LIGHTS).fill(1) },
    uEtaEnv: { value: new Float32Array(4).fill(1) },
    uKeyLight: { value: -1 },
    // loop trip counts (TierConfig.trips, §6.1)
    uMaxOrder: { value: 3 },
    uGhB: { value: 4 },
    uVorR: { value: 2 },
    uFlakeR: { value: 1 },
    uBCells: { value: 3 },
    uBBins: { value: 5 },
    uBLevels: { value: 2 },
    uVolSteps: { value: 48 },
    uVolLights: { value: 3 },
    uVolShadowSteps: { value: 10 },
    // A5 Volume Hologram
    // environment (§4.6)
    uEnv: { value: null },
    uEnvMaxLod: { value: 0 },
    uEnvIntensity: { value: 1 },
    uEnvRot: { value: new THREE.Matrix3() },
    uEnvUniform: { value: 0 },
    // spectral tables (§4.2)
    uCmfConv: { value: tex.conv },
    uCmfCum: { value: tex.cum },
    uSpecProj: { value: tex.specProj },
    // environment bins: always NB_MAX entries (the K = NB set, zero-padded) so that a program of either NB keeps
    // valid arrays while a tier change swaps materials (GL ignores the extra values of a shorter uniform array)
    uBinLam: { value: new Array(NB_MAX).fill(0) },
    uBinW: { value: Array.from({ length: NB_MAX }, () => new THREE.Matrix3().set(0, 0, 0, 0, 0, 0, 0, 0, 0)) },
    uBinWidth: { value: 37.5 },
    // LTC (§4.3.3)
    uLtc1: { value: ltc.LTC_HALF_1 },
    uLtc2: { value: ltc.LTC_HALF_2 },
    // relief (§4.9)
    uWave: { value: new Float32Array(128) },
    uWaveBoard: { value: new THREE.Vector2(0, 0) },
    uWaveCoat: { value: new THREE.Vector2(0, 0) },
    // bump map (addendum A1.2; driven by scene/bumpMaps.ts BumpMaps): mode 0 off, 1 foil, 2 varnish
    uBumpMode: { value: 0 },
    uBumpMom: { value: bumpPlaceholders().mom },
    uBumpCross: { value: bumpPlaceholders().cross },
    uBumpScale: { value: new THREE.Vector2(1, 1) },
    uBumpK: { value: new THREE.Vector2(0, 0) },
    // print (§5.7)
    uPrintMode: { value: PRINT_MODE_INDEX.art },
    uBorderMode: { value: 0 },
    uInkBorder: ink(INK_DEFAULTS.uInkBorder),
    uInkText: ink(INK_DEFAULTS.uInkText),
    uInkPanel: ink(INK_DEFAULTS.uInkPanel),
    uInkSubject: ink(INK_DEFAULTS.uInkSubject),
    uInkSubjectRim: ink(INK_DEFAULTS.uInkSubjectRim),
    uInkGold: ink(INK_DEFAULTS.uInkGold),
    uInkSpark: ink(INK_DEFAULTS.uInkSpark),
    uTextTex: { value: null },
    uSmokeT2: { value: 0.3 },
    uEdgeSilver: { value: 0 },
    uWear: { value: 0.3 },
    uBackColor: ink(BACK_COLOUR_DEFAULT),
    // debug (§4.14)
    uDebugLight: { value: 1 },
    uDebugRaw: { value: 0 },
    // sub-viewport (§5.5)
    uViewScale: { value: new THREE.Vector2(1, 1) }
  };
  texOf.set(u, { tex, version: -1, nb: -1 });
  refreshBins(u, 8);
  return u;
}
function refreshBins(u, nb) {
  const e = texOf.get(u);
  if (!e || nb <= 0) return;
  if (e.version === e.tex.version && e.nb === nb) return;
  const src = e.tex.bins[nb === 6 ? 6 : 8];
  const lam = u.uBinLam.value, W = u.uBinW.value;
  for (let j = 0; j < NB_MAX; j++) {
    if (j < src.lambda.length) {
      lam[j] = src.lambda[j];
      W[j].copy(src.W[j]);
    } else {
      lam[j] = 0;
      W[j].set(0, 0, 0, 0, 0, 0, 0, 0, 0);
    }
  }
  u.uBinWidth.value = src.width;
  e.version = e.tex.version;
  e.nb = nb;
}
function setMat3RowMajor(m, r) {
  m.set(r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8]);
}
function updateFrameUniforms(u, f, t) {
  setMat3RowMajor(u.uPrevCardRot.value, f.prevCardRot);
  u.uPrevModelMatrix.value.fromArray(f.prevModelMatrix);
  u.uPrevLightPos.value.set(f.prevLightPos);
  setMat3RowMajor(u.uCardRot.value, f.cardRot);
  applyLights(u, f.lights);
  u.uEtaOrd.value.set(f.eta.ord);
  u.uEtaMir.value.set(f.eta.mir);
  u.uEtaEnv.value.set(f.eta.env);
  const tr = t.trips;
  u.uMaxOrder.value = tr.maxOrder;
  u.uGhB.value = tr.ghB;
  u.uVorR.value = tr.vorR;
  u.uFlakeR.value = tr.flakeR;
  u.uBCells.value = tr.bCells;
  u.uBBins.value = tr.bBins;
  u.uBLevels.value = tr.bLevels;
  u.uVolSteps.value = tr.volSteps;
  u.uVolLights.value = tr.volLights;
  u.uVolShadowSteps.value = tr.volShadow;
  refreshBins(u, t.defines.NB);
  u.uViewScale.value.set(f.viewScale.x, f.viewScale.y);
}
function applyWaves(u, w) {
  u.uWave.value.set(w.data);
  u.uWaveBoard.value.set(w.board[0], w.board[1]);
  u.uWaveCoat.value.set(w.coat[0], w.coat[1]);
}

// engine/scene/spectralTextures.ts
import * as THREE2 from "three";

// engine/spectral/tables.ts
var CMF_TABLE = { lambda0: 300, dLambda: 2, width: 512, rows: 41, layers: 5 };
function sigmaOfRow(j) {
  return 0.5 * Math.pow(2, j / 4);
}
function erfc(x) {
  const z = Math.abs(x), t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? r : 2 - r;
}
function normCdf(x) {
  return 0.5 * erfc(-x * Math.SQRT1_2);
}
var INV_SQRT_2PI = 0.3989422804014327;
var U = QUAD_STEP;
var G0 = Math.round(360 / U);
var C0 = Math.round(CMF_TABLE.lambda0 / U);
var T0 = Math.round((CMF_TABLE.lambda0 + 0.5 * CMF_TABLE.dLambda) / U);
var TSTEP = Math.round(CMF_TABLE.dLambda / U);
var NSUB = QUAD_N - 1;
var N_MIN = G0 - (T0 + TSTEP * (CMF_TABLE.width - 1)) - 32;
var N_MAX = G0 + NSUB + 32 - C0 + 32;
var X_CUT = 6;
function binSubOfRow(j) {
  return Math.pow(2, Math.max(Math.floor(j / 4) - 4, -1)) / U;
}
function integrandPrefix(id, rho, gp) {
  let fr = 0, fg = 0, fbb = 0;
  for (let s = 0; s < QUAD_N; s++) {
    const l = QUAD_LAMBDA[s], k = spd(id, l) * rho(l);
    const r = k * RGBCMF_QUAD[3 * s], g = k * RGBCMF_QUAD[3 * s + 1], b = k * RGBCMF_QUAD[3 * s + 2];
    if (s > 0) {
      gp[3 * s] = gp[3 * s - 3] + 0.5 * U * (fr + r);
      gp[3 * s + 1] = gp[3 * s - 2] + 0.5 * U * (fg + g);
      gp[3 * s + 2] = gp[3 * s - 1] + 0.5 * U * (fbb + b);
    }
    fr = r;
    fg = g;
    fbb = b;
  }
}
function fillRow(w, sigma) {
  const { PHI, SPSI } = w, scale2 = U / sigma;
  for (let n = N_MIN; n <= N_MAX; n++) {
    const x = n * scale2, t = n - N_MIN;
    if (x < -X_CUT) {
      PHI[t] = 0;
      SPSI[t] = 0;
    } else if (x > X_CUT) {
      PHI[t] = 1;
      SPSI[t] = sigma * x;
    } else {
      const P = normCdf(x);
      PHI[t] = P;
      SPSI[t] = sigma * (x * P + INV_SQRT_2PI * Math.exp(-0.5 * x * x));
    }
  }
}
function binRow(w, sub2) {
  const { gp, edge, fb, mass, pre, SPSI } = w;
  const nb = Math.ceil(NSUB / sub2);
  pre[0] = pre[1] = pre[2] = 0;
  edge[0] = G0;
  for (let k = 0; k < nb; k++) {
    const s0 = k * sub2, s1 = Math.min(s0 + sub2, NSUB), bk = (s1 - s0) * U;
    edge[k + 1] = G0 + s1;
    for (let c = 0; c < 3; c++) fb[3 * k + c] = (gp[3 * s1 + c] - gp[3 * s0 + c]) / bk;
    const m = SPSI[edge[k + 1] - C0 - N_MIN] - SPSI[edge[k] - C0 - N_MIN];
    mass[k] = m;
    for (let c = 0; c < 3; c++) pre[3 * (k + 1) + c] = pre[3 * k + c] + fb[3 * k + c] * m;
  }
  return nb;
}
function texelSum(w, kLo, kHi, off) {
  const { edge, PHI, SPSI, mass, fb, acc } = w;
  let c0 = 0, c1 = 0, c2 = 0, s0 = 0, s1 = 0, s2 = 0;
  const t0 = edge[kLo] + off;
  let phiPrev = PHI[t0], psiPrev = SPSI[t0];
  for (let k = kLo; k <= kHi; k++) {
    const t = edge[k + 1] + off, phi = PHI[t], psi = SPSI[t];
    const dPhi = phi - phiPrev, dPsi = mass[k] - (psi - psiPrev);
    const r = fb[3 * k], g = fb[3 * k + 1], b = fb[3 * k + 2];
    c0 += r * dPhi;
    c1 += g * dPhi;
    c2 += b * dPhi;
    s0 += r * dPsi;
    s1 += g * dPsi;
    s2 += b * dPsi;
    phiPrev = phi;
    psiPrev = psi;
  }
  acc[0] = c0;
  acc[1] = c1;
  acc[2] = c2;
  acc[3] = s0;
  acc[4] = s1;
  acc[5] = s2;
}
function rowPass(w, j, sigma, sub2, nb, conv, cum) {
  const NW = CMF_TABLE.width, { pre, acc } = w;
  const wn = Math.ceil(X_CUT * sigma / U) + 1;
  for (let i = 0; i < NW; i++) {
    const T = T0 + TSTEP * i;
    const kLo = Math.max(0, Math.ceil((T - wn - G0) / sub2) - 1);
    const kHi = Math.min(nb - 1, Math.floor((T + wn - G0) / sub2));
    const kp = Math.min(kLo, nb);
    let c0 = 0, c1 = 0, c2 = 0, s0 = pre[3 * kp], s1 = pre[3 * kp + 1], s2 = pre[3 * kp + 2];
    if (kLo <= kHi) {
      texelSum(w, kLo, kHi, -T - N_MIN);
      c0 = acc[0];
      c1 = acc[1];
      c2 = acc[2];
      s0 += acc[3];
      s1 += acc[4];
      s2 += acc[5];
    }
    const o = (j * NW + i) * 4;
    conv[o] = c0;
    conv[o + 1] = c1;
    conv[o + 2] = c2;
    conv[o + 3] = 1;
    cum[o] = s0;
    cum[o + 1] = s1;
    cum[o + 2] = s2;
    cum[o + 3] = 1;
  }
}
function buildCmfLayer(id, rho) {
  const NW = CMF_TABLE.width, NR = CMF_TABLE.rows, nTab = N_MAX - N_MIN + 1;
  const conv = new Float32Array(NW * NR * 4), cum = new Float32Array(NW * NR * 4);
  const w = {
    gp: new Float64Array(3 * (NSUB + 1)),
    PHI: new Float64Array(nTab),
    SPSI: new Float64Array(nTab),
    edge: new Int32Array(NSUB + 1),
    fb: new Float64Array(3 * NSUB),
    mass: new Float64Array(NSUB),
    pre: new Float64Array(3 * (NSUB + 1)),
    acc: new Float64Array(6)
  };
  integrandPrefix(id, rho, w.gp);
  for (let j = 0; j < NR; j++) {
    const sigma = sigmaOfRow(j), sub2 = binSubOfRow(j);
    fillRow(w, sigma);
    const nb = binRow(w, sub2);
    rowPass(w, j, sigma, sub2, nb, conv, cum);
  }
  return { conv, cum };
}
var SPEC_NODES = [430, 510, 590, 670];
function specBasis(lambdaNm) {
  const x = Math.min(Math.max(lambdaNm, 400), 700);
  const n = SPEC_NODES;
  const l = (k) => {
    let p = 1;
    for (let m = 0; m < 4; m++) if (m !== k) p *= (x - n[m]) / (n[k] - n[m]);
    return p;
  };
  return [l(0), l(1), l(2), l(3)];
}
var SPEC_BASIS_QUAD = (() => {
  const a = new Float64Array(4 * QUAD_N);
  for (let i = 0; i < QUAD_N; i++) a.set(specBasis(QUAD_LAMBDA[i]), 4 * i);
  return a;
})();
function buildSpecProj(id, rho) {
  const acc = new Float64Array(16);
  for (let i = 0; i < QUAD_N; i++) {
    const l = QUAD_LAMBDA[i], w = QUAD_WEIGHT[i] * spd(id, l) * rho(l);
    const r = w * RGBCMF_QUAD[3 * i], g = w * RGBCMF_QUAD[3 * i + 1], b = w * RGBCMF_QUAD[3 * i + 2];
    for (let k = 0; k < 4; k++) {
      const bk = SPEC_BASIS_QUAD[4 * i + k];
      acc[4 * k] += r * bk;
      acc[4 * k + 1] += g * bk;
      acc[4 * k + 2] += b * bk;
    }
  }
  const out = new Float32Array(16);
  for (let k = 0; k < 4; k++) for (let c = 0; c < 3; c++) out[4 * k + c] = acc[4 * k + c];
  return out;
}
function binBases(lambdaNm) {
  const bb = 1 - smoothstep(480, 520, lambdaNm), br = smoothstep(570, 610, lambdaNm);
  return [br, 1 - br - bb, bb];
}
function buildBins(K, rho) {
  const width = 300 / K;
  const lambda = new Float32Array(K);
  const w = new Float64Array(3 * K), wr = new Float64Array(3 * K);
  for (let j = 0; j < K; j++) lambda[j] = 400 + (j + 0.5) * width;
  for (let s = 0; s < QUAD_N - 1; s++) {
    const a = QUAD_LAMBDA[s], mid = a + 0.5 * QUAD_STEP;
    const j = Math.min(Math.max(Math.floor((mid - 400) / width), 0), K - 1);
    const ra = rho(a), rb = rho(a + QUAD_STEP);
    for (let c = 0; c < 3; c++) {
      const fa = RGBCMF_QUAD[3 * s + c], fbv = RGBCMF_QUAD[3 * s + 3 + c];
      w[3 * j + c] += 0.5 * QUAD_STEP * (fa + fbv);
      wr[3 * j + c] += 0.5 * QUAD_STEP * (ra * fa + rb * fbv);
    }
  }
  const B = Array.from(lambda, (l) => binBases(l));
  const S = new Array(9).fill(0);
  for (let j = 0; j < K; j++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) S[3 * c + k] += w[3 * j + c] * B[j][k];
  const Si = mat3Inverse(S);
  const W = new Float32Array(9 * K);
  for (let j = 0; j < K; j++) {
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        let v = 0;
        for (let k = 0; k < 3; k++) v += wr[3 * j + row] * B[j][k] * Si[3 * k + col];
        W[9 * j + 3 * col + row] = v;
      }
    }
  }
  return { lambda, width, W };
}

// engine/spectral/half.ts
var F32 = new Float32Array(1);
var U32 = new Uint32Array(F32.buffer);
function toHalf(f) {
  F32[0] = f;
  const x = U32[0];
  const sign = x >>> 16 & 32768;
  const exp = x >>> 23 & 255;
  let mant = x & 8388607;
  if (exp === 255) return sign | 31744 | (mant !== 0 ? 512 : 0);
  const e = exp - 127 + 15;
  if (e >= 31) return sign | 31744;
  if (e <= 0) {
    if (e < -10) return sign;
    mant |= 8388608;
    const shift = 14 - e;
    let h2 = mant >>> shift;
    const rem2 = mant & (1 << shift) - 1, halfway = 1 << shift - 1;
    if (rem2 > halfway || rem2 === halfway && (h2 & 1) !== 0) h2++;
    return sign | h2;
  }
  let h = e << 10 | mant >>> 13;
  const rem = mant & 8191;
  if (rem > 4096 || rem === 4096 && (h & 1) !== 0) h++;
  return sign | h;
}
function toHalfArray(a) {
  const out = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = toHalf(a[i]);
  return out;
}

// engine/scene/spectralTextures.ts
var CLEAR_TINT = { type: "clear", edgeNm: 550, widthNm: 50, floor: 1 };
function makeArrayTexture(data, name, dims = CMF_TABLE) {
  const t = new THREE2.DataArrayTexture(data, dims.width, dims.rows, dims.layers);
  t.name = name;
  t.format = THREE2.RGBAFormat;
  t.type = THREE2.HalfFloatType;
  t.minFilter = THREE2.LinearFilter;
  t.magFilter = THREE2.LinearFilter;
  t.wrapS = THREE2.ClampToEdgeWrapping;
  t.wrapT = THREE2.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
function sameTint(a, b) {
  if (!a || a.type !== b.type) return false;
  return a.type === "clear" || a.edgeNm === b.edgeNm && a.widthNm === b.widthNm && a.floor === b.floor;
}
var tintKey = (t) => t.type === "clear" ? "clear" : `${t.type}|${t.edgeNm}|${t.widthNm}|${t.floor}`;
var KEPT_TINTS = 4;
var SpectralTextures = class {
  conv;
  cum;
  specProj;
  bins;
  spdRgb;
  /** Incremented on every rebuild of the material tables (uniforms refresh their copies of the bins). */
  version = 0;
  /** Wall time of the last build [ms] (layers, projection and bins). */
  lastBuildMs = 0;
  built = /* @__PURE__ */ new Set();
  tint = null;
  tables = null;
  // R11: the current tint's (also in `kept`)
  kept = /* @__PURE__ */ new Map();
  rho;
  layerLen;
  constructor(s) {
    this.layerLen = CMF_TABLE.width * CMF_TABLE.rows * 4;
    const n = this.layerLen * CMF_TABLE.layers;
    this.conv = makeArrayTexture(new Uint16Array(n), "uCmfConv");
    this.cum = makeArrayTexture(new Uint16Array(n), "uCmfCum");
    this.specProj = SPD_IDS.map(() => new THREE2.Matrix4());
    this.bins = {
      6: { lambda: new Array(6).fill(0), W: Array.from({ length: 6 }, () => new THREE2.Matrix3()), width: 50 },
      8: { lambda: new Array(8).fill(0), W: Array.from({ length: 8 }, () => new THREE2.Matrix3()), width: 37.5 }
    };
    this.spdRgb = SPD_IDS.map((id) => {
      const c = spdRgb(id);
      return new THREE2.Vector3(c[0], c[1], c[2]);
    });
    this.rho = materialFactor(CLEAR_TINT);
    this.built.add(0);
    this.setMaterial(s ?? { pitchesNm: [1e3], depthNm: 50, nc: 1.5, gAzimuthRad: null, recycle: true, tint: CLEAR_TINT });
  }
  /** Active material changed (or its tint values): rebuild the built layers, the projection and the bins.
   *  A summary whose tint equals the current one is a no-op (ρ_M depends on the tint only). */
  setMaterial(s) {
    if (sameTint(this.tint, s.tint)) return;
    const t0 = performance.now();
    this.tint = { ...s.tint };
    this.rho = materialFactor(this.tint);
    const key = tintKey(this.tint);
    let tables = this.kept.get(key);
    if (tables) this.kept.delete(key);
    else {
      tables = {
        layers: /* @__PURE__ */ new Map(),
        specProj: SPD_IDS.map((id) => buildSpecProj(id, this.rho)),
        bins: { 6: buildBins(6, this.rho), 8: buildBins(8, this.rho) }
      };
    }
    this.kept.set(key, tables);
    while (this.kept.size > KEPT_TINTS) this.kept.delete(this.kept.keys().next().value);
    this.tables = tables;
    for (const layer of this.built) this.buildLayer(layer);
    SPD_IDS.forEach((_, k) => this.specProj[k].fromArray(tables.specProj[k]));
    for (const K of [6, 8]) {
      const b = tables.bins[K], dst = this.bins[K];
      for (let j = 0; j < K; j++) {
        dst.lambda[j] = b.lambda[j];
        dst.W[j].fromArray(b.W, 9 * j);
      }
      dst.width = b.width;
    }
    this.version++;
    this.lastBuildMs = performance.now() - t0;
  }
  /** Builds the table layer of an SPD if a light selects it for the first time. */
  ensureLayer(id) {
    const layer = SPD_IDS.indexOf(id);
    if (layer < 0) return;
    if (this.built.has(layer)) return;
    const t0 = performance.now();
    this.built.add(layer);
    this.buildLayer(layer);
    this.version++;
    this.lastBuildMs = performance.now() - t0;
  }
  isBuilt(id) {
    return this.built.has(SPD_IDS.indexOf(id));
  }
  /** Writes an SPD layer of the current tint into the textures (R11: computed once per tint and kept). */
  buildLayer(layer) {
    let h = this.tables?.layers.get(layer);
    if (!h) {
      const { conv, cum } = buildCmfLayer(SPD_IDS[layer], this.rho);
      h = { conv: toHalfArray(conv), cum: toHalfArray(cum) };
      this.tables?.layers.set(layer, h);
    }
    const off = layer * this.layerLen;
    this.conv.image.data.set(h.conv, off);
    this.cum.image.data.set(h.cum, off);
    this.conv.addLayerUpdate(layer);
    this.cum.addLayerUpdate(layer);
    this.conv.needsUpdate = true;
    this.cum.needsUpdate = true;
  }
  dispose() {
    this.conv.dispose();
    this.cum.dispose();
  }
};

// engine/scene/studioEnv.ts
import * as THREE3 from "three";

// engine/scene/relief.ts
var MAX_WAVES = 32;
var WAVINESS_LAMBDA_MM = [8, 40];
var ORANGE_PEEL_LAMBDA_MM = [0.5, 5];
var SPECTRAL_EXPONENT = 1.5;
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function stream(seed, salt) {
  const s = (Math.imul((seed | 0) ^ 1540483477, 2654435761) ^ Math.imul(salt, 2246822507)) >>> 0;
  return mulberry32(s);
}
function randomWaves(n, lamMin, lamMax, rnd) {
  const out = [];
  if (n <= 0) return out;
  const perm = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = perm[i];
    perm[i] = perm[j];
    perm[j] = t;
  }
  const logSpan = Math.log(lamMax / lamMin);
  for (let k = 0; k < n; k++) {
    const lambda = lamMin * Math.exp(logSpan * (k + rnd()) / n);
    const theta = Math.PI * (perm[k] + rnd()) / n;
    let phase = rnd();
    if (!(phase >= 0 && phase < 1)) phase = 0;
    out.push({ fx: Math.cos(theta) / lambda, fy: Math.sin(theta) / lambda, lambda, phase });
  }
  return out;
}
function embossWaves(e) {
  const P = e.pitchMm, A = 0.5 * Math.max(0, e.heightUm) * 1e-3;
  if (e.emboss === "none" || !(P > 0) || !(A > 0)) return [];
  if (e.emboss === "lines") return [{ fx: 0, fy: 1 / P, A }];
  const c = Math.SQRT1_2 / P;
  return [{ fx: c, fy: c, A }, { fx: -c, fy: c, A }];
}
function buildWaves(r, card, counts) {
  const data = new Float32Array(4 * MAX_WAVES);
  const emb = embossWaves(card);
  const wavDeg = Math.max(0, Number.isFinite(r.wavinessDeg) ? r.wavinessDeg : 0);
  const peelUm = Math.max(0, Number.isFinite(r.orangePeelUm) ? r.orangePeelUm : 0);
  let nBoard = wavDeg > 0 ? Math.max(0, Math.floor(counts.board)) : 0;
  let nCoat = peelUm > 0 ? Math.max(0, Math.floor(counts.coat)) : 0;
  const nEmb = emb.length;
  while (nBoard + nCoat + nEmb > MAX_WAVES) {
    if (nCoat > nBoard) nCoat--;
    else nBoard--;
  }
  let k = 0;
  const put = (fx, fy, A, phase) => {
    data[4 * k] = fx;
    data[4 * k + 1] = fy;
    data[4 * k + 2] = A;
    data[4 * k + 3] = phase;
    k++;
  };
  const board = randomWaves(nBoard, WAVINESS_LAMBDA_MM[0], WAVINESS_LAMBDA_MM[1], stream(r.seed, 1));
  if (board.length) {
    let s = 0;
    for (const w of board) s += Math.pow(w.lambda, 2 * SPECTRAL_EXPONENT - 2);
    const c = wavDeg * Math.PI / 180 / Math.sqrt(2 * Math.PI * Math.PI * s);
    for (const w of board) put(w.fx, w.fy, c * Math.pow(w.lambda, SPECTRAL_EXPONENT), w.phase);
  }
  if (card.layer === "foil") for (const e of emb) put(e.fx, e.fy, e.A, 0);
  const boardRange = [0, k];
  const coat = randomWaves(nCoat, ORANGE_PEEL_LAMBDA_MM[0], ORANGE_PEEL_LAMBDA_MM[1], stream(r.seed, 2));
  if (coat.length) {
    let s = 0;
    for (const w of coat) s += Math.pow(w.lambda, 2 * SPECTRAL_EXPONENT);
    const c = peelUm * 1e-3 * Math.sqrt(2 / s);
    for (const w of coat) put(w.fx, w.fy, c * Math.pow(w.lambda, SPECTRAL_EXPONENT), w.phase);
  }
  if (card.layer === "varnish") for (const e of emb) put(e.fx, e.fy, e.A, 0);
  const coatRange = [boardRange[1], k - boardRange[1]];
  return { data, board: boardRange, coat: coatRange };
}

// raw:D:\Temp\claude\s\137341925904\scratchpad\holospot-clone-run1\engine\shaders\env.vert
var env_default = "// env.vert — BackSide box around the CubeCamera at the origin; the fragment shader evaluates the studio radiance for the\r\n// world direction of each cube texel (spec §5.3, R04 §2.5 / §6.4).\r\nvarying vec3 vDir;\r\nvoid main() {\r\n  vDir = (modelMatrix * vec4(position, 1.0)).xyz;\r\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\r\n}\r\n";

// raw:D:\Temp\claude\s\137341925904\scratchpad\holospot-clone-run1\engine\shaders\env.frag
var env_default2 = '// env.frag — procedural studio environment ("Noir", spec §5.3 / §5.2; R04 §2.5), radiance per world direction.\r\n// GPU twin of physics/geometry.ts `studioEnvRadiance` (WP-A), so CPU checks and the cube agree. The cube is captured\r\n// by a CubeCamera at the origin and prefiltered by PMREM; hero lights are analytic and never in the cube (§4.6).\r\n// World frame: card normal at rest = +Z toward the camera, +Y up (§4.1). θ from +Z, φ counter-clockwise from +X.\r\n// Elements, all neutral grey, per unit DialKit level:\r\n//   rim strips ×2   θ 78°, φ 0° / 180°, 5° radial × 60° tangential, `uRims`\r\n//   top fill        θ 62°, φ 90°, 60° × 60°, 15 % hot centre: 1 + 0.15·(1 − min(r², 1)), r the normalised radius\r\n//   scrim           θ 20°, φ 90° (above the lens), 20° radial × 50° tangential, ×0.5 at the edge nearest the lens\r\n//                   rising linearly (in angle) to ×1.0 at the far edge, `uScrim`\r\n//   camera side     z ≥ 0 where no panel covers: `uCameraSide` × mix(1, f(dir), `uCameraTexture`), f = (0.5 + 4.5·B)/m,\r\n//                   B = max of 5 seeded soft blobs (angular σ 12–25°), m = the hemisphere mean of 0.5 + 4.5·B, so f has\r\n//                   mean 1 (the level stays `camera side`) and a 10:1 blob-to-floor contrast\r\n//   behind the card z < 0: `uBehind` (0 on black; 0.6 × "backdrop in reflections" on white, §5.2)\r\n// Panels are gnomonic rectangles facing the origin with the analytic rects\' ê_θ / ê_φ axes (half-extents\r\n// tan(half-angle) on the plane at distance 1) and 3° smoothstep edges centred on the nominal edge; panel radiance\r\n// adds, and the camera side fills the uncovered remainder max(1 − Σ mask, 0). Edges are 4× supersampled.\r\nuniform float uRims, uFill, uScrim, uCameraSide, uCameraTexture, uBehind;\r\nuniform vec4 uBlobs[5];               // xyz: unit centre direction, w: angular σ [rad]\r\nuniform float uBlobNorm;              // m\r\nvarying vec3 vDir;\r\n\r\nconst float ENV_DEG = 0.017453292519943295;\r\nconst float ENV_EDGE = 3.0 * ENV_DEG;\r\n\r\n// Mask of a gnomonic panel centred on (θ, φ) with angular half-sizes (hu radial, hw tangential); `ang` returns the\r\n// angular coordinates (radial, tangential) of d on the panel [rad] (radial < 0 is the side nearest the zenith/lens).\r\nfloat envPanel(vec3 d, float th, float ph, float hu, float hw, out vec2 ang) {\r\n  vec3 c  = vec3(sin(th) * cos(ph), sin(th) * sin(ph), cos(th));\r\n  vec3 er = vec3(cos(th) * cos(ph), cos(th) * sin(ph), -sin(th));\r\n  vec3 et = vec3(-sin(ph), cos(ph), 0.0);\r\n  float z = dot(d, c);\r\n  ang = vec2(1.0e3);\r\n  if (z <= 1e-6) return 0.0;\r\n  ang = atan(vec2(dot(d, er), dot(d, et)) / z);\r\n  float e = 0.5 * ENV_EDGE;\r\n  float mu = 1.0 - smoothstep(0.0, 1.0, (abs(ang.x) - (hu - e)) / (2.0 * e));\r\n  float mw = 1.0 - smoothstep(0.0, 1.0, (abs(ang.y) - (hw - e)) / (2.0 * e));\r\n  return mu * mw;\r\n}\r\n\r\nfloat envCameraSide(vec3 d) {\r\n  float B = 0.0;\r\n  for (int k = 0; k < 5; ++k) {\r\n    float a = acos(clamp(dot(d, uBlobs[k].xyz), -1.0, 1.0)) / uBlobs[k].w;\r\n    B = max(B, exp(-0.5 * a * a));\r\n  }\r\n  return (0.5 + 4.5 * B) / uBlobNorm;\r\n}\r\n\r\nfloat envStudio(vec3 d) {\r\n  vec2 a; float m, cover = 0.0, L = 0.0;\r\n  m = envPanel(d, 78.0 * ENV_DEG, 0.0, 2.5 * ENV_DEG, 30.0 * ENV_DEG, a);              // rim right\r\n  cover += m; L += uRims * m;\r\n  m = envPanel(d, 78.0 * ENV_DEG, 180.0 * ENV_DEG, 2.5 * ENV_DEG, 30.0 * ENV_DEG, a);  // rim left\r\n  cover += m; L += uRims * m;\r\n  m = envPanel(d, 62.0 * ENV_DEG, 90.0 * ENV_DEG, 30.0 * ENV_DEG, 30.0 * ENV_DEG, a);  // top fill, hot centre\r\n  if (m > 0.0) { vec2 s = a / (30.0 * ENV_DEG); cover += m; L += uFill * m * (1.0 + 0.15 * (1.0 - min(dot(s, s), 1.0))); }\r\n  m = envPanel(d, 20.0 * ENV_DEG, 90.0 * ENV_DEG, 10.0 * ENV_DEG, 25.0 * ENV_DEG, a);  // scrim, graded\r\n  if (m > 0.0) { cover += m; L += uScrim * m * (0.75 + 0.25 * clamp(a.x / (10.0 * ENV_DEG), -1.0, 1.0)); }\r\n  float front = L + uCameraSide * mix(1.0, envCameraSide(d), uCameraTexture) * max(1.0 - cover, 0.0);\r\n  return mix(uBehind, front, smoothstep(-0.002, 0.002, d.z));                           // z < 0: behind the card\r\n}\r\n\r\nvoid main() {\r\n  vec3 dx = dFdx(vDir) * 0.25, dy = dFdy(vDir) * 0.25;                                  // 4× supersampled edges\r\n  float L = 0.25 * (envStudio(normalize(vDir - dx - dy)) + envStudio(normalize(vDir + dx - dy))\r\n                  + envStudio(normalize(vDir - dx + dy)) + envStudio(normalize(vDir + dx + dy)));\r\n  gl_FragColor = vec4(vec3(L), 1.0);\r\n}\r\n';

// engine/scene/studioEnv.ts
var CAMERA_SIDE_SEED = 20973;
function cameraSideBlobs(seed = CAMERA_SIDE_SEED) {
  const rnd = mulberry32(seed);
  const blobs = [];
  for (let k = 0; k < 5; k++) {
    const z = rnd(), phi = 2 * Math.PI * rnd();
    const s = Math.sqrt(Math.max(0, 1 - z * z));
    const sigma = (12 + 13 * rnd()) * Math.PI / 180;
    blobs.push(new THREE3.Vector4(s * Math.cos(phi), s * Math.sin(phi), z, sigma));
  }
  const NZ = 96, NP = 192;
  let sum = 0;
  for (let i = 0; i < NZ; i++) {
    const z = (i + 0.5) / NZ, s = Math.sqrt(1 - z * z);
    for (let j = 0; j < NP; j++) {
      const phi = 2 * Math.PI * (j + 0.5) / NP;
      const x = s * Math.cos(phi), y = s * Math.sin(phi);
      let B = 0;
      for (const b of blobs) {
        const a = Math.acos(Math.min(1, Math.max(-1, x * b.x + y * b.y + z * b.z))) / b.w;
        B = Math.max(B, Math.exp(-0.5 * a * a));
      }
      sum += 0.5 + 4.5 * B;
    }
  }
  return { blobs, norm: sum / (NZ * NP) };
}
var StudioEnv = class {
  r;
  size;
  cubeRT;
  cubeCam;
  scene = new THREE3.Scene();
  material;
  box;
  pmrem;
  envRT = null;
  last = null;
  /** Milliseconds (CPU wall time, including GPU sync only where the driver blocks) of the last regeneration. */
  lastMs = 0;
  constructor(r, size) {
    this.r = r;
    this.size = size;
    this.cubeRT = new THREE3.WebGLCubeRenderTarget(size, {
      type: THREE3.HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
      minFilter: THREE3.LinearFilter,
      magFilter: THREE3.LinearFilter
    });
    this.cubeRT.texture.name = "studioCapture";
    this.cubeCam = new THREE3.CubeCamera(0.05, 10, this.cubeRT);
    const blobs = cameraSideBlobs();
    this.material = new THREE3.ShaderMaterial({
      name: "StudioEnv",
      vertexShader: env_default,
      fragmentShader: env_default2,
      uniforms: {
        uRims: { value: 3 },
        uFill: { value: 0.4 },
        uScrim: { value: 0.4 },
        uCameraSide: { value: 4e-3 },
        uCameraTexture: { value: 1 },
        uBehind: { value: 0 },
        uBlobs: { value: blobs.blobs },
        uBlobNorm: { value: blobs.norm }
      },
      side: THREE3.BackSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: THREE3.NoBlending
    });
    this.box = new THREE3.Mesh(new THREE3.BoxGeometry(2, 2, 2), this.material);
    this.box.frustumCulled = false;
    this.scene.add(this.box);
    this.scene.add(this.cubeCam);
    this.pmrem = new THREE3.PMREMGenerator(r);
    this.pmrem.compileCubemapShader();
  }
  /** PMREM cube texture (`uEnv`). Before the first `update` it is null. */
  get texture() {
    return this.envRT?.texture ?? null;
  }
  /** `uEnvMaxLod` = mip count − 1 (6 for 512, 5 for 256). */
  get maxLod() {
    return this.envRT ? this.envRT.texture.mipmaps.length - 1 : 0;
  }
  get ready() {
    return this.envRT !== null;
  }
  /** True when `e` differs from the values of the current cube (or no cube exists yet). */
  changed(e) {
    const l = this.last;
    return !this.envRT || !l || l.rims !== e.rims || l.fill !== e.fill || l.scrim !== e.scrim || l.cameraSide !== e.cameraSide || l.cameraTexture !== e.cameraTexture || l.behind !== e.behind;
  }
  /** Debounced regeneration for the frame loop (§5.3): call every frame with the current values (after the §5.2
   *  background adaptation, e.g. physics/geometry.ts `envLevels`); regenerates at most every `minIntervalMs` while
   *  they keep changing, immediately when `immediate` (freeze=1) or on the first call. Returns true if it regenerated. */
  updateDebounced(e, nowMs, immediate = false, minIntervalMs = 100) {
    if (!this.changed(e)) return false;
    if (!immediate && this.envRT && nowMs - this.lastRegen < minIntervalMs) return false;
    this.update(e);
    this.lastRegen = nowMs;
    return true;
  }
  lastRegen = -Infinity;
  /** Regenerates the capture and the PMREM if any value changed (or on the first call). */
  update(e) {
    if (!this.changed(e)) return;
    const t0 = performance.now();
    const u = this.material.uniforms;
    u.uRims.value = e.rims;
    u.uFill.value = e.fill;
    u.uScrim.value = e.scrim;
    u.uCameraSide.value = e.cameraSide;
    u.uCameraTexture.value = e.cameraTexture;
    u.uBehind.value = e.behind;
    const r = this.r;
    const prevTarget = r.getRenderTarget();
    const prevAutoClear = r.autoClear;
    r.autoClear = false;
    this.cubeCam.update(r, this.scene);
    this.envRT = this.pmrem.fromCubemap(this.cubeRT.texture, this.envRT);
    this.envRT.texture.name = "studioPMREM";
    r.autoClear = prevAutoClear;
    r.setRenderTarget(prevTarget);
    this.last = { ...e };
    this.lastMs = performance.now() - t0;
  }
  /** Writes `uEnv`, `uEnvMaxLod` and `uEnvIntensity` into the shared uniforms. */
  apply(u, intensity = 1) {
    if (u.uEnv) u.uEnv.value = this.envRT ? this.envRT.texture : null;
    if (u.uEnvMaxLod) u.uEnvMaxLod.value = this.maxLod;
    if (u.uEnvIntensity) u.uEnvIntensity.value = intensity;
  }
  dispose() {
    this.cubeRT.dispose();
    this.envRT?.dispose();
    this.envRT = null;
    this.pmrem.dispose();
    this.material.dispose();
    this.box.geometry.dispose();
  }
};
var _q = new THREE3.Quaternion();
var _m4 = new THREE3.Matrix4();
var _rz = new THREE3.Matrix4();
function envRotation(rotationDeg, QL, out = new THREE3.Matrix3()) {
  _q.set(QL.x, QL.y, QL.z, QL.w).normalize().invert();
  _m4.makeRotationFromQuaternion(_q);
  _rz.makeRotationZ(-rotationDeg * Math.PI / 180);
  _rz.multiply(_m4);
  return out.setFromMatrix4(_rz);
}
function setEnvRotation(u, rotationDeg, QL) {
  const m = u.uEnvRot?.value;
  if (m instanceof THREE3.Matrix3) envRotation(rotationDeg, QL, m);
}

// engine/physics/grating.ts
function besselJ(m, x) {
  const am = Math.abs(m), h = 0.5 * x;
  let term = 1;
  for (let i = 1; i <= am; i++) term *= h / i;
  let s = term;
  const h2 = h * h;
  for (let k = 1; k < 8; k++) {
    term *= -h2 / (k * (k + am));
    s += term;
  }
  return m < 0 && (am & 1) === 1 ? -s : s;
}
function cosInside(c, nc) {
  return Math.sqrt(Math.max(1 - (1 - c * c) / (nc * nc), 0));
}
function fresnelDiel(c, nc) {
  const ci = Math.min(Math.max(c, 0), 1), ct = cosInside(ci, nc);
  const rs = (ci - nc * ct) / (ci + nc * ct), rp = (nc * ci - ct) / (nc * ci + ct);
  return 0.5 * (rs * rs + rp * rp);
}
var TRAP_TABLE = { uMax: 1.6, entries: 601, halfWindow: 0.03 };
var TRAP_CACHE = /* @__PURE__ */ new Map();
function trapRaw(u, nc) {
  const a = Math.abs(u);
  return a >= 1 ? 1 : fresnelDiel(Math.sqrt(1 - a * a), nc);
}
function buildTrapTable(nc) {
  const h = 5e-4, n = Math.round((TRAP_TABLE.uMax + 2 * TRAP_TABLE.halfWindow) / h) + 1;
  const G = new Float64Array(n);
  let prev = trapRaw(0, nc);
  for (let i = 1; i < n; i++) {
    const cur = trapRaw(i * h, nc);
    G[i] = G[i - 1] + 0.5 * h * (prev + cur);
    prev = cur;
  }
  const Gat = (u) => {
    const a = Math.abs(u), x = a / h, i = Math.min(Math.floor(x), n - 2), f = x - i;
    const v = G[i] * (1 - f) + G[i + 1] * f;
    return u < 0 ? -v : v;
  };
  const N = TRAP_TABLE.entries, w = TRAP_TABLE.halfWindow;
  const tab = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const u = TRAP_TABLE.uMax * i / (N - 1);
    tab[i] = (Gat(u + w) - Gat(u - w)) / (2 * w);
  }
  return tab;
}
var lastTrapNc = NaN;
var lastTrapTab = null;
function trapTable(nc) {
  if (nc === lastTrapNc && lastTrapTab) return lastTrapTab;
  let tab = TRAP_CACHE.get(nc);
  if (!tab) {
    tab = buildTrapTable(nc);
    TRAP_CACHE.set(nc, tab);
  }
  lastTrapNc = nc;
  lastTrapTab = tab;
  return tab;
}
function trapLookup(tab, u) {
  const N = TRAP_TABLE.entries;
  const x = Math.min(Math.abs(u), TRAP_TABLE.uMax) / TRAP_TABLE.uMax * (N - 1);
  const i = Math.min(Math.floor(x), N - 2), f = x - i;
  return tab[i] * (1 - f) + tab[i + 1] * f;
}
function etaNormalization(o) {
  const { lg, lt, invD, depthNm: depthNm2, nc, lambdaNm, R } = o;
  const ciIn = cosInside(o.ci, nc), tab = trapTable(nc);
  const k = lambdaNm * invD;
  const mMax = k > 1e-6 && Number.isFinite(k) ? Math.min(Math.floor((nc + Math.abs(lg)) / k) + 1, 4096) : 0;
  const lt2 = lt * lt, nc2 = nc * nc, phase = Math.PI * nc * depthNm2 / lambdaNm;
  let sum = 0, trap = 0;
  for (let m = -mMax; m <= mMax; m++) {
    const vx = m * k - lg, u2 = vx * vx + lt2;
    if (u2 >= nc2) continue;
    const u = Math.sqrt(u2);
    const kap = smoothstep(nc, nc - 0.1, u);
    if (kap <= 0) continue;
    const coIn = Math.sqrt(Math.max(1 - u2 / nc2, 0));
    const j = besselJ(m, Math.min(phase * (ciIn + coIn), 5.5));
    const e = kap * j * j;
    sum += e;
    trap += e * trapLookup(tab, u);
  }
  if (!(sum > 1e-9)) return 1;
  return o.recycle ? 1 / (sum - R * trap) : 1 / sum;
}
function roundTrip(s, lambdaNm) {
  return rAl(lambdaNm) * tintT2(lambdaNm, s.tint);
}
function etaNodes(s, l, gx, gy, pitchNm2, depthNm2, out, off) {
  const lg = l.x * gx + l.y * gy, lt = -l.x * gy + l.y * gx;
  const ci = Math.sqrt(Math.max(1 - (l.x * l.x + l.y * l.y), 0));
  for (let k = 0; k < 4; k++) {
    const lambdaNm = SPEC_NODES[k];
    out[off + k] = etaNormalization({ lg, lt, ci, invD: 1 / pitchNm2, depthNm: depthNm2, nc: s.nc, lambdaNm, R: roundTrip(s, lambdaNm), recycle: s.recycle });
  }
}
function etaOrientationMean(s, l, pitchNm2, depthNm2, out, off) {
  const acc = new Float64Array(4), tmp = new Float64Array(4);
  for (let k = 0; k < 8; k++) {
    const psi = k * Math.PI / 8;
    etaNodes(s, l, Math.cos(psi), Math.sin(psi), pitchNm2, depthNm2, tmp, 0);
    for (let n = 0; n < 4; n++) acc[n] += tmp[n] / 8;
  }
  for (let n = 0; n < 4; n++) out[off + n] = acc[n];
}
function familyPitch(s, f) {
  return s.pitchesNm[Math.min(f, s.pitchesNm.length - 1)];
}
function middleFamily(s) {
  return Math.floor(s.pitchesNm.length / 2);
}
function familyDepth(s, f) {
  const d = s.depthsNm;
  return d && d.length > 0 ? d[Math.min(f, d.length - 1)] : s.depthNm;
}
function etaForLight(s, l, v) {
  const ord = new Float32Array(12), mir = new Float32Array(4);
  let gx, gy;
  if (s.gAzimuthRad !== null) {
    gx = Math.cos(s.gAzimuthRad);
    gy = Math.sin(s.gAzimuthRad);
  } else {
    const qx = l.x + v.x, qy = l.y + v.y, r = Math.hypot(qx, qy), rl = Math.hypot(l.x, l.y);
    if (r > 1e-9) {
      gx = qx / r;
      gy = qy / r;
    } else if (rl > 1e-9) {
      gx = l.x / rl;
      gy = l.y / rl;
    } else {
      gx = 1;
      gy = 0;
    }
  }
  for (let f = 0; f < 3; f++) etaNodes(s, l, gx, gy, familyPitch(s, f), familyDepth(s, f), ord, 4 * f);
  if (s.gAzimuthRad !== null) etaNodes(s, l, gx, gy, familyPitch(s, 0), familyDepth(s, 0), mir, 0);
  else {
    const m = middleFamily(s);
    etaOrientationMean(s, l, familyPitch(s, m), familyDepth(s, m), mir, 0);
  }
  return { ord, mir };
}
function etaForEnv(s, v) {
  const out = new Float32Array(4);
  if (s.gAzimuthRad !== null) etaNodes(s, v, Math.cos(s.gAzimuthRad), Math.sin(s.gAzimuthRad), familyPitch(s, 0), familyDepth(s, 0), out, 0);
  else {
    const m = middleFamily(s);
    etaOrientationMean(s, v, familyPitch(s, m), familyDepth(s, m), out, 0);
  }
  return out;
}
function etaFrame(s, lights, cardRot, camPos, cardPos = [0, 0, 0]) {
  const T = column(cardRot, 0), B = column(cardRot, 1);
  const V = normalize(sub(camPos, cardPos));
  const v = { x: dot(V, T), y: dot(V, B) };
  const ord = new Float32Array(48).fill(1), mir = new Float32Array(16).fill(1);
  for (let i = 0; i < 4; i++) {
    if (lights.type[i] === 0) continue;
    const P = [lights.pos[3 * i], lights.pos[3 * i + 1], lights.pos[3 * i + 2]];
    const L = normalize(sub(P, cardPos));
    const e = etaForLight(s, { x: dot(L, T), y: dot(L, B) }, v);
    ord.set(e.ord, 12 * i);
    mir.set(e.mir, 4 * i);
  }
  return { ord, mir, env: etaForEnv(s, v) };
}

// engine/materials/build.ts
import * as THREE4 from "three";

// raw:D:\Temp\claude\s\137341925904\scratchpad\holospot-clone-run1\engine\shaders\lib\common.glsl
var common_default = "// ===== common.glsl — shared constants, hashing, statistics, optics helpers, output encoding (spec §4, §6.6) =====\r\n// GLSL ES 3.00 as compiled by three.js r187 ShaderMaterial (three prepends `#version 300 es` and highp precision).\r\n// Name hygiene (§6.6): nothing here redefines luminance(), linearToOutputTexel(), LinearTransferOETF,\r\n// sRGBTransferEOTF/OETF, viewMatrix, cameraPosition, isOrthographic, texture2D, textureCube, gl_FragColor or\r\n// HIGH_PRECISION, which three's prefix already provides.\r\n//\r\n// Uniforms declared here (§6.5, TierConfig.trips, all int, set per tier):\r\n//   uMaxOrder  diffraction orders evaluated (3 high, 2 medium/low)\r\n//   uGhB       M2 border Gauss–Hermite nodes (4 / 2)\r\n//   uVorR      M2 Voronoi pass-2 window radius (2 / 1)\r\n//   uFlakeR    M3 regime-A candidate search radius (1 / 0)\r\n//   uBCells    M3 regime-B spatial cells per axis (3 / 2)\r\n//   uBBins     M3 regime-B azimuth bins\r\n//   uBLevels   M3 regime-B LOD levels (2 / 1)\r\n// Loops whose bodies call element functions or table lookups take their trip counts from these uniforms (§6.1),\r\n// so drivers cannot unroll them; HOLO_NOUNROLL(n) does the same for a compile-time count.\r\n\r\n// ---- Defaults for every define the library tests, so that a partial define set (back/edge shaders, tests)\r\n// still compiles: in GLSL ES an undefined identifier inside #if is an error, not 0.\r\n#ifndef NSPD\r\n#define NSPD 5\r\n#endif\r\n#ifndef MAX_LIGHTS\r\n#define MAX_LIGHTS 4\r\n#endif\r\n#ifndef DEBUG_VIEW\r\n#define DEBUG_VIEW 0\r\n#endif\r\n#ifndef RECT_EXACT\r\n#define RECT_EXACT 0\r\n#endif\r\n#ifndef RECT_LTC\r\n#define RECT_LTC 0\r\n#endif\r\n#ifndef NB\r\n#define NB 0\r\n#endif\r\n#ifndef IBL_ORDERS\r\n#define IBL_ORDERS 0\r\n#endif\r\n#ifndef DISCRETE_LIGHTS\r\n#define DISCRETE_LIGHTS 2\r\n#endif\r\n#ifndef DISCRETE_LIGHTS_B\r\n#define DISCRETE_LIGHTS_B 1\r\n#endif\r\n#ifndef FLAKE_ENV\r\n#define FLAKE_ENV 0\r\n#endif\r\n#ifndef WEAR_CELLS\r\n#define WEAR_CELLS 2\r\n#endif\r\n\r\n#define saturate(a) clamp(a, 0.0, 1.0)          // three defines saturate only in its `common` chunk (§4.3.3)\r\n\r\nconst float PI  = 3.14159265359;\r\nconst float TAU = 6.28318530718;\r\n\r\nuniform int uMaxOrder, uGhB, uVorR, uFlakeR, uBCells, uBBins, uBLevels;\r\n\r\n// n + 0 at run time, but not a constant expression: keeps a compile-time trip count from being unrolled (§6.1).\r\n#define HOLO_NOUNROLL(n) ((n) + min(uMaxOrder, 0))\r\n\r\nfloat sq(float x) { return x * x; }\r\nfloat max3(vec3 c) { return max(max(c.x, c.y), c.z); }\r\n\r\n// ---- Hashing (R03 §3.1; Jarzynski & Olano 2020). Random numbers come only from integer card-space cells (§4.11).\r\nuvec3 pcg3d(uvec3 v) {\r\n  v = v * 1664525u + 1013904223u;\r\n  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;\r\n  v ^= v >> 16u;\r\n  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;\r\n  return v;\r\n}\r\n// Three uniforms in [0, 1) per (cell, salt). The top 24 bits are converted exactly, so floor(r·K) < K always\r\n// (R03's 32-bit · 2^-32 form can round up to exactly 1.0).\r\nvec3 rnd3(ivec2 c, uint salt) {\r\n  return vec3(pcg3d(uvec3(uvec2(c + ivec2(1 << 20)), salt)) >> 8u) * (1.0 / 16777216.0);\r\n}\r\n// Box–Muller: two independent standard normals from two uniforms.\r\nvec2 gauss2(vec2 u) { float r = sqrt(-2.0 * log(max(u.x, 1e-7))); return r * vec2(cos(TAU * u.y), sin(TAU * u.y)); }\r\n\r\n// ---- Gaussian statistics\r\n// Winitzki-type erf approximation, |error| ≈ 1e-4 (R03 §3.1, used by regime-B compensation).\r\nfloat erfA(float x) {\r\n  float x2 = x * x;\r\n  return sign(x) * sqrt(max(1.0 - exp(-x2 * (1.2732395 + 0.147 * x2) / (1.0 + 0.147 * x2)), 0.0));\r\n}\r\nfloat gaussPdf(float u) { return 0.39894228 * exp(-0.5 * u * u); }        // standard normal density\r\n// Standard normal CDF through erfc (Abramowitz & Stegun 7.1.26, |Δerf| < 1.5e-7): accurate in absolute terms\r\n// and in both tails, which the truncated-normal moments of elemOrdersRect (§4.5) need.\r\nfloat gaussCdf(float u) {\r\n  float z = abs(u) * 0.70710678;\r\n  float t = 1.0 / (1.0 + 0.3275911 * z);\r\n  float y = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))))\r\n          * exp(-z * z);                                          // erfc(z)\r\n  return u >= 0.0 ? 1.0 - 0.5 * y : 0.5 * y;\r\n}\r\nfloat gauss1(float x, float s) { s = max(s, 1e-12); return exp(-0.5 * x * x / (s * s)) * (0.39894228 / s); }\r\n\r\n// ---- Special functions\r\n// J_m(x), 0 <= m <= 8, 0 <= x <= 5: 8-term series, verbatim from R02 §2.6 (|error| < 4e-5 at x = 4, < 1.4e-3 at 5).\r\nfloat besselJ(int m, float x) {\r\n  float h = 0.5 * x, term = 1.0;\r\n  for (int i = 1; i <= 8; ++i) if (i <= m) term *= h / float(i);      // h^m / m!\r\n  float s = term, h2 = h * h;\r\n  for (int k = 1; k < 8; ++k) { term *= -h2 / float(k * (k + m)); s += term; }\r\n  return s;\r\n}\r\n// exp(-k)·I0(k), Abramowitz & Stegun 9.8.1/9.8.2, verbatim from R02 §6.5.\r\nfloat i0e(float k) {\r\n  k = abs(k);\r\n  if (k < 3.75) {\r\n    float t = k / 3.75; t *= t;\r\n    return exp(-k) * (1.0 + t * (3.5156229 + t * (3.0899424 + t * (1.2067492 + t * (0.2659732 + t * (0.0360768 + t * 0.0045813))))));\r\n  }\r\n  float u = 3.75 / k;\r\n  return (0.39894228 + u * (0.01328592 + u * (0.00225319 + u * (-0.00157565 + u * (0.00916281 + u * (-0.02057706\r\n         + u * (0.02635537 + u * (-0.01647633 + u * 0.00392377)))))))) / sqrt(k);\r\n}\r\n\r\n// ---- Dielectric optics (R02 §2.6). Cosines are taken against the surface normal; nc = index of the medium below.\r\nfloat cosInside(float cAir, float nc) { return sqrt(max(1.0 - (1.0 - cAir * cAir) / (nc * nc), 0.0)); }\r\n// Exact unpolarised Fresnel reflectance, air -> nc: 0.040 / 0.042 / 0.050 / 0.089 / 0.171 / 0.388 / 0.613 at\r\n// 0 / 30 / 45 / 60 / 70 / 80 / 85° for n = 1.5 (§4.7).\r\nfloat fresnelDiel(float cAir, float nc) {\r\n  float ci = clamp(cAir, 0.0, 1.0), ct = cosInside(ci, nc);\r\n  float rs = (ci - nc * ct) / max(ci + nc * ct, 1e-12), rp = (nc * ci - ct) / max(nc * ci + ct, 1e-12);\r\n  return 0.5 * (rs * rs + rp * rp);\r\n}\r\n// Refraction into a flat layer of index nc whose top has normal N (§4.1). D and the result are unit vectors that\r\n// point away from the surface: D_t/nc + N·√(1 − |D_t|²/nc²), D_t = D − N(D·N).\r\nvec3 refractIn(vec3 D, vec3 N, float nc) {\r\n  vec3 Dt = D - N * dot(D, N);\r\n  return Dt / nc + N * sqrt(max(1.0 - dot(Dt, Dt) / (nc * nc), 0.0));\r\n}\r\n// Inverse of refractIn: internal direction Dp (pointing away from the surface) leaves through the top into air.\r\n// Returns vec3(0) under total internal reflection (n_c·|Dp_t| ≥ 1) or when Dp heads back into the layer.\r\nvec3 refractOut(vec3 Dp, vec3 N, float nc) {\r\n  float c = dot(Dp, N);\r\n  vec3 Dt = (Dp - N * c) * nc;\r\n  float k = 1.0 - dot(Dt, Dt);\r\n  return (k <= 0.0 || c <= 0.0) ? vec3(0.0) : Dt + N * sqrt(k);\r\n}\r\n\r\n// ---- 2×2 symmetric covariance: symmetrise and clamp both eigenvalues to >= eps (positive definite result).\r\nmat2 psd2(mat2 S, float eps) {\r\n  float a = S[0][0], c = S[1][1], b = 0.5 * (S[0][1] + S[1][0]);\r\n  float m = 0.5 * (a + c), d = 0.5 * (a - c), r = sqrt(d * d + b * b);\r\n  float l1 = m + r, l2 = m - r;                                   // l1 >= l2\r\n  if (l2 >= eps) return mat2(a, b, b, c);\r\n  if (r <= 1e-6 * abs(m) + 1e-30) return mat2(max(m, eps));      // (near-)isotropic\r\n  vec2 e = d >= 0.0 ? vec2(d + r, b) : vec2(b, r - d);           // eigenvector of l1, |e| >= r > 0\r\n  e /= length(e);\r\n  vec2 f = vec2(-e.y, e.x);\r\n  return max(l1, eps) * outerProduct(e, e) + max(l2, eps) * outerProduct(f, f);\r\n}\r\n\r\n// ---- Output (§4.14). NaN and ±Inf are removed by bit pattern before any arithmetic: on GPUs whose min/max follow\r\n// IEEE-754-2008 minNum/maxNum, clamp() turns NaN into ±6e4, and isnan() may be folded away (ES 3.00 allows isnan\r\n// to return false; ANGLE's Metal backend compiles with fast math).\r\nvec3 sanitize(vec3 c) {\r\n  uvec3 b = floatBitsToUint(c) & 0x7fffffffu;\r\n  return mix(c, vec3(0.0), greaterThanEqual(b, uvec3(0x7f800000u)));\r\n}\r\nconst float ENC_S = 0.25;                                     // compression knee at max3(c) = 4\r\n// The Holo cloth's fold shadow (card.vert: 0 on every other object): the light a fold's valley hides, applied to the\r\n// whole radiance as holocloth does (scene/cloth.ts). Only the card programs (assemble(): CARD_PROGRAM, card.vert) have\r\n// the varying; the passes that include this file with their own vertex shader (output, glare, depth of field) do not.\r\n#ifdef CARD_PROGRAM\r\nvarying float vOcc;\r\n#define HOLO_OCC_K (1.0 - vOcc)\r\n#else\r\n#define HOLO_OCC_K 1.0\r\n#endif\r\nvec4 encodeCard(vec3 c) {\r\n  c = clamp(sanitize(c), vec3(-6.0e4), vec3(6.0e4)) * HOLO_OCC_K;\r\n  float m = max(max3(c), 0.0) * ENC_S;\r\n  return vec4(c * ENC_S / (1.0 + m), 1.0);                    // decode: c = c′ / (ENC_S·(1 − max(max3(c′), 0)))\r\n}\r\n\r\n// ---- Gamut mapping (R02 §3.7): luminance-preserving desaturation into the primaries whose luma weights are given.\r\n// c ← Y + (c − Y)·Y/S, i.e. a pull towards the grey of equal luminance along the chroma direction (hue and luminance\r\n// preserved). The hard projection uses S = Y − min(c); here the negative parts are combined by a 1.5-norm,\r\n// S = Y + ‖max(−c, 0)‖₁.₅, which equals it while one channel is negative and rounds the corner where two are (at a\r\n// primary's hue, e.g. 463 nm for sRGB blue). The hard min switched channel there and left a derivative cusp: a\r\n// one-nanometre spike of the primary channel that the tone curve turned into a pale contour. ‖·‖₁.₅ ≥ max keeps every\r\n// channel ≥ 0; in-gamut colours are unchanged. CPU twin: spectral/cmf.ts gamutMapLuma.\r\nconst vec3 LUMA_SRGB = vec3(0.2126, 0.7152, 0.0722);\r\nconst vec3 LUMA_P3   = vec3(0.2290, 0.6917, 0.0793);\r\nvec3 gamutMapLuma(vec3 c, vec3 lumaW) {\r\n  float Y = dot(c, lumaW), mn = min(c.r, min(c.g, c.b));\r\n  if (Y <= 0.0) return vec3(0.0);\r\n  if (mn >= 0.0) return c;\r\n  vec3 e = max(-c, vec3(0.0));\r\n  vec3 e15 = e * sqrt(e);\r\n  float S = Y + pow(e15.r + e15.g + e15.b, 2.0 / 3.0);\r\n  return Y + (c - Y) * (Y / S);\r\n}\r\n";

// raw:D:\Temp\claude\s\137341925904\scratchpad\holospot-clone-run1\engine\shaders\lib\spectral.glsl
var spectral_default = "// ===== spectral.glsl — material- and SPD-convolved colour-matching tables, 4-node projection (spec §4.2) =====\r\n// Uniforms:\r\n//   uCmfConv   sampler2DArray  Ĉ_s(λ, σ_λ) = ∫ S_s·ρ_M·rgbCMF·N(λ′; λ, σ_λ) dλ′ [nm⁻¹]          (§4.2.3)\r\n//   uCmfCum    sampler2DArray  C_s(λ, σ_λ) = ∫₃₀₀^λ Ĉ_s dλ″ (dimensionless, → foilRgb_s)          (§4.2.3)\r\n//              Layout (CMF_TABLE of spectral/tables.ts): RGBA HalfFloat, LinearFilter, clamp-to-edge, no mips;\r\n//              width 512 texels, texel i at λ = 301 + 2i nm (u = (λ − 300)/1024); height 41 rows, row j at\r\n//              σ_j = 0.5·2^(j/4) nm (v = (4·log2(σ/0.5) + 0.5)/41); depth = SPD layer in SPD_IDS order.\r\n//   uSpecProj  mat4[NSPD]      §4.2.4: column k = (M_s[0][k], M_s[1][k], M_s[2][k], 0); RGB = M_s·f(SPEC_NODES)\r\n// Fixture hook (never defined in production programs): HOLO_FIXTURE_ETAN <float> makes etaAt() return a constant.\r\n\r\nconst float CMF_L0 = 300.0, CMF_SPAN = 1024.0, CMF_ROWS = 41.0;\r\nuniform highp sampler2DArray uCmfConv;\r\nuniform highp sampler2DArray uCmfCum;\r\nuniform mat4 uSpecProj[NSPD];\r\n\r\n// Row coordinate for σ_λ [nm]; callers clamp σ_λ to [0.5, 512] before their early-outs and the lookup (§4.2.3).\r\nfloat cmfRow(float sigL) { return (4.0 * log2(clamp(sigL, 0.5, 512.0) / 0.5) + 0.5) / CMF_ROWS; }\r\n\r\n// Beyond the table (λ < 301 or > 1323 nm, the first and last texel centres) a broad lobe (σ_λ up to 512 nm) still\r\n// reaches the visible: clamp-to-edge would hold the edge value instead of letting it decay, which overestimates the\r\n// tail and makes it drop abruptly at the callers' early-outs. There Ĉ is continued as the Gaussian tail of the\r\n// blurred spectrum, anchored on the edge texel: Ĉ(λ_e ± d) = Ĉ(λ_e)·exp(−d(d + 2A)/2σ²), A = distance from the\r\n// edge to the channel centroid of rgbCMF (exact when a channel's spectrum is narrow compared with σ).\r\nconst float CMF_LO = 301.0, CMF_HI = 1323.0;                 // first and last texel centres [nm]\r\nconst vec3  CMF_CENTROID = vec3(600.0, 550.0, 460.0);         // rgbCMF channel centroids [nm] (tails only)\r\n// Mills ratio Φ(−x)/φ(x) for x ≥ 0, from the erfc form of gaussCdf (no exp, so no underflow in far tails).\r\nvec3 cmfMills(vec3 x) {\r\n  vec3 t = 1.0 / (1.0 + 0.3275911 * 0.70710678 * max(x, 0.0));\r\n  return 1.25331414 * t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));\r\n}\r\n\r\n// Explicit LOD 0 everywhere: these are called inside non-uniform control flow (§4.3.3, §4.13).\r\nvec3 cmfConv(float lam, float sigL, int spd) {\r\n  float s = clamp(sigL, 0.5, 512.0), le = clamp(lam, CMF_LO, CMF_HI);\r\n  vec3 c = textureLod(uCmfConv, vec3((le - CMF_L0) / CMF_SPAN, cmfRow(s), float(spd)), 0.0).rgb;\r\n  if (lam != le) {                                            // Gaussian tail beyond the table\r\n    float d = abs(lam - le);\r\n    vec3 A = lam < le ? CMF_CENTROID - CMF_LO : CMF_HI - CMF_CENTROID;\r\n    c *= exp(-d * (d + 2.0 * A) / (2.0 * s * s));\r\n  }\r\n  return c;\r\n}\r\n// The table's cumulative, C(λ, σ) = ∫₃₀₀^λ Ĉ(λ″, σ) dλ″ (clamped to the table domain).\r\nvec3 cmfCum(float lam, float sigL, int spd) {\r\n  return textureLod(uCmfCum, vec3((lam - CMF_L0) / CMF_SPAN, cmfRow(sigL), float(spd)), 0.0).rgb;\r\n}\r\n// Cumulative from −∞, C*(λ, σ) = ∫_{−∞}^λ Ĉ(λ″, σ) dλ″: the table's C plus the blurred mass below 300 nm, with the\r\n// Gaussian tails of cmfConv integrated in closed form below 300 nm and above 1323 nm. It equals cmfCum while\r\n// σ ≤ 24 nm (the mass outside the table is then < 1e-7 of the total). The edge sum of elemOrdersRect needs it:\r\n// an edge's blur σ = √(σ_L² + (dλ/dδ)²·v_e) reaches hundreds of nm for edges nearly parallel to ĝ, and its mean\r\n// wavelength can lie below 300 nm while the edge still carries visible light (§4.5).\r\nvec3 cmfCumExt(float lam, float sigL, int spd) {\r\n  float s = clamp(sigL, 0.5, 512.0);\r\n  if (s <= 24.0) return cmfCum(lam, s, spd);\r\n  float row = cmfRow(s);\r\n  vec3 cLo = textureLod(uCmfConv, vec3((CMF_LO - CMF_L0) / CMF_SPAN, row, float(spd)), 0.0).rgb;\r\n  vec3 A = (CMF_CENTROID - CMF_LO) / s;\r\n  if (lam < CMF_L0) {                                         // ∫_{−∞}^λ of the extrapolated density\r\n    vec3 x2 = (CMF_CENTROID - lam) / s;\r\n    return cLo * s * cmfMills(x2) * exp(-0.5 * (x2 * x2 - A * A));\r\n  }\r\n  vec3 x0 = (CMF_CENTROID - CMF_L0) / s;\r\n  vec3 c = cmfCum(min(lam, CMF_HI), s, spd) + cLo * s * cmfMills(x0) * exp(-0.5 * (x0 * x0 - A * A));\r\n  if (lam > CMF_HI) {                                         // + ∫_{1323}^λ of the extrapolated density\r\n    vec3 cHi = textureLod(uCmfConv, vec3((CMF_HI - CMF_L0) / CMF_SPAN, row, float(spd)), 0.0).rgb;\r\n    vec3 Bq = (CMF_HI - CMF_CENTROID) / s, x2 = (lam - CMF_CENTROID) / s;\r\n    c += cHi * s * (cmfMills(Bq) - cmfMills(x2) * exp(-0.5 * (x2 * x2 - Bq * Bq)));\r\n  }\r\n  return c;\r\n}\r\n\r\n// Four-node spectral projection (§4.2.4): f sampled at SPEC_NODES, metal and dye inside the weights.\r\nconst vec4 SPEC_NODES = vec4(430.0, 510.0, 590.0, 670.0);\r\nvec3 specProject(vec4 f, int spd) { return (uSpecProj[spd] * f).rgb; }\r\n\r\n// Piecewise-linear interpolation of a per-node vec4 at λ (nodes 430/510/590/670 nm), constant beyond the end\r\n// nodes (§4.2.6).\r\nfloat etaAt(vec4 e, float lam) {\r\n#ifdef HOLO_FIXTURE_ETAN\r\n  return float(HOLO_FIXTURE_ETAN);\r\n#else\r\n  float x = clamp((lam - 430.0) / 80.0, 0.0, 3.0);\r\n  vec4 w = max(vec4(0.0), 1.0 - abs(vec4(x) - vec4(0.0, 1.0, 2.0, 3.0)));   // hat functions\r\n  return dot(e, w);\r\n#endif\r\n}\r\n";

// raw:D:\Temp\claude\s\137341925904\scratchpad\holospot-clone-run1\engine\shaders\lib\ltc.glsl
var ltc_default = `// ===== ltc.glsl — linearly transformed cosines for rect lights (spec §4.3.3) =====\r
// Copied from three r187 src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js (MIT):\r
// LTC_Uv, LTC_ClippedSphereFormFactor, LTC_EdgeVectorFormFactor, LTC_Evaluate, renamed to ltcUv,\r
// ltcClippedSphereFF, ltcEdgeVFF, ltcEvaluate, with two changes: (1) a fixed tangent when V ∥ N (the card centre\r
// at rest), instead of normalising a zero vector; (2) saturate() comes from the macro in common.glsl.\r
// Heitz, Dupuy, Hill, Neubelt 2016, "Real-Time Polygonal-Light Shading with Linearly Transformed Cosines".\r
// Uniforms:\r
//   uLtc1, uLtc2  sampler2D  RectAreaLightTexturesLib LTC_HALF_1 / LTC_HALF_2 (64×64 HalfFloat, LinearFilter mag,\r
//                            NearestFilter min). Read with explicit LOD 0 (non-uniform control flow, §4.3.3).\r
// ltcFormFactor is always compiled; ltcGGX only when RECT_LTC.\r
\r
uniform sampler2D uLtc1, uLtc2;\r
\r
vec2 ltcUv(const in vec3 N, const in vec3 V, const in float roughness) {\r
  const float LUT_SIZE = 64.0;\r
  const float LUT_SCALE = (LUT_SIZE - 1.0) / LUT_SIZE;\r
  const float LUT_BIAS = 0.5 / LUT_SIZE;\r
  float dotNV = saturate(dot(N, V));\r
  // texture parameterized by sqrt( GGX alpha ) and sqrt( 1 - cos( theta ) )\r
  vec2 uv = vec2(roughness, sqrt(1.0 - dotNV));\r
  uv = uv * LUT_SCALE + LUT_BIAS;\r
  return uv;\r
}\r
\r
float ltcClippedSphereFF(const in vec3 f) {\r
  // Real-Time Area Lighting: a Journey from Research to Production (p.102)\r
  // An approximation of the form factor of a horizon-clipped rectangle.\r
  float l = length(f);\r
  return max((l * l + f.z) / (l + 1.0), 0.0);\r
}\r
\r
vec3 ltcEdgeVFF(const in vec3 v1, const in vec3 v2) {\r
  float x = dot(v1, v2);\r
  float y = abs(x);\r
  // rational polynomial approximation to theta / sin( theta ) / 2PI\r
  float a = 0.8543985 + (0.4965155 + 0.0145206 * y) * y;\r
  float b = 3.4175940 + (4.1616724 + y) * y;\r
  float v = a / b;\r
  float theta_sintheta = (x > 0.0) ? v : 0.5 * inversesqrt(max(1.0 - x * x, 1e-7)) - v;\r
  return cross(v1, v2) * theta_sintheta;\r
}\r
\r
vec3 ltcEvaluate(const in vec3 N, const in vec3 V, const in vec3 P, const in mat3 mInv, const in vec3 rectCoords[4]) {\r
  // bail if point is on back side of plane of light\r
  // assumes ccw winding order of light vertices\r
  vec3 v1 = rectCoords[1] - rectCoords[0];\r
  vec3 v2 = rectCoords[3] - rectCoords[0];\r
  vec3 lightNormal = cross(v1, v2);\r
  if (dot(lightNormal, P - rectCoords[0]) < 0.0) return vec3(0.0);\r
\r
  // construct orthonormal basis around N\r
  vec3 T1, T2;\r
  vec3 Vt = V - N * dot(V, N);\r
  T1 = dot(Vt, Vt) < 1e-8 ? normalize(cross(N, abs(N.x) < 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)))\r
                          : normalize(Vt);                       // change (1): V ∥ N\r
  T2 = -cross(N, T1); // negated from paper; possibly due to a different handedness of world coordinate system\r
\r
  // compute transform\r
  mat3 mat = mInv * transpose(mat3(T1, T2, N));\r
\r
  // transform rect\r
  vec3 coords[4];\r
  coords[0] = mat * (rectCoords[0] - P);\r
  coords[1] = mat * (rectCoords[1] - P);\r
  coords[2] = mat * (rectCoords[2] - P);\r
  coords[3] = mat * (rectCoords[3] - P);\r
\r
  // project rect onto sphere\r
  coords[0] = normalize(coords[0]);\r
  coords[1] = normalize(coords[1]);\r
  coords[2] = normalize(coords[2]);\r
  coords[3] = normalize(coords[3]);\r
\r
  // calculate vector form factor\r
  vec3 vectorFormFactor = vec3(0.0);\r
  vectorFormFactor += ltcEdgeVFF(coords[0], coords[1]);\r
  vectorFormFactor += ltcEdgeVFF(coords[1], coords[2]);\r
  vectorFormFactor += ltcEdgeVFF(coords[2], coords[3]);\r
  vectorFormFactor += ltcEdgeVFF(coords[3], coords[0]);\r
\r
  // adjust for horizon clipping\r
  float result = ltcClippedSphereFF(vectorFormFactor);\r
  return vec3(result);\r
}\r
\r
// Cosine-weighted form factor of the rect (projected solid angle / π), horizon handled by LTC's sphere approximation.\r
float ltcFormFactor(vec3 N, vec3 V, vec3 P, vec3 c[4]) { return ltcEvaluate(N, V, P, mat3(1.0), c).x; }\r
\r
#if RECT_LTC\r
// GGX reflection of a rect light, including Fresnel F0 (F90 = 1). Returns radiance per unit light radiance.\r
float ltcGGX(vec3 N, vec3 V, vec3 P, float alpha, float F0, vec3 c[4]) {\r
  vec2 uv = ltcUv(N, V, sqrt(clamp(alpha, 1e-4, 1.0)));      // LUT is parameterised by sqrt(alpha)\r
  vec4 t1 = textureLod(uLtc1, uv, 0.0), t2 = textureLod(uLtc2, uv, 0.0);\r
  mat3 mInv = mat3(vec3(t1.x, 0.0, t1.y), vec3(0.0, 1.0, 0.0), vec3(t1.z, 0.0, t1.w));\r
  return (F0 * t2.x + (1.0 - F0) * t2.y) * ltcEvaluate(N, V, P, mInv, c).x;\r
}\r
#endif\r
`;

// raw:D:\Temp\claude\s\137341925904\scratchpad\holospot-clone-run1\engine\shaders\lib\lights.glsl
var lights_default = "// ===== lights.glsl — analytic light uniforms and the per-pixel light summary (spec §4.3) =====\r\n// Uniforms (§6.5; arrays of MAX_LIGHTS = 4 slots: 0 panel, 1 spot A, 2 spot B, 3 flashlight / spot C):\r\n//   uLightType[4]    int    0 off, 1 sphere, 2 rect\r\n//   uLightOrder[4]   int    evaluation order by hardness (spheres first, then radiance), −1 padded (§4.3.1)\r\n//   uLightPos[4]     vec3   centres, world m;  uPrevLightPos[4]: last frame's (motion kernel)\r\n//   uLightU[4], uLightW[4]  vec3  rect half-axes (radial, tangential), world m\r\n//   uLightRadius[4]  float  sphere radius, m\r\n//   uLightRad[4]     float  radiance (scene-linear)\r\n//   uLightSpd[4]     int    SPD layer of the spectral tables\r\n//   uLightRGB[4]     vec3   SPD colour, luminance 1\r\n//   uEtaOrd[12]      vec4   etaN per light (3 families) at the 4 spectral nodes, orders (§4.4.1)\r\n//   uEtaMir[4]       vec4   etaN per light, orientation mean, mirrors\r\n//   uEtaEnv          vec4   etaN for the environment\r\n//   uKeyLight        int    key-light slot (largest irradiance at the card centre) or −1\r\n// Rect corners: c0 = P+U+W, c1 = P+U−W, c2 = P−U−W, c3 = P−U+W; cross(c1 − c0, c3 − c0) points toward the card\r\n// (one-sided emitter, the winding ltcEvaluate expects).\r\n\r\nuniform int   uLightType[MAX_LIGHTS];\r\nuniform int   uLightOrder[MAX_LIGHTS];\r\nuniform vec3  uLightPos[MAX_LIGHTS];\r\nuniform vec3  uPrevLightPos[MAX_LIGHTS];\r\nuniform vec3  uLightU[MAX_LIGHTS];\r\nuniform vec3  uLightW[MAX_LIGHTS];\r\nuniform float uLightRadius[MAX_LIGHTS];\r\nuniform float uLightRad[MAX_LIGHTS];\r\nuniform int   uLightSpd[MAX_LIGHTS];\r\nuniform vec3  uLightRGB[MAX_LIGHTS];\r\nuniform vec4  uEtaOrd[3 * MAX_LIGHTS];\r\nuniform vec4  uEtaMir[MAX_LIGHTS];\r\nuniform vec4  uEtaEnv;\r\nuniform int   uKeyLight;\r\n\r\nstruct GLight {\r\n  int   type;   // 1 sphere, 2 rect (0: off)\r\n  int   spd;    // SPD layer\r\n  float rad;    // radiance\r\n  float A;      // projected solid angle of the footprint w.r.t. N [sr] (0 = skip the light)\r\n  float rAng;   // sphere angular radius [rad]; rect: sphere-equivalent radius √(A/(π·max(N·L, 0.05)))\r\n  vec3  L;      // unit direction to the footprint centroid\r\n  vec3  rgb;    // light colour (luminance 1) = uLightRGB[i]\r\n  mat2  S;      // footprint covariance in (T,B), peak-matched [q²], positive definite\r\n  vec2  C;      // footprint centroid in (T,B) direction cosines\r\n  vec3  c[4];   // rect corners, world [m] (LTC)\r\n  vec2  P[5];   // rect: corner directions clipped to the frame's upper hemisphere, projected to (T,B)\r\n  int   nP;     // number of clipped vertices (0 for spheres; < 3 means fully below the horizon)\r\n};\r\n\r\n// X: world position; V: view; (T,B,N): frame in which the footprint is measured (the foil frame).\r\n// Every caller skips a light with g.A <= 0, so a light behind the frame plane never paints the face (§4.3.2).\r\nGLight lightSummary(int i, vec3 X, vec3 V, vec3 T, vec3 B, vec3 N) {\r\n  GLight g;\r\n  int s = clamp(i, 0, MAX_LIGHTS - 1);\r\n  g.type = (i == s) ? uLightType[s] : 0;\r\n  g.spd = clamp(uLightSpd[s], 0, NSPD - 1);\r\n  g.rad = uLightRad[s]; g.rgb = uLightRGB[s];\r\n  g.A = 0.0; g.rAng = 0.0; g.L = N; g.S = mat2(1e-8); g.C = vec2(0.0); g.nP = 0;\r\n  for (int k = 0; k < 4; ++k) g.c[k] = vec3(0.0);\r\n  for (int k = 0; k < 5; ++k) g.P[k] = vec2(0.0);\r\n\r\n  if (g.type == 1) {\r\n    // Sphere: exact projected ellipse of the cap (R02 §3.5), turned into the peak-matched Gaussian (§4.1).\r\n    vec3 dP = uLightPos[s] - X; float dist = max(length(dP), 1e-6);\r\n    g.L = dP / dist;\r\n    float sa = clamp(uLightRadius[s] / dist, 1e-5, 0.999);\r\n    g.rAng = asin(sa);\r\n    vec2 lc = vec2(dot(g.L, T), dot(g.L, B));\r\n    float cc = max(dot(g.L, N), 0.0), r = length(lc);\r\n    vec2 er = r > 1e-5 ? lc / r : vec2(1.0, 0.0), ep = vec2(-er.y, er.x);\r\n    float ar = max(sa * cc, 1e-5), ap = sa;                       // semi-axes: radial, azimuthal\r\n    g.A = PI * ar * ap;                                           // = π sin²α cosθ (0 below the horizon via cc)\r\n    g.S = 0.5 * ar * ar * outerProduct(er, er) + 0.5 * ap * ap * outerProduct(ep, ep);   // 2 × (a²/4)\r\n    g.C = lc;\r\n    if (cc <= 0.0) g.A = 0.0;\r\n  } else if (g.type == 2) {\r\n    vec3 P0 = uLightPos[s], U = uLightU[s], W = uLightW[s];\r\n    g.c[0] = P0 + U + W; g.c[1] = P0 + U - W; g.c[2] = P0 - U - W; g.c[3] = P0 - U + W;\r\n    // Sutherland–Hodgman against N·(c − X) ≥ 1e-4·|c − X| (≤ 5 output vertices). Corners behind the plane are\r\n    // clipped, never folded back into the disk.\r\n    vec3 Q[5]; int nQ = 0;\r\n    for (int k = 0; k < 5; ++k) Q[k] = vec3(0.0);\r\n    for (int k = 0; k < 4; ++k) {\r\n      vec3 a = g.c[k] - X, b = g.c[(k + 1) & 3] - X;\r\n      float da = dot(N, a) - 1e-4 * length(a), db = dot(N, b) - 1e-4 * length(b);\r\n      if (da >= 0.0) { Q[nQ] = a; nQ++; }\r\n      if ((da >= 0.0) != (db >= 0.0)) { Q[nQ] = a + (b - a) * (da / (da - db)); nQ++; }\r\n    }\r\n    g.nP = nQ; g.rAng = 0.0;\r\n    if (nQ < 3) { g.A = 0.0; return g; }                         // light entirely behind the frame plane\r\n    for (int k = 0; k < 5; ++k) {\r\n      if (k >= nQ) break;\r\n      vec3 u = Q[k] * inversesqrt(max(dot(Q[k], Q[k]), 1e-30));\r\n      g.P[k] = vec2(dot(u, T), dot(u, B));\r\n    }\r\n    // Moments of the projected polygon, accumulated relative to vertex 0 (fan triangulation), avoiding\r\n    // E[xx] − C² cancellation.\r\n    vec2 o = g.P[0]; float A2 = 0.0, Ixx = 0.0, Iyy = 0.0, Ixy = 0.0; vec2 Cn = vec2(0.0);\r\n    for (int k = 1; k < 4; ++k) {\r\n      if (k + 1 >= nQ) break;\r\n      vec2 a = g.P[k] - o, b = g.P[k + 1] - o; float cr = a.x * b.y - b.x * a.y;\r\n      A2 += cr; Cn += (a + b) * cr;\r\n      Ixx += (a.x * a.x + a.x * b.x + b.x * b.x) * cr;\r\n      Iyy += (a.y * a.y + a.y * b.y + b.y * b.y) * cr;\r\n      Ixy += (a.x * b.y + 2.0 * a.x * a.y + 2.0 * b.x * b.y + b.x * a.y) * cr;\r\n    }\r\n    // Projected solid angle: exact cosine-weighted form factor of the clipped polygon (Lambert's edge sum with\r\n    // the LTC edge integral). The clipped polygon lies above the horizon, so no horizon approximation is needed;\r\n    // LTC's clipped-sphere estimate (ltcFormFactor) overestimates unclipped rects by l(l − f_z)/(l + 1).\r\n    // One-sided emitter: nothing when X is behind the light's plane (as ltcEvaluate).\r\n    vec3 ln = cross(g.c[1] - g.c[0], g.c[3] - g.c[0]);\r\n    vec3 F = vec3(0.0);\r\n    for (int k = 0; k < 5; ++k) {\r\n      if (k >= nQ) break;\r\n      vec3 a = Q[k], b = Q[k + 1 < nQ ? k + 1 : 0];\r\n      F += ltcEdgeVFF(a * inversesqrt(max(dot(a, a), 1e-30)), b * inversesqrt(max(dot(b, b), 1e-30)));\r\n    }\r\n    // With this winding the world-space edge sum points away from N (LTC's local frame is left-handed).\r\n    g.A = dot(ln, X - g.c[0]) < 0.0 ? 0.0 : PI * max(-dot(F, N), 0.0);\r\n    if (g.A <= 0.0) return g;\r\n    // Footprint moments. The chord polygon (straight lines between the projected vertices) represents the projected\r\n    // light well while it holds most of the exact area; near the horizon the light's image hugs the unit circle,\r\n    // the chord polygon degenerates into a sliver whose area passes through zero and its centroid Cn/(3·A2) runs\r\n    // off. There the moments blend continuously into a well-conditioned estimate: the centroid from the light's\r\n    // mean direction (vector irradiance −F) and a covariance shaped by the vertex scatter, scaled so that\r\n    // √det S = A/2π (the peak-matched rule of §4.1).\r\n    float wChord = abs(A2) < 1e-9 ? 0.0 : smoothstep(0.25, 0.6, 0.5 * abs(A2) / g.A);\r\n    if (wChord > 0.0) {\r\n      vec2 Cl = Cn / (3.0 * A2);                                  // centroid relative to vertex 0\r\n      mat2 E2 = mat2(Ixx / 6.0, Ixy / 12.0, Ixy / 12.0, Iyy / 6.0) / A2;\r\n      g.S = psd2(2.0 * (E2 - outerProduct(Cl, Cl)), 1e-8);        // eigenvalues clamped to ≥ 1e-8\r\n      g.C = o + Cl;\r\n    }\r\n    if (wChord < 1.0) {\r\n      vec3 Ld = normalize(-F);\r\n      vec2 Cr = vec2(dot(Ld, T), dot(Ld, B));\r\n      mat2 Vs = mat2(0.0);\r\n      for (int k = 0; k < 5; ++k) { if (k >= nQ) break; vec2 dv = g.P[k] - Cr; Vs += outerProduct(dv, dv); }\r\n      Vs /= float(nQ);\r\n      float va = Vs[0][0], vc = Vs[1][1], vb = Vs[0][1];\r\n      float vm = 0.5 * (va + vc), vd = 0.5 * (va - vc), vr = sqrt(vd * vd + vb * vb);\r\n      vec2 e1 = vr <= 1e-12 ? vec2(1.0, 0.0) : normalize(vd >= 0.0 ? vec2(vd + vr, vb) : vec2(vb, vr - vd));\r\n      vec2 e2 = vec2(-e1.y, e1.x);\r\n      float s1 = max(0.6666667 * (vm + vr), 1e-8), s2 = clamp(sq(g.A / TAU) / s1, 1e-8, s1);\r\n      mat2 Sr = s1 * outerProduct(e1, e1) + s2 * outerProduct(e2, e2);\r\n      g.S = (1.0 - wChord) * Sr + wChord * g.S;                     // (mix has no matrix overload)\r\n      g.C = mix(Cr, g.C, wChord);\r\n    }\r\n    g.L = normalize(g.C.x * T + g.C.y * B + sqrt(max(1.0 - dot(g.C, g.C), 0.0)) * N);\r\n    g.rAng = sqrt(g.A / (PI * max(dot(N, g.L), 0.05)));           // sphere-equivalent radius (RECT_LTC 0)\r\n  }\r\n  return g;\r\n}\r\n\r\n// s_n of the key light, N·(L_key + V) at its centre (§4.9: κ = 2(n_coat − 1)/s_n = 1/s_n for n = 1.5; §6.6\r\n// step 1). 2 when no analytic light is on. Floored at 0.25 so that κ stays bounded at grazing geometry, where\r\n// the small-slope varnish model (R03 §3.4) no longer holds.\r\nfloat keySn(vec3 X, vec3 V, vec3 N) {\r\n  if (uKeyLight < 0 || uKeyLight >= MAX_LIGHTS) return 2.0;\r\n  vec3 dL = uLightPos[uKeyLight] - X;\r\n  vec3 L = dL * inversesqrt(max(dot(dL, dL), 1e-20));\r\n  return max(dot(N, L + V), 0.25);\r\n}\r\n";

// raw:D:\Temp\claude\s\137341925904\scratchpad\holospot-clone-run1\engine\shaders\lib\relief.glsl
var relief_default = '// ===== relief.glsl — pixel footprint, bow, analytic waves, frames from slopes (spec §4.9; R03 §4.3, §6.3) =====\r\n// All relief is analytic and filtered exactly for the pixel footprint; slopes are stored as s = ∇h (§4.1).\r\n// Uniforms:\r\n//   uCardSizeMm  vec2      card face size (63, 88) mm; card-plane p in mm from the bottom-left corner\r\n//   uBowMm       float     bow sag s [mm] (card setting); uBowAxis int: 0 across (z = s·(2x_c/W)²), 1 along\r\n//   uWave[32]    vec4      (f_x, f_y) cycles/mm, amplitude A [mm], phase [cycles ∈ [0, 1)] (scene/relief.ts)\r\n//   uWaveBoard   ivec2     (start, count) of the board-waviness (+ foil emboss) waves: tilt foil and coat\r\n//   uWaveCoat    ivec2     (start, count) of the orange-peel (+ varnish emboss) waves: coat surface only\r\n//   uBumpMode    int       bump map (addendum A1.2, scene/bumpMaps.ts): 0 off, 1 foil (board relief), 2 varnish (coat)\r\n//   uBumpMom     sampler2D RGBA16F mip chain of LEAN moments (m₁ₓ, m₁ᵧ, m₂ₓₓ, m₂ᵧᵧ) of the height slope per base\r\n//                          texel (CPU box-filtered, repeat wrap, trilinear + anisotropic)\r\n//   uBumpCross   sampler2D R16F mip chain of m₂ₓᵧ\r\n//   uBumpScale   vec2      tile coordinates per mm (1/tile width, 1/tile height)\r\n//   uBumpK       vec2      ∇h [mm/mm] per moment unit, per axis (height × texels per mm; the sign carries `invert`)\r\n//   uWrapMm      vec2      period of p [mm] along U / V where the object closes on itself (addendum A1: can and sphere\r\n//                          U, torus U and V), 0 = open; the hashed cell patterns use periodic lattices there\r\n// footprintOf() takes derivatives: call it at the top of main() in uniform control flow (§4.13).\r\n\r\nuniform vec2  uCardSizeMm;\r\nuniform float uBowMm;\r\nuniform int   uBowAxis;\r\nuniform vec4  uWave[32];\r\nuniform ivec2 uWaveBoard, uWaveCoat;\r\nuniform int   uBumpMode;\r\nuniform sampler2D uBumpMom, uBumpCross;\r\nuniform vec2  uBumpScale, uBumpK;\r\nuniform vec2  uWrapMm;\r\n\r\n// ---- Periodic cell lattices on closed objects (addendum A1). A cell pattern of nominal pitch c and axes E (a\r\n// rotation) has the basis G = c·E on open objects (unchanged). Where the domain wraps with period P = uWrapMm, the\r\n// basis snaps to the nearest lattice that contains the period vectors (P_u, 0) and (0, P_v): their integer cell\r\n// coordinates are K = round(Eᵀ·diag(P)/c) and G = diag(P)·K⁻¹, so pitch and angle change by ≲ 1/(2 × cells per\r\n// period) (≤ 0.06 % for flakes, ≤ 3 % for the 5 mm dust cells on the torus tube). An open axis of a wrapping object\r\n// gets the virtual period LATTICE_OPEN_MM (larger than any domain). Cells are hashed by their representative modulo\r\n// the period vectors, k − K·⌊K⁻¹k⌋, computed in exact integer arithmetic (⌊adj(K)·k / det K⌋: a float floor could\r\n// round differently for k and its image k + K·z), so the pattern at p and p + (P_u, 0) is the same cell for cell: no\r\n// seam. Integer ranges: |K| ≤ 2048 mm / 0.0625 mm = 32768, |k| ≲ 4000 cells, so every product stays below 2³¹.\r\nconst float LATTICE_OPEN_MM = 2048.0;\r\nstruct Lattice { mat2 G, Gi; ivec2 ku, kv; int det; bool wrap; };\r\nLattice latticeOf(mat2 E, float pitch) {\r\n  Lattice L;\r\n  L.G = pitch * E; L.Gi = transpose(E) / pitch;\r\n  L.ku = ivec2(0); L.kv = ivec2(0); L.det = 1; L.wrap = false;\r\n  if (uWrapMm.x <= 0.0 && uWrapMm.y <= 0.0) return L;            // open object: the plain lattice\r\n  vec2 P = vec2(uWrapMm.x > 0.0 ? uWrapMm.x : LATTICE_OPEN_MM, uWrapMm.y > 0.0 ? uWrapMm.y : LATTICE_OPEN_MM);\r\n  mat2 Et = transpose(E);\r\n  vec2 ku = round(Et * vec2(P.x / pitch, 0.0)), kv = round(Et * vec2(0.0, P.y / pitch));\r\n  ivec2 iu = ivec2(ku), iv = ivec2(kv);\r\n  int det = iu.x * iv.y - iv.x * iu.y;\r\n  if (det == 0) return L;                                        // pitch ≳ the period: no periodic lattice\r\n  mat2 K = mat2(ku, kv);\r\n  L.G = mat2(P.x, 0.0, 0.0, P.y) * inverse(K);                   // G·ku = (P_u, 0), G·kv = (0, P_v)\r\n  L.Gi = K * mat2(1.0 / P.x, 0.0, 0.0, 1.0 / P.y);\r\n  // the period sublattice is generated by ku and ±kv: orient kv so that det > 0 (floor division below)\r\n  L.ku = iu; L.kv = det > 0 ? iv : -iv; L.det = det > 0 ? det : -det; L.wrap = true;\r\n  return L;\r\n}\r\n// ⌊a / b⌋ for b > 0 without a negative operand (GLSL ES leaves / of negative integers implementation-defined).\r\nint floorDivPos(int a, int b) { return a >= 0 ? a / b : -((b - 1 - a) / b); }\r\n// The cell id to hash for lattice cell k (k itself on open objects).\r\nivec2 latticeCell(Lattice L, ivec2 k) {\r\n  if (!L.wrap) return k;\r\n  int zx = floorDivPos(L.kv.y * k.x - L.kv.x * k.y, L.det);      // z = ⌊K⁻¹k⌋, K = [ku kv]\r\n  int zy = floorDivPos(L.ku.x * k.y - L.ku.y * k.x, L.det);\r\n  return k - zx * L.ku - zy * L.kv;\r\n}\r\n// p − c reduced to the nearest periodic image (smooth features centred at c on closed objects).\r\nvec2 wrapDelta(vec2 d) {\r\n  if (uWrapMm.x > 0.0) d.x -= uWrapMm.x * round(d.x / uWrapMm.x);\r\n  if (uWrapMm.y > 0.0) d.y -= uWrapMm.y * round(d.y / uWrapMm.y);\r\n  return d;\r\n}\r\n// A spatial frequency f [cycles/mm] snapped to whole cycles per period along wrapping axes.\r\nvec2 wrapFreq(vec2 f) {\r\n  if (uWrapMm.x > 0.0) f.x = round(f.x * uWrapMm.x) / uWrapMm.x;\r\n  if (uWrapMm.y > 0.0) f.y = round(f.y * uWrapMm.y) / uWrapMm.y;\r\n  return f;\r\n}\r\n\r\n// Pixel footprint in card mm (verbatim R03 §4.3; anisotropy clamp 16).\r\nstruct Footprint { mat2 S; float area, sMaj, sMin; vec2 eMaj; };\r\nconst float FOOTPRINT_KA = 16.0;                               // anisotropy clamp (ZK16; DB23 baselines)\r\nFootprint footprintOf(vec2 p /* mm */) {\r\n  vec2 dx = dFdx(p), dy = dFdy(p);\r\n  Footprint F;\r\n  mat2 S = 0.15915494 * (outerProduct(dx, dx) + outerProduct(dy, dy));   // box pixel → Gaussian, σ² = px²/2π\r\n  F.area = abs(dx.x * dy.y - dx.y * dy.x);                               // mm² per pixel\r\n  float a = S[0][0], b = S[0][1], c = S[1][1];\r\n  float m = 0.5 * (a + c), r = sqrt(max(m * m - (a * c - b * b), 0.0));\r\n  float l1 = m + r, l2 = max(m - r, l1 / (FOOTPRINT_KA * FOOTPRINT_KA));\r\n  F.eMaj = abs(b) > 1e-20 ? normalize(vec2(l1 - c, b)) : (a >= c ? vec2(1.0, 0.0) : vec2(0.0, 1.0));\r\n  vec2 eMin = vec2(-F.eMaj.y, F.eMaj.x);\r\n  F.S = l1 * outerProduct(F.eMaj, F.eMaj) + l2 * outerProduct(eMin, eMin);   // clamped covariance\r\n  F.sMaj = sqrt(l1); F.sMin = sqrt(l2);\r\n  return F;\r\n}\r\n// Footprint standard deviation along the unit direction n [mm].\r\nfloat sigmaAlong(Footprint F, vec2 n) { return sqrt(max(dot(n, F.S * n), 1e-14)); }\r\n\r\n// Bow slope ∇h at p (§4.9): "across" z = s·(2x_c/W)², x_c = p.x − W/2, so ∇h = (8·s·x_c/W², 0); "along" the same\r\n// in y with H. The long edges rise toward the viewer (foil side concave). The back face negates the slope.\r\nvec2 bowSlope(vec2 p) {\r\n  vec2 c = p - 0.5 * uCardSizeMm;\r\n  return uBowAxis == 1 ? vec2(0.0, 8.0 * uBowMm * c.y / (uCardSizeMm.y * uCardSizeMm.y))\r\n                       : vec2(8.0 * uBowMm * c.x / (uCardSizeMm.x * uCardSizeMm.x), 0.0);\r\n}\r\n\r\n// h = A·sin(2π(f·p + φ))  ⇒  ∇h = 2πA f cos(2π(f·p + φ)). Exact Gaussian prefilter over the footprint; the lost\r\n// slope variance goes to sig (R03 §6.3). The phase is reduced in cycles before the trig call (fp32 fract keeps the\r\n// error ≤ 590·6·10⁻⁸ cycles where f·p reaches ≈590 cycles, §4.9).\r\nvoid wavesSlope(ivec2 range, vec2 p, Footprint F, out vec2 slope, out mat2 sig) {\r\n  slope = vec2(0.0); sig = mat2(0.0);\r\n  int n = min(range.y, 32 - clamp(range.x, 0, 32));              // uniform trip count (§6.1), never past uWave[31]\r\n  for (int k = 0; k < n; ++k) {\r\n    vec4 w = uWave[range.x + k];\r\n    float G = exp(-19.7392088 * dot(w.xy, F.S * w.xy));       // exp(−2π² fᵀΣf)\r\n    vec2 gA = TAU * w.z * w.xy;\r\n    float ph = fract(dot(w.xy, p) + w.w);                     // range-reduced phase in cycles\r\n    slope += G * gA * cos(TAU * ph);\r\n    sig   += 0.5 * (1.0 - G * G) * outerProduct(gA, gA);\r\n  }\r\n}\r\n\r\n// Bump map slope over the pixel footprint (addendum A1.2; LEAN mapping, Olano & Baker 2010, R03 §7.4). Tile coordinate\r\n// uvB = p ⊙ uBumpScale; the moments are fetched with explicit gradients from the footprint ellipse (its axes scaled\r\n// back from σ to the pixel derivative, σ² = |∂p|²/2π), so the LOD (and the anisotropic filter) follows the pixel even\r\n// though no derivative is taken here and the call may sit in any control flow. Mean slope s = k ⊙ m₁; unresolved\r\n// slope covariance Sg = k kᵀ ⊙ (m₂ − m₁m₁ᵀ), clamped positive semi-definite against half-float rounding. Callers add\r\n// (s, Sg) to the board relief (foil, uBumpMode 1) or the coat relief (varnish, 2). Zero cost without a map (uniform\r\n// branch on uBumpMode).\r\nvoid bumpSlope(vec2 p, Footprint F, out vec2 s, out mat2 Sg) {\r\n  s = vec2(0.0); Sg = mat2(0.0);\r\n  if (uBumpMode == 0) return;\r\n  vec2 uv = p * uBumpScale;\r\n  vec2 gMaj = (2.50662827 * F.sMaj) * F.eMaj * uBumpScale;\r\n  vec2 gMin = (2.50662827 * F.sMin) * vec2(-F.eMaj.y, F.eMaj.x) * uBumpScale;\r\n  vec4  m   = textureGrad(uBumpMom, uv, gMaj, gMin);\r\n  float mxy = textureGrad(uBumpCross, uv, gMaj, gMin).r;\r\n  float vxx = max(m.z - m.x * m.x, 0.0), vyy = max(m.w - m.y * m.y, 0.0);\r\n  float c = sqrt(vxx * vyy), vxy = clamp(mxy - m.x * m.y, -c, c);\r\n  s = uBumpK * m.xy;\r\n  float kxy = uBumpK.x * uBumpK.y;\r\n  Sg = mat2(vxx * uBumpK.x * uBumpK.x, vxy * kxy, vxy * kxy, vyy * uBumpK.y * uBumpK.y);\r\n}\r\n\r\n// Orthonormal frame (t, b, n) of the surface with slope s = ∇h over the frame (T, B, N): n = normalize(N − s.x T − s.y B).\r\nmat3 frameFromSlope(vec3 T, vec3 B, vec3 N, vec2 s) {\r\n  vec3 n = normalize(N - s.x * T - s.y * B), t = normalize(T - n * dot(T, n));\r\n  return mat3(t, cross(n, t), n);\r\n}\r\n';

// raw:D:\Temp\claude\s\137341925904\scratchpad\holospot-clone-run1\engine\shaders\lib\coat.glsl
var coat_default = "// ===== coat.glsl — clear coat: GGX gloss (spheres: analytic, rects: LTC) and two-way transmission (spec §4.7) =====\r\n// n_coat = 1.5 for every material; exact unpolarised dielectric Fresnel (common.glsl fresnelDiel).\r\n// Uniforms:\r\n//   uCoatAlpha  float  coat GGX α (material panel `surface.coat roughness`)\r\n\r\nuniform float uCoatAlpha;\r\n\r\nfloat D_GGX(float NoH, float a) {\r\n  float a2 = a * a, d = NoH * NoH * (a2 - 1.0) + 1.0;\r\n  return a2 / (PI * max(d * d, 1e-20));\r\n}\r\nfloat V_SmithGGXCorrelated(float NoL, float NoV, float a) {\r\n  float a2 = a * a;\r\n  float gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2), gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);\r\n  return 0.5 / max(gv + gl, 1e-6);\r\n}\r\n\r\n// Radiance of the coat reflection of light g (working RGB). Nc: coat normal (coat frame, §4.9).\r\n// sig2 = trace(Σ_board + Σ_coat): unresolved relief widens the coat lobe (α² ≈ 2σ² per axis).\r\n// alpha and gloss include the wear smudges (§4.16).\r\nvec3 coatDirect(GLight g, vec3 X, vec3 V, vec3 Nc, float alpha, float gloss, float sig2) {\r\n  if (g.A <= 0.0) return vec3(0.0);\r\n  float a = sqrt(max(alpha * alpha + sig2, 1e-6));\r\n#if RECT_LTC\r\n  if (g.type == 2) return gloss * g.rad * g.rgb * ltcGGX(Nc, V, X, a, 0.04, g.c);\r\n#endif\r\n  float ci = dot(Nc, g.L), co = dot(Nc, V);\r\n  if (ci <= 0.0 || co <= 0.0) return vec3(0.0);\r\n  vec3 H = normalize(g.L + V);\r\n  a = sqrt(a * a + 0.25 * g.rAng * g.rAng);                   // source size: half-vector spread r/2 (rects: sphere-equivalent r)\r\n  return gloss * g.rad * g.A * g.rgb * D_GGX(max(dot(Nc, H), 0.0), a) * V_SmithGGXCorrelated(ci, co, a)\r\n       * fresnelDiel(dot(H, g.L), 1.5);\r\n}\r\n\r\n// Two-way coat transmission (1 − F(θ_i))(1 − F(θ_o)) with coat-frame cosines (§4.1, §4.8). Every element and\r\n// environment function includes it exactly once; the composition never applies it again.\r\nfloat coatT(vec3 Nc, vec3 L, vec3 V) {\r\n  return (1.0 - fresnelDiel(max(dot(Nc, L), 0.0), 1.5)) * (1.0 - fresnelDiel(max(dot(Nc, V), 0.0), 1.5));\r\n}\r\n";

// raw:D:\Temp\claude\s\137341925904\scratchpad\holospot-clone-run1\engine\shaders\lib\wear.glsl
var wear_default = "// ===== wear.glsl — imperfections: smudges, micro-scratches, dust, efficiency mottling (spec §4.16) =====\r\n// card.wear w_r ∈ [0, 1] (default 0.3) scales five analytic, seeded (fixed card seed 11), exactly filtered\r\n// imperfections of the front face (R03 §7.2, R04 §1.5). w_r = 0 skips them behind one uniform branch.\r\n// Corner whitening (item 5) is applied by printLayer (print.glsl).\r\n// Uniforms:\r\n//   uWear  float  w_r\r\n// Use (§6.6 skeleton): Wear wr = wearAt(p, F) at the top of main(); coat α + wr.alphaAdd and gloss wr.gloss in\r\n// coatDirect/coatEnv; element coverage w × wr.mottle; L += scratchLobe(g, V, fC, p, F, ScCard) for the first\r\n// DISCRETE_LIGHTS lights; finally L = mix(L, dustRadiance(E, V, fC[2]), wr.dust) with E the total irradiance.\r\n\r\nuniform float uWear;\r\n\r\nstruct Wear { float alphaAdd; float gloss; float mottle; float dust; };\r\n\r\nconst uint WEAR_SEED = 11u;                                    // fixed card seed (§4.16)\r\n\r\n// 1. Smudges: three elliptical Gaussian blobs; m = max_k exp(−½ d_k²) ∈ [0, 1]. Blob axes 6–14 mm are the full\r\n// lengths of the 1σ ellipse (σ = 3–7 mm), centres on the face, random rotation. Smooth, so no filtering needed.\r\nfloat wearSmudge(vec2 p) {\r\n  float m = 0.0;\r\n  for (int k = 0; k < 3; ++k) {\r\n    vec3 a = rnd3(ivec2(k, 0), WEAR_SEED ^ 0x53D6E000u);\r\n    vec3 b = rnd3(ivec2(k, 1), WEAR_SEED ^ 0x53D6E000u);\r\n    vec2 c = vec2(6.0, 8.0) + a.xy * (uCardSizeMm - vec2(12.0, 16.0));\r\n    vec2 s = 0.5 * mix(vec2(6.0), vec2(14.0), b.xy);\r\n    vec2 e = vec2(cos(PI * b.z), sin(PI * b.z));\r\n    vec2 d = wrapDelta(p - c);                                   // nearest image on closed objects (A1)\r\n    vec2 u = vec2(dot(d, e), dot(d, vec2(-e.y, e.x))) / s;\r\n    m = max(m, exp(-0.5 * dot(u, u)));\r\n  }\r\n  return m;\r\n}\r\n\r\n// 4. Efficiency mottling: M = mean of three seeded sinusoids, Λ log-uniform in 5–20 mm, |M| ≤ 1, each prefiltered\r\n// exactly over the footprint.\r\nfloat wearMottle(vec2 p, Footprint F) {\r\n  float M = 0.0;\r\n  for (int k = 0; k < 3; ++k) {\r\n    vec3 a = rnd3(ivec2(k, 2), WEAR_SEED ^ 0x0A77E000u);\r\n    float lam = 5.0 * exp2(2.0 * a.x);                         // 5–20 mm\r\n    vec2 f = wrapFreq(vec2(cos(PI * a.y), sin(PI * a.y)) / lam);   // cycles/mm (whole cycles per period, A1)\r\n    float G = exp(-19.7392088 * dot(f, F.S * f));\r\n    M += G * sin(TAU * fract(dot(f, p) + a.z));\r\n  }\r\n  return M / 3.0;\r\n}\r\n\r\n// 3. Dust: specks on a 5 mm jittered lattice with occupancy 0.3·w_r and radius 15–50 µm. Coverage is the speck\r\n// area times the pixel-filter density at its centre, d = min(πr²·N₂(p − c; Σ_px + r²/4·I), 1): πr²/A_px for\r\n// unresolved specks, a soft-edged disc when resolved; ∫d dA = πr² (area-preserving).\r\nfloat wearDust(vec2 p, Footprint F) {\r\n  const float CELL = 5.0;\r\n  Lattice La = latticeOf(mat2(1.0), CELL);                      // periodic on closed objects (A1)\r\n  ivec2 cell = ivec2(floor(La.Gi * p)), hc = latticeCell(La, cell);\r\n  vec3 h = rnd3(hc, WEAR_SEED ^ 0xD0570000u);\r\n  if (h.z >= 0.3 * uWear) return 0.0;\r\n  vec3 h2 = rnd3(hc, WEAR_SEED ^ 0xD0571000u);\r\n  vec2 c = La.G * (vec2(cell) + 0.15 + 0.7 * h.xy);            // ≥ 0.75 mm from the cell border: one cell suffices\r\n  float r = mix(0.015, 0.050, h2.x);                           // radius [mm]\r\n  mat2 S = F.S + mat2(0.25 * r * r);\r\n  float det = max(determinant(S), 1e-20);\r\n  vec2 d = p - c;\r\n  float e = dot(d, inverse(S) * d);\r\n  return min(PI * r * r * exp(-0.5 * e) / (TAU * sqrt(det)), 1.0);\r\n}\r\n\r\nWear wearAt(vec2 p, Footprint F) {\r\n  Wear w;\r\n  w.alphaAdd = 0.0; w.gloss = 1.0; w.mottle = 1.0; w.dust = 0.0;\r\n  if (uWear <= 0.0) return w;                                  // uniform branch: no wear at all\r\n  float m = wearSmudge(p);\r\n  w.alphaAdd = 0.12 * uWear * m;                               // duller patch: α′ = α + 0.12·w_r·m\r\n  w.gloss = 1.0 - 0.15 * uWear * m;\r\n  w.mottle = 1.0 + 0.35 * uWear * wearMottle(p, F);            // ±10 % at the default\r\n  w.dust = wearDust(p, F);\r\n  return w;\r\n}\r\n\r\n// 2. Micro-scratches on the coat (line NDF; R03 §7.2, Raymond et al. 2016). Per 2 mm cell (WEAR_CELLS: 3×3, or the\r\n// 2×2 nearest on low) two candidate segments, each present iff its hash < 0.6·w_r: random orientation, half-length\r\n// 0.2–1 cell, width w_s 2–4 µm. Pixel coverage cov = w_s·N₁(dist; σ⊥)·(end taper), σ⊥ = max(sigmaAlong(F, n̂_s), w_s).\r\n// Facet normals fan uniformly over ±θ_s = 30° across the scratch with σ_h = 0.02 along it, so in the coat frame's q\r\n// the lobe is N₁(q∥; σ∥)·U(q⊥; ±s_n tan θ_s), σ∥² = (s_n σ_h)² + ½ tr g.S + the ScCard terms along the scratch.\r\n// A scratch lights where it is perpendicular to the in-plane offset of the half-vector: concentric swirl arcs\r\n// around a spot's highlight. Sphere lights only (spec); returns radiance (light colour included).\r\nvec3 scratchLobe(GLight g, vec3 V, mat3 fC, vec2 p, Footprint F, mat2 ScCard) {\r\n  if (uWear <= 0.0 || g.type != 1 || g.A <= 0.0) return vec3(0.0);\r\n  vec3 Nc = fC[2], Hs = g.L + V;\r\n  float sn = dot(Hs, Nc);\r\n  if (sn <= 0.0 || dot(Nc, g.L) <= 0.0 || dot(Nc, V) <= 0.0) return vec3(0.0);\r\n  float Fr = fresnelDiel(dot(normalize(Hs), g.L), 1.5);\r\n  const float CELL = 2.0, TAN_TS = 0.57735027;                 // tan 30°\r\n  float halfW = sn * TAN_TS, edge = 0.05 * sn;\r\n  float base2 = sq(sn * 0.02) + 0.5 * (g.S[0][0] + g.S[1][1]);\r\n  Lattice La = latticeOf(mat2(1.0), CELL);                      // periodic on closed objects (A1)\r\n  vec2 cf = La.Gi * p;\r\n#if WEAR_CELLS >= 3\r\n  const int NC = 3; ivec2 c0 = ivec2(floor(cf)) - 1;\r\n#else\r\n  const int NC = 2; ivec2 c0 = ivec2(floor(cf - 0.5));\r\n#endif\r\n  float acc = 0.0;\r\n  for (int j = 0; j < NC; ++j) for (int i = 0; i < NC; ++i) {\r\n    ivec2 cell = c0 + ivec2(i, j), hc = latticeCell(La, cell);\r\n    for (int k = 0; k < 2; ++k) {\r\n      vec3 h = rnd3(hc, WEAR_SEED ^ (0x5C7A0000u + uint(k)));\r\n      if (h.z >= 0.6 * uWear) continue;\r\n      vec3 h2 = rnd3(hc, WEAR_SEED ^ (0x5C7B0000u + uint(k)));\r\n      vec2 c = La.G * (vec2(cell) + h.xy);\r\n      vec2 dir = vec2(cos(PI * h2.x), sin(PI * h2.x)), nrm = vec2(-dir.y, dir.x);\r\n      float hl = mix(0.2, 1.0, h2.y) * CELL;                    // half-length [mm]\r\n      float ws = mix(0.002, 0.004, h2.z);                       // width [mm]\r\n      vec2 d = p - c;\r\n      float along = dot(d, dir), across = dot(d, nrm);\r\n      float sPerp = max(sigmaAlong(F, nrm), ws), sPar = sigmaAlong(F, dir);\r\n      float lenW = gaussCdf((hl - along) / sPar) - gaussCdf((-hl - along) / sPar);   // filtered segment ends\r\n      float cov = ws * gauss1(across, sPerp) * lenW;\r\n      if (cov < 1e-8) continue;\r\n      vec3 t3 = normalize(dir.x * fC[0] + dir.y * fC[1]);      // scratch direction in the coat frame\r\n      vec3 n3 = cross(Nc, t3);\r\n      float qPar = dot(Hs, t3), qPerp = dot(Hs, n3);\r\n      float sPar2 = base2 + dot(dir, ScCard * dir);\r\n      float win = 1.0 - smoothstep(halfW - edge, halfW + edge, abs(qPerp));\r\n      acc += cov * gauss1(qPar, sqrt(sPar2)) * win;\r\n    }\r\n  }\r\n  return g.rad * g.A * Fr * acc / (2.0 * halfW) * g.rgb;\r\n}\r\n\r\n// Radiance of a dust speck (§4.16 item 3): grey Lambertian albedo 0.4 under the total irradiance E (working RGB:\r\n// Σ_i g.rad·g.A·g.rgb + envIrradiance(N_c)), ×(1 + 3(1 − c_o)²) forward scatter at grazing view. Bright points under\r\n// grazing or back light, dark points on the bright sheen.\r\nvec3 dustRadiance(vec3 E, vec3 V, vec3 Nc) {\r\n  float co = clamp(dot(Nc, V), 0.0, 1.0);\r\n  return (0.4 / PI) * E * (1.0 + 3.0 * sq(1.0 - co));\r\n}\r\n";

// raw:D:\Temp\claude\s\137341925904\scratchpad\holospot-clone-run1\engine\shaders\lib\grating.glsl
var grating_default = "// ===== grating.glsl — the grating element: efficiencies, orders, mirrors, rect clipping, mean field (§4.4–4.5, §4.11) =====\r\n// Every foil texel (M1), shard (M2), flake and star (M3) is an Elem, evaluated by the same functions.\r\n// Contract (§4.4): every element and environment function returns foil radiance that already includes the coat\r\n// transmission Tc of its own directions; the composition (§4.8) never multiplies foil terms by a coat transmission.\r\n// Buried elements (§4.1): Lp = refractIn(g.L, N_f, n_c), Vp = refractIn(V, N_f, n_c); grating and mirror conditions\r\n// use H′ = n_c(L′ + V′), so q = (H′·ĝ, H′·t̂) and s′ = H′·n_e = n_c(c_i′ + c_o′). Untilted elements reproduce the air\r\n// form exactly.\r\n// Uses uMaxOrder (common.glsl) as the order loop's trip count, and uEtaOrd (lights.glsl).\r\n// Fixture hook (never defined in production programs): HOLO_FIXTURE_ETA <float> makes orderEff() a constant.\r\n\r\nstruct Elem {\r\n  vec3  n;         // element normal (world); differs from N_f for tilted buried elements\r\n  vec3  g;         // unit grating vector in the element plane (world), g ⟂ n\r\n  float invD;      // 1/pitch [nm⁻¹]\r\n  float hNm;       // sinusoid peak-to-valley depth [nm]\r\n  float nc;        // index touching the relief (lacquer or binder)\r\n  float sigS;      // metal micro-slope RMS per axis [rad]\r\n  float tauF;      // element curvature RMS slope [rad] (flakes, stars, shards)\r\n  float fanQ;      // first-order along-groove fan σ [q]\r\n  float sigTheta;  // orientation jitter [rad]\r\n  float sigFrel;   // relative pitch jitter\r\n  float iso2;      // extra isotropic variance [q²] (coherent aperture (0.44·0.55/D_µm)², orientation spread of a pixel, …)\r\n  float w;         // grating coverage × element efficiency (0..1); the flat remainder (1 − w) is a dyed mirror\r\n  float fam;       // etaN family coordinate in [0, 2] (M1 0; M2 family index; M3 continuous in 1/d)\r\n};\r\n\r\n// Orders' renormalisation of light slot `light` for family coordinate fam (uEtaOrd holds 3 vec4 per light, §4.4.1).\r\nvec4 etaOrdFor(int light, float fam) {\r\n  int li = clamp(light, 0, MAX_LIGHTS - 1);\r\n  float fc = clamp(fam, 0.0, 2.0);\r\n  int f0 = int(floor(fc)), f1 = min(f0 + 1, 2);\r\n  return mix(uEtaOrd[3 * li + f0], uEtaOrd[3 * li + f1], fc - float(f0));\r\n}\r\n\r\n// Scalar thin-phase sinusoid (R02 §2.2): η_m = J_m²(Φ), Φ = π n_c h (c_i′ + c_o′) / λ (internal cosines).\r\nfloat orderEff(int m, float lam, float hNm, float nc, float ciIn, float coIn) {\r\n#ifdef HOLO_FIXTURE_ETA\r\n  return float(HOLO_FIXTURE_ETA);\r\n#else\r\n  float x = min(PI * nc * hNm * (ciIn + coIn) / max(lam, 1.0), 5.5);\r\n  float j = besselJ(abs(m), x);       // 8-term series, verbatim from R02 §2.6\r\n  return j * j;\r\n#endif\r\n}\r\n\r\n// (J_m(x), J_{m−1}(x)) for m ≥ 1 from one 8-term series (the terms of J_m are those of J_{m−1} times h/(k + m)).\r\nvec2 besselJPair(int m, float x) {\r\n  float h = 0.5 * x, t = 1.0;\r\n  for (int i = 1; i <= 8; ++i) if (i < m) t *= h / float(i);         // h^(m−1)/(m−1)!\r\n  float jm1 = 0.0, jm = 0.0, h2 = h * h, fm = float(m);\r\n  for (int k = 0; k < 8; ++k) {\r\n    jm1 += t; jm += t * h / (float(k) + fm);\r\n    t *= -h2 / ((float(k) + 1.0) * (float(k) + fm));\r\n  }\r\n  return vec2(jm, jm1);\r\n}\r\n// η_m(λ) as orderEff, plus its logarithmic derivative d ln η_m / dλ (dΦ/dλ = −Φ/λ, J_m′ = J_{m−1} − (m/Φ)J_m).\r\nfloat orderEffD(int m, float lam, float hNm, float nc, float ciIn, float coIn, out float dlnEta) {\r\n#ifdef HOLO_FIXTURE_ETA\r\n  dlnEta = 0.0;\r\n  return float(HOLO_FIXTURE_ETA);\r\n#else\r\n  float l = max(lam, 1.0), xr = PI * nc * hNm * (ciIn + coIn) / l, x = min(xr, 5.5);\r\n  vec2 j = besselJPair(max(m, 1), x);\r\n  dlnEta = (xr < 5.5 && abs(j.x) > 1e-3) ? 2.0 * (float(m) - x * j.y / j.x) / l : 0.0;\r\n  return j.x * j.x;\r\n#endif\r\n}\r\n// Slope d etaAt/dλ of the piecewise-linear node interpolation (0 beyond the end nodes).\r\nfloat etaSlope(vec4 e, float lam) {\r\n#ifdef HOLO_FIXTURE_ETAN\r\n  return 0.0;\r\n#else\r\n  float x = (lam - 430.0) / 80.0;\r\n  if (x <= 0.0 || x >= 3.0) return 0.0;\r\n  return x < 1.0 ? (e.y - e.x) / 80.0 : x < 2.0 ? (e.z - e.y) / 80.0 : (e.w - e.z) / 80.0;\r\n#endif\r\n}\r\n// Lobe integral of a slowly varying factor: ∫ η(λ′)·etaN(λ′)·N(λ′; λ*, σ)·S·ρ·rgbCMF dλ′. With η·etaN log-linear\r\n// across the lobe (slope a = d ln(η·etaN)/dλ) the Gaussian product is exact:\r\n//   η(λ*)·etaN(λ*)·exp(½a²σ²)·Ĉ(λ* + aσ², σ),\r\n// i.e. the efficiencies are taken at λ* and the colour lookup moves by aσ² (≤ ½σ). Evaluating them at λ* alone\r\n// (§4.4.3) is the a = 0 case; it is off by up to ≈4 % at the dim edges of a band, where luminance pulls the\r\n// effective wavelength toward 555 nm (checked against the 64-sample reference mode, §4.15).\r\nvec3 lobeColour(int m, float lam, float sigL, float hNm, float nc, float ciIn, float coIn, vec4 eta, int spd) {\r\n  float dEta, eff = orderEffD(m, lam, hNm, nc, ciIn, coIn, dEta);\r\n  float en = etaAt(eta, lam);\r\n  float a = dEta + etaSlope(eta, lam) / max(en, 1e-6);\r\n  float sh = clamp(a * sigL * sigL, -0.5 * sigL, 0.5 * sigL);\r\n  return eff * en * exp(0.5 * sq(sh / sigL)) * cmfConv(lam + sh, sigL, spd);\r\n}\r\n\r\n// Zeroth-order factor at the 4 spectral nodes: (1 − w)·1 + w·etaN·J₀². Metal and dye are inside uSpecProj (§4.2.4).\r\n// Split as f = (1 − w)·vec4(1) + w·f1 so that shared callers can project once and mix per element (§4.4.4):\r\n// P0 = specProject(vec4(1), spd), P1 = specProject(mirrorF1(…, uEtaMir[i]), spd), mirRgb = mix(P0, P1, e.w),\r\n// with the foil-frame internal cosines, once per light and pixel.\r\nvec4 mirrorF1(float hNm, float nc, float ciIn, float coIn, vec4 etaM) {\r\n  vec4 f;\r\n  for (int k = 0; k < 4; ++k) {\r\n    float j0 = besselJ(0, min(PI * nc * hNm * (ciIn + coIn) / SPEC_NODES[k], 5.5));\r\n    f[k] = etaM[k] * j0 * j0;\r\n  }\r\n  return f;\r\n}\r\n\r\n// §4.4.3 — radiance (working RGB, coat transmission Tc included) of orders m = ±1..±uMaxOrder of element e under\r\n// light g, integrated analytically over λ with the material tables. The lobe covariance (§4.4.2) is the light\r\n// footprint g.S plus the card-frame kernels ScCard (pixel, motion, unresolved relief), rotated into the element\r\n// frame, plus micro-slope, curvature and isotropic terms, plus fan and orientation jitter along t̂ and pitch jitter\r\n// along ĝ. λ* follows the conditional mean along ĝ given q_t (R03 §3.1); η·etaN enter through lobeColour.\r\n// Lp, Vp: refracted (internal) unit directions of the light centroid and the view (§4.1); eta: etaOrdFor(i, e.fam).\r\n// Energy: ∫ RGB_m d²q = rad·A·Tc·w·η_m(λ*)·etaN(λ*)·∫ S·ρ_M·rgbCMF·N(λ′; λ*, σ_λ) dλ′ per order and sign.\r\nvec3 elemOrders(GLight g, vec3 Lp, vec3 Vp, Elem e, mat2 ScCard, vec3 T, vec3 B, float Tc, vec4 eta) {\r\n  float ciIn = dot(e.n, Lp), coIn = dot(e.n, Vp);\r\n  if (ciIn <= 0.0 || coIn <= 0.0 || e.w <= 0.0 || g.A <= 0.0) return vec3(0.0);\r\n  vec3  t  = cross(e.n, e.g);\r\n  vec3  H  = e.nc * (Lp + Vp);                                // H′; its tangential part equals (L+V)ₜ for untilted elements\r\n  float qg = dot(H, e.g), qt = dot(H, t), sn = dot(H, e.n);   // sn = s′ = n_c(c_i′ + c_o′)\r\n  mat2  R  = mat2(dot(T, e.g), dot(T, t), dot(B, e.g), dot(B, t));   // (T,B) → (g,t)\r\n  mat2  Sx = R * (ScCard + g.S) * transpose(R);\r\n  float rho  = length(vec2(qg, qt));\r\n  float iso2 = sq(sn * e.sigS) + sq(sn * e.tauF) + e.iso2;\r\n  float sgg  = max(Sx[0][0] + iso2 + sq(rho * e.sigFrel), 1e-10);\r\n  float stt0 = Sx[1][1] + iso2 + sq(rho * e.sigTheta);\r\n  float sgt  = Sx[0][1];\r\n  float d    = 1.0 / max(e.invD, 1e-6);\r\n  vec3 acc = vec3(0.0);\r\n  for (int m = 1; m <= uMaxOrder; ++m) {\r\n    float stt = max(stt0 + float(m) * sq(e.fanQ), 1e-10);\r\n    float qgc = qg - (sgt / stt) * qt;                          // conditional mean along g given q_t\r\n    float sgc = sqrt(max(sgg - sgt * sgt / stt, 1e-10));        // conditional std along g\r\n    float lam = d * abs(qgc) / float(m), sigL = clamp(d * sgc / float(m), 0.5, 512.0);\r\n    if (lam + 3.0 * sigL < 360.0 || lam - 3.0 * sigL > 830.0) continue;\r\n    float n1 = exp(-0.5 * qt * qt / stt) * inversesqrt(TAU * stt);\r\n    acc += n1 * (d / float(m)) * lobeColour(m, lam, sigL, e.hNm, e.nc, ciIn, coIn, eta, g.spd);   // η·etaN·Ĉ, §4.4.3\r\n  }\r\n  return g.rad * g.A * Tc * e.w * acc;\r\n}\r\n\r\n// §4.4.4 — mirror (m = 0) under a light: normalised 2D Gaussian in q (no fan or jitter for m = 0).\r\n// mirRgb: the projected zeroth-order colour of this element, mix(P0, P1, e.w) (see mirrorF1).\r\nvec3 elemMirror(GLight g, vec3 Lp, vec3 Vp, Elem e, mat2 ScCard, vec3 T, vec3 B, float Tc, vec3 mirRgb) {\r\n  float ciIn = dot(e.n, Lp), coIn = dot(e.n, Vp);\r\n  if (ciIn <= 0.0 || coIn <= 0.0 || g.A <= 0.0) return vec3(0.0);\r\n  vec3  t = cross(e.n, e.g), H = e.nc * (Lp + Vp);\r\n  vec2  q = vec2(dot(H, e.g), dot(H, t));\r\n  float sn = dot(H, e.n);\r\n  mat2  R = mat2(dot(T, e.g), dot(T, t), dot(B, e.g), dot(B, t));\r\n  mat2  S = psd2(R * (ScCard + g.S) * transpose(R) + mat2(sq(sn * e.sigS) + sq(sn * e.tauF) + e.iso2), 1e-10);\r\n  float det = max(S[0][0] * S[1][1] - S[0][1] * S[0][1], 1e-14);\r\n  float e0  = max((S[1][1] * q.x * q.x - 2.0 * S[0][1] * q.x * q.y + S[0][0] * q.y * q.y) / det, 0.0);\r\n  return g.rad * g.A * Tc * exp(-0.5 * e0) / (TAU * sqrt(det)) * mirRgb;\r\n}\r\n\r\n#if RECT_LTC\r\n// Mirror under a rect light (M1, and M2 shard interiors): the same colour through LTC, so the reflected softbox has\r\n// crisp edges. A buried tilted element reflects as if its air-side slope were s·s′/s_n, so LTC uses that\r\n// equivalent normal; kTilt = s′/s_n of this light (1 for M1). The lobe α includes micro-slope, element curvature,\r\n// the isotropic term and the card-frame kernels (R02 §4.2: α = σ_dir/√2).\r\nvec3 elemMirrorRect(GLight g, vec3 X, vec3 V, Elem e, mat2 ScCard, vec3 Tf, vec3 Bf, vec3 Nf, float kTilt, float Tc, vec3 mirRgb) {\r\n  if (g.A <= 0.0) return vec3(0.0);\r\n  vec2  s   = -vec2(dot(e.n, Tf), dot(e.n, Bf)) / max(dot(e.n, Nf), 1e-3);   // element slope relative to the foil\r\n  vec3  nEq = normalize(Nf - kTilt * (s.x * Tf + s.y * Bf));\r\n  float co  = max(dot(nEq, V), 1e-3), coIn = cosInside(co, e.nc);\r\n  float sp  = e.nc * 2.0 * coIn;                                // s′ of the mirror geometry (c_i′ = c_o′)\r\n  float sq2 = sq(sp * e.sigS) + sq(sp * e.tauF) + e.iso2 + 0.5 * (ScCard[0][0] + ScCard[1][1]);\r\n  float a0  = clamp(0.70710678 * sqrt(sq2) / co, 0.002, 1.0);   // GGX α of the mirror lobe\r\n  return g.rad * Tc * mirRgb * ltcGGX(nEq, V, X, a0, 1.0, g.c);\r\n}\r\n#endif\r\n\r\n#if RECT_EXACT\r\n// §4.5 — exact diffraction under a rect light (M1): R02 §3.6's spectral segment clipping, made continuous across\r\n// the dispersion line. For order m and sign s the light directions that send λ into V lie on the line\r\n// l = (−v_g + s·m·λ/d, t₀ + δ), t₀ = −v_t, δ ~ N(0, σ_t²) the along-groove spread. Each polygon edge whose t-range\r\n// holds t₀ + δ adds ±P_e·C(λ_e(μ_e), √(σ_L² + (dλ_e/dδ)²·v_e)) with the truncated-normal weight P_e, mean μ_e and\r\n// variance v_e of δ over the edge's range. Exact for zero fan and for edges ∥ or ⟂ ĝ; within 6 % for thin strips\r\n// at any rotation; continuous. Requires e.n == the frame normal used by lightSummary (true for M1), so the clipped\r\n// polygon g.P is reused. Edge blurs reach hundreds of nm, so the cumulative is taken from −∞ (cmfCumExt).\r\n// Near the horizon the light's image hugs the unit circle and the chord polygon g.P degenerates (its area passes\r\n// through zero and its winding flips): while the chord polygon holds less than ≈60 % of the exact area g.A the\r\n// result blends continuously into the Gaussian-footprint path elemOrders (same light, same element).\r\nvec3 elemOrdersRect(GLight g, vec3 V, Elem e, mat2 ScCard, vec3 T, vec3 B, float Tc, vec4 eta) {\r\n  float co = dot(e.n, V);\r\n  if (co <= 0.0 || e.w <= 0.0 || g.nP < 3 || g.A <= 0.0) return vec3(0.0);\r\n  vec3  t = cross(e.n, e.g);\r\n  mat2  R = mat2(dot(T, e.g), dot(T, t), dot(B, e.g), dot(B, t));   // (T,B) → (g,t)\r\n  vec2  v = vec2(dot(V, e.g), dot(V, t)), cen = R * g.C;\r\n  vec2  P[5]; vec2 lo2 = vec2(1e9), hi2 = vec2(-1e9); float area2 = 0.0;\r\n  for (int k = 0; k < 5; ++k) P[k] = vec2(0.0);\r\n  for (int k = 0; k < 5; ++k) { if (k >= g.nP) break; P[k] = R * g.P[k]; lo2 = min(lo2, P[k]); hi2 = max(hi2, P[k]); }\r\n  for (int k = 0; k < 5; ++k) { if (k >= g.nP) break; vec2 a = P[k], b = P[k + 1 < g.nP ? k + 1 : 0]; area2 += a.x * b.y - b.x * a.y; }\r\n  float orient = area2 >= 0.0 ? 1.0 : -1.0;\r\n  float wChord = smoothstep(0.25, 0.6, 0.5 * abs(area2) / g.A);      // fidelity of the chord polygon\r\n  vec3 acc = vec3(0.0);\r\n  if (wChord > 0.0) {\r\n    float ciIn = cosInside(max(dot(e.n, g.L), 1e-3), e.nc), coIn = cosInside(co, e.nc);\r\n    mat2  Sx = R * ScCard * transpose(R);                       // no source term: the polygon is integrated exactly\r\n    float rho  = length(v + cen);\r\n    float iso2 = sq(e.nc * (ciIn + coIn) * e.sigS) + e.iso2;\r\n    float sg   = sqrt(max(Sx[0][0] + iso2 + sq(rho * e.sigFrel), 0.0));\r\n    float st0  = Sx[1][1] + iso2 + sq(rho * e.sigTheta);\r\n    float t0 = -v.y, d = 1.0 / max(e.invD, 1e-6);\r\n    for (int m = 1; m <= uMaxOrder; ++m) {\r\n      float st = sqrt(max(st0 + float(m) * sq(e.fanQ), 1e-8)), sigL = clamp(d * sg / float(m), 0.5, 512.0);\r\n      for (int s = -1; s <= 1; s += 2) {\r\n        float k = float(s * m) * e.invD;                         // dg/dλ along the dispersion line\r\n        float la = (lo2.x + v.x) / k, lb = (hi2.x + v.x) / k;\r\n        if (max(la, lb) < CMF_L0 || min(la, lb) > CMF_L0 + CMF_SPAN) continue;   // polygon maps outside the table\r\n        float lc = clamp((cen.x + v.x) / k, 380.0, 780.0);       // η and etaN at the centroid wavelength\r\n        vec3 sum = vec3(0.0);\r\n        for (int j = 0; j < 5; ++j) {\r\n          if (j >= g.nP) break;\r\n          vec2 a = P[j], b = P[j + 1 < g.nP ? j + 1 : 0];\r\n          float dt = b.y - a.y;\r\n          if (abs(dt) < 1e-7) continue;\r\n          float ua = (min(a.y, b.y) - t0) / st, ub = (max(a.y, b.y) - t0) / st;\r\n          float Pe = gaussCdf(ub) - gaussCdf(ua);\r\n          if (Pe < 1e-6) continue;\r\n          float pa = gaussPdf(ua), pb = gaussPdf(ub);\r\n          float mu  = st * (pa - pb) / Pe;                                        // truncated-normal mean of δ\r\n          float var = st * st * max(1.0 + (ua * pa - ub * pb) / Pe - sq((pa - pb) / Pe), 0.0);\r\n          float dgdt = (b.x - a.x) / dt;\r\n          float lam = (a.x + (t0 + mu - a.y) * dgdt + v.x) / k;\r\n          float sc  = clamp(sqrt(sigL * sigL + sq(dgdt / k) * var), 0.5, 512.0);\r\n          sum += orient * sign(dt) * float(s) * Pe * cmfCumExt(lam, sc, g.spd);   // cumulative from −∞ (spectral.glsl)\r\n        }\r\n        acc += orderEff(m, lc, e.hNm, e.nc, ciIn, coIn) * etaAt(eta, lc) * sum;\r\n      }\r\n    }\r\n    acc *= g.rad * Tc * e.w;\r\n  }\r\n  if (wChord < 1.0) {\r\n    vec3 Lp = refractIn(g.L, e.n, e.nc), Vp = refractIn(V, e.n, e.nc);\r\n    acc = mix(elemOrders(g, Lp, Vp, e, ScCard, T, B, Tc, eta), acc, wChord);\r\n  }\r\n  return acc;\r\n}\r\n#endif\r\n\r\n// §4.11 mean field (uniform azimuth; R02 §6.3 with R = 0; R03 §4.6) with the buried tilt factor s′:\r\n// orders of a uniformly oriented flake population form rainbow rings of radius mλ/d in q, broadened by the buried\r\n// tilt s′·σ_tilt. (N, T, B): the frame in which q is measured. Returns radiance per unit grating coverage.\r\nvec3 ringKernel(GLight g, vec3 Lp, vec3 Vp, vec3 N, vec3 T, vec3 B, float invDm, float sigFrel, float sigQ,\r\n                float hNm, float nc, float tiltRMS, float Tc, vec4 eta) {\r\n  float ciIn = dot(N, Lp), coIn = dot(N, Vp); if (ciIn <= 0.0 || coIn <= 0.0 || g.A <= 0.0) return vec3(0.0);\r\n  vec3 H = nc * (Lp + Vp); vec2 q = vec2(dot(H, T), dot(H, B));\r\n  float sT  = dot(H, N) * tiltRMS;                              // s′·σ_tilt (buried)\r\n  float rho = max(sqrt(dot(q, q) + 2.0 * sT * sT), 1e-4);      // regularised ring radius\r\n  float sr  = sqrt(sigQ * sigQ + sT * sT + 0.5 * (g.S[0][0] + g.S[1][1]) + sq(rho * sigFrel));\r\n  float d = 1.0 / max(invDm, 1e-6);\r\n  vec3 acc = vec3(0.0);\r\n  for (int k = 1; k <= uMaxOrder; ++k) {\r\n    float lam = d * rho / float(k), sigL = clamp(d * sr / float(k), 0.5, 512.0);\r\n    if (lam + 3.0 * sigL < 360.0 || lam - 3.0 * sigL > 830.0) continue;\r\n    acc += (d / (PI * float(k) * rho)) * lobeColour(k, lam, sigL, hNm, nc, ciIn, coIn, eta, g.spd);\r\n  }\r\n  return g.rad * g.A * Tc * acc;                               // per unit grating coverage\r\n}\r\nvec3 mirrorMeanField(GLight g, vec3 Lp, vec3 Vp, vec3 N, vec3 T, vec3 B, float nc, float sigQ, float tiltRMS, float Tc, vec3 mirRgb) {\r\n  if (g.A <= 0.0) return vec3(0.0);\r\n  vec3 H = nc * (Lp + Vp); vec2 q = vec2(dot(H, T), dot(H, B));\r\n  float s2 = max(sigQ * sigQ + sq(dot(H, N) * tiltRMS) + 0.5 * (g.S[0][0] + g.S[1][1]), 1e-10);\r\n  return g.rad * g.A * Tc * exp(-0.5 * dot(q, q) / s2) / (TAU * s2) * mirRgb;\r\n}\r\n\r\n#if DEBUG_VIEW == 13\r\n// §4.15 reference mode: elemOrders with the analytic λ integration replaced by K = 64 wavelengths over 380–780 nm\r\n// (Δλ = 6.25 nm) and orders m = ±1…±3, each sample rad·A·Tc·w·η_m(λ_k)·etaAt(eta, λ_k)·N₂(q − mλ_k f ĝ; Σ_m)·w_k with\r\n// w_k = C(λ_k + Δλ/2, 0.5) − C(λ_k − Δλ/2, 0.5) (the tables already contain S·ρ_M) and the full 2D covariance Σ_m of\r\n// §4.4.2. Same arguments as elemOrders; sphere lights only. Must agree with elemOrders within 3 % on lit pixels (N6).\r\nvec3 elemOrdersRef(GLight g, vec3 Lp, vec3 Vp, Elem e, mat2 ScCard, vec3 T, vec3 B, float Tc, vec4 eta) {\r\n  float ciIn = dot(e.n, Lp), coIn = dot(e.n, Vp);\r\n  if (ciIn <= 0.0 || coIn <= 0.0 || e.w <= 0.0 || g.A <= 0.0) return vec3(0.0);\r\n  vec3  t = cross(e.n, e.g), H = e.nc * (Lp + Vp);\r\n  vec2  q = vec2(dot(H, e.g), dot(H, t));\r\n  float sn = dot(H, e.n);\r\n  mat2  R = mat2(dot(T, e.g), dot(T, t), dot(B, e.g), dot(B, t));\r\n  mat2  Sx = R * (ScCard + g.S) * transpose(R);\r\n  float rho = length(q), iso2 = sq(sn * e.sigS) + sq(sn * e.tauF) + e.iso2;\r\n  const float DL = 6.25;\r\n  vec3 acc = vec3(0.0);\r\n  for (int m = 1; m <= 3; ++m) {\r\n    mat2 S = psd2(Sx + mat2(iso2 + sq(rho * e.sigFrel), 0.0, 0.0, iso2 + sq(rho * e.sigTheta) + float(m) * sq(e.fanQ)), 1e-10);\r\n    float det = max(S[0][0] * S[1][1] - S[0][1] * S[0][1], 1e-14), nrm = 1.0 / (TAU * sqrt(det));\r\n    for (int s = -1; s <= 1; s += 2) {\r\n      for (int k = 0; k < HOLO_NOUNROLL(64); ++k) {\r\n        float lam = 380.0 + (float(k) + 0.5) * DL;\r\n        vec2  dq = q - vec2(float(s * m) * lam * e.invD, 0.0);\r\n        float e0 = (S[1][1] * dq.x * dq.x - 2.0 * S[0][1] * dq.x * dq.y + S[0][0] * dq.y * dq.y) / det;\r\n        if (e0 > 80.0) continue;\r\n        vec3 wk = cmfCum(lam + 0.5 * DL, 0.5, g.spd) - cmfCum(lam - 0.5 * DL, 0.5, g.spd);\r\n        acc += orderEff(m, lam, e.hNm, e.nc, ciIn, coIn) * etaAt(eta, lam) * exp(-0.5 * e0) * nrm * wk;\r\n      }\r\n    }\r\n  }\r\n  return g.rad * g.A * Tc * e.w * acc;\r\n}\r\n#endif\r\n";

// raw:D:\Temp\claude\s\137341925904\scratchpad\holospot-clone-run1\engine\shaders\lib\ibl.glsl
var ibl_default = "// ===== ibl.glsl — environment light: PMREM lookups, coat, element mirrors, environment diffraction (spec §4.6) =====\r\n// Every cube lookup goes through envRadiance, so the furnace override, uEnvIntensity and the 0.045 roughness clamp\r\n// always apply. The environment holds only broad, dim sources; hero lights are analytic and never in the cube.\r\n// Uniforms:\r\n//   uEnv           samplerCube  three r187 PMREM (HalfFloat, mips down to 8 px)\r\n//   uEnvMaxLod     float        PMREM mip count − 1 (6 for 512, 5 for 256)\r\n//   uEnvRot        mat3         world → environment lookup rotation\r\n//   uEnvIntensity  float        1\r\n//   uEnvUniform    int          1 = furnace debug: radiance ≡ 1 at every lookup\r\n//   uBinLam[NB], uBinW[NB], uBinWidth   (only when NB > 0) environment bins of §4.2.5: centres [nm], W′_j (mat3,\r\n//                  material-weighted, Σ_j W′_j = metal-and-dye colour), bin width [nm]\r\n\r\nuniform samplerCube uEnv; uniform float uEnvMaxLod; uniform mat3 uEnvRot; uniform float uEnvIntensity; uniform int uEnvUniform;\r\n#if NB > 0\r\nuniform float uBinLam[NB];\r\nuniform mat3  uBinW[NB];\r\nuniform float uBinWidth;\r\n#endif\r\n\r\nvec3 envRadiance(vec3 dirW, float r) {                        // r = three.js PMREM roughness\r\n  if (uEnvUniform == 1) return vec3(1.0);                     // furnace debug\r\n  r = clamp(r, 0.045, 1.0);\r\n  return textureLod(uEnv, uEnvRot * dirW, uEnvMaxLod * r * (2.0 - r)).rgb * uEnvIntensity;   // r187 roughnessToMip\r\n}\r\nvec3  envIrradiance(vec3 N) { return PI * envRadiance(N, 1.0); }               // as r187 getIBLIrradiance\r\nfloat sigmaToRough(float sigDir) { return sqrt(max(sigDir, 0.0) * 0.70710678); } // α = σ/√2, r = √α (R02 §4.2)\r\n\r\n// Karis' analytic environment-BRDF fit (the constants of three's former DFGApprox): (A, B) with\r\n// directional albedo = F0·A + B. rough = perceptual roughness √α.\r\nvec2 dfgApprox(float NoV, float rough) {\r\n  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);\r\n  const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);\r\n  vec4 r = rough * c0 + c1;\r\n  float a004 = min(r.x * r.x, exp2(-9.28 * saturate(NoV))) * r.x + r.y;\r\n  return vec2(-1.04, 1.04) * a004 + r.zw;\r\n}\r\n\r\n// Coat reflection of the environment (§4.6). alpha and gloss include the wear smudges (§4.16) and, at the\r\n// caller's choice, the unresolved relief (α² + tr Σ).\r\nvec3 coatEnv(vec3 V, vec3 Nc, float alpha, float gloss) {\r\n  float NoV = max(dot(Nc, V), 0.0), rough = sqrt(clamp(alpha, 0.0, 1.0));\r\n  vec2 ab = dfgApprox(NoV, rough);\r\n  return gloss * envRadiance(reflect(-V, Nc), rough) * (0.04 * ab.x + ab.y);\r\n}\r\n\r\n// Mirror of an element in the environment (§4.6). Reflect the internal view direction V′ = Vp = refractIn(V, N_f, n_c)\r\n// about n_e inside the medium and refract out through the flat top (vec3(0) under TIR); for n_e = N_f this is exactly\r\n// reflect(−V, n_e).\r\n// Lobe σ = √(iso2 + ½ tr ScCard) with iso2 of §4.4.4 at c_i′ = c_o′, σ_dir = σ/max(c_o, 0.05).\r\n// mirRgbEnv: the element's mirror colour projected with SPD layer 0 (the environment is RGB).\r\n// Coat transmission (1 − F(c_o))(1 − F(R·N_f)) included.\r\nvec3 envMirror(vec3 V, vec3 Vp, Elem e, vec3 Nf, mat2 ScCard, vec3 mirRgbEnv) {\r\n  float co = dot(Nf, V), coIn = dot(e.n, Vp);\r\n  if (co <= 0.0 || coIn <= 0.0) return vec3(0.0);\r\n  vec3 R = refractOut(reflect(-Vp, e.n), Nf, e.nc);\r\n  float cr = dot(R, Nf);\r\n  if (cr <= 0.0) return vec3(0.0);                            // TIR (R = 0) or below the horizon\r\n  float sn = 2.0 * e.nc * coIn;                               // s′ with c_i′ = c_o′\r\n  float sig = sqrt(sq(sn * e.sigS) + sq(sn * e.tauF) + e.iso2 + 0.5 * (ScCard[0][0] + ScCard[1][1]));\r\n  float sDir = sig / max(co, 0.05);\r\n  float Tc = (1.0 - fresnelDiel(co, 1.5)) * (1.0 - fresnelDiel(cr, 1.5));\r\n  return Tc * mirRgbEnv * envRadiance(R, sigmaToRough(sDir));\r\n}\r\n\r\n#if NB > 0\r\n// Diffraction from the environment (§4.6; R02 §4.7 diffractIBL, inverse solve per bin) with the listed deltas:\r\n// Elem fields; no metal or dye factor in the product (the bin weights uBinW carry them); σ_t includes the fan\r\n// m·fanQ² and both widths the rotated ScCard terms; coat transmission per sample; × etaAt(uEtaEnv, λ)·e.w;\r\n// orders 1..IBL_ORDERS; blur rule σ_dir = max(√(σ_g σ_t), ½·k·Δλ·f)/√c_i; lookups through envRadiance.\r\n// Buried elements (§4.1): the incident direction is solved inside the medium, n_c(L′ + V′)ₜ = (mλ/d)·ĝ in the\r\n// element frame, and refracted out through the flat top (no sample under TIR), so a tilted shard sees the same\r\n// buried q shift as under the analytic lights; for untilted elements this is exactly R02's air form.\r\n// (T, B): the foil frame in which ScCard is measured; N_f = T × B.\r\nvec3 envDiffraction(vec3 V, Elem e, mat2 ScCard, vec3 T, vec3 B) {\r\n  vec3 Nf = normalize(cross(T, B));\r\n  float co = dot(Nf, V);\r\n  if (co <= 0.0 || e.w <= 0.0) return vec3(0.0);\r\n  vec3  Vp = refractIn(V, Nf, e.nc);\r\n  float coIn = dot(e.n, Vp);\r\n  if (coIn <= 0.0) return vec3(0.0);\r\n  vec3  t = cross(e.n, e.g);\r\n  float To = 1.0 - fresnelDiel(co, 1.5);\r\n  vec2  vp = e.nc * vec2(dot(Vp, e.g), dot(Vp, t));           // n_c·V′ₜ in the element frame\r\n  mat2  R = mat2(dot(T, e.g), dot(T, t), dot(B, e.g), dot(B, t));\r\n  mat2  Sx = R * ScCard * transpose(R);\r\n  vec3  acc = vec3(0.0);\r\n  for (int k = 1; k <= IBL_ORDERS; ++k) for (int s = -1; s <= 1; s += 2) for (int j = 0; j < HOLO_NOUNROLL(NB); ++j) {\r\n    float lam = uBinLam[j];\r\n    vec2  lt  = (vec2(float(s * k) * lam * e.invD, 0.0) - vp) / e.nc;   // tangential part of L′ in (g, t)\r\n    float r2  = dot(lt, lt);\r\n    if (r2 >= 1.0) continue;                                    // evanescent inside the medium\r\n    float ciIn = sqrt(1.0 - r2);\r\n    vec3  L = refractOut(lt.x * e.g + lt.y * t + ciIn * e.n, Nf, e.nc);\r\n    float ci = dot(L, Nf);\r\n    if (ci <= 0.0) continue;                                    // trapped (TIR) or below the horizon\r\n    float sn = e.nc * (ciIn + coIn);\r\n    float base2 = sq(sn * e.sigS) + sq(sn * e.tauF) + e.iso2;\r\n    float rq = float(k) * lam * e.invD;\r\n    float sg = sqrt(base2 + Sx[0][0] + sq(rq * e.sigFrel));\r\n    float st = sqrt(base2 + Sx[1][1] + sq(rq * e.sigTheta) + float(k) * sq(e.fanQ));\r\n    float sDir = max(sqrt(sg * st), 0.5 * float(k) * uBinWidth * e.invD) / sqrt(ci);   // R02 §4.2 blur rule\r\n    vec3  Le = envRadiance(L, sigmaToRough(sDir));\r\n    float Tc = (1.0 - fresnelDiel(ci, 1.5)) * To;\r\n    acc += Tc * orderEff(k, lam, e.hNm, e.nc, ciIn, coIn) * etaAt(uEtaEnv, lam) * (uBinW[j] * Le);\r\n  }\r\n  return e.w * acc;\r\n}\r\n#endif\r\n";

// raw:D:\Temp\claude\s\137341925904\scratchpad\holospot-clone-run1\engine\shaders\lib\print.glsl
var print_default = '// ===== print.glsl — procedural print layer: graded white, translucent inks, text, wear whitening (§4.8, §5.7) =====\r\n// printLayer(p, dUv) returns per pixel the white coverage W, the ink double-pass transmittance T2 over foil, the\r\n// as-printed linear reflectance onWhite where ink sits on white (coated, specular excluded: ρ_white = 0.85) and the\r\n// edge-silvering mask. Composition (§4.8): R ≈ (1 − W)·T2·R_foil + W·onWhite (no coat transmission on paper).\r\n// Every element is an SDF with coverage c = clamp(0.5 − sd/aa, 0, 1) (thin strokes: exact box-filtered band\r\n// coverage), aa = 0.75·length(fwidth(p)); each blends (W, T2, onWhite) toward its own values by c, painted back to\r\n// front (background ink, halo, subject, stars, window face, title band, panel, text, border, keyline), which\r\n// realises the table of §5.7; then edge silvering, corner whitening and the paper tooth.\r\n// An opaque ink of as-printed colour C has onWhite = C and T2 = min(C/ρ_white, 1); a translucent ink given by T2\r\n// has onWhite = ρ_white·T2; bare foil is (W 0, T2 1, onWhite ρ_white).\r\n// Uniforms:\r\n//   uPrintMode   int    0 none, 1 frame, 2 window, 3 art\r\n//   uBorderMode  int    0 ink, 1 foil (bare-foil border)\r\n//   uInkBorder, uInkText, uInkPanel, uInkSubject, uInkSubjectRim, uInkGold, uInkSpark   vec3 linear colours (§5.7)\r\n//   uTextTex     sampler2D  text coverage (R), 1024 × 512 at 16 px/mm, mipmapped (scene/printText.ts)\r\n//   uSmokeT2     float  title-band smoke ink T2 (0.30)\r\n//   uEdgeSilver  float  0/1 edge silvering\r\n//   uCornerMm    float  card outline corner radius [mm] (edge silvering, corner whitening)\r\n//   (uCardSizeMm from relief.glsl, uWear from wear.glsl)\r\n//\r\n// Text texture contract (scene/printText.ts): canvas 1024 × 512, 16 px/mm, uploaded with flipY = true. Canvas\r\n// pixel (cx, cy), origin top-left, ↔ card mm (x, y): cx = (x + 0.5)·16; rows 0–255 hold the title band,\r\n// cy = (88 − y)·16 (card y 72–88); rows 256–511 hold the info panel, cy = (36 − y)·16 (card y 4–20). Drawn at\r\n// the art/frame positions (the window mode re-maps them here):\r\n//   title  material name, 600 weight, font size 4.2 mm, left-aligned at x 4.6, textBaseline "middle" at y 81.7\r\n//   value  pitch string ("1000 l/mm"), 600 weight, 3.0 mm, right-aligned at x 58.4, middle at y 81.7\r\n//   info   caption / analog / "procedural holographic card · v1", 500 weight, 2.2 mm, left-aligned at x 7.0,\r\n//          middle at y 15.5 / 12.0 / 8.5\r\n// Window mode: the title is the art title (the name, art x < 42 mm) scaled by 0.6 about (4.6, 81.7) and moved to\r\n// (6.0, 83.2), shown in x 6–36, y 81.6–85.0; the info lines are moved by (−1.0, +18.5) to y 34.0 / 30.5 / 27.0,\r\n// shown in x 6–57, y 25–36. The title name must therefore end before art x = 42 mm, the value start after it.\r\n\r\nuniform int   uPrintMode, uBorderMode;\r\nuniform vec3  uInkBorder, uInkText, uInkPanel, uInkSubject, uInkSubjectRim, uInkGold, uInkSpark;\r\nuniform sampler2D uTextTex;\r\nuniform float uSmokeT2, uEdgeSilver, uCornerMm;\r\n\r\nstruct Print { float W; vec3 T2; vec3 onWhite; float silver; };\r\n\r\nconst float RHO_WHITE = 0.85;\r\nconst vec2  PRINT_UV_PER_MM = vec2(1.0 / 64.0, 1.0 / 32.0);  // text-texture UV per card mm\r\n\r\n// Text-texture UV derivatives for printLayer: call at the top of main() in uniform control flow (§4.13).\r\nvec4 printUvDerivs(vec2 p) { return vec4(dFdx(p) * PRINT_UV_PER_MM, dFdy(p) * PRINT_UV_PER_MM); }\r\n// Text-texture UV of a point of the art/frame text layout (card mm).\r\nvec2 printTextUv(vec2 pa) { return vec2(pa.x + 0.5, pa.y < 46.0 ? pa.y - 4.0 : pa.y - 56.0) * PRINT_UV_PER_MM; }\r\n\r\n// ---- SDF helpers (card mm)\r\nfloat printSdBox(vec2 p, vec2 c, vec2 b, float r) {           // rounded box centred c, half-size b, radius r\r\n  vec2 q = abs(p - c) - b + r;\r\n  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;\r\n}\r\nfloat printSdRect(vec2 p, vec2 lo, vec2 hi, float r) { return printSdBox(p, 0.5 * (lo + hi), 0.5 * (hi - lo), r); }\r\nfloat printCov(float sd, float aa) { return clamp(0.5 - sd / aa, 0.0, 1.0); }\r\n// Box-filtered coverage of a band of half-width h around a centre line at signed distance d (thin strokes).\r\nfloat printBand(float d, float h, float aa) { return clamp((min(d + h, 0.5 * aa) - max(d - h, -0.5 * aa)) / aa, 0.0, 1.0); }\r\n// Ellipse (semi-axes ab, centred) distance estimate f/|∇f| with f = |q/ab| − 1 (accurate near the curve).\r\nfloat printSdEllipse(vec2 q, vec2 ab) {\r\n  float k = length(q / ab);\r\n  vec2 gq = q / (ab * ab * max(k, 1e-6));\r\n  return (k - 1.0) / max(length(gq), 1e-6);\r\n}\r\n// 4-point star (Quilez sdStar with n = 4), tip radius r, sharpness m ∈ [2, 4] (tips on ±x and ±y).\r\nfloat printSdStar4(vec2 p, float r, float m) {\r\n  const float an = 0.78539816;                                 // π/4\r\n  float en = PI / m;\r\n  vec2 acs = vec2(cos(an), sin(an)), ecs = vec2(cos(en), sin(en));\r\n  p.x = abs(p.x);\r\n  float bn = mod(atan(p.x, p.y), 2.0 * an) - an;\r\n  p = length(p) * vec2(cos(bn), abs(sin(bn)));\r\n  p -= r * acs;\r\n  p += ecs * clamp(-dot(p, ecs), 0.0, r * acs.y / ecs.y);\r\n  return length(p) * sign(p.x);\r\n}\r\n// Value noise in [−1, 1] (C1, hashed integer lattice).\r\nfloat printVNoise(vec2 x, uint salt) {\r\n  vec2 i = floor(x), f = fract(x), u = f * f * (3.0 - 2.0 * f);\r\n  ivec2 c = ivec2(i);\r\n  float a = rnd3(c, salt).x, b = rnd3(c + ivec2(1, 0), salt).x;\r\n  float e = rnd3(c + ivec2(0, 1), salt).x, d = rnd3(c + ivec2(1, 1), salt).x;\r\n  return 2.0 * mix(mix(a, b, u.x), mix(e, d, u.x), u.y) - 1.0;\r\n}\r\n\r\n// Blend the print state toward an element\'s (W, T2, onWhite) by coverage c.\r\nvoid printOver(inout Print pr, float c, float W, vec3 T2, vec3 onWhite) {\r\n  pr.W = mix(pr.W, W, c); pr.T2 = mix(pr.T2, T2, c); pr.onWhite = mix(pr.onWhite, onWhite, c);\r\n}\r\nvoid printInk(inout Print pr, float c, float W, vec3 ink) { printOver(pr, c, W, min(ink / RHO_WHITE, vec3(1.0)), ink); }\r\nvoid printTint(inout Print pr, float c, vec3 T2) { printOver(pr, c, 0.0, T2, RHO_WHITE * T2); }\r\n\r\n// Art contents (subject, halo, sparkle stars, background ink), clipped to coverage `clip` (art area or window).\r\nvoid printArt(inout Print pr, vec2 p, float aa, float clip) {\r\n  // background ink: translucent gradient over the foil\r\n  printTint(pr, clip, mix(vec3(0.70, 0.78, 0.95), vec3(0.95, 0.80, 0.70), smoothstep(22.0, 76.0, p.y)));\r\n  // halo: graded white underprint, W = 0.7·(1 − smoothstep(0, 6 mm, distance outside the disc)), no ink\r\n  const vec2 PC = vec2(24.0, 54.0); const float PR = 8.0;\r\n  float dc = length(p - PC);\r\n  printOver(pr, clip * (1.0 - smoothstep(0.0, 6.0, max(dc - PR, 0.0))), 0.7, vec3(1.0), vec3(RHO_WHITE));\r\n  // planet disc, opaque ink over white, with a 1.2 mm lighter rim\r\n  float cDisc = clip * printCov(dc - PR, aa);\r\n  printInk(pr, cDisc, 1.0, mix(uInkSubject, uInkSubjectRim, printCov((PR - 1.2) - dc, aa)));\r\n  // ring: ellipse 14 × 4 mm rotated −20°, stroke 1.1 mm; the far (upper) half is hidden behind the disc\r\n  vec2 d = p - PC; const float CR = 0.93969262, SR = 0.34202014;   // cos/sin 20°\r\n  vec2 q = vec2(CR * d.x - SR * d.y, SR * d.x + CR * d.y);           // rotate by +20° into the ring frame\r\n  float cRing = clip * printBand(printSdEllipse(q, vec2(14.0, 4.0)), 0.55, aa);\r\n  cRing *= 1.0 - cDisc * smoothstep(-aa, aa, q.y);\r\n  printInk(pr, cRing, 1.0, uInkGold);\r\n  // sparkle stars\r\n  float sd = printSdStar4(p - vec2(45.0, 68.0), 2.5, 3.3);\r\n  sd = min(sd, printSdStar4(p - vec2(50.0, 46.0), 1.8, 3.3));\r\n  sd = min(sd, printSdStar4(p - vec2(13.0, 73.0), 1.4, 3.3));\r\n  printInk(pr, clip * printCov(sd, aa), 1.0, uInkSpark);\r\n}\r\n\r\n// Text coverage from the text texture. pa: point in the art text layout; s: layout scale (gradients / s).\r\nfloat printText(vec2 pa, vec4 dUv, float s) {\r\n  return textureGrad(uTextTex, printTextUv(pa), dUv.xy / s, dUv.zw / s).r;\r\n}\r\n\r\nPrint printLayer(vec2 pMm, vec4 dUv) {\r\n  vec2 p = pMm;\r\n  vec2 dpx = dUv.xy / PRINT_UV_PER_MM, dpy = dUv.zw / PRINT_UV_PER_MM;   // = dFdx(p), dFdy(p)\r\n  float aa = 0.75 * max(length(abs(dpx) + abs(dpy)), 1e-4);\r\n  float pxMm = max(sqrt(abs(dpx.x * dpy.y - dpx.y * dpy.x)), 1e-5);     // pixel size on the card [mm]\r\n\r\n  Print pr; pr.W = 0.0; pr.T2 = vec3(1.0); pr.onWhite = vec3(RHO_WHITE); pr.silver = 0.0;\r\n  int mode = uPrintMode;\r\n\r\n  const vec2 BC = vec2(31.5, 44.0), BH = vec2(28.9, 41.4);           // inner border box, radius 1.2\r\n  float sdIn = printSdBox(p, BC, BH, 1.2);\r\n\r\n  if (mode == 3) {                                                    // art: full-art holo card\r\n    printArt(pr, p, aa, printCov(sdIn, aa));\r\n  } else if (mode == 2) {                                             // window: opaque face with an art window\r\n    float sdWin = printSdRect(p, vec2(6.0, 40.0), vec2(57.0, 80.0), 0.8);\r\n    printArt(pr, p, aa, printCov(sdWin, aa));\r\n    printInk(pr, printCov(max(sdIn, -sdWin), aa), 1.0, uInkPanel);   // face: inside the border, outside the window\r\n  }\r\n  if (mode == 3 || mode == 1) {                                       // art and frame: title band, info panel, text\r\n    float sdTB = printSdRect(p, vec2(2.6, 78.0), vec2(60.4, 85.4), 0.0);\r\n    printTint(pr, printCov(sdTB, aa), vec3(uSmokeT2));                // smoke: dark metallic band that still glints\r\n    float sdIP = printSdRect(p, vec2(5.0, 5.5), vec2(58.0, 19.5), 1.5);\r\n    printInk(pr, printCov(sdIP, aa), 0.8, uInkPanel);                 // graded white underprint 0.8\r\n    if (sdTB < aa) printInk(pr, printText(p, dUv, 1.0), 1.0, uInkText);\r\n    if (sdIP < aa) printInk(pr, printText(p, dUv, 1.0), 1.0, uInkText);\r\n  } else if (mode == 2) {\r\n    vec2 pa = (p - vec2(6.0, 83.2)) / 0.6 + vec2(4.6, 81.7);        // window title ← art title, name only (x < 42)\r\n    if (p.x > 5.5 && p.x < 36.5 && p.y > 81.6 && p.y < 85.0 && pa.x < 42.0)\r\n      printInk(pr, printText(pa, dUv, 0.6), 1.0, uInkText);\r\n    if (p.x > 5.5 && p.x < 57.5 && p.y > 25.0 && p.y < 36.0)\r\n      printInk(pr, printText(p + vec2(1.0, -18.5), dUv, 1.0), 1.0, uInkText);\r\n  }\r\n  if (mode >= 1) {                                                     // border: ink, or bare foil\r\n    float cB = printCov(-sdIn, aa);\r\n    if (uBorderMode == 0) printInk(pr, cB, 1.0, uInkBorder); else printOver(pr, cB, 0.0, vec3(1.0), vec3(RHO_WHITE));\r\n  }\r\n  if (mode == 3) printInk(pr, printBand(sdIn, 0.15, aa), 1.0, uInkText);   // keyline printed over the inner border edge\r\n\r\n  // Distance inside the card outline [mm] (edge silvering, corner whitening).\r\n  vec2 half_ = 0.5 * uCardSizeMm;\r\n  float din = -printSdBox(p, half_, half_, uCornerMm);\r\n\r\n  // Edge silvering (card setting): within 0.08 mm of the outline W and ink fade out, so the foil shows as a thin\r\n  // metallic line (R04 §1.2); the 0.04–0.12 mm ramp widens to the pixel so the line keeps its area when sub-pixel.\r\n  if (uEdgeSilver > 0.5) {\r\n    float w = max(0.04, 0.5 * aa);\r\n    pr.silver = 1.0 - smoothstep(0.08 - w, 0.08 + w, din);\r\n    pr.W *= 1.0 - pr.silver;\r\n    pr.T2 = mix(pr.T2, vec3(1.0), pr.silver);\r\n  }\r\n\r\n  // Wear 5, corner whitening (§4.16): on two corners chosen by the card seed, within 4 mm of the corner apex along\r\n  // the outline and up to 0.6·w_r mm inward, W → 1 and onWhite → the board white (worn ink and foil; it also\r\n  // removes the silvered edge there).\r\n  if (uWear > 0.0) {\r\n    vec3 h = rnd3(ivec2(5, 7), WEAR_SEED ^ 0xC0C00000u);\r\n    int k1 = int(h.x * 4.0), k2 = (k1 + 1 + int(h.y * 3.0)) & 3;\r\n    for (int k = 0; k < 4; ++k) {\r\n      if (k != k1 && k != k2) continue;\r\n      vec2 sgn = vec2((k == 1 || k == 2) ? 1.0 : -1.0, (k >= 2) ? 1.0 : -1.0);    // 0 BL, 1 BR, 2 TR, 3 TL\r\n      vec2 apex = half_ + sgn * (half_ - vec2(uCornerMm)) + sgn * (0.70710678 * uCornerMm);\r\n      float s = length(p - apex);\r\n      if (s > 4.5) continue;\r\n      float depth = 0.6 * uWear * (1.0 - smoothstep(0.5, 4.0, s))\r\n                  * (0.55 + 0.45 * printVNoise(vec2(s * 2.5, float(k)), WEAR_SEED ^ 0xC0C10000u));\r\n      float cw = depth > 0.0 ? printCov(din - depth, aa) : 0.0;\r\n      printOver(pr, cw, 1.0, vec3(1.0), vec3(RHO_WHITE));\r\n    }\r\n  }\r\n\r\n  // Paper tooth: onWhite × (1 + 0.015·n), n = two value-noise octaves (0.5 and 2 mm cells, |n| ≤ 1), each faded\r\n  // to 0 where its cell is smaller than 2 px, so the border is not a vector fill.\r\n  float n = 0.5 * smoothstep(2.0, 4.0, 2.0 / pxMm) * printVNoise(p / 2.0, 0x7007A000u)\r\n          + 0.5 * smoothstep(2.0, 4.0, 0.5 / pxMm) * printVNoise(p / 0.5, 0x7007B000u);\r\n  pr.onWhite *= 1.0 + 0.015 * n;\r\n  return pr;\r\n}\r\n';

// engine/shaders/lib/index.ts
var LIB = Object.freeze({ common: common_default, spectral: spectral_default, ltc: ltc_default, lights: lights_default, relief: relief_default, coat: coat_default, wear: wear_default, grating: grating_default, ibl: ibl_default, print: print_default });
var LIB_ORDER = ["common", "spectral", "ltc", "lights", "relief", "coat", "wear", "grating", "ibl", "print"];
var DEFINE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
function assemble(defines, extraChunks, main) {
  const lines = [];
  for (const [name, value] of Object.entries(defines)) {
    if (!DEFINE_NAME.test(name)) throw new Error(`assemble: invalid define name "${name}"`);
    const v = typeof value === "number" ? formatNumber(value) : value;
    if (/[\r\n]/.test(v)) throw new Error(`assemble: define ${name} has a multi-line value`);
    lines.push(`#define ${name} ${v}`);
  }
  const parts = [lines.join("\n"), "#define CARD_PROGRAM 1", ...LIB_ORDER.map((k) => LIB[k]), ...extraChunks, main];
  return parts.join("\n");
}
function formatNumber(x) {
  if (!Number.isFinite(x)) throw new Error(`assemble: non-finite define value ${x}`);
  return String(x);
}

// raw:D:\Temp\claude\s\137341925904\scratchpad\holospot-clone-run1\engine\shaders\card.vert
var card_default = "// card.vert — shared by every card material (front, back, edge); spec §6.6, verbatim.\r\n// World-space position, the previous frame's position (motion kernel, §4.4.2), uv and the model-rotated frame.\r\n// The Holo cloth adds `aOcc`, its fold shadow (scene/cloth.ts); `uOcc` is 1 only while the cloth is shown, so other\r\n// geometries (which have no such attribute) always get vOcc = 0.\r\nattribute vec4 tangent;\r\nattribute float aOcc;\r\nuniform mat4 uPrevModelMatrix;\r\nuniform float uOcc;\r\nvarying vec3 vWorldPos; varying vec3 vPrevWorldPos; varying vec2 vUv; varying vec3 vN; varying vec3 vT; varying vec3 vB;\r\nvarying float vOcc;\r\nvoid main() {\r\n  vec4 wp = modelMatrix * vec4(position, 1.0);\r\n  vWorldPos = wp.xyz; vPrevWorldPos = (uPrevModelMatrix * vec4(position, 1.0)).xyz; vUv = uv;\r\n  mat3 m = mat3(modelMatrix);\r\n  vN = normalize(m * normal); vT = normalize(m * tangent.xyz); vB = cross(vN, vT) * tangent.w;\r\n  vOcc = uOcc > 0.5 ? clamp(aOcc, 0.0, 0.95) : 0.0;\r\n  gl_Position = projectionMatrix * viewMatrix * wp;\r\n}\r\n";

// engine/materials/build.ts
function holoDefines(def, tier, debugView, o = {}) {
  const dv = Number.isInteger(debugView) && debugView >= 0 ? debugView : 0;
  return {
    ...tier.defines,
    ...def.defines(tier, o.variant ?? ""),
    ["MATERIAL_" + def.id.toUpperCase()]: 1,
    NSPD: 5,
    MAX_LIGHTS: 4,
    DEBUG_VIEW: dv,
    ...o.ldr ? { HOLO_LDR: 1 } : {}
  };
}
function buildHoloMaterial(def, tier, shared, mat, debugView, o = {}) {
  const defines = holoDefines(def, tier, debugView, o);
  return new THREE4.ShaderMaterial({
    name: `holo-${def.id}${o.variant ? `-${o.variant}` : ""}-${tier.tier}-dv${defines.DEBUG_VIEW}${o.ldr ? "-ldr" : ""}`,
    vertexShader: card_default,
    fragmentShader: ((src) => def.transformFragment ? def.transformFragment(src, o.variant ?? "") : src)(assemble(defines, def.extraChunks, def.fragmentMain)),
    uniforms: { ...shared, ...mat },
    side: THREE4.FrontSide,
    toneMapped: false,
    depthTest: true,
    depthWrite: true,
    blending: THREE4.NoBlending
  });
}
var DEG = Math.PI / 180;
function numParam(values, id, fallback) {
  const v = values[id];
  const x = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(x) ? x : fallback;
}
function selectParam(values, id, allowed, fallback) {
  const v = values[id];
  return typeof v === "string" && allowed.includes(v) ? v : fallback;
}
var TINT_TYPES = ["clear", "longpass", "shortpass"];
function tintParam(values, prefix, d) {
  return {
    type: selectParam(values, `${prefix}.tint`, TINT_TYPES, d.type),
    edgeNm: numParam(values, `${prefix}.tintEdge`, d.edgeNm),
    widthNm: Math.max(numParam(values, `${prefix}.tintWidth`, d.widthNm), 1e-3),
    floor: Math.min(Math.max(numParam(values, `${prefix}.tintFloor`, d.floor), 0), 1)
  };
}
function setUniform(u, name, value) {
  const e = u[name];
  if (e) e.value = value;
  else u[name] = { value };
}

// engine/materials/prism.ts
import * as THREE5 from "three";

// raw:D:\Temp\claude\s\137341925904\scratchpad\holospot-clone-run1\engine\shaders\holo_prism.frag
var holo_prism_default = "// ===== holo_prism.frag — M1 Prism Rainbow: one coherent grating field over the whole card (spec §3.1, §4.10) =====\r\n// Material main, appended after the shader library (§6.6 order: defines → common … print → extra chunks → main).\r\n// It follows the §6.6 front-face skeleton:\r\n//   1. geometry, pixel footprint, relief frames — every derivative is taken here, in uniform control flow (§4.13)\r\n//   2. key-light pixel and motion kernels plus the unresolved relief → ScCard (§4.4.2)\r\n//   3. print and wear (§5.7, §4.16)\r\n//   4. the M1 element: straight grooves (ĝ = uGDir) or concentric / radial grooves around the card centre (§4.10)\r\n//   5. lights in hardness order: spheres → elemOrders + elemMirror; rects → elemOrdersRect (RECT_EXACT) or the\r\n//      Gaussian-footprint elemOrders, plus elemMirrorRect with kTilt = 1 (RECT_LTC) or elemMirror; coat gloss,\r\n//      scratches and paper per light (§4.8)\r\n//   6. environment: coat, paper, envMirror and envDiffraction (NB > 0)\r\n//   7. dust; 8. debug views (DEBUG_VIEW, §4.14), then encodeCard.\r\n// Every element and environment function already includes the coat transmission of its own directions (§4.4\r\n// contract), so the composition never applies it again (§4.8).\r\n//\r\n// Material uniforms (materials/prism.ts): uInvD [nm⁻¹], uGDir (ĝ in card coordinates, linear pattern), uPattern\r\n// (0 linear, 1 concentric, 2 radial), uDepthNm, uCoverage, uFanQ [q], uSigTheta [rad], uSigFrel, uNc, uSigS [rad];\r\n// uCoatAlpha is declared by coat.glsl. Shared (scene/uniforms.ts): uPrevCardRot (motion kernel), uDebugLight.\r\n\r\nuniform float uInvD;\r\nuniform vec2  uGDir;\r\nuniform int   uPattern;\r\nuniform float uDepthNm, uCoverage, uFanQ, uSigTheta, uSigFrel, uNc, uSigS;\r\nuniform mat3  uCardRot, uPrevCardRot;\r\nuniform int   uDebugLight;\r\n\r\nvarying vec3 vWorldPos; varying vec3 vPrevWorldPos; varying vec2 vUv; varying vec3 vN; varying vec3 vT; varying vec3 vB;\r\n\r\n#if DEBUG_VIEW == 1 || DEBUG_VIEW == 2 || DEBUG_VIEW == 3 || DEBUG_VIEW == 4 || DEBUG_VIEW == 5 || DEBUG_VIEW == 6 || DEBUG_VIEW == 11 || DEBUG_VIEW == 12\r\n#define HOLO_RAW_VIEW 1                 // raw views (§4.14): values in [0, 1], written without encodeCard\r\n#endif\r\n\r\n// §4.4.2 card-frame kernels of the key light. Pixel kernel: σ² = fwidth(q)²/2π per axis of the smooth card-frame\r\n// q = (L_key + V)ₜ, clamped at 0.09·s_n² (Tokuyoshi–Kaplanyan, R03 §3.3). Motion kernel: Δq·Δqᵀ/12 with Δq the change of\r\n// that q since the last frame (previous pose of this pixel's frame (T, B), light position and world position;\r\n// |Δq| ≤ 0.2). The previous frame is Rrel·(T, B) with Rrel = R_prev·Rᵀ, exact on curved objects too (A1.1; on the\r\n// card T, B are R's columns, so Rrel·T = R_prev[0]). Without an analytic light the kernels use L = reflect(−V, N_f)\r\n// and no motion term. Takes derivatives: call from the top of main().\r\nmat2 keyKernels(vec3 X, vec3 V, vec3 T, vec3 B, vec3 Nf, float snK, out vec2 qK) {\r\n  bool key = uKeyLight >= 0 && uKeyLight < MAX_LIGHTS;\r\n  int ki = clamp(uKeyLight, 0, MAX_LIGHTS - 1);\r\n  vec3 Lk = key ? normalize(uLightPos[ki] - X) : reflect(-V, Nf);\r\n  qK = vec2(dot(Lk + V, T), dot(Lk + V, B));\r\n  vec2 w = fwidth(qK);\r\n  float cap = 0.09 * snK * snK;\r\n  mat2 S = mat2(min(w.x * w.x / TAU, cap), 0.0, 0.0, min(w.y * w.y / TAU, cap));\r\n  if (key) {\r\n    mat3 Rrel = uPrevCardRot * transpose(uCardRot);              // current → previous world vectors of the object\r\n    vec3 Hp = normalize(uPrevLightPos[ki] - vPrevWorldPos) + normalize(cameraPosition - vPrevWorldPos);\r\n    vec2 dq = qK - vec2(dot(Hp, Rrel * T), dot(Hp, Rrel * B));\r\n    float l = length(dq);\r\n    if (l > 0.2) dq *= 0.2 / l;\r\n    S += outerProduct(dq, dq) / 12.0;\r\n  }\r\n  return S;\r\n}\r\n\r\n// The M1 element at card point p (§4.10). Linear: ĝ_card = uGDir. Concentric grooves: ĝ_card = normalize(p − c) (the\r\n// grating vector of circular grooves is radial); radial grooves: its perpendicular; c = card centre, ĝ_card = (1, 0)\r\n// within 0.05 mm of it. For both the orientation turns inside the pixel: σ_θ,px = √(½ tr F.S)/max(|p − c|, 0.5 mm),\r\n// added in quadrature to the orientation jitter.\r\nElem prismElem(vec2 p, Footprint F, mat3 fF, float mottle) {\r\n  vec2 gc = uGDir;\r\n  float sigTh = uSigTheta;\r\n  if (uPattern != 0) {\r\n    vec2 r = p - 0.5 * uCardSizeMm;\r\n    float rl = length(r);\r\n    vec2 u = rl < 0.05 ? vec2(1.0, 0.0) : r / rl;\r\n    gc = (uPattern == 1 || rl < 0.05) ? u : vec2(-u.y, u.x);\r\n    float sPx = sqrt(0.5 * (F.S[0][0] + F.S[1][1])) / max(rl, 0.5);\r\n    sigTh = sqrt(uSigTheta * uSigTheta + sPx * sPx);\r\n  }\r\n  Elem e;\r\n  e.n = fF[2];\r\n  e.g = normalize(gc.x * fF[0] + gc.y * fF[1]);\r\n  e.invD = uInvD; e.hNm = uDepthNm; e.nc = uNc; e.sigS = uSigS; e.tauF = 0.0; e.fanQ = uFanQ;\r\n  e.sigTheta = sigTh; e.sigFrel = uSigFrel; e.iso2 = 0.0;\r\n  e.w = clamp(uCoverage * mottle, 0.0, 1.0);\r\n  e.fam = 0.0;\r\n  return e;\r\n}\r\n\r\n#if DEBUG_VIEW == 3 || DEBUG_VIEW == 12\r\n// First-order lobe of element e under light g — the m = 1 terms of elemOrders (§4.4.3): (λ*, σ_λ, lobe weight\r\n// n1/n1(q_t = 0), σ_t). λ* = 0 when the light or the view is below the element plane.\r\nvec4 firstOrder(GLight g, vec3 Lp, vec3 Vp, Elem e, mat2 ScCard, vec3 T, vec3 B) {\r\n  float ciIn = dot(e.n, Lp), coIn = dot(e.n, Vp);\r\n  if (ciIn <= 0.0 || coIn <= 0.0 || g.A <= 0.0) return vec4(0.0);\r\n  vec3  t = cross(e.n, e.g), H = e.nc * (Lp + Vp);\r\n  float qg = dot(H, e.g), qt = dot(H, t), sn = dot(H, e.n);\r\n  mat2  R = mat2(dot(T, e.g), dot(T, t), dot(B, e.g), dot(B, t));\r\n  mat2  Sx = R * (ScCard + g.S) * transpose(R);\r\n  float rho = length(vec2(qg, qt)), iso2 = sq(sn * e.sigS) + sq(sn * e.tauF) + e.iso2;\r\n  float sgg = max(Sx[0][0] + iso2 + sq(rho * e.sigFrel), 1e-10);\r\n  float stt = max(Sx[1][1] + iso2 + sq(rho * e.sigTheta) + sq(e.fanQ), 1e-10);\r\n  float sgt = Sx[0][1], d = 1.0 / max(e.invD, 1e-6);\r\n  float lam = d * abs(qg - (sgt / stt) * qt);\r\n  float sigL = clamp(d * sqrt(max(sgg - sgt * sgt / stt, 1e-10)), 0.5, 512.0);\r\n  return vec4(lam, sigL, exp(-0.5 * qt * qt / stt), sqrt(stt));\r\n}\r\n#endif\r\n\r\nvoid main() {\r\n  // ---- 1. Geometry (uniform control flow: every derivative is taken here, incl. the text-texture UV gradients)\r\n  vec3 X = vWorldPos, V = normalize(cameraPosition - X);\r\n  vec3 T = normalize(vT), B = normalize(vB), N = normalize(vN);\r\n  vec2 p = vUv * uCardSizeMm;\r\n  Footprint F = footprintOf(p);\r\n  vec4 dUv = printUvDerivs(p);\r\n  vec2 sB, sC; mat2 SgB, SgC;\r\n  wavesSlope(uWaveBoard, p, F, sB, SgB);\r\n  wavesSlope(uWaveCoat, p, F, sC, SgC);\r\n  vec2 sM; mat2 SgM;\r\n  bumpSlope(p, F, sM, SgM);                                       // bump map (A1.2): embossed foil or textured varnish\r\n  if (uBumpMode == 2) { sC += sM; SgC += SgM; } else { sB += sM; SgB += SgM; }\r\n  sB += bowSlope(p);\r\n  float snK = keySn(X, V, N);                                     // N·(L_key + V); 2 without a key light\r\n  mat3 fF = frameFromSlope(T, B, N, sB - (1.0 / snK) * sC);       // foil frame: κ = 2(n_coat − 1)/s_n = 1/s_n (§4.9)\r\n  mat3 fC = frameFromSlope(T, B, N, sB + sC);                     // coat frame\r\n\r\n  // ---- 2. Key-light kernels + unresolved relief: ScCard = Spx + Smot + s_n²·Σ_board + (2(n_coat − 1))²·Σ_coat\r\n  vec2 qK;\r\n  mat2 ScCard = keyKernels(X, V, T, B, fF[2], snK, qK) + snK * snK * SgB + SgC;\r\n  float sig2 = SgB[0][0] + SgB[1][1] + SgC[0][0] + SgC[1][1];   // coat lobe widening tr(Σ_board + Σ_coat)\r\n\r\n  // ---- 3. Print and wear\r\n  Print pr = printLayer(p, dUv);\r\n  Wear wr = wearAt(p, F);\r\n#if DEBUG_VIEW == 14\r\n  // furnace (§4.12): print none, no imperfections, analytic lights off (the environment is ≡ 1 via uEnvUniform)\r\n  pr.W = 0.0; pr.T2 = vec3(1.0); pr.onWhite = vec3(0.85); pr.silver = 0.0;\r\n  wr.alphaAdd = 0.0; wr.gloss = 1.0; wr.mottle = 1.0; wr.dust = 0.0;\r\n#endif\r\n\r\n  // ---- 4. The M1 element (one per pixel)\r\n  Elem e = prismElem(p, F, fF, wr.mottle);\r\n  vec3 Vp = refractIn(V, fF[2], uNc);                             // internal view direction V′ (§4.1)\r\n  float coIn = dot(fF[2], Vp);\r\n\r\n#ifdef HOLO_RAW_VIEW\r\n  vec3 raw = vec3(0.0);\r\n#if DEBUG_VIEW == 1\r\n  raw = vec3(dot(fF[2], T), dot(fF[2], B), dot(fF[2], N)) * 0.5 + 0.5;          // foil normal, macro frame\r\n#elif DEBUG_VIEW == 2\r\n  raw = vec3(0.5 * (qK + 1.0), 0.0);                                             // key-light q, macro frame\r\n#elif DEBUG_VIEW == 3 || DEBUG_VIEW == 12\r\n  GLight gd = lightSummary(uDebugLight, X, V, fF[0], fF[1], fF[2]);\r\n  vec4 fo = firstOrder(gd, refractIn(gd.L, fF[2], uNc), Vp, e, ScCard, fF[0], fF[1]);\r\n#if DEBUG_VIEW == 3\r\n  if (e.w > 0.0 && fo.x >= 360.0 && fo.x <= 830.0) raw = vec3((fo.x - 350.0) / 500.0, fo.z, 0.25);\r\n#else\r\n  if (fo.x > 0.0) raw = vec3(fo.y / 100.0, fo.w / 0.2, 0.0);\r\n#endif\r\n#elif DEBUG_VIEW == 6\r\n  raw = vec3(pr.W, (pr.T2.r + pr.T2.g + pr.T2.b) / 3.0, pr.silver);\r\n#endif\r\n  gl_FragColor = vec4(clamp(raw, 0.0, 1.0), 1.0);                // regime, nfp, shard: not M1 → black\r\n  return;\r\n#endif\r\n\r\n  // ---- 5. Lights in hardness order\r\n  vec3 Lc = vec3(0.0), Lpap = vec3(0.0), Lz = vec3(0.0), Lo = vec3(0.0), Ed = vec3(0.0);   // coat, paper, zeroth, orders\r\n#if DEBUG_VIEW != 14\r\n  for (int k = 0; k < MAX_LIGHTS; ++k) {\r\n    int i = uLightOrder[k];\r\n    if (i < 0) break;\r\n    GLight g = lightSummary(i, X, V, fF[0], fF[1], fF[2]);\r\n    if (g.A <= 0.0) continue;\r\n    float Ti = coatT(fC[2], g.L, V);\r\n    vec3 Lp = refractIn(g.L, fF[2], uNc);\r\n    vec4 eta = etaOrdFor(i, e.fam);\r\n    // zeroth-order colour (1 − w)·P0 + w·P1 with the foil-frame internal cosines (§4.4.4)\r\n    vec3 mir = mix(specProject(vec4(1.0), g.spd),\r\n                   specProject(mirrorF1(e.hNm, e.nc, dot(fF[2], Lp), coIn, uEtaMir[i]), g.spd), e.w);\r\n    vec3 ord, zer;\r\n    if (g.type == 2) {\r\n#if RECT_EXACT\r\n      ord = elemOrdersRect(g, V, e, ScCard, fF[0], fF[1], Ti, eta);    // exact edge sum with the analytic fan (§4.5)\r\n#else\r\n      ord = elemOrders(g, Lp, Vp, e, ScCard, fF[0], fF[1], Ti, eta);   // Gaussian footprint\r\n#endif\r\n#if RECT_LTC\r\n      zer = elemMirrorRect(g, X, V, e, ScCard, fF[0], fF[1], fF[2], 1.0, Ti, mir);\r\n#else\r\n      zer = elemMirror(g, Lp, Vp, e, ScCard, fF[0], fF[1], Ti, mir);\r\n#endif\r\n    } else {\r\n#if DEBUG_VIEW == 13\r\n      ord = elemOrdersRef(g, Lp, Vp, e, ScCard, fF[0], fF[1], Ti, eta);  // 64-wavelength reference (§4.15)\r\n#else\r\n      ord = elemOrders(g, Lp, Vp, e, ScCard, fF[0], fF[1], Ti, eta);\r\n#endif\r\n      zer = elemMirror(g, Lp, Vp, e, ScCard, fF[0], fF[1], Ti, mir);\r\n    }\r\n    Lc += coatDirect(g, X, V, fC[2], uCoatAlpha + wr.alphaAdd, wr.gloss, sig2);\r\n    if (k < DISCRETE_LIGHTS) Lc += scratchLobe(g, V, fC, p, F, ScCard);\r\n    Lpap += pr.W * pr.onWhite * (g.rad * g.A / PI) * g.rgb;\r\n    Lz += zer;\r\n    Lo += ord;\r\n    Ed += g.rad * g.A * g.rgb;\r\n  }\r\n#endif\r\n\r\n  // ---- 6. Environment (the mirror colour is projected with SPD layer 0: the environment is RGB, §4.6)\r\n  vec3 Ee = envIrradiance(fC[2]);\r\n  Lc += coatEnv(V, fC[2], sqrt(sq(uCoatAlpha + wr.alphaAdd) + sig2), wr.gloss);\r\n  Lpap += pr.W * pr.onWhite * Ee / PI;\r\n  vec3 mirEnv = mix(specProject(vec4(1.0), 0), specProject(mirrorF1(e.hNm, e.nc, coIn, coIn, uEtaEnv), 0), e.w);\r\n  Lz += envMirror(V, Vp, e, fF[2], ScCard, mirEnv);\r\n#if NB > 0\r\n  Lo += envDiffraction(V, e, ScCard, fF[0], fF[1]);\r\n#endif\r\n\r\n  // ---- 7. Composition (§4.8) and dust\r\n  vec3 tint = (1.0 - pr.W) * pr.T2;                               // ink and white underprint over the foil\r\n  vec3 L = mix(Lc + Lpap + tint * (Lz + Lo), dustRadiance(Ed + Ee, V, fC[2]), wr.dust);\r\n\r\n  // ---- 8. Debug views (§4.14): components of the image, each × (1 − dust)\r\n#if DEBUG_VIEW == 7\r\n  L = (1.0 - wr.dust) * Lc;                                       // coat (gloss, smudges, scratches)\r\n#elif DEBUG_VIEW == 8\r\n  L = (1.0 - wr.dust) * (Lpap + tint * (Lz + Lo));                // foil + print, no coat reflection\r\n#elif DEBUG_VIEW == 9\r\n  L = (1.0 - wr.dust) * tint * Lz;                                // zeroth order (light and environment mirrors)\r\n#elif DEBUG_VIEW == 10\r\n  L = (1.0 - wr.dust) * tint * Lo;                                // diffracted orders (lights and environment)\r\n#endif\r\n#ifdef HOLO_LDR\r\n  L = gamutMapLuma(L, LUMA_SRGB);                                 // LDR fallback: encodeCard must fit [0, 1) (§5.5)\r\n#endif\r\n  gl_FragColor = encodeCard(L);\r\n}\r\n";

// engine/materials/options.ts
var TINT_OPTIONS = [
  { value: "clear", label: "Clear" },
  { value: "longpass", label: "Gold / amber (long-pass)" },
  { value: "shortpass", label: "Blue (short-pass)" }
];
function optionValues(o) {
  return o.map((x) => x.value);
}

// engine/materials/prism.params.ts
var prismDial = {
  grating: {
    "pitch (nm)": [1e3, 500, 2e3, 5],
    "groove angle (°)": [120, 0, 180, 1],
    pattern: {
      type: "select",
      options: [
        { value: "linear", label: "Linear" },
        { value: "concentric", label: "Concentric" },
        { value: "radial", label: "Radial" }
      ],
      default: "linear"
    },
    "depth (nm)": [50, 0, 200, 1],
    coverage: [1, 0, 1, 0.01],
    "fan spread (°)": [7, 0, 20, 0.1],
    "orientation jitter (°)": [0.3, 0, 5, 0.05],
    "pitch jitter (%)": [0.5, 0, 3, 0.05]
  },
  metal: {
    _collapsed: true,
    "lacquer index": [1.5, 1.4, 1.7, 0.01],
    "base roughness (°)": [0.2, 0.05, 3, 0.05],
    tint: { type: "select", options: TINT_OPTIONS, default: "clear" },
    "tint edge (nm)": [505, 400, 700, 1],
    "tint width (nm)": [35, 5, 150, 1],
    "tint floor": [0.06, 0, 1, 0.01]
  },
  surface: {
    _collapsed: true,
    "waviness (°)": [0.3, 0, 1, 0.01],
    "coat roughness": [0.04, 0.01, 0.5, 5e-3],
    "orange peel (µm)": [0.6, 0, 2, 0.05]
  },
  seed: [1, 1, 999, 1],
  reset: { type: "action", label: "Reset material" }
};
var PRISM_PATTERNS = ["linear", "concentric", "radial"];
var PRISM_PARAMS = [
  {
    id: "prism.pitch",
    path: "grating.pitch (nm)",
    kind: "slider",
    default: 1e3,
    min: 500,
    max: 2e3,
    step: 5,
    unit: "nm",
    meaning: "Grating period d (1000 nm = 1000 l/mm)",
    uniform: "uInvD"
  },
  {
    id: "prism.grooveAngle",
    path: "grating.groove angle (°)",
    kind: "slider",
    default: 120,
    min: 0,
    max: 180,
    step: 1,
    unit: "°",
    meaning: "Groove direction in the card plane, CCW from card +x; bands run parallel to it",
    uniform: "uGDir"
  },
  {
    id: "prism.pattern",
    path: "grating.pattern",
    kind: "select",
    default: "linear",
    options: [...PRISM_PATTERNS],
    unit: "—",
    meaning: "Groove layout: straight lines; circles around the card centre; rays from the card centre",
    uniform: "uPattern"
  },
  {
    id: "prism.depth",
    path: "grating.depth (nm)",
    kind: "slider",
    default: 50,
    min: 0,
    max: 200,
    step: 1,
    unit: "nm",
    meaning: "Sinusoid peak-to-valley depth h (buried)",
    uniform: "uDepthNm"
  },
  {
    id: "prism.coverage",
    path: "grating.coverage",
    kind: "slider",
    default: 1,
    min: 0,
    max: 1,
    step: 0.01,
    unit: "—",
    meaning: "Area fraction carrying the grating; the rest is flat mirror",
    uniform: "uCoverage"
  },
  {
    id: "prism.fan",
    path: "grating.fan spread (°)",
    kind: "slider",
    default: 7,
    min: 0,
    max: 20,
    step: 0.1,
    unit: "°",
    meaning: "RMS spread of first-order light along the grooves",
    uniform: "uFanQ"
  },
  {
    id: "prism.sigTheta",
    path: "grating.orientation jitter (°)",
    kind: "slider",
    default: 0.3,
    min: 0,
    max: 5,
    step: 0.05,
    unit: "°",
    meaning: "RMS groove-orientation error",
    uniform: "uSigTheta"
  },
  {
    id: "prism.sigPitch",
    path: "grating.pitch jitter (%)",
    kind: "slider",
    default: 0.5,
    min: 0,
    max: 3,
    step: 0.05,
    unit: "%",
    meaning: "RMS relative pitch error",
    uniform: "uSigFrel"
  },
  {
    id: "prism.nc",
    path: "metal.lacquer index",
    kind: "slider",
    default: 1.5,
    min: 1.4,
    max: 1.7,
    step: 0.01,
    unit: "—",
    meaning: "Index of the lacquer/laminate touching the relief",
    uniform: "uNc"
  },
  {
    id: "prism.roughness",
    path: "metal.base roughness (°)",
    kind: "slider",
    default: 0.2,
    min: 0.05,
    max: 3,
    step: 0.05,
    unit: "°",
    meaning: "RMS micro-slope of the metallised relief, per axis",
    uniform: "uSigS"
  },
  {
    id: "prism.tint",
    path: "metal.tint",
    kind: "select",
    default: "clear",
    options: optionValues(TINT_OPTIONS),
    unit: "—",
    meaning: "Lacquer dye filter: clear / long-pass (gold) / short-pass (blue)",
    uniform: null
  },
  {
    id: "prism.tintEdge",
    path: "metal.tint edge (nm)",
    kind: "slider",
    default: 505,
    min: 400,
    max: 700,
    step: 1,
    unit: "nm",
    meaning: "Filter edge wavelength",
    uniform: null
  },
  {
    id: "prism.tintWidth",
    path: "metal.tint width (nm)",
    kind: "slider",
    default: 35,
    min: 5,
    max: 150,
    step: 1,
    unit: "nm",
    meaning: "Half-width of the filter edge",
    uniform: null
  },
  {
    id: "prism.tintFloor",
    path: "metal.tint floor",
    kind: "slider",
    default: 0.06,
    min: 0,
    max: 1,
    step: 0.01,
    unit: "—",
    meaning: "Double-pass transmittance on the blocked side",
    uniform: null
  },
  {
    id: "prism.waviness",
    path: "surface.waviness (°)",
    kind: "slider",
    default: 0.3,
    min: 0,
    max: 1,
    step: 0.01,
    unit: "°",
    meaning: "RMS slope of 8–40 mm board waviness",
    uniform: null
  },
  {
    id: "prism.coatAlpha",
    path: "surface.coat roughness",
    kind: "slider",
    default: 0.04,
    min: 0.01,
    max: 0.5,
    step: 5e-3,
    unit: "GGX α",
    meaning: "Clear-coat roughness",
    uniform: "uCoatAlpha"
  },
  {
    id: "prism.orangePeel",
    path: "surface.orange peel (µm)",
    kind: "slider",
    default: 0.6,
    min: 0,
    max: 2,
    step: 0.05,
    unit: "µm",
    meaning: "RMS height of 0.5–5 mm coat undulation",
    uniform: null
  },
  {
    id: "prism.seed",
    path: "seed",
    kind: "slider",
    default: 1,
    min: 1,
    max: 999,
    step: 1,
    unit: "—",
    meaning: "Random seed (wave phases and directions)",
    uniform: "uSeed"
  }
];

// engine/materials/prism.ts
var DEFAULT_TINT = { type: "clear", edgeNm: 505, widthNm: 35, floor: 0.06 };
var DEFAULTS = Object.fromEntries(PRISM_PARAMS.map((p) => [p.id, p.default]));
var pitchNm = (v) => Math.max(numParam(v, "prism.pitch", 1e3), 1);
var grooveDeg = (v) => numParam(v, "prism.grooveAngle", 120);
var pattern = (v) => selectParam(v, "prism.pattern", PRISM_PATTERNS, "linear");
var depthNm = (v) => Math.max(numParam(v, "prism.depth", 50), 0);
var lacquer = (v) => Math.max(numParam(v, "prism.nc", 1.5), 1.0001);
var prism = {
  id: "prism",
  name: "Prism Rainbow",
  analog: "rainbow holographic laminate (traditional foils)",
  caption: "smooth silver rainbow foil · 1000 l/mm",
  dial: prismDial,
  params: PRISM_PARAMS,
  fragmentMain: holo_prism_default,
  extraChunks: [],
  createUniforms() {
    const u = {
      uInvD: { value: 1e-3 },
      uGDir: { value: new THREE5.Vector2(1, 0) },
      uPattern: { value: 0 },
      uDepthNm: { value: 50 },
      uCoverage: { value: 1 },
      uFanQ: { value: 0 },
      uSigTheta: { value: 0 },
      uSigFrel: { value: 0 },
      uNc: { value: 1.5 },
      uSigS: { value: 0 },
      uCoatAlpha: { value: 0.04 },
      uSeed: { value: 1 }
    };
    prism.apply(DEFAULTS, u);
    return u;
  },
  apply(values, u) {
    setUniform(u, "uInvD", 1 / pitchNm(values));
    const a = grooveDeg(values) * DEG;
    const g = u.uGDir?.value;
    if (g instanceof THREE5.Vector2) g.set(Math.sin(a), -Math.cos(a));
    else setUniform(u, "uGDir", new THREE5.Vector2(Math.sin(a), -Math.cos(a)));
    setUniform(u, "uPattern", PRISM_PATTERNS.indexOf(pattern(values)));
    setUniform(u, "uDepthNm", depthNm(values));
    setUniform(u, "uCoverage", Math.min(Math.max(numParam(values, "prism.coverage", 1), 0), 1));
    setUniform(u, "uFanQ", Math.max(numParam(values, "prism.fan", 7), 0) * DEG);
    setUniform(u, "uSigTheta", Math.max(numParam(values, "prism.sigTheta", 0.3), 0) * DEG);
    setUniform(u, "uSigFrel", Math.max(numParam(values, "prism.sigPitch", 0.5), 0) / 100);
    setUniform(u, "uNc", lacquer(values));
    setUniform(u, "uSigS", Math.max(numParam(values, "prism.roughness", 0.2), 0) * DEG);
    setUniform(u, "uCoatAlpha", Math.min(Math.max(numParam(values, "prism.coatAlpha", 0.04), 1e-3), 1));
    setUniform(u, "uSeed", Math.max(Math.round(numParam(values, "prism.seed", 1)), 0) >>> 0);
  },
  defines() {
    return {};
  },
  // One family; the linear pattern reports its grating-vector azimuth (grooves at a ⇒ ĝ at a − 90°), the circular
  // patterns null (ĝ ∥ q for the orders, orientation means for mirrors and environment, §4.4.1).
  gratingSummary(values) {
    return {
      pitchesNm: [pitchNm(values)],
      depthNm: depthNm(values),
      nc: lacquer(values),
      gAzimuthRad: pattern(values) === "linear" ? (grooveDeg(values) - 90) * DEG : null,
      recycle: true,
      tint: tintParam(values, "prism", DEFAULT_TINT)
    };
  },
  relief(values) {
    return {
      seed: Math.max(Math.round(numParam(values, "prism.seed", 1)), 0),
      wavinessDeg: Math.max(numParam(values, "prism.waviness", 0.3), 0),
      orangePeelUm: Math.max(numParam(values, "prism.orangePeel", 0.6), 0)
    };
  },
  // The aligned wobble of §5.6 turns about the groove axis (hue sweep) and about ĝ (band slide).
  wobbleAxisDeg(values) {
    return pattern(values) === "linear" ? grooveDeg(values) : null;
  }
};

// engine/render/tier.ts
var TIERS = {
  high: {
    tier: "high",
    dprCap: 2,
    maxRtPixels: 83e5,
    msaa: 4,
    msaaMaxMB: 640,
    pmremSize: 512,
    glareLevels: 5,
    glareStartDiv: 2,
    waves: { board: 8, coat: 16 },
    defines: { RECT_EXACT: 1, RECT_LTC: 1, NB: 8, IBL_ORDERS: 1, DISCRETE_LIGHTS: 4, DISCRETE_LIGHTS_B: 2, FLAKE_ENV: 1, WEAR_CELLS: 3 },
    trips: { maxOrder: 3, ghB: 4, vorR: 2, flakeR: 1, bCells: 3, bBins: 5, bLevels: 2, volSteps: 48, volLights: 3, volShadow: 10 },
    dof: { maxRadiusPx: 64, samples: 48, spriteThreshold: 0.5 }
  },
  medium: {
    tier: "medium",
    dprCap: 2,
    maxRtPixels: 3e6,
    msaa: 4,
    msaaMaxMB: 230,
    pmremSize: 256,
    glareLevels: 4,
    glareStartDiv: 2,
    waves: { board: 6, coat: 8 },
    defines: { RECT_EXACT: 1, RECT_LTC: 1, NB: 6, IBL_ORDERS: 1, DISCRETE_LIGHTS: 4, DISCRETE_LIGHTS_B: 2, FLAKE_ENV: 1, WEAR_CELLS: 3 },
    trips: { maxOrder: 2, ghB: 4, vorR: 2, flakeR: 0, bCells: 3, bBins: 3, bLevels: 2, volSteps: 36, volLights: 2, volShadow: 6 },
    dof: { maxRadiusPx: 40, samples: 32, spriteThreshold: 1 }
  },
  low: {
    tier: "low",
    dprCap: 2,
    maxRtPixels: 16e5,
    msaa: 4,
    msaaMaxMB: 125,
    pmremSize: 256,
    glareLevels: 3,
    glareStartDiv: 4,
    waves: { board: 2, coat: 2 },
    defines: { RECT_EXACT: 0, RECT_LTC: 0, NB: 0, IBL_ORDERS: 0, DISCRETE_LIGHTS: 2, DISCRETE_LIGHTS_B: 1, FLAKE_ENV: 0, WEAR_CELLS: 2 },
    trips: { maxOrder: 2, ghB: 2, vorR: 1, flakeR: 0, bCells: 2, bBins: 2, bLevels: 1, volSteps: 24, volLights: 1, volShadow: 0 },
    dof: { maxRadiusPx: 24, samples: 20, spriteThreshold: 2 }
  }
};
export {
  SPD_IDS,
  SpectralTextures,
  StudioEnv,
  TIERS,
  applyWaves,
  buildHoloMaterial,
  buildWaves,
  computeLights,
  createSharedUniforms,
  emptyLightSet,
  envLevels,
  etaFrame,
  prism,
  setEnvRotation,
  updateFrameUniforms
};
