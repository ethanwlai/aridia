// Renders the iOS and Android app icons, splash screens, and Play listing graphics.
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

const ANDROID_LAUNCHER = {
  mdpi: 48,
  hdpi: 72,
  xhdpi: 96,
  xxhdpi: 144,
  xxxhdpi: 192,
};
const ANDROID_FOREGROUND = {
  mdpi: 108,
  hdpi: 162,
  xhdpi: 216,
  xxhdpi: 324,
  xxxhdpi: 432,
};
const ANDROID_SPLASH_PORT = {
  mdpi: [320, 480],
  hdpi: [480, 800],
  xhdpi: [720, 1280],
  xxhdpi: [960, 1600],
  xxxhdpi: [1280, 1920],
};
const ANDROID_SPLASH_LAND = {
  mdpi: [480, 320],
  hdpi: [800, 480],
  xhdpi: [1280, 720],
  xxhdpi: [1600, 960],
  xxxhdpi: [1920, 1280],
};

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

async function writePng(pipeline, file) {
  ensureDir(file);
  await pipeline.png({ compressionLevel: 9, palette: false }).toFile(file);
}

function iconSource() {
  const source = existsSync(iconSourcePng) ? iconSourcePng : iconSvg;
  if (!existsSync(source)) {
    throw new Error(`Missing icon source: ${iconSvg}`);
  }
  return source;
}

async function renderIcon() {
  const source = iconSource();
  const rendered = sharp(source, { density: 72 })
    .resize(ICON_SIZE, ICON_SIZE, { fit: 'fill' })
    .toColourspace('srgb');

  const png = await rendered.png().toBuffer();
  await writeOpaquePng(sharp(png), icon1024);
  await writeOpaquePng(sharp(png), appIcon);
  return { source, png };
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

async function renderAndroid(png) {
  const res = join(root, 'android/app/src/main/res');
  if (!existsSync(join(root, 'android'))) return;

  for (const [density, size] of Object.entries(ANDROID_LAUNCHER)) {
    const launcher = sharp(png).resize(size, size);
    await writePng(launcher.clone(), join(res, `mipmap-${density}/ic_launcher.png`));
    await writePng(launcher.clone(), join(res, `mipmap-${density}/ic_launcher_round.png`));
  }

  for (const [density, size] of Object.entries(ANDROID_FOREGROUND)) {
    const inner = Math.round(size * 0.66);
    const inset = Math.round((size - inner) / 2);
    const foreground = await sharp({
      create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([{ input: await sharp(png).resize(inner, inner).png().toBuffer(), left: inset, top: inset }])
      .png()
      .toBuffer();
    await writePng(sharp(foreground), join(res, `mipmap-${density}/ic_launcher_foreground.png`));
  }

  const splash = async (width, height, file) => {
    const mark = Math.round(Math.min(width, height) * 0.28);
    const icon = await sharp(png).resize(mark, mark).png().toBuffer();
    await writeOpaquePng(
      sharp({ create: { width, height, channels: 3, background: BACKGROUND } })
        .composite([{ input: icon, gravity: 'centre' }]),
      file,
    );
  };

  await splash(480, 480, join(res, 'drawable/splash.png'));
  for (const [density, [width, height]] of Object.entries(ANDROID_SPLASH_PORT)) {
    await splash(width, height, join(res, `drawable-port-${density}/splash.png`));
  }
  for (const [density, [width, height]] of Object.entries(ANDROID_SPLASH_LAND)) {
    await splash(width, height, join(res, `drawable-land-${density}/splash.png`));
  }

  const playDir = join(root, 'store/play');
  mkdirSync(playDir, { recursive: true });
  await writePng(sharp(png).resize(512, 512), join(playDir, 'icon-512.png'));

  const featureIcon = await sharp(png).resize(280, 280).png().toBuffer();
  const feature = await sharp({
    create: { width: 1024, height: 500, channels: 3, background: BACKGROUND },
  })
    .composite([
      { input: featureIcon, left: 80, top: 110 },
      {
        input: Buffer.from(
          `<svg width="1024" height="500" xmlns="http://www.w3.org/2000/svg">
            <text x="400" y="230" fill="#ffffff" font-size="64" font-family="Georgia, serif">Aridia</text>
            <text x="400" y="290" fill="#eadcf0" font-size="28" font-family="Georgia, serif">Tasks that match your energy</text>
          </svg>`,
        ),
        left: 0,
        top: 0,
      },
    ])
    .png()
    .toBuffer();
  await writeOpaquePng(sharp(feature), join(playDir, 'feature-graphic.png'));
}

const { source, png } = await renderIcon();
await renderSplashes();
await renderAndroid(png);
console.log(`Wrote icon from ${source === iconSourcePng ? 'assets/icon-source.png' : 'assets/icon.svg'}`);
console.log(`Wrote ${icon1024}`);
console.log(`Wrote ${appIcon}`);
for (const name of splashFiles) {
  console.log(`Wrote ${join(splashDir, name)}`);
}
if (existsSync(join(root, 'android'))) {
  console.log('Wrote Android launcher icons, splash screens, and Play listing graphics');
}
