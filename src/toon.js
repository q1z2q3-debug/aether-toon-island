/**
 * toon.js — cel-shading kit (三渲二)
 *
 * Core pieces:
 *   1. A stepped diffuse ramp (2 hard bands) + hemi sky bounce + fresnel rim + hard cel specular.
 *   2. Inverted-hull outline with constant *pixel* width, built from smoothed normals
 *      (smooth normals are required, otherwise low-poly faceted meshes get outline gaps).
 *   3. A mood palette system (day / dusk) that lerps every registered material at once.
 *
 * All colours are literal sRGB hex, because ColorManagement is disabled by the renderer
 * (see main.js). That keeps the flat illustration palette exactly as authored.
 */
import * as THREE from 'three';

export const shared = {
  uTime: { value: 0 },
  uLightDir: { value: new THREE.Vector3(0.55, 0.8, 0.45).normalize() }, // view space, refreshed per frame
  uLightWorld: { value: new THREE.Vector3(0.55, 0.8, 0.45).normalize() },
  uFogColor: { value: new THREE.Color('#d8ebf7') },
  uFogNear: { value: 34 },
  uFogFar: { value: 150 },
  uRimColor: { value: new THREE.Color('#ffe2b4') },
  uRimStrength: { value: 0.45 },
  uOutlineThickness: { value: 0.0022 },
  uAspect: { value: 1 },
};

/* ------------------------------------------------------------------ palettes */
// [shadow, midtone, lit] per role.
export const PALETTES = {
  day: {
    grass: ['#2b6350', '#4fa46c', '#a2e68c'],
    rockA: ['#544669', '#7d688b', '#ab9a9c'],
    rockB: ['#423760', '#61507a', '#8f7799'],
    rockC: ['#2f2847', '#483b62', '#6d5782'],
    dirt: ['#5c3d2b', '#8d5c39', '#c08a5c'],
    wood: ['#6b4133', '#98613f', '#cc8d56'],
    leaf: ['#22614a', '#3f9462', '#8cdc88'],
    leafB: ['#2a5f79', '#4692a9', '#8ed8dd'],
    vine: ['#1f4636', '#2f6b4d', '#4f9a63'],
    water: ['#2a7fb0', '#5ec2de', '#d8f6ff'],
    cloud: ['#ccdbf0', '#eef5ff', '#ffffff'],
    crystal: ['#c34f8c', '#ff87ba', '#ffd9ea'],
    roof: ['#7c3b39', '#b65a4b', '#e79367'],
    wall: ['#9c6743', '#c68d61', '#f2caa0'],
    stone: ['#5a5568', '#8d879b', '#c6bfcd'],
    glow: ['#ffb347', '#ffd479', '#fff3d0'],
    haze: ['#a9c8de', '#c9e0f0', '#eaf5fc'],
  },
  dusk: {
    grass: ['#26474f', '#4a7f63', '#a9c77c'],
    rockA: ['#47335a', '#6d4a68', '#b58080'],
    rockB: ['#37284f', '#503a63', '#82597a'],
    rockC: ['#251c3c', '#392a52', '#5c4472'],
    dirt: ['#4d3227', '#79492f', '#a97048'],
    wood: ['#57332a', '#7c4835', '#b06f48'],
    leaf: ['#1d4038', '#356a4e', '#7ba86a'],
    leafB: ['#1f4453', '#376c7a', '#79b0b4'],
    vine: ['#18352c', '#275542', '#437c55'],
    water: ['#2a3f7a', '#4a7fb0', '#bcd9ff'],
    cloud: ['#b993a8', '#efc7b9', '#fff0dc'],
    crystal: ['#a13b74', '#f06ea0', '#ffc2da'],
    roof: ['#5f2c31', '#8f413c', '#c06a4d'],
    wall: ['#7a4d38', '#a26b47', '#d29a6d'],
    stone: ['#463c52', '#6e6172', '#a2929c'],
    glow: ['#ff8f3c', '#ffc06a', '#ffe9bd'],
    haze: ['#8f7a9b', '#ac93ab', '#d3bb96'],
  },
};

