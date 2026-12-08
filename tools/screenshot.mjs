#!/usr/bin/env node
/**
 * Headless capture harness — the loop this scene was actually iterated with.
 *
 *   npm i -D playwright && npx playwright install chromium
 *   node tools/screenshot.mjs [--url=...] [--out=docs]
 *
 * WebGL runs on SwiftShader, so no GPU is needed. Any console error, page error or
 * "window.AETHER.ready === false" fails the run — a black canvas should not pass silently.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v = ''] = a.replace(/^--/, '').split('=');
    return [k, v];
  }),
);

const outDir = path.resolve(root, args.out || 'docs');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

const shots = [
  { name: 'preview-day.png', query: '?mood=day&auto=0' },
  { name: 'preview-dusk.png', query: '?mood=dusk&auto=0' },
];

let failed = false;

for (const shot of shots) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));

  const url = args.url ? `${args.url}${shot.query}` : `file://${path.join(root, 'index.html')}${shot.query}`;
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(2200);

  const state = await page.evaluate(() => ({
    ready: !!window.AETHER?.ready,
    canvas: (() => {
      const c = document.querySelector('canvas');
      return c ? [c.width, c.height] : null;
    })(),
  }));

  if (!state.ready || !state.canvas) {
    errors.push('scene did not report ready (WebGL context missing?)');
  }
  if (errors.length) {
    failed = true;
    console.error(`✗ ${shot.name}: ${errors.join(' | ')}`);
  }

  const file = path.join(outDir, shot.name);
  await page.screenshot({ path: file });
  console.log(`${errors.length ? '✗' : '✓'} ${path.relative(root, file)} @ ${state.canvas?.join('×') || 'n/a'}`);
  await page.close();
}

await browser.close();
if (failed) process.exit(1);