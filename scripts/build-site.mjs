#!/usr/bin/env node
/* Builds the folder to hand to the college server: only the files the site
   actually loads, with share-preview links pointing at the real address.

     npm run build -- https://sarvam.amrita.edu      (address the site will live at)
     npm run build                                   (no address yet: no share preview)

   Output: site/  (upload the CONTENTS of this folder to the web root) */
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'site');
const FILES = [
  'js/live.js',
  'assets/emblem-v4.webp',
  'assets/logo-2027.webp',
  'assets/pot-harvest.webp',
  'assets/favicon.png',
  'assets/share.jpg',
];

const fail = m => { console.error('\n✖ ' + m + '\n'); process.exit(1); };
const warn = [];

let url = (process.argv[2] || '').trim().replace(/\/+$/, '');
if (url && !/^https?:\/\/[a-z0-9.-]+(:\d+)?(\/.*)?$/i.test(url)) fail(`"${url}" doesn't look like a web address (expected e.g. https://sarvam.amrita.edu)`);
if (url.startsWith('http://')) warn.push('The address starts with http:// — ask IT for HTTPS; sign-in and voting are safer and more reliable over HTTPS.');

let html = readFileSync(join(root, 'index.html'), 'utf8');

// Every local file the page references must be in the bundle.
const refs = new Set([...html.matchAll(/(?:src|href)="((?:assets|js)\/[^"]+)"|url\(((?:assets|js)\/[^)]+)\)|import\('\.\/((?:js)\/[^']+)'\)/g)].map(m => m[1] || m[2] || m[3]));
for (const r of refs) if (!FILES.includes(r)) fail(`index.html uses ${r}, which is not in the bundle list in scripts/build-site.mjs`);
for (const f of FILES) if (!existsSync(join(root, f))) fail(`missing file: ${f}`);

// Cache-bust live.js so an update is picked up even if the server caches scripts.
const liveHash = createHash('sha1').update(readFileSync(join(root, 'js/live.js'))).digest('hex').slice(0, 8);
if (!html.includes("import('./js/live.js')")) fail("couldn't find import('./js/live.js') in index.html");
html = html.replace("import('./js/live.js')", `import('./js/live.js?v=${liveHash}')`);

// Share previews (WhatsApp, Instagram, Teams) need absolute links.
const og = url
  ? [`<meta property="og:url" content="${url}/" />`,
     `<meta property="og:image" content="${url}/assets/share.jpg" />`,
     `<meta property="og:image:width" content="1200" />`,
     `<meta property="og:image:height" content="630" />`,
     `<meta name="twitter:card" content="summary_large_image" />`,
     `<link rel="canonical" href="${url}/" />`].join('\n')
  : '';
if (!url) warn.push('No address given — link previews (WhatsApp etc.) will have no picture. Re-run with the address once IT confirms it.');
html = html.replace('<!--og-url-->', og);

// Live data must be switched on for the real site.
const fb = html.match(/firebase:\s*(null|\{[\s\S]*?\})\s*,/);
if (!fb || fb[1] === 'null' || !/apiKey:\s*['"][^'"]+['"]/.test(fb[1]))
  warn.push('CFG.firebase is not filled in — the leaderboard, admin panel and hype voting will show as "not switched on yet". See SETUP.md part 1.');

rmSync(out, { recursive: true, force: true });
for (const f of ['index.html', ...FILES]) mkdirSync(dirname(join(out, f)), { recursive: true });
writeFileSync(join(out, 'index.html'), html);
for (const f of FILES) copyFileSync(join(root, f), join(out, f));

const kb = f => Math.round(statSync(join(out, f)).size / 1024);
console.log('\n✔ Built site/ — upload everything inside it to the web root:\n');
for (const f of ['index.html', ...FILES]) console.log(`   ${f.padEnd(26)} ${String(kb(f)).padStart(5)} KB`);
console.log(`\n   Total ${['index.html', ...FILES].reduce((a, f) => a + kb(f), 0)} KB` + (url ? `   ·   address: ${url}/` : ''));
if (warn.length) console.log('\n⚠ ' + warn.join('\n⚠ '));
console.log('');
