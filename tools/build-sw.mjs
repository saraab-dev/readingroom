// Writes the lists in sw.js: what is kept for use without a network, and a version that changes with every file of the app.
//   node tools/build-sw.mjs          write it
//   node tools/build-sw.mjs --check  only say whether it is up to date
// The 3D library (js/room, assets/room) isn't fetched for people who only use Classic Folio: it is kept from the first
// visit on, and counts for the version like everything else.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const LATER = /^(js|assets)\/room\//;
const list = (dir) => readdirSync(ROOT + dir, { withFileTypes: true }).flatMap((e) => (e.name.startsWith('.') ? [] : e.isDirectory() ? list(`${dir}/${e.name}`) : [`${dir}/${e.name}`])).sort();

const old = readFileSync(ROOT + 'sw.js', 'utf8');
const had = JSON.parse(old.match(/const FILES = (\[.*\]);/)[1]);
const own = ['css', 'js', 'assets'].flatMap(list);
// (vendor, fonts and icons: as they were chosen before; what is gone is dropped)
const all = ['index.html', 'manifest.webmanifest', ...own, ...had.filter((f) => /^(vendor|fonts|icons)\//.test(f))];
const skipped = list('assets').filter((f) => !LATER.test(f) && !had.includes(f));
if (skipped.length) console.log(`${skipped.length} assets are fetched when they are first needed, as before`);
const files = ['./', ...all.filter((f) => !LATER.test(f) && !skipped.includes(f))];
const hash = createHash('sha256');
for (const f of all) hash.update(f).update(readFileSync(ROOT + f));
const text = old.replace(/const VERSION = '.*';/, `const VERSION = '${hash.digest('hex').slice(0, 12)}';`).replace(/const FILES = \[.*\];/, `const FILES = ${JSON.stringify(files)};`).replace(/const ROOM = \[.*\];/, `const ROOM = ${JSON.stringify(all.filter((f) => LATER.test(f)))};`);
if (process.argv.includes('--check')) {
  console.log(text === old ? 'sw.js is up to date' : 'sw.js is out of date: node tools/build-sw.mjs');
  process.exitCode = text === old ? 0 : 1;
} else {
  writeFileSync(ROOT + 'sw.js', text);
  console.log(`${files.length} files kept, version ${text.match(/VERSION = '(.*)'/)[1]}`);
}
