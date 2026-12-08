/**
 * world.js — everything you can see: sky, the floating island, its props, and their motion.
 *
 * Geometry is built by hand (no external loaders) so the whole scene stays a few thousand
 * triangles and every silhouette stays under our control — which is exactly what a
 * cel-shaded look needs.
 */
import * as THREE from 'three';
import { shared, toon, toonMesh, addOutline, PALETTES, MOODS, onMoodLerp } from './toon.js';

/* ------------------------------------------------------------------ helpers */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20240517);

function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

const ISLAND_R = 2.98;

function baseTopY(r) {
  const t = Math.min(r / ISLAND_R, 1);
  return 1.1 - 0.66 * Math.pow(t, 1.9);
}

/** Deterministic grass surface height, shared by the mesh and every prop placement. */
function surfaceY(x, z) {
  const r = Math.hypot(x, z);
  if (r > ISLAND_R) return baseTopY(ISLAND_R);
  const fall = Math.max(0, 1 - r / ISLAND_R);
  const n = vnoise(x * 1.7 + 3.1, z * 1.7 - 1.7) * 0.14 + vnoise(x * 4.3 - 2.2, z * 4.3 + 5.5) * 0.05;
  return baseTopY(r) + n * (0.35 + fall);
}

/** Flat-shade a geometry built from raw position arrays; optional per-triangle tint. */
function flatGeometry(positions, colors, tintFn) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (colors && colors.length) {
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  geo.computeVertexNormals();
  if (tintFn) {
    const col = new Float32Array((positions.length / 3) * 3);
    for (let i = 0; i < positions.length; i += 9) {
      const cx = (positions[i] + positions[i + 3] + positions[i + 6]) / 3;
      const cy = (positions[i + 1] + positions[i + 4] + positions[i + 7]) / 3;
      const cz = (positions[i + 2] + positions[i + 5] + positions[i + 8]) / 3;
      const t = tintFn(cx, cy, cz);
      for (let k = 0; k < 3; k++) {
        col[(i / 3 + k) * 3] = t;
        col[(i / 3 + k) * 3 + 1] = t;
        col[(i / 3 + k) * 3 + 2] = t;
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  return geo;
}

/* ------------------------------------------------------------------ island: grass plate */
function buildGrassPlate() {
  const segs = 84;
  const rows = 20;
  const ringR = [];
  for (let i = 1; i <= rows; i++) ringR.push(ISLAND_R * Math.pow(i / rows, 0.78));
  ringR.push(ISLAND_R * 1.02, ISLAND_R * 0.99); // overhanging lip, then skirt

  const verts = [];
  const idx = [];
  const push = (x, y, z) => {
    verts.push(x, y, z);
    return verts.length / 3 - 1;
  };

  const center = push(0, surfaceY(0, 0) + 0.02, 0);
  const rings = [];
  ringR.forEach((r, ri) => {
    const ring = [];
    for (let s = 0; s < segs; s++) {
      const th = (s / segs) * Math.PI * 2;
      const x = Math.cos(th) * r;
      const z = Math.sin(th) * r;
      let y = surfaceY(x, z);
      if (ri === rows) y -= 0.12;
      if (ri === rows + 1) y -= 0.75;
      ring.push(push(x, y, z));
    }
    rings.push(ring);
  });

  for (let s = 0; s < segs; s++) {
    idx.push(center, rings[0][(s + 1) % segs], rings[0][s]);
  }
  for (let ri = 0; ri < rings.length - 1; ri++) {
    for (let s = 0; s < segs; s++) {
      const s2 = (s + 1) % segs;
      const a = rings[ri][s];
      const b = rings[ri][s2];
      const c = rings[ri + 1][s];
      const d = rings[ri + 1][s2];
      idx.push(a, b, c, b, d, c);
    }
  }

  const pos = [];
  for (const i of idx) pos.push(verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2]);

  return flatGeometry(pos, null, (x, y, z) => {
    const n = vnoise(x * 3.1 + 11, z * 3.1 + 3);
    const edge = Math.min(1, Math.hypot(x, z) / ISLAND_R);
    return 0.95 + n * 0.15 - edge * 0.1;
  });
}

/* ------------------------------------------------------------------ island: rock body */
const ROCK_PROFILE = [
  { t: 0.0, y: 0.3, r: 2.86 },
  { t: 0.1, y: -0.12, r: 2.95 },
  { t: 0.22, y: -0.68, r: 2.72 },
  { t: 0.36, y: -1.32, r: 2.24 },
  { t: 0.5, y: -1.95, r: 1.78 },
  { t: 0.64, y: -2.52, r: 1.34 },
  { t: 0.78, y: -3.05, r: 0.92 },
  { t: 0.9, y: -3.5, r: 0.54 },
  { t: 1.0, y: -3.95, r: 0.0 },
];

function rockProfileAt(t) {
  for (let i = 0; i < ROCK_PROFILE.length - 1; i++) {
    const a = ROCK_PROFILE[i];
    const b = ROCK_PROFILE[i + 1];
    if (t >= a.t && t <= b.t) {
      const k = (t - a.t) / (b.t - a.t);
      return { y: a.y + (b.y - a.y) * k, r: a.r + (b.r - a.r) * k };
    }
  }
  const last = ROCK_PROFILE[ROCK_PROFILE.length - 1];
  return { y: last.y, r: last.r };
}

function buildRockBody() {
  const segs = 34; // deliberately low → faceted, hand-carved look
  const rows = 30;
  const pos = [];
  const grid = [];

  for (let ri = 0; ri <= rows; ri++) {
    const t = ri / rows;
    const p = rockProfileAt(t);
    const ring = [];
    for (let s = 0; s < segs; s++) {
      const th = (s / segs) * Math.PI * 2;
      const lobe = 1 + 0.08 * Math.sin(th * 3 + t * 5.6) + 0.055 * Math.sin(th * 5 - t * 3.1);
      const ridge = 1 + 0.035 * Math.sin(th * 7 + t * 9);
      const jitter = 1 + (vnoise(Math.cos(th) * 3 + t * 6, Math.sin(th) * 3 - t * 4) - 0.5) * (0.1 + t * 0.14);
      const r = p.r * lobe * ridge * jitter;
      const y = p.y + (vnoise(th * 2.4 + t * 5, t * 8) - 0.5) * (0.2 + t * 0.35);
      ring.push({ x: Math.cos(th) * r, y, z: Math.sin(th) * r });
    }
    grid.push(ring);
  }

  for (let ri = 0; ri < rows; ri++) {
    for (let s = 0; s < segs; s++) {
      const s2 = (s + 1) % segs;
      const a = grid[ri][s];
      const b = grid[ri][s2];
      const c = grid[ri + 1][s];
      const d = grid[ri + 1][s2];
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      pos.push(b.x, b.y, b.z, d.x, d.y, d.z, c.x, c.y, c.z);
    }
  }
  // cap the top so the shell never opens up under the grass plate
  for (let s = 0; s < segs; s++) {
    const a = grid[0][s];
    const b = grid[0][(s + 1) % segs];
    pos.push(0, 0.34, 0, b.x, b.y, b.z, a.x, a.y, a.z);
  }

  return flatGeometry(pos, null, (x, y, z) => {
    const n = vnoise(x * 2.3 + 7, z * 2.3 - 4);
    let tint = 1.0;
    if (y > -0.35) tint = 1.05;
    else if (y > -1.35) tint = 1.0;
    else if (y > -2.45) tint = 0.9;
    else tint = 0.8;
    return tint * (0.93 + n * 0.14);
  });
}

/** Thin rock shelves that read as strata lines on the silhouette. */
function buildStrata(radius, y, scale = 1) {
  const segs = 26;
  const pos = [];
  const top = [];
  const bottom = [];
  for (let s = 0; s < segs; s++) {
    const th = (s / segs) * Math.PI * 2;
    const rr = radius * (1 + 0.1 * Math.sin(th * 3 + y));
    top.push([Math.cos(th) * rr, y, Math.sin(th) * rr]);
    bottom.push([Math.cos(th) * rr * 0.93, y - 0.24 * scale, Math.sin(th) * rr * 0.93]);
  }
  for (let s = 0; s < segs; s++) {
    const s2 = (s + 1) % segs;
    pos.push(...top[s], ...top[s2], ...bottom[s]);
    pos.push(...top[s2], ...bottom[s2], ...bottom[s]);
    pos.push(0, y, 0, ...top[s2], ...top[s]);
  }
  return flatGeometry(pos, null, (x, yy) => (yy > y - 0.12 ? 1.05 : 0.9));
}

/* ------------------------------------------------------------------ props */
function makeTree(kind, scale = 1) {
  const g = new THREE.Group();

  if (kind === 'pine') {
    const trunk = toonMesh(new THREE.CylinderGeometry(0.055, 0.085, 0.42, 5), 'wood', {
      outlineWidth: 0.9,
    });
    trunk.position.y = 0.21;
    g.add(trunk);
    for (let i = 0; i < 3; i++) {
      const cone = toonMesh(new THREE.ConeGeometry(0.34 - i * 0.075, 0.42 - i * 0.05, 7), i === 2 ? 'leafB' : 'leaf', {
        outlineWidth: 1.1,
        shadeHigh: 0.5,
      });
      cone.position.y = 0.5 + i * 0.24;
      cone.rotation.y = i * 0.4;
      g.add(cone);
    }
  } else {
    const trunk = toonMesh(new THREE.CylinderGeometry(0.06, 0.1, 0.52, 5), 'wood', { outlineWidth: 0.9 });
    trunk.position.y = 0.26;
    trunk.rotation.z = 0.06;
    g.add(trunk);
    const blobs = [
      [0, 0.72, 0, 0.3, 'leaf'],
      [0.19, 0.62, 0.1, 0.23, 'leaf'],
      [-0.16, 0.6, -0.08, 0.2, 'leafB'],
      [0.02, 0.9, -0.05, 0.19, 'leaf'],
    ];
    for (const [bx, by, bz, br, role] of blobs) {
      const blob = toonMesh(new THREE.IcosahedronGeometry(br, 0), role, {
        outlineWidth: 1.2,
        shadeHigh: 0.45,
      });
      blob.position.set(bx, by, bz);
      blob.scale.set(1, 0.95, 1);
      g.add(blob);
    }
  }

  g.scale.setScalar(scale);
  return g;
}

function makeHouse() {
  const g = new THREE.Group();

  const base = toonMesh(new THREE.BoxGeometry(1.05, 0.62, 0.86), 'wall', { outlineWidth: 1.3 });
  base.position.y = 0.31;
  g.add(base);

  const roof = toonMesh(new THREE.ConeGeometry(0.86, 0.56, 4), 'roof', {
    outlineWidth: 1.5,
    shadeHigh: 0.45,
  });
  roof.position.y = 0.87;
  roof.rotation.y = Math.PI * 0.25;
  g.add(roof);

  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.38), toon('wood', { shadeHigh: 0.3 }));
  door.position.set(0, 0.19, 0.434);
  g.add(door);

  const win = new THREE.Mesh(
    new THREE.PlaneGeometry(0.26, 0.2),
    toon('glow', { emissive: '#ffbf5e', emissiveStrength: 1.0 }),
  );
  win.position.set(0.34, 0.34, 0.432);
  g.add(win);

  const chimney = toonMesh(new THREE.BoxGeometry(0.16, 0.34, 0.16), 'stone', { outlineWidth: 1.0 });
  chimney.position.set(-0.28, 0.86, -0.1);
  g.add(chimney);

  return g;
}

