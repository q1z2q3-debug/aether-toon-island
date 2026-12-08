/**
 * main.js — renderer, orbit camera, HUD wiring, and the animation loop.
 */
import * as THREE from 'three';
import {
  shared,
  setMood,
  updateMood,
  setOutlinePixelWidth,
  setOutlineVisible,
  MOODS,
} from './toon.js';
import { createWorld } from './world.js';

/* Keep the palette literal: the cel look is authored in sRGB and we do not want
   the renderer re-encoding it. */
THREE.ColorManagement.enabled = false;

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  document.getElementById('fallback').classList.add('show');
  throw err;
}
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor('#9ed4f2', 1);
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.1, 900);

/* ------------------------------------------------------------------ orbit camera */
const orbit = {
  theta: 0.62,
  phi: 1.2,
  radius: 11.4,
  target: new THREE.Vector3(0, -0.38, 0),
  vTheta: 0,
  vPhi: 0,
  auto: params.get('auto') !== '0',
};

const AUTO_SPEED = 0.062;

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function applyCamera() {
  const sinPhi = Math.sin(orbit.phi);
  camera.position.set(
    orbit.target.x + orbit.radius * sinPhi * Math.sin(orbit.theta),
    orbit.target.y + orbit.radius * Math.cos(orbit.phi),
    orbit.target.z + orbit.radius * sinPhi * Math.cos(orbit.theta),
  );
  camera.lookAt(orbit.target);
  camera.updateMatrixWorld();
}

applyCamera();

const world = createWorld(scene, camera);

/* ------------------------------------------------------------------ interaction */
let dragging = false;
let lastX = 0;
let lastY = 0;
let moved = 0;

const canvas = renderer.domElement;
canvas.style.touchAction = 'none';

canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  moved = 0;
  lastX = e.clientX;
  lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add('grabbing');
});

canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  moved += Math.abs(dx) + Math.abs(dy);
  orbit.theta -= dx * 0.0055;
  orbit.phi = clamp(orbit.phi - dy * 0.0045, 0.42, 1.56);
  orbit.vTheta = -dx * 0.0055;
  orbit.vPhi = -dy * 0.0045;
});

function endDrag(e) {
  if (!dragging) return;
  dragging = false;
  canvas.classList.remove('grabbing');
  if (e && e.pointerId !== undefined && canvas.hasPointerCapture(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId);
  }
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    orbit.radius = clamp(orbit.radius * (1 + e.deltaY * 0.0011), 6.4, 20);
  },
  { passive: false },
);

/* ------------------------------------------------------------------ HUD */
const hud = {
  mood: document.querySelector('[data-act="mood"]'),
  outline: document.querySelector('[data-act="outline"]'),
  auto: document.querySelector('[data-act="auto"]'),
  reset: document.querySelector('[data-act="reset"]'),
  state: document.getElementById('state-line'),
};

let mood = params.get('mood') === 'dusk' ? 'dusk' : 'day';
let outlineOn = params.get('outline') !== '0';

function syncHud() {
  if (hud.mood) hud.mood.textContent = mood === 'day' ? '白昼 · DAY' : '黄昏 · DUSK';
  if (hud.outline) hud.outline.textContent = outlineOn ? '描边 · ON' : '描边 · OFF';
  if (hud.auto) hud.auto.textContent = orbit.auto ? '自转 · ON' : '自转 · OFF';
  if (hud.state) hud.state.textContent = mood === 'day' ? 'DAYLIGHT' : 'GOLDEN HOUR';
}

hud.mood?.addEventListener('click', () => {
  mood = mood === 'day' ? 'dusk' : 'day';
  setMood(mood);
  syncHud();
});
hud.outline?.addEventListener('click', () => {
  outlineOn = !outlineOn;
  setOutlineVisible(outlineOn);
  syncHud();
});
hud.auto?.addEventListener('click', () => {
  orbit.auto = !orbit.auto;
  syncHud();
});
hud.reset?.addEventListener('click', () => {
  orbit.theta = 0.62;
  orbit.phi = 1.2;
  orbit.radius = 11.4;
  orbit.vTheta = 0;
  orbit.vPhi = 0;
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'd' || e.key === 'D' || e.key === 'm' || e.key === 'M') {
    mood = mood === 'day' ? 'dusk' : 'day';
    setMood(mood);
    syncHud();
  }
  if (e.code === 'Space') {
    e.preventDefault();
    orbit.auto = !orbit.auto;
    syncHud();
  }
  if (e.key === 'o' || e.key === 'O') {
    outlineOn = !outlineOn;
    setOutlineVisible(outlineOn);
    syncHud();
  }
});

/* ------------------------------------------------------------------ resize */
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  shared.uAspect.value = w / h;
  setOutlinePixelWidth(1.35, h);
}
window.addEventListener('resize', resize);
resize();

setMood('dusk', true);
setMood('day', true);
setMood(mood, true);
setOutlineVisible(outlineOn);
syncHud();

/* ------------------------------------------------------------------ loop */
const clock = new THREE.Clock();
let firstFrame = true;
const viewDir = new THREE.Vector3();

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  shared.uTime.value = t;

  if (orbit.auto && !dragging) orbit.theta += AUTO_SPEED * dt;

  if (!dragging) {
    // inertia
    orbit.theta += orbit.vTheta;
    orbit.phi = clamp(orbit.phi + orbit.vPhi, 0.42, 1.56);
    orbit.vTheta *= 0.86;
    orbit.vPhi *= 0.86;
  }

  applyCamera();

  // world-space light → view space (the toon shader works in view space)
  viewDir.copy(shared.uLightWorld.value).transformDirection(camera.matrixWorldInverse);
  shared.uLightDir.value.copy(viewDir);

  updateMood(dt);
  world.update(dt, t);

  renderer.render(scene, camera);

  if (firstFrame) {
    firstFrame = false;
    document.body.classList.add('ready');
  }
  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);

// expose a tiny handle for tooling / screenshots
window.AETHER = {
  setMood: (m) => {
    mood = m;
    setMood(m);
    syncHud();
  },
  setOutline: (v) => {
    outlineOn = v;
    setOutlineVisible(v);
    syncHud();
  },
  setAutoRotate: (v) => {
    orbit.auto = v;
    syncHud();
  },
  camera,
  scene,
  orbit,
  ready: true,
};