export const MOODS = {
  day: {
    lightDir: [0.7, 0.52, 0.42],
    skyTop: '#4c92d4',
    skyHigh: '#6fb3e4',
    skyMid: '#a8d0ef',
    skyLow: '#e6f1fb',
    warm: '#ffd9a0',
    fog: '#dbeaf6',
    fogNear: 34,
    fogFar: 150,
    rim: '#ffe2b4',
    rimStrength: 0.42,
    outline: '#241d38',
    sun: '#fff8e6',
    sunSize: 900,
    sunGlow: 0.55,
    exposure: 1.0,
    stars: 0.0,
  },
  dusk: {
    lightDir: [0.88, 0.34, 0.38],
    skyTop: '#26265c',
    skyHigh: '#5b4a86',
    skyMid: '#a98fb4',
    skyLow: '#ecc4ae',
    warm: '#ff9e6b',
    fog: '#8e6d8f',
    fogNear: 26,
    fogFar: 130,
    rim: '#ffb27a',
    rimStrength: 0.82,
    outline: '#171024',
    sun: '#ffd9a0',
    sunSize: 260,
    sunGlow: 1.0,
    exposure: 0.98,
    stars: 1.0,
  },
};

/* ------------------------------------------------------------------ shaders */
const VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  varying float vDepth;
  varying vec2 vUvOut;
  #ifdef VCOL
    varying vec3 vC;
    attribute vec3 color;
  #endif
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = -mv.xyz;
    vDepth = -mv.z;
    vUvOut = uv;
    #ifdef VCOL
      vC = color;
    #endif
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uShadow;
  uniform vec3 uMid;
  uniform vec3 uLit;
  uniform vec3 uRimColor;
  uniform vec3 uFogColor;
  uniform vec3 uLightDir;
  uniform vec3 uEmissive;
  uniform float uRimStrength;
  uniform float uRimPower;
  uniform float uSpecStrength;
  uniform float uSpecSharp;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uSkyBounce;
  uniform float uEmissiveStrength;
  uniform float uShadeLow;
  uniform float uShadeHigh;
  uniform float uOpacity;

  varying vec3 vN;
  varying vec3 vV;
  varying float vDepth;
  #ifdef VCOL
    varying vec3 vC;
  #endif

  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(vV);

    float ndl = dot(N, uLightDir);
    float b1 = smoothstep(uShadeLow - 0.015, uShadeLow + 0.015, ndl);
    float b2 = smoothstep(uShadeHigh - 0.03, uShadeHigh + 0.03, ndl);

    vec3 col = mix(uShadow, uMid, b1);
    col = mix(col, uLit, b2);

    // hemispheric sky bounce keeps upward faces cool and readable
    col += uSkyBounce * pow(clamp(N.y * 0.5 + 0.5, 0.0, 1.0), 3.0) * vec3(0.16, 0.2, 0.26);

    // fresnel rim
    float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), uRimPower);
    col = mix(col, uRimColor, clamp(fres * uRimStrength, 0.0, 1.0));

    // hard cel specular
    vec3 H = normalize(uLightDir + V);
    float sp = pow(max(dot(N, H), 0.0), uSpecSharp);
    col += smoothstep(0.72, 0.78, sp) * uSpecStrength;

    #ifdef VCOL
      col *= vC;
    #endif

    col += uEmissive * uEmissiveStrength;

    float fog = smoothstep(uFogNear, uFogFar, vDepth);
    col = mix(col, uFogColor, fog);

    gl_FragColor = vec4(col, uOpacity);
  }
`;

const OUTLINE_VERT = /* glsl */ `
  uniform float uThickness;
  uniform float uAspect;
  varying float vDepth;
  void main() {
    vec3 n = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec4 clip = projectionMatrix * mv;
    // constant thickness in pixels, independent of depth
    clip.xy += vec2(n.x / uAspect, n.y) * uThickness * clip.w;
    vDepth = -mv.z;
    gl_Position = clip;
  }
