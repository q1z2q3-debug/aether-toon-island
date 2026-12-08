# Skills & tools

This folder is the reusable half of the project: the scene in `src/` is the demo, this is what
you carry to the next one.

## `toon-3d-scene/`

A skill for building cel-shaded (三渲二) 3D scenes with Three.js: palette-first design, stepped
diffuse ramp, inverted-hull outlines, procedural low-poly geometry, mood switching, and a
screenshot-driven verification loop. `SKILL.md` holds the workflow and the pitfalls;
`references/shader-recipes.md` holds the GLSL recipes with tuning ranges.

## How this repo was built (toolchain actually used)

| Stage | Capability | Output |
| --- | --- | --- |
| Authoring | Hand-written Three.js r160 module + custom GLSL (no asset pipeline) | `src/*.js`, `index.html`, `styles.css` |
| Vendor | Fetch three.js module once and commit it | `vendor/three.module.js` |
| Static check | `node tools/check.mjs` — reference wiring, offline-safety, module syntax | exit code + report |
| Visual check | Headless Chromium via Playwright, WebGL on SwiftShader, console/page-error assertions | `docs/preview-day.png`, `docs/preview-dusk.png` |
| Publish | GitHub repo + GitHub Pages (branch `main`, root) | live demo URL |

Notes for reuse:

- The screenshot harness is the important half of the loop. Iterating on a cel-shaded look
  without a real capture means tuning colours blind; each pass here was "change → capture →
  compare silhouettes and band boundaries".
- SwiftShader is slow but deterministic, which is exactly what a preview capture wants. No GPU
  and no display server are required.
- Keep the palette in one place (`src/toon.js`). Every visual regression I hit came from a tone
  living in two files.

## `../tools/`

- `serve.mjs` — dependency-free static server (`node tools/serve.mjs 8080`).
- `check.mjs` — offline self-check used in CI.
- `screenshot.mjs` — Playwright capture of the day and dusk views into `docs/`.

Tooling dependencies are optional and dev-only: the site itself ships with no runtime
dependencies beyond the vendored three.js module.