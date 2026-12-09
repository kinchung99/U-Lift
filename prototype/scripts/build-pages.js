#!/usr/bin/env node
'use strict';
/**
 * Build a static GitHub Pages bundle from prototype/public/.
 *
 * Usage:
 *   node prototype/scripts/build-pages.js --base /U-Lift --out _site
 *
 * What it does:
 *   1. Copies prototype/public/ into --out (default: _site).
 *   2. Injects window.UL_BASE, window.UL_STATIC=true, and static-demo.js into every HTML page.
 *   3. Rewrites root-relative page & asset paths for the GitHub Pages project subpath (--base).
 *   4. Materializes /p/<liftCode>/index.html for all seeded Lift Passport QR codes + a smart 404.html.
 *   5. Writes .nojekyll so GitHub Pages serves all files verbatim.
 */
const fs = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

const repoRoot = path.resolve(__dirname, '..', '..');
const srcDir = path.join(repoRoot, 'prototype', 'public');
const outDir = path.resolve(repoRoot, arg('--out', '_site'));
const rawBase = arg('--base', '/U-Lift').trim();
const base = rawBase === '/' ? '' : '/' + rawBase.replace(/^\/+|\/+$/g, '');

// Files that handle window.UL_BASE natively (never regex-rewrite their route strings).
const SKIP_JS_REWRITE = new Set([
  'shared/api.js',
  'shared/live.js',
  'shared/nav.js',
  'shared/demo-bar.js',
  'shared/mobile.js',
  'shared/static-demo.js',
  'passport/passport.js'
]);

// Seeded Lift Passport QR codes (Block A-F x Lift 1-2, with SAMPLE-B-L2 = LB-0212).
const SEEDED_CODES = [
  'LB-0201', 'LB-0202', 'LB-0203', 'LB-0204', 'LB-0205', 'LB-0206',
  'LB-0207', 'LB-0208', 'LB-0209', 'LB-0210', 'LB-0211', 'LB-0212', 'LB-0213'
];

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(src, dst);
    else if (entry.isFile()) fs.copyFileSync(src, dst);
  }
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function transformHtml(html) {
  const boot =
    `<script>window.UL_BASE=${JSON.stringify(base)};window.UL_STATIC=true;</script>\n` +
    `  <script src="${base}/shared/static-demo.js"></script>\n  `;

  // Inject static-demo bootstrap right before shared/api.js.
  let out = html.replace(
    /<script\s+src="\/shared\/api\.js"><\/script>/,
    `${boot}<script src="${base}/shared/api.js"></script>`
  );

  if (!base) return out;

  // Rewrite root-relative href/src attributes (skipping already-prefixed paths).
  out = out.replace(
    /(\b(?:href|src)=["'])\/(assets\/|shared\/|manager\/|tech\/|resident\/|simulator\/|kiosk\/|about\/|passport\/|p\/|dashboard\.js)/g,
    `$1${base}/$2`
  );
  // Rewrite exact root link href="/" (e.g., about/index.html CTA).
  out = out.replace(/(\bhref=["'])\/(["'])/g, `$1${base}/$2`);
  // Rewrite quoted route/asset paths inside inline <script> blocks (e.g., about/index.html).
  out = out.replace(
    /(['"`])\/(assets\/|manager\/|tech\/|resident\/|simulator\/|kiosk\/|about\/)/g,
    `$1${base}/$2`
  );
  return out;
}

function transformJs(code) {
  if (!base) return code;
  return code.replace(
    /(['"`])\/(assets\/|manager\/|tech\/|resident\/|simulator\/|kiosk\/|about\/)/g,
    `$1${base}/$2`
  );
}

// 1. Clean and copy prototype/public -> outDir.
fs.rmSync(outDir, { recursive: true, force: true });
copyDir(srcDir, outDir);

// 2. Transform HTML and JS files in-place inside outDir.
const files = walk(outDir);
let htmlCount = 0, jsCount = 0;
for (const file of files) {
  const rel = path.relative(outDir, file).split(path.sep).join('/');
  if (rel.endsWith('.html')) {
    const updated = transformHtml(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, updated, 'utf8');
    htmlCount++;
  } else if (rel.endsWith('.js') && !SKIP_JS_REWRITE.has(rel)) {
    const orig = fs.readFileSync(file, 'utf8');
    const updated = transformJs(orig);
    if (updated !== orig) {
      fs.writeFileSync(file, updated, 'utf8');
      jsCount++;
    }
  }
}

// 3. Materialize /p/<code >/index.html from the built passport/index.html so QR URLs return HTTP 200.
const builtPassport = fs.readFileSync(path.join(outDir, 'passport', 'index.html'), 'utf8');
fs.mkdirSync(path.join(outDir, 'p'), { recursive: true });
fs.writeFileSync(path.join(outDir, 'p', 'index.html'), builtPassport, 'utf8');
for (const code of SEEDED_CODES) {
  const dir = path.join(outDir, 'p', code);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), builtPassport, 'utf8');
}

// 4. Smart 404.html: route any dynamic /p/<code> path to /passport/?code=<code>, else link home.
const fallback404 = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>U-Lift</title>
<script>
(function(){
  var base = ${JSON.stringify(base)};
  var m = /\\/p\\/([^/?#]+)/.exec(location.pathname);
  if (m) {
    location.replace(base + '/passport/?code=' + encodeURIComponent(decodeURIComponent(m[1])));
  }
})();
</script>
<link rel="stylesheet" href="${base}/shared/theme.css">
</head><body>
<main class="wrap" style="max-width:560px;padding:72px 24px;text-align:center">
  <h1>Page not found</h1>
  <p class="muted mt8">The requested U-Lift view does not exist on this deployment.</p>
  <p class="mt16"><a class="btn-primary" href="${base}/">Open U-Lift Dashboard</a></p>
</main>
</body></html>
`;
fs.writeFileSync(path.join(outDir, '404.html'), fallback404, 'utf8');

// 5. Disable Jekyll on GitHub Pages.
fs.writeFileSync(path.join(outDir, '.nojekyll'), '', 'utf8');

console.log(`[build-pages] Built static site at ${outDir}`);
console.log(`[build-pages] Base: "${base || '/'}" · HTML: ${htmlCount} · JS rewritten: ${jsCount} · Passport routes: ${SEEDED_CODES.length}`);
