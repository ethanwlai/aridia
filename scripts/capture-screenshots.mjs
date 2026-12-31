// Captures App Store screenshots in a local browser using sample data.
// Usage: npm run screenshots
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { preview } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = join(root, 'store', 'screenshots');
const buildDir = join(tmpdir(), 'aridia-screenshot-build');

// CSS viewport, scale, and simulated safe areas. Output pixels = viewport * scale.
const DEVICES = [
  { name: 'iphone-6.3', width: 402, height: 874, scale: 3, top: 54, bottom: 34 },
  { name: 'iphone-6.9', width: 440, height: 956, scale: 3, top: 54, bottom: 34 },
  { name: 'iphone-duo-outer', width: 466, height: 678, scale: 3, top: 40, bottom: 24 },
  { name: 'iphone-duo-inner', width: 669, height: 951, scale: 3, top: 40, bottom: 24 },
  { name: 'ipad-13', width: 1032, height: 1376, scale: 2, top: 24, bottom: 20 },
];
const SCENES = ['calendar', 'week', 'month', 'tasks', 'create'];

const build = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', buildDir, '--emptyOutDir', '--logLevel', 'error'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, VITE_SCREENSHOT_MODE: '1', VITE_NATIVE_BUILD: '1' },
});
if (build.status !== 0) process.exit(build.status ?? 1);

async function launch() {
  for (const channel of ['chrome', 'msedge', undefined]) {
    try {
      return await chromium.launch({ channel });
    } catch {
      // Try the next browser.
    }
  }
  throw new Error('No Chromium browser found. Install Chrome or Edge, or run `npx playwright install chromium`.');
}

const server = await preview({ root, build: { outDir: buildDir }, preview: { port: 4317, strictPort: false }, logLevel: 'error' });
const base = server.resolvedUrls.local[0];
const browser = await launch();

// A fixed morning keeps the "now" line and sample day consistent.
const now = new Date();
now.setHours(9, 41, 0, 0);

try {
  rmSync(outDir, { recursive: true, force: true });
  for (const device of DEVICES) {
    const dir = join(outDir, device.name);
    mkdirSync(dir, { recursive: true });
    const context = await browser.newContext({
      viewport: { width: device.width, height: device.height },
      deviceScaleFactor: device.scale,
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce',
      locale: 'en-US',
    });
    for (const [i, scene] of SCENES.entries()) {
      const page = await context.newPage();
      await page.clock.setFixedTime(now);
      await page.goto(`${base}?scene=${scene}`);
      await page.addStyleTag({ content: `.frame-box{padding-top:${device.top}px!important;padding-bottom:${device.bottom}px!important}.app-drawer{padding-top:${device.top}px!important;padding-bottom:${device.bottom}px!important}.create-sheet-overlay.is-peek,.create-sheet.is-peek{padding-bottom:${device.bottom}px!important}` });
      await page.waitForSelector('.calendar-header');
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(1500);
      await page.evaluate(() => document.activeElement?.blur?.());
      const png = await page.screenshot();
      const file = join(dir, `${i + 1}-${scene}.png`);
      await sharp(png).removeAlpha().png().toFile(file);
      console.log(`${device.name}/${i + 1}-${scene}.png`);
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
  server.httpServer.closeAllConnections?.();
  await server.close();
}
process.exit(0);