`;

const OUTLINE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying float vDepth;
  void main() {
    float fog = smoothstep(uFogNear, uFogFar, vDepth);
    gl_FragColor = vec4(mix(uColor, uFogColor, fog * 0.85), 1.0);
  }
`;

/* ------------------------------------------------------------------ registry */
const toonMaterials = [];
const outlineMaterials = [];
export let currentMood = 'day';

const baseOpts = {
  shadeLow: 0.08,
  shadeHigh: 0.58,
  rimPower: 3.2,
  rimStrength: 0.45,
  specStrength: 0.0,
  specSharp: 120.0,
  skyBounce: 0.35,
  emissive: '#000000',
  emissiveStrength: 0.0,
  opacity: 1.0,
  vertexColors: false,
  side: THREE.FrontSide,
  transparent: false,
  depthWrite: true,
};

/** Build a cel-shaded material for a palette role. */
export function toon(role, opts = {}) {
  const o = { ...baseOpts, ...opts };
  const p = (PALETTES[currentMood][role] || PALETTES[currentMood].stone);
  const defines = o.vertexColors ? { VCOL: 1 } : {};

  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines,
    side: o.side,
    transparent: o.transparent || o.opacity < 1,
    depthWrite: o.depthWrite,
    uniforms: {
      uShadow: { value: new THREE.Color(p[0]) },
      uMid: { value: new THREE.Color(p[1]) },
      uLit: { value: new THREE.Color(p[2]) },
      uRimColor: shared.uRimColor,
      uFogColor: shared.uFogColor,
      uLightDir: shared.uLightDir,
      uFogNear: shared.uFogNear,
      uFogFar: shared.uFogFar,
      uEmissive: { value: new THREE.Color(o.emissive) },
      uRimPower: { value: o.rimPower },
      uRimStrength: { value: o.rimStrength },
      uSpecStrength: { value: o.specStrength },
      uSpecSharp: { value: o.specSharp },
      uSkyBounce: { value: o.skyBounce },
      uEmissiveStrength: { value: o.emissiveStrength },
      uShadeLow: { value: o.shadeLow },
      uShadeHigh: { value: o.shadeHigh },
      uOpacity: { value: o.opacity },
    },
  });
  mat.userData.role = role;
  mat.userData.animated = false;
  toonMaterials.push(mat);
  return mat;
}

/** Weld-friendly smooth normals so inverted-hull outlines stay continuous. */
export function smoothNormalGeometry(geo, tol = 0.0015) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const pos = g.attributes.position;
  const acc = new Map();
  const key = (i) =>
    `${Math.round(pos.getX(i) / tol)}|${Math.round(pos.getY(i) / tol)}|${Math.round(pos.getZ(i) / tol)}`;

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const fn = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    fn.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
    for (let j = 0; j < 3; j++) {
      const k = key(i + j);
      const v = acc.get(k);
      if (v) v.add(fn);
      else acc.set(k, fn.clone());
    }
  }

  const normals = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const n = acc.get(key(i));
    if (n) {
      n.normalize();
      normals[i * 3] = n.x;
      normals[i * 3 + 1] = n.y;
      normals[i * 3 + 2] = n.z;
    }
  }
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return g;
}

/** Attach an inverted-hull outline as a child mesh. */
export function addOutline(mesh, { width = 1.0, color = null } = {}) {
  const geo = smoothNormalGeometry(mesh.geometry);
  const mat = new THREE.ShaderMaterial({
    vertexShader: OUTLINE_VERT,
    fragmentShader: OUTLINE_FRAG,
    side: THREE.BackSide,
    uniforms: {
      uThickness: { value: 0.0022 * width },
      uAspect: shared.uAspect,
      uColor: { value: new THREE.Color(color || MOODS[currentMood].outline) },
      uFogColor: shared.uFogColor,
      uFogNear: shared.uFogNear,
      uFogFar: shared.uFogFar,
    },
  });
  mat.userData.width = width;
  outlineMaterials.push(mat);
  const outline = new THREE.Mesh(geo, mat);
  outline.name = 'outline';
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.matrixAutoUpdate = false; // sits exactly on the host mesh
  mesh.add(outline);
  return outline;
}

