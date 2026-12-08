# Shader recipes — 三渲二 / cel shading

Snippets are the ones actually shipped in `src/toon.js` and `src/world.js`. Uniforms are all
`{ value }` objects; the light direction is expected in **view space**.

## 1. Stepped diffuse ramp

```glsl
float ndl = dot(N, uLightDir);
float b1 = smoothstep(uShadeLow - 0.015, uShadeLow + 0.015, ndl);   // shadow → mid
float b2 = smoothstep(uShadeHigh - 0.03, uShadeHigh + 0.03, ndl);   // mid → lit
vec3 col = mix(uShadow, uMid, b1);
col = mix(col, uLit, b2);
```

Tuning:

| Parameter | Range | Effect |
| --- | --- | --- |
| `uShadeLow` | 0.05–0.15 | where the terminator sits on curved surfaces |
| `uShadeHigh` | 0.5–0.65 | second step; higher = more surface stays in the mid tone |
| colour spread | lit ≈ shadow × 2.0–2.6 | below ×1.8 the bands stop reading |

A near-horizontal key light (elevation ~30°) is what makes a *flat* terrain show a terminator;
a near-vertical sun puts every upward face into the lit band and the ground turns into a
single flat colour.

## 2. Hemispheric bounce + fresnel rim + hard specular

```glsl
col += uSkyBounce * pow(clamp(N.y * 0.5 + 0.5, 0.0, 1.0), 3.0) * vec3(0.16, 0.2, 0.26);

float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), uRimPower);
col = mix(col, uRimColor, clamp(fres * uRimStrength, 0.0, 1.0));

vec3 H = normalize(uLightDir + V);
col += smoothstep(0.72, 0.78, pow(max(dot(N, H), 0.0), uSpecSharp)) * uSpecStrength;
```

`uRimPower` 3–4 for props, 1.5–2 for water. `uSpecSharp` 80–160 gives a compact anime highlight;
keep `uSpecStrength` at 0 for most materials and enable it only for crystals/water.

## 3. Inverted-hull outline with congruent normals

Outline gaps on low-poly meshes are a normals problem, not a thickness problem. Weld normals by
hashed position first:

```js
const key = (i) => `${Math.round(pos.getX(i) / tol)}|${Math.round(pos.getY(i) / tol)}|${Math.round(pos.getZ(i) / tol)}`;
// accumulate face normals per position key, then normalise and write back
```

Then expand in clip space so the width is constant in pixels:

```glsl
vec3 n = normalize(normalMatrix * normal);
vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
clip.xy += vec2(n.x / uAspect, n.y) * uThickness * clip.w;
```

`uThickness = (px * 2) / viewportHeight`. 1.2–1.6 px on a 900 px tall canvas reads as “inked”.

## 4. Toon water (pond)

Bands from a cheap ripple field, plus fresnel lift at grazing angles:

```glsl
float ripple = sin(vP.x * 4.2 + uTime * 1.1) * 0.5
             + sin(vP.z * 5.1 - uTime * 0.9) * 0.5
             + sin((vP.x + vP.z) * 2.2 + uTime * 1.7) * 0.35;
vec3 col = mix(uShadow, uMid, smoothstep(-0.2, 0.15, ripple));
col = mix(col, uLit, smoothstep(0.25, 0.55, ripple + fres * 0.5) * 0.8);
```

## 5. Waterfall ribbon

A bent plane + scrolling stripes + noisy edges beats a particle system at this scale:

```glsl
float wob = sin(vUv.y * 13.0 + uTime * 1.3) * 0.05;     // organic silhouette
float flow = fract(vUv.y * 1.6 + uTime * 0.85);
float stripe = smoothstep(0.0, 0.4, flow) * (1.0 - smoothstep(0.5, 1.0, flow));
float edge = smoothstep(0.0, 0.2, vUv.x + wob) * smoothstep(0.0, 0.2, 1.0 - vUv.x + wob);
float fade = smoothstep(0.02, 0.32, vUv.y);              // dissolve at the bottom
gl_FragColor = vec4(col, edge * fade * (0.42 + 0.34 * stripe));
```

Geometry: `PlaneGeometry(w, h, 4, 26)`, push `z` outward with `sin(t·π·0.9)·0.3 + t·0.2` and
taper x by `1 - t·0.4`, where `t` goes 0 (top) → 1 (bottom). Top of the plane must sit at the
terrain rim, otherwise the "water" hangs in the air above the island.

## 6. Four-stop aerial sky

```glsl
vec3 col = mix(uLow, uMid, smoothstep(-0.85, 0.12, h));
col = mix(col, uHigh, smoothstep(0.0, 0.5, h));
col = mix(col, uTop, smoothstep(0.35, 0.95, h));
col += uWarm * pow(max(dot(d, normalize(uSunDir)), 0.0), 6.0) * 0.16;
col += uSunColor * pow(max(dot(d, normalize(uSunDir)), 0.0), uSunSize);
```

A three-stop sky keyed to the mathematical horizon fails on a floating island: the camera looks
*down*, so the whole frame samples the "below horizon" end. Four stops anchored at
−0.85 / 0.12 / 0.5 / 0.95 keep the visible band in the pleasant part of the ramp.

## 7. Mood lerp

Register materials at creation (`toonMaterials.push(mat)`), then on mood change walk the list and
lerp the three tones from the old palette to the new one; do the same for sky, fog, rim and light
direction. Keep `PALETTES[mood][role]` as `[shadow, mid, lit]` so a role can be added without
touching the renderer.

## 8. Per-frame cost notes

- One directional key light is enough; there is no shadow map. Contact shadows are flat dark
  discs (`MeshBasicMaterial`, `depthWrite: false`) laid on the terrain.
- Sky sphere `renderOrder = -10`, `depthWrite = false`, and re-centred on the camera each frame.
- Keep the pixel ratio capped at 2 and the scene under a few thousand triangles so SwiftShader
  in CI can still capture it.