function makeCrystal(scale = 1) {
  const g = new THREE.Group();
  const specs = [
    [0, 0.3, 0, 0.16, 0.62, 0],
    [0.2, 0.16, 0.06, 0.1, 0.4, 0.35],
    [-0.16, 0.12, -0.08, 0.08, 0.34, -0.4],
  ];
  for (const [x, y, z, w, h, tilt] of specs) {
    const geo = new THREE.OctahedronGeometry(1, 0);
    geo.scale(w, h, w);
    const m = toonMesh(geo, 'crystal', {
      emissive: '#ff9ec8',
      emissiveStrength: 0.4,
      specStrength: 0.35,
      shadeHigh: 0.35,
      outlineWidth: 1.2,
    });
    m.position.set(x, y, z);
    m.rotation.z = tilt;
    g.add(m);
  }
  const glow = makeGlowSprite('#ffb4d6', 1.1);
  glow.position.y = 0.3;
  g.add(glow);
  g.scale.setScalar(scale);
  return g;
}

function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const grd = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.3, inner);
  grd.addColorStop(1, outer);
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeGlowSprite(color, size = 1) {
  const mat = new THREE.SpriteMaterial({
    map: radialTexture(color, 'rgba(0,0,0,0)'),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.55,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.setScalar(size);
  return sprite;
}

/** Flat dark disc that grounds a prop — a cheap stand-in for a real shadow pass. */
function shadowBlob(radius, opacity = 0.2) {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 22),
    new THREE.MeshBasicMaterial({
      color: '#1d3f3a',
      transparent: true,
      opacity,
      depthWrite: false,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

/* ------------------------------------------------------------------ water */
function waterMaterial(role = 'water') {
  const p = PALETTES.day[role];
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: shared.uTime,
      uShadow: { value: new THREE.Color(p[0]) },
      uMid: { value: new THREE.Color(p[1]) },
      uLit: { value: new THREE.Color(p[2]) },
      uFogColor: shared.uFogColor,
      uFogNear: shared.uFogNear,
      uFogFar: shared.uFogFar,
    },
    vertexShader: /* glsl */ `
      varying vec3 vP;
      varying vec3 vN;
      varying float vDepth;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vP = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 mv = viewMatrix * wp;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uShadow, uMid, uLit, uFogColor;
      uniform float uFogNear, uFogFar;
      varying vec3 vP;
      varying vec3 vN;
      varying float vDepth;
      void main() {
        vec3 V = normalize(cameraPosition - vP);
        float fres = pow(1.0 - clamp(dot(normalize(vN), V), 0.0, 1.0), 2.5);
        float ripple = sin(vP.x * 4.2 + uTime * 1.1) * 0.5
                     + sin(vP.z * 5.1 - uTime * 0.9) * 0.5
                     + sin((vP.x + vP.z) * 2.2 + uTime * 1.7) * 0.35;
        float band = smoothstep(-0.2, 0.15, ripple);
        vec3 col = mix(uShadow, uMid, band);
        col = mix(col, uLit, smoothstep(0.25, 0.55, ripple + fres * 0.5) * 0.8);
        col = mix(col, uLit, fres * 0.5);
        float foam = smoothstep(0.87, 0.95, sin(vP.x * 9.0 + vP.z * 7.0 - uTime * 2.2));
        col += foam * 0.15;
        float fog = smoothstep(uFogNear, uFogFar, vDepth);
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, 0.92);
      }
    `,
  });
  onMoodLerp((k) => {
    const a = PALETTES.day[role];
    const b = PALETTES.dusk[role];
    mat.uniforms.uShadow.value.set(a[0]).lerp(new THREE.Color(b[0]), k);
    mat.uniforms.uMid.value.set(a[1]).lerp(new THREE.Color(b[1]), k);
    mat.uniforms.uLit.value.set(a[2]).lerp(new THREE.Color(b[2]), k);
  });
  return mat;
}

function waterfallMaterial() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: shared.uTime,
      uShadow: { value: new THREE.Color('#4aa9cf') },
      uMid: { value: new THREE.Color('#a7dced') },
      uLit: { value: new THREE.Color('#ffffff') },
      uFogColor: shared.uFogColor,
      uFogNear: shared.uFogNear,
      uFogFar: shared.uFogFar,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uShadow, uMid, uLit, uFogColor;
      uniform float uFogNear, uFogFar;
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        // downward flow with a little sideways wobble so the ribbon never looks like a slab
        float wob = sin(vUv.y * 13.0 + uTime * 1.3) * 0.05 + sin(vUv.y * 27.0 - uTime * 0.7) * 0.03;
        float flow = fract(vUv.y * 1.6 + uTime * 0.85 + sin(vUv.x * 9.0) * 0.05);
        float stripe = smoothstep(0.0, 0.4, flow) * (1.0 - smoothstep(0.5, 1.0, flow));
        vec3 col = mix(uMid, uLit, 0.3 + stripe * 0.7);
        col = mix(uShadow, col, 0.4 + 0.6 * smoothstep(0.0, 0.24, vUv.x));
        float edge = smoothstep(0.0, 0.2, vUv.x + wob) * smoothstep(0.0, 0.2, 1.0 - vUv.x + wob);
        float fade = smoothstep(0.02, 0.32, vUv.y);
        float alpha = edge * fade * (0.42 + 0.34 * stripe);
        float fog = smoothstep(uFogNear, uFogFar, vDepth);
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  return mat;
}