/** Convenience: cel-shaded mesh with outline. */
export function toonMesh(geometry, role, opts = {}) {
  const { outline = true, outlineWidth = 1.0, ...rest } = opts;
  const mesh = new THREE.Mesh(geometry, toon(role, rest));
  if (outline) addOutline(mesh, { width: outlineWidth });
  return mesh;
}

/* ------------------------------------------------------------------ outline control */
/** Keep outline width constant in *pixels* across resolutions. */
export function setOutlinePixelWidth(px, viewportHeight) {
  shared.uOutlineThickness.value = (px * 2) / viewportHeight;
  for (const mat of outlineMaterials) {
    mat.uniforms.uThickness.value = shared.uOutlineThickness.value * mat.userData.width;
  }
}

export function setOutlineVisible(visible) {
  for (const mat of outlineMaterials) mat.visible = visible;
}

/* ------------------------------------------------------------------ mood lerp */
let moodT = 1;
let moodFrom = 'day';
let moodTo = 'day';

export function setMood(name, instant = false) {
  if (name === moodTo && !instant) return;
  moodFrom = currentMood;
  moodTo = name;
  currentMood = name;
  moodT = instant ? 1 : 0;
  if (instant) applyMood(1);
}

function applyMood(k) {
  const A = MOODS[moodFrom];
  const B = MOODS[moodTo];

  // shared uniforms
  const dir = new THREE.Vector3(...A.lightDir).lerp(new THREE.Vector3(...B.lightDir), k).normalize();
  shared.uLightWorld.value.copy(dir);
  shared.uLightDir.value.copy(dir);
  shared.uFogColor.value.set(A.fog).lerp(new THREE.Color(B.fog), k);
  shared.uFogNear.value = A.fogNear + (B.fogNear - A.fogNear) * k;
  shared.uFogFar.value = A.fogFar + (B.fogFar - A.fogFar) * k;
  shared.uRimColor.value.set(A.rim).lerp(new THREE.Color(B.rim), k);
  shared.uRimStrength.value = A.rimStrength + (B.rimStrength - A.rimStrength) * k;

  // per-role palette
  const pa = PALETTES[moodFrom];
  const pb = PALETTES[moodTo];
  for (const mat of toonMaterials) {
    const role = mat.userData.role;
    const ca = pa[role] || pa.stone;
    const cb = pb[role] || pb.stone;
    mat.uniforms.uShadow.value.set(ca[0]).lerp(new THREE.Color(cb[0]), k);
    mat.uniforms.uMid.value.set(ca[1]).lerp(new THREE.Color(cb[1]), k);
    mat.uniforms.uLit.value.set(ca[2]).lerp(new THREE.Color(cb[2]), k);
  }

  // outlines
  const oA = new THREE.Color(A.outline);
  const oB = new THREE.Color(B.outline);
  for (const mat of outlineMaterials) {
    mat.uniforms.uColor.value.copy(oA).lerp(oB, k);
  }

  for (const fn of moodListeners) fn(k, A, B);
}

const moodListeners = [];
export function onMoodLerp(fn) {
  moodListeners.push(fn);
}

export function updateMood(dt) {
  if (moodT >= 1) return;
  moodT = Math.min(1, moodT + dt * 1.6);
  applyMood(moodT * moodT * (3 - 2 * moodT)); // smoothstep
}

export function lerpMoodColor(a, b, k) {
  return new THREE.Color(a).lerp(new THREE.Color(b), k);
}

applyMood(1);