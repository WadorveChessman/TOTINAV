import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');

const candidateLogos = [
  path.join(publicDir, 'assets', 'images', 'logo-totinav.png'),
  path.join(rootDir, 'src', 'assets', 'images', 'logo-totinav.png'),
  path.join(publicDir, 'assets', 'images', 'logo-totinav.webp'),
  path.join(rootDir, 'src', 'assets', 'images', 'logo-totinav.webp'),
];

const officialLogo = candidateLogos.find((p) => fs.existsSync(p));
const fallbackPng = path.join(publicDir, 'pwa-512x512.png');
const fallbackSvg = path.join(publicDir, 'icon.svg');

let sourceArg = officialLogo ?? fallbackPng;
if (!officialLogo && !fs.existsSync(fallbackPng) && fs.existsSync(fallbackSvg)) {
  sourceArg = `msvg:${fallbackSvg}`;
}

if (!fs.existsSync(sourceArg.replace(/^msvg:/, ''))) {
  console.error('No icon source found (expected logo-totinav.png, pwa-512x512.png, or icon.svg).');
  process.exit(1);
}

try {
  execFileSync('which', ['convert'], { stdio: 'ignore' });
} catch {
  console.warn('ImageMagick "convert" not found; skipping icon generation.');
  process.exit(0);
}

function runConvert(args) {
  execFileSync('convert', args, { stdio: 'inherit' });
}

console.log(`Generating TÒTINAV icons from: ${path.relative(rootDir, sourceArg.replace(/^msvg:/, ''))}`);

// If officialLogo is provided, regenerate 192 & 512 PWA icons too;
// if using fallbackPng (existing pwa-512x512.png), copy/resize safely via temp master
const tmpMaster = path.join('/tmp', 'totinav-master-512.png');
runConvert([
  '-background',
  'none',
  sourceArg,
  '-resize',
  '512x512',
  '-gravity',
  'center',
  '-extent',
  '512x512',
  `PNG32:${tmpMaster}`,
]);

// Standard transparent/fit favicons & PWA icons (never distort aspect ratio)
const transparentTargets = [
  { name: 'favicon-16x16.png', size: 16, padRatio: 0.94 },
  { name: 'favicon-32x32.png', size: 32, padRatio: 0.94 },
  { name: 'favicon-48x48.png', size: 48, padRatio: 0.94 },
  { name: 'pwa-192x192.png', size: 192, padRatio: officialLogo ? 0.88 : 1.0 },
  { name: 'pwa-512x512.png', size: 512, padRatio: officialLogo ? 0.88 : 1.0 },
];

for (const target of transparentTargets) {
  const inner = Math.round(target.size * target.padRatio);
  const out = path.join(publicDir, target.name);
  runConvert([
    '-background',
    'none',
    tmpMaster,
    '-resize',
    `${inner}x${inner}`,
    '-gravity',
    'center',
    '-extent',
    `${target.size}x${target.size}`,
    `PNG32:${out}`,
  ]);
}

// Apple Touch Icon 180x180 (solid deep maritime background #082f49)
runConvert([
  '-background',
  '#082f49',
  tmpMaster,
  '-resize',
  officialLogo ? '144x144' : '156x156',
  '-gravity',
  'center',
  '-extent',
  '180x180',
  '-flatten',
  `PNG24:${path.join(publicDir, 'apple-touch-icon.png')}`,
]);

// Maskable Android PWA 512x512 (full-bleed #082f49 background + 15% safe zone margin)
runConvert([
  '-background',
  '#082f49',
  tmpMaster,
  '-resize',
  '376x376',
  '-gravity',
  'center',
  '-extent',
  '512x512',
  '-flatten',
  `PNG24:${path.join(publicDir, 'pwa-maskable-512x512.png')}`,
]);

// Multi-resolution favicon.ico (16x16, 32x32, 48x48)
runConvert([
  path.join(publicDir, 'favicon-16x16.png'),
  path.join(publicDir, 'favicon-32x32.png'),
  path.join(publicDir, 'favicon-48x48.png'),
  path.join(publicDir, 'favicon.ico'),
]);

try {
  fs.unlinkSync(tmpMaster);
} catch {
  // ignore cleanup warning
}

console.log('Generated favicon.ico, favicon-16/32/48.png, apple-touch-icon.png, and PWA icons.');
