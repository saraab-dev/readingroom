// Puts the website together in _site/: the home page (site/), and the app itself in _site/app/. Upload _site/ as it is.
//   node tools/build-site.mjs
//   SITE_URL=https://example.org/ SOURCE_URL=https://github.com/you/repo node tools/build-site.mjs
// SITE_URL: where it will stand (for the picture shown when somebody shares the link).
// SOURCE_URL: where the source of this version can be had; the licence asks for it once the site is public.
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const OUT = join(ROOT, '_site');
const APP = ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'fonts', 'icons', 'vendor', 'assets'];
const web = (name) => {
  const v = process.env[name];
  if (v && !/^https:\/\/[^\s"<>]+$/.test(v)) throw new Error(`${name} has to be an https address`);
  return v;
};

execFileSync(process.execPath, [join(ROOT, 'tools/build-sw.mjs'), '--check'], { stdio: 'inherit' }); // (else visitors would keep an old app)
rmSync(OUT, { recursive: true, force: true });
const plain = { recursive: true, filter: (f) => !/\/\.[^/]*$/.test(f) };
cpSync(join(ROOT, 'site'), OUT, plain);
for (const f of APP) cpSync(join(ROOT, f), join(OUT, 'app', f), plain);
for (const f of ['LICENSE', 'COPYRIGHT']) cpSync(join(ROOT, f), join(OUT, 'app', `${f}.txt`));
writeFileSync(join(OUT, '.nojekyll'), '');

const at = web('SITE_URL')?.replace(/\/*$/, '/');
const source = web('SOURCE_URL');
const page = join(OUT, 'index.html');
writeFileSync(page, readFileSync(page, 'utf8')
  .replace('<!--address-->', at ? `<link rel="canonical" href="${at}">\n<meta property="og:url" content="${at}">\n<meta property="og:image" content="${at}img/share.jpg">` : '')
  .replace('<!--source-->', source ? `<a href="${source}">Source code</a>.` : ''));

const size = (d) => readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(join(d, e.name)) : statSync(join(d, e.name)).size), 0);
console.log(`_site/: ${(size(OUT) / 1e6).toFixed(0)} MB${existsSync(join(OUT, 'app/index.html')) ? '' : ', but the app is missing'}`);
if (!source) console.log('No SOURCE_URL: give one before the site is public (the licence asks for a link to the source)');
