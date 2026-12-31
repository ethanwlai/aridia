// Counts App Store listing fields in docs/app-store/listing.md.
// Usage: node scripts/ci-listing-lengths.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const text = readFileSync(join(root, 'docs/app-store/listing.md'), 'utf8');

const limits = {
  name: { max: 30, unit: 'characters' },
  subtitle: { max: 30, unit: 'characters' },
  promo: { max: 170, unit: 'characters' },
  keywords: { max: 100, unit: 'bytes' },
  description: { max: 4000, unit: 'characters' },
};

function field(name) {
  const match = text.match(new RegExp(`<!--\\s*listing:${name}\\s*-->([\\s\\S]*?)<!--\\s*/listing:${name}\\s*-->`));
  if (!match) throw new Error(`Missing listing field: ${name}`);
  return match[1].replace(/^\n/, '').replace(/\n$/, '');
}

let failed = false;
for (const [name, limit] of Object.entries(limits)) {
  const value = field(name);
  const chars = [...value].length;
  const bytes = Buffer.byteLength(value, 'utf8');
  const used = limit.unit === 'bytes' ? bytes : chars;
  const ok = used <= limit.max;
  if (!ok) failed = true;
  console.log(`${name}: ${chars} characters, ${bytes} bytes (limit ${limit.max} ${limit.unit}) ${ok ? 'OK' : 'OVER'}`);
}

if (failed) process.exit(1);
