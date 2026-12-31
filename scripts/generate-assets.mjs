// Renders the opaque iOS app icon and splash screens.
// Usage: npm run assets
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('..', import.meta.url));
const BACKGROUND = '#2e0066';
const ICON_SIZE = 1024;
const SPLASH_SIZE = 2732;

const iconSvg = join(root, 'assets/icon.svg');
const iconSourcePng = join(root, 'assets/icon-source.png');
const icon1024 = join(root, 'assets/icon-1024.png');
const appIcon = join(root, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
const splashDir = join(root, 'ios/App/App/Assets.xcassets/Splash.imageset');
const splashFiles = [
  'splash-2732x2732.png',
  'splash-2732x2732-1.png',
  'splash-2732x2732-2.png',
];

function ensureDir(file) {
  mkdirSync(dirname(file), { recursive: true });
}

async function writeOpaquePng(pipeline, file) {
  ensureDir(file);
  await pipeline
    .flatten({ background: BACKGROUND })
    .removeAlpha()
    .png({ compressionLevel: 9, palette: false })
    .toFile(file);
}

async function renderIcon() {
  const source = existsSync(iconSourcePng) ? iconSourcePng : iconSvg;
  if (!existsSync(source)) {
    throw new Error(`Missing icon source: ${iconSvg}`);
  }

  const rendered = sharp(source, { density: 72 })
    .resize(ICON_SIZE, ICON_SIZE, { fit: 'fill' })
    .toColourspace('srgb');

  const png = await rendered.png().toBuffer();
  await writeOpaquePng(sharp(png), icon1024);
  await writeOpaquePng(sharp(png), appIcon);
  return source;
}

async function renderSplashes() {
  mkdirSync(splashDir, { recursive: true });
  const splash = sharp({
    create: {
      width: SPLASH_SIZE,
      height: SPLASH_SIZE,
      channels: 3,
      background: BACKGROUND,
    },
  });
  const png = await splash.png().toBuffer();
  for (const name of splashFiles) {
    await writeOpaquePng(sharp(png), join(splashDir, name));
  }
}

const source = await renderIcon();
await renderSplashes();
console.log(`Wrote icon from ${source === iconSourcePng ? 'assets/icon-source.png' : 'assets/icon.svg'}`);
console.log(`Wrote ${icon1024}`);
console.log(`Wrote ${appIcon}`);
for (const name of splashFiles) {
  console.log(`Wrote ${join(splashDir, name)}`);
}
