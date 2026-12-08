#!/usr/bin/env node
/**
 * Bundle the scene into one self-contained HTML file.
 *
 *   npm i -D esbuild && npx playwright install chromium   (only for verification)
 *   node tools/build-standalone.mjs
 *
 * Output: standalone/aether-toon-island.html — double-clickable, opens from file://,
 * works offline, no server and no module requests (everything is inlined).
 */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'standalone');
const outFile = path.join(outDir, 'aether-toon-island.html');

const bundle = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  format: 'esm', // inline <script type="module"> needs no network requests
  target: 'es2020',
  platform: 'browser',
  write: false,
  alias: { three: path.join(root, 'vendor/three.module.js') },
  minify: false, // keep it readable: this file is meant to be opened and poked at
  legalComments: 'inline',
  logLevel: 'warning',
});

const js = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');

let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

html = html.replace(
  /<link rel="stylesheet" href="\.\/styles\.css" \/>/,
  `<style>\n${css}\n    </style>`,
);
html = html.replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, '');
html = html.replace(
  /<script type="module" src="\.\/src\/main\.js"><\/script>/,
  `<script type="module">\n${js}\n    </script>`,
);
html = html.replaceAll('./styles.css', '');
html = html.replace(
  '<title>AETHER ISLE · 三渲二浮空岛</title>',
  '<title>AETHER ISLE · 三渲二浮空岛（单文件版）</title>',
);

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, html, 'utf8');
console.log(`✓ ${path.relative(root, outFile)} — ${(html.length / 1024 / 1024).toFixed(2)} MB, fully self-contained`);