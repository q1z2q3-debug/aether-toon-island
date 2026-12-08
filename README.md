# AETHER ISLE · 三渲二浮空岛

A cel-shaded (**三渲二**) floating island rendered with hand-written Three.js shaders.
No build step, no post-processing stack, no textures — every silhouette is generated from
code and every surface is lit by a two-step ramp with an inverted-hull outline.

**Live demo:** <https://q1z2q3-debug.github.io/aether-toon-island/>

![daylight](docs/preview-day.png)
![golden hour](docs/preview-dusk.png)

## What is in the box

| Piece | Notes |
| --- | --- |
| `src/toon.js` | The cel-shading kit: stepped ramp, fresnel rim, hard specular, inverted-hull outline, mood palette lerp |
| `src/world.js` | Procedural island: revolved rock body with strata tints, noise-displaced grass plate, ~430 grass tufts, trees, hut, crystals, pond, waterfall, vines, debris, clouds, birds, motes |
| `src/main.js` | Renderer, orbit camera with inertia, HUD wiring, animation loop, URL params |
| `vendor/three.module.js` | three.js r160 (MIT), vendored so the page works offline |
| `skills/toon-3d-scene/` | The reusable skill distilled from this build |
| `tools/` | Local server, headless screenshot harness, static self-check, single-file builder |
| `standalone/aether-toon-island.html` | One-file build: three.js, shaders and CSS inlined — double-click to open from `file://`, no server needed |

Runtime dependencies: **none** beyond the vendored three.js module — `index.html` opens
straight from any static server.

## Run it

```bash
# any static server works
python3 -m http.server 8080
# or
node tools/serve.mjs 8080
```

Then open <http://localhost:8080/>.

## Single-file build（单文件版）

If you just want one file to double-click, use the prebuilt bundle:

**[`standalone/aether-toon-island.html`](standalone/aether-toon-island.html)** — 0.9 MB,
everything inlined (vendored three.js, all shaders, CSS), verified to render from `file://`
with no server and no network.

Rebuild it after changing `src/`:

```bash
npm i -D esbuild
node tools/build-standalone.mjs
```

## Controls

| Input | Action |
| --- | --- |
| Drag / touch drag | Orbit (with inertia) |
| Wheel | Dolly in / out |
| `D` or `M` | Toggle daylight / golden hour |
| `O` | Toggle outlines |
| `Space` | Pause auto-rotation |
| `?mood=dusk&outline=0&auto=0` | Set the initial state via URL |

## How the 三渲二 look is built

1. **Silhouette first.** Everything is low-poly and flat-shaded (non-indexed geometry with
   per-face normals). A cel look lives or dies on readable silhouettes, so the rock body is a
   revolved profile with angular lobes and per-ring jitter instead of a displaced sphere.
2. **Two-step ramp, no smooth falloff.** `smoothstep` on `N·L` produces one hard terminator
   (shadow → midtone) and one soft-but-stepped highlight (midtone → lit). The band thresholds
   are per-material uniforms, so grass sits mostly in the mid band while canopy tops catch light.
3. **A cheap hemispheric bounce** (`N.y` weighted) keeps shadowed faces from going muddy.
4. **Fresnel rim + hard cel specular.** A rim term separates the island from the sky at dusk;
   the stepped specular blob is reserved for crystals and water.
5. **Outlines are inverted hulls with smoothed normals.** Faceted meshes have split vertices, so
   outlines break unless you weld normals by rounded position first
   (`smoothNormalGeometry`). The hull expands in clip space, which keeps the contour width
   constant in *pixels* across resolutions.
6. **One palette, two moods.** Materials are registered at creation; `setMood` lerps every
   registered material's three tones (plus sky, fog, rim, light direction) in one pass.
7. **Fog matches the horizon colour**, so distant clouds and debris melt into the sky instead of
   sitting on it like stickers.

`ColorManagement` is deliberately disabled and the renderer outputs linear sRGB, so the palette
hex values reach the screen unmodified — that is what keeps the flat illustration feel.

## Skills and tools shipped with the scene

- **`skills/toon-3d-scene/SKILL.md`** — the repeatable workflow: palette design, shader recipe,
  geometry authoring, screenshot-driven verification, and the pitfalls that actually cost time
  (open shell tops, mis-placed waterfall planes, missing `{ value }` uniform wrappers).
- **`skills/README.md`** — how the skill was used to build this repo, and which host
  capabilities (browser automation, static-server checks) it expects.
- **`tools/serve.mjs`** — dependency-free static server.
- **`tools/check.mjs`** — verifies referenced assets exist, no remote URLs are required at
  runtime, and every ES module parses (`node --check` on temp `.mjs` copies).
- **`tools/screenshot.mjs`** — headless Playwright + SwiftShader capture of the day and dusk
  views into `docs/`, which is how the previews above are produced.

```bash
node tools/check.mjs            # static self-check, no network
node tools/serve.mjs 8080       # local preview
npm i -D playwright && npx playwright install chromium
node tools/screenshot.mjs       # regenerate docs/preview-*.png
```

## Verification

Rendering was verified in headless Chromium (SwiftShader) at 1600×900: no console errors, no
WebGL warnings, `window.AETHER.ready === true`, and both moods captured. `tools/check.mjs`
covers asset wiring and module syntax; the screenshot harness covers the visual result.

## License

MIT — see [LICENSE](LICENSE). three.js r160 is MIT licensed, © three.js authors.

---

## 中文说明

三渲二（卡通渲染）风格的 3D 浮空小岛，用 Three.js 手写着色器实现：两段式硬边光照、菲涅尔
边缘光、硬高光、反向外扩描边（按像素恒定宽度），以及白昼／黄昏两套可整体插值的调色板。
所有几何体（岩体、草地、树木、小屋、晶石、水池、瀑布、藤蔓、悬浮碎石、云、飞鸟、浮尘）
由代码生成，不含任何贴图；除本地内置的 three.js 外没有运行时依赖，也不需要构建。

- 拖拽旋转 · 滚轮缩放 · `D` 切换昼夜 · `O` 开关描边 · 空格暂停自转
- 技能沉淀在 `skills/toon-3d-scene/`，工具在 `tools/`
- 预览图由 `tools/screenshot.mjs` 在无头 Chromium 中实拍生成