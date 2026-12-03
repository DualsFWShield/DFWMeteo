import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

const FILES = [
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'sw.js',
  'icon.svg',
  'icon-monochrome.svg',
  'favicon.svg',
  'DFWMeteo-svg.svg',
  'gemini-svg.svg',
  'icon-192.png',
  'icon-512.png'
];

const DIRS = ['css', 'js', 'fonts', 'data'];

for (const file of FILES) {
  const src = path.join(ROOT, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(DIST, file));
  }
}

for (const dir of DIRS) {
  const src = path.join(ROOT, dir);
  if (fs.existsSync(src)) {
    fs.cpSync(src, path.join(DIST, dir), { recursive: true });
  }
}

console.log('[DFWMeteo] dist/ synchronized successfully.');