/* ------------------------------------------------------------------ sky */
function buildSky() {
  const geo = new THREE.SphereGeometry(320, 40, 24);
  const uniforms = {
    uTop: { value: new THREE.Color(MOODS.day.skyTop) },
    uHigh: { value: new THREE.Color(MOODS.day.skyHigh) },
    uMid: { value: new THREE.Color(MOODS.day.skyMid) },
    uLow: { value: new THREE.Color(MOODS.day.skyLow) },
    uWarm: { value: new THREE.Color(MOODS.day.warm) },
    uSunColor: { value: new THREE.Color(MOODS.day.sun) },
    uSunDir: { value: new THREE.Vector3(...MOODS.day.lightDir).normalize() },
    uSunSize: { value: MOODS.day.sunSize },
    uSunGlow: { value: MOODS.day.sunGlow },
    uStars: { value: MOODS.day.stars },
    uTime: shared.uTime,
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uHigh, uMid, uLow, uSunColor, uSunDir, uWarm;
      uniform float uSunSize, uSunGlow, uStars, uTime;
      varying vec3 vDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -1.0, 1.0);

        // aerial gradient: bright haze below, cool blue above
        vec3 col = mix(uLow, uMid, smoothstep(-0.85, 0.12, h));
        col = mix(col, uHigh, smoothstep(0.0, 0.5, h));
        col = mix(col, uTop, smoothstep(0.35, 0.95, h));

        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uWarm * pow(sd, 6.0) * 0.16 * uSunGlow;
        col += uSunColor * pow(sd, uSunSize) * 1.1;
        col += uSunColor * pow(sd, 12.0) * 0.2 * uSunGlow;

        vec3 cell = floor(d * 260.0);
        float n = hash(cell);
        float twinkle = 0.6 + 0.4 * sin(uTime * 1.5 + n * 30.0);
        float star = smoothstep(0.9975, 1.0, n) * uStars * smoothstep(0.02, 0.25, h);
        col += vec3(1.0, 0.96, 0.9) * star * twinkle * 1.2;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  onMoodLerp((k, A, B) => {
    uniforms.uTop.value.set(A.skyTop).lerp(new THREE.Color(B.skyTop), k);
    uniforms.uHigh.value.set(A.skyHigh).lerp(new THREE.Color(B.skyHigh), k);
    uniforms.uMid.value.set(A.skyMid).lerp(new THREE.Color(B.skyMid), k);
    uniforms.uLow.value.set(A.skyLow).lerp(new THREE.Color(B.skyLow), k);
    uniforms.uWarm.value.set(A.warm).lerp(new THREE.Color(B.warm), k);
    uniforms.uSunColor.value.set(A.sun).lerp(new THREE.Color(B.sun), k);
    uniforms.uSunSize.value = A.sunSize + (B.sunSize - A.sunSize) * k;
    uniforms.uSunGlow.value = A.sunGlow + (B.sunGlow - A.sunGlow) * k;
    uniforms.uStars.value = A.stars + (B.stars - A.stars) * k;
    const dirA = new THREE.Vector3(...A.lightDir).normalize();
    const dirB = new THREE.Vector3(...B.lightDir).normalize();
    uniforms.uSunDir.value.copy(dirA).lerp(dirB, k).normalize();
  });
  return { mesh, uniforms };
}

