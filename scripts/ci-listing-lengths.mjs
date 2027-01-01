// Counts App Store and Google Play listing fields.
// Usage: node scripts/ci-listing-lengths.mjs
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function check(file, limits) {
  const text = readFileSync(join(root, file), 'utf8');
  let failed = false;
  for (const [name, limit] of Object.entries(limits)) {
    const match = text.match(new RegExp(`<!--\\s*listing:${name}\\s*-->([\\s\\S]*?)<!--\\s*/listing:${name}\\s*-->`));
    if (!match) throw new Error(`Missing listing field: ${name} in ${file}`);
    const value = match[1].replace(/^\n/, '').replace(/\n$/, '');
    const chars = [...value].length;
    const bytes = Buffer.byteLength(value, 'utf8');
    const used = limit.unit === 'bytes' ? bytes : chars;
    const ok = used <= limit.max;
    if (!ok) failed = true;
    console.log(`${file} ${name}: ${chars} characters, ${bytes} bytes (limit ${limit.max} ${limit.unit}) ${ok ? 'OK' : 'OVER'}`);
  }
  return failed;
}

let failed = check('docs/app-store/listing.md', {
  name: { max: 30, unit: 'characters' },
  subtitle: { max: 30, unit: 'characters' },
  promo: { max: 170, unit: 'characters' },
  keywords: { max: 100, unit: 'bytes' },
  description: { max: 4000, unit: 'characters' },
});

if (existsSync(join(root, 'docs/play-store/listing.md'))) {
  failed = check('docs/play-store/listing.md', {
    name: { max: 30, unit: 'characters' },
    short: { max: 80, unit: 'characters' },
    description: { max: 4000, unit: 'characters' },
  }) || failed;
}

if (failed) process.exit(1);
