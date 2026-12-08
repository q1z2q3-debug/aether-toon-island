#!/usr/bin/env node
/**
 * Static self-check — no network, no browser.
 *
 *  1. every asset referenced by index.html exists
 *  2. no runtime remote URL is required (the page must work offline)
 *  3. every ES module in src/ parses (node --check on a .mjs copy)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const notes = [];

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

/* 1 — referenced files exist */
const refs = new Set();
for (const m of html.matchAll(/(?:src|href)="(\.[^"]+)"/g)) refs.add(m[1]);
for (const m of html.matchAll(/"([a-z]+)":\s*"(\.[^"]+)"/g)) refs.add(m[2]);
refs.add('./vendor/three.module.js');
refs.add('./src/toon.js');
refs.add('./src/world.js');
for (const rel of refs) {
  const target = path.join(root, rel.replace(/^\.\//, ''));
  if (!fs.existsSync(target)) problems.push(`missing asset: ${rel}`);
}

/* 2 — no remote runtime dependencies */
for (const file of ['index.html', 'styles.css', 'src/main.js', 'src/toon.js', 'src/world.js']) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  const remote = text.match(/https?:\/\/[^\s"')]+/g) || [];
  for (const url of remote) {
    if (!url.startsWith('http://www.w3.org/')) problems.push(`remote runtime reference in ${file}: ${url}`);
  }
}

/* 3 — modules parse */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aether-check-'));
for (const file of fs.readdirSync(path.join(root, 'src'), { recursive: true })) {
  if (!file.endsWith('.js')) continue;
  const src = path.join(root, 'src', file);
  const copy = path.join(tmp, file.replace(/[\\/]/g, '_') + '.mjs');
  fs.copyFileSync(src, copy);
  try {
    execFileSync(process.execPath, ['--check', copy], { stdio: 'pipe' });
    notes.push(`parsed ${file}`);
  } catch (err) {
    problems.push(`syntax error in src/${file}\n${err.stderr?.toString() || err.message}`);
  }
}
fs.rmSync(tmp, { recursive: true, force: true });

/* 4 — report */
if (problems.length) {
  console.error(`✗ ${problems.length} problem(s)`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log(`✓ static check passed (${notes.length} modules, ${refs.size} references)`);