/* ------------------------------------------------------------------ grass tufts */
function buildTufts() {
  const positions = [];
  const colors = [];
  const count = 430;

  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.pow(rand(), 0.62) * (ISLAND_R - 0.14);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = surfaceY(x, z);
    const scale = 0.5 + rand() * 0.75;
    const rot = rand() * Math.PI;
    const lean = rand() * 0.5;

    for (let k = 0; k < 3; k++) {
      const th = rot + (k / 3) * Math.PI * 2 + rand() * 0.4;
      const w = 0.04 * scale;
      const h = (0.1 + rand() * 0.1) * scale;
      const leanX = Math.cos(th) * lean * 0.09;
      const leanZ = Math.sin(th) * lean * 0.09;
      const bx = x + Math.cos(th) * 0.02;
      const bz = z + Math.sin(th) * 0.02;
      positions.push(
        bx - Math.sin(th) * w, y, bz + Math.cos(th) * w,
        bx + Math.sin(th) * w, y, bz - Math.cos(th) * w,
        bx + leanX, y + h, bz + leanZ,
      );
      const tint = 0.82 + rand() * 0.22;
      for (let v = 0; v < 3; v++) colors.push(tint, tint, tint);
    }
  }

  return new THREE.Mesh(
    flatGeometry(positions, colors),
    toon('grass', { vertexColors: true, shadeHigh: 0.2, rimStrength: 0.5 }),
  );
}

/* ------------------------------------------------------------------ assembly */
export function createWorld(scene, camera) {
  const root = new THREE.Group();
  scene.add(root);

  const sky = buildSky();
  scene.add(sky.mesh);

  /* ---------- island group (bobs as one body) ---------- */
  const island = new THREE.Group();
  root.add(island);

  const rock = toonMesh(buildRockBody(), 'rockA', {
    vertexColors: true,
    outlineWidth: 1.7,
    shadeLow: 0.0,
    shadeHigh: 0.52,
    rimStrength: 0.5,
  });
  rock.name = 'rockBody';
  island.add(rock);

  for (const [r, y, role, s] of [
    [2.63, -0.78, 'rockB', 1.2],
    [2.05, -1.78, 'rockC', 1.1],
    [1.38, -2.66, 'rockB', 0.85],
  ]) {
    island.add(toonMesh(buildStrata(r, y, s), role, { vertexColors: true, outlineWidth: 1.5 }));
  }

  const grass = toonMesh(buildGrassPlate(), 'grass', {
    vertexColors: true,
    outlineWidth: 1.6,
    shadeLow: -0.05,
    shadeLow: 0.1,
    shadeHigh: 0.62,
    rimStrength: 0.45,
  });
  grass.name = 'grassPlate';
  island.add(grass);
  island.add(buildTufts());

  /* ---------- pond + waterfall ---------- */
  const pondAngle = 0.85;
  const pondR = 2.0;
  const pondX = Math.cos(pondAngle) * pondR;
  const pondZ = Math.sin(pondAngle) * pondR;
  const pondY = surfaceY(pondX, pondZ);

  const pond = new THREE.Mesh(new THREE.CircleGeometry(0.72, 40), waterMaterial());
  pond.rotation.x = -Math.PI / 2;
  pond.position.set(pondX, pondY + 0.06, pondZ);
  island.add(pond);

  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * Math.PI * 2;
    const stone = toonMesh(new THREE.DodecahedronGeometry(0.055 + rand() * 0.045, 0), 'stone', {
      outlineWidth: 0.9,
    });
    stone.position.set(pondX + Math.cos(a) * 0.8, pondY + 0.02, pondZ + Math.sin(a) * 0.8);
    stone.scale.y = 0.6;
    island.add(stone);
  }

  // waterfall: a bent strip that leaves the rim and dissolves into mist
  const wfW = 0.58;
  const wfH = 2.9;
  const wfGeo = new THREE.PlaneGeometry(wfW, wfH, 4, 26);
  {
    const p = wfGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const yy = p.getY(i);
      const t = (wfH / 2 - yy) / wfH; // 0 top → 1 bottom
      const bulge = Math.sin(t * Math.PI * 0.9) * 0.3 + t * 0.2;
      p.setX(i, p.getX(i) * (1 - t * 0.4));
      p.setZ(i, bulge);
    }
    wfGeo.computeVertexNormals();
  }
  const fallsY = 0.5;
  const falls = new THREE.Mesh(wfGeo, waterfallMaterial());
  falls.position.set(
    Math.cos(pondAngle) * (ISLAND_R + 0.04),
    fallsY - wfH / 2,
    Math.sin(pondAngle) * (ISLAND_R + 0.04),
  );
  falls.rotation.y = Math.PI / 2 - pondAngle;
  falls.renderOrder = 2;
  island.add(falls);

  const fallDir = new THREE.Vector3(Math.cos(pondAngle), 0, Math.sin(pondAngle));

  // a little stone lip framing the drop
  for (let i = 0; i < 4; i++) {
    const off = (i - 1.5) * 0.26;
    const lip = toonMesh(new THREE.DodecahedronGeometry(0.1 + rand() * 0.04, 0), 'stone', { outlineWidth: 1.0 });
    lip.position.set(
      Math.cos(pondAngle) * (ISLAND_R - 0.02) - Math.sin(pondAngle) * off,
      pondY - 0.06,
      Math.sin(pondAngle) * (ISLAND_R - 0.02) + Math.cos(pondAngle) * off,
    );
    lip.scale.set(1, 0.7, 1);
    island.add(lip);
  }

  // mist at the foot of the fall
  const mistCount = 80;
  const mistPos = new Float32Array(mistCount * 3);
  const mistSeed = [];
  for (let i = 0; i < mistCount; i++) {
    mistSeed.push({ t: rand(), a: rand() * Math.PI * 2, s: 0.6 + rand() });
  }
  const mistGeo = new THREE.BufferGeometry();
  mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
  const mist = new THREE.Points(
    mistGeo,
    new THREE.PointsMaterial({
      size: 0.13,
      map: radialTexture('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)'),
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  island.add(mist);

  /* ---------- vegetation ---------- */
  const treeSpecs = [
    [2.1, 1.2, 'blob', 1.0],
    [3.02, 2.3, 'pine', 0.9],
    [-0.3, 2.1, 'blob', 0.86],
    [-1.4, 2.3, 'pine', 1.05],
    [-2.55, 1.45, 'blob', 0.95],
    [-2.95, 0.55, 'pine', 0.75],
    [1.25, 2.6, 'pine', 0.7],
    [0.25, 0.6, 'blob', 0.7],
    [-1.75, 0.4, 'blob', 0.6],
  ];
  for (const [a, r, kind, s] of treeSpecs) {
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const sh = shadowBlob(0.34 * s + 0.16, 0.18);
    sh.position.set(x + 0.03, surfaceY(x, z) + 0.012, z + 0.02);
    island.add(sh);
    const t = makeTree(kind, s);
    t.position.set(x, surfaceY(x, z) - 0.03, z);
    t.rotation.y = rand() * Math.PI;
    island.add(t);
  }

  /* ---------- house ---------- */
  const houseAngle = 4.35;
  const houseR = 1.3;
  const hx = Math.cos(houseAngle) * houseR;
  const hz = Math.sin(houseAngle) * houseR;
  const hy = surfaceY(hx, hz);
  const houseShadow = shadowBlob(0.55, 0.2);
  houseShadow.position.set(hx + 0.05, hy + 0.012, hz);
  island.add(houseShadow);

  const house = makeHouse();
  house.position.set(hx, hy - 0.04, hz);
  house.rotation.y = -houseAngle + Math.PI * 0.5;
  island.add(house);

  const lamp = makeGlowSprite('#ffca7a', 0.9);
  lamp.position.set(hx + Math.cos(houseAngle) * 0.24, hy + 0.42, hz + Math.sin(houseAngle) * 0.24);
  island.add(lamp);

  /* ---------- crystals ---------- */
  const cAngle = 3.95;
  const cx = Math.cos(cAngle) * 2.05;
  const cz = Math.sin(cAngle) * 2.05;
  const crystal = makeCrystal(0.95);
  crystal.position.set(cx, surfaceY(cx, cz) - 0.02, cz);
  island.add(crystal);
  const cShadow = shadowBlob(0.3, 0.16);
  cShadow.position.set(cx, surfaceY(cx, cz) + 0.012, cz);
  island.add(cShadow);

  /* ---------- hanging vines + underside chunks ---------- */
  for (let i = 0; i < 8; i++) {
    const a = rand() * Math.PI * 2;
    const r = ISLAND_R * (0.8 + rand() * 0.18);
    const start = new THREE.Vector3(Math.cos(a) * r, -0.18 - rand() * 0.25, Math.sin(a) * r);
    const len = 0.9 + rand() * 1.6;
    const pts = [];
    for (let s = 0; s <= 4; s++) {
      const k = s / 4;
      pts.push(
        new THREE.Vector3(
          start.x * (0.92 + k * 0.1) + Math.sin(k * 3 + a) * 0.07,
          start.y - len * k,
          start.z * (0.92 + k * 0.1),
        ),
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const vine = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.022, 5, false), toon('vine', { shadeHigh: 0.3 }));
    island.add(vine);
    const leaf = toonMesh(new THREE.IcosahedronGeometry(0.045 + rand() * 0.025, 0), 'leafB', { outlineWidth: 0.6 });
    leaf.position.copy(pts[3]);
    island.add(leaf);
  }

  const chunks = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.7;
    const m = toonMesh(new THREE.DodecahedronGeometry(0.26 + rand() * 0.16, 0), i === 1 ? 'rockB' : 'rockC', {
      outlineWidth: 1.2,
    });
    m.position.set(Math.cos(a) * 0.72, -3.35 - rand() * 0.55, Math.sin(a) * 0.72);
    m.rotation.set(rand(), rand(), rand());
    chunks.add(m);
  }
  island.add(chunks);

  /* ---------- floating debris ---------- */
  const debris = new THREE.Group();
  root.add(debris);
  const debrisSpecs = [];
  for (let i = 0; i < 11; i++) {
    const a = rand() * Math.PI * 2;
    const r = 3.7 + rand() * 2.4;
    const m = toonMesh(new THREE.DodecahedronGeometry(0.1 + rand() * 0.2, 0), i % 3 === 0 ? 'rockB' : 'rockA', {
      outlineWidth: 1.1,
    });
    m.position.set(Math.cos(a) * r, -2.8 + rand() * 4.2, Math.sin(a) * r);
    m.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    m.userData = {
      base: m.position.clone(),
      phase: rand() * Math.PI * 2,
      speed: 0.3 + rand() * 0.5,
      spin: (rand() - 0.5) * 0.4,
    };
    debris.add(m);
    debrisSpecs.push(m);
  }

  /* ---------- clouds ---------- */
  const clouds = new THREE.Group();
  root.add(clouds);
  const cloudSpecs = [];
  for (let i = 0; i < 14; i++) {
    const far = i > 9;
    const a = rand() * Math.PI * 2;
    const r = far ? 26 + rand() * 14 : 10 + rand() * 10;
    const y = far ? -7 + rand() * 6 : -4.5 + rand() * 8;
    const g = new THREE.Group();
    const size = far ? 2.4 + rand() * 1.6 : 0.7 + rand() * 0.9;
    const puffs = 4 + Math.floor(rand() * 3);
    for (let p = 0; p < puffs; p++) {
      const s = new THREE.Mesh(
        new THREE.SphereGeometry(size * (0.5 + rand() * 0.5), 12, 8),
        toon('cloud', { shadeLow: -0.1, shadeHigh: 0.4, rimStrength: 0.7, skyBounce: 0.2 }),
      );
      s.position.set((p - puffs / 2) * size * 0.55, rand() * size * 0.2, (rand() - 0.5) * size * 0.45);
      s.scale.y = 0.66;
      g.add(s);
    }
    g.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    g.userData = { phase: rand() * Math.PI * 2, speed: far ? 0.004 : 0.012 + rand() * 0.03, baseAngle: a, radius: r };
    clouds.add(g);
    cloudSpecs.push(g);
  }

  /* ---------- distant haze ---------- */
  const farIsles = new THREE.Group();
  root.add(farIsles);
  const isleSpecs = [];

  /* ---------- birds ---------- */
  const birds = new THREE.Group();
  root.add(birds);
  const birdSpecs = [];
  const birdMat = new THREE.MeshBasicMaterial({ color: '#2b2540', side: THREE.DoubleSide });
  for (let i = 0; i < 5; i++) {
    const g = new THREE.Group();
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0, 0, 0.26, 0.03, -0.015, 0.04, 0, 0.1], 3),
    );
    const left = new THREE.Mesh(wingGeo, birdMat);
    const right = new THREE.Mesh(wingGeo, birdMat);
    right.scale.x = -1;
    g.add(left, right);
    g.scale.setScalar(0.42 + rand() * 0.18);
    g.userData = {
      phase: rand() * Math.PI * 2,
      radius: 6.2 + rand() * 2.6,
      height: 2.2 + rand() * 2.2,
      speed: 0.18 + rand() * 0.12,
      left,
      right,
      flap: 6 + rand() * 3,
    };
    birds.add(g);
    birdSpecs.push(g);
  }

  /* ---------- motes ---------- */
  const moteCount = 130;
  const motePos = new Float32Array(moteCount * 3);
  const moteSeed = [];
  for (let i = 0; i < moteCount; i++) {
    moteSeed.push({
      a: rand() * Math.PI * 2,
      r: 1.4 + rand() * 4.2,
      y: -2.4 + rand() * 4.6,
      s: 0.3 + rand() * 0.8,
      ph: rand() * 6.28,
    });
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(
    moteGeo,
    new THREE.PointsMaterial({
      size: 0.055,
      map: radialTexture('rgba(255,248,230,1)', 'rgba(255,248,230,0)'),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  root.add(motes);

  /* ---------- per-frame ---------- */
  function update(dt, t) {
    island.position.y = Math.sin(t * 0.55) * 0.14;
    island.rotation.y = Math.sin(t * 0.18) * 0.025;

    // waterfall mist
    const p = mistGeo.attributes.position;
    const footY = fallsY - wfH * 0.88;
    for (let i = 0; i < mistCount; i++) {
      const s = mistSeed[i];
      const life = (t * 0.5 * s.s + s.t) % 1;
      const rad = 0.1 + life * 0.7;
      const ang = s.a + life * 1.4;
      p.setXYZ(
        i,
        Math.cos(pondAngle) * (ISLAND_R - 0.1) + fallDir.x * life * 0.45 + Math.cos(ang) * rad * 0.7,
        footY + life * 0.8 + Math.sin(life * 3 + s.a) * 0.12,
        Math.sin(pondAngle) * (ISLAND_R - 0.1) + fallDir.z * life * 0.45 + Math.sin(ang) * rad * 0.7,
      );
    }
    p.needsUpdate = true;

    // debris bob
    for (const m of debrisSpecs) {
      const d = m.userData;
      m.position.y = d.base.y + Math.sin(t * d.speed + d.phase) * 0.24;
      m.rotation.x += dt * d.spin;
      m.rotation.y += dt * d.spin * 0.7;
    }

    // clouds drift
    for (const c of cloudSpecs) {
      const d = c.userData;
      const a = d.baseAngle + t * d.speed;
      c.position.x = Math.cos(a) * d.radius;
      c.position.z = Math.sin(a) * d.radius;
    }

    // distant islands breathe
    for (const s of isleSpecs) {
      s.g.position.y += Math.sin(t * 0.3 + s.phase) * 0.0018;
    }

    // birds
    for (const b of birdSpecs) {
      const d = b.userData;
      const a = d.phase + t * d.speed;
      b.position.set(Math.cos(a) * d.radius, d.height + Math.sin(t * 0.8 + d.phase) * 0.24, Math.sin(a) * d.radius);
      b.rotation.y = -a + Math.PI * 0.5;
      const flap = Math.sin(t * d.flap + d.phase) * 0.7;
      d.left.rotation.z = flap;
      d.right.rotation.z = -flap;
    }

    // motes
    const mp = moteGeo.attributes.position;
    for (let i = 0; i < moteCount; i++) {
      const s = moteSeed[i];
      const a = s.a + t * 0.08 * s.s;
      mp.setXYZ(i, Math.cos(a) * s.r, s.y + Math.sin(t * 0.5 * s.s + s.ph) * 0.35, Math.sin(a) * s.r);
    }
    mp.needsUpdate = true;

    // keep the sky centred on the camera so the gradient never slides
    sky.mesh.position.copy(camera.position);
  }

  return { root, island, sky, update, surf: { pond, falls, crystal, house, lamp } };
}