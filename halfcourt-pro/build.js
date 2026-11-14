// node build.js
//   -> ../halfcourt-pro.html        single self-contained file (three.js + PeerJS inlined): open it or host it anywhere
//   -> dist/halfcourt-pro.page.html  body-only variant that loads three.js from a CDN (for hosts that add their own page shell)
const fs = require('fs'), path = require('path');
const here = __dirname, read = (...p) => fs.readFileSync(path.join(here, ...p), 'utf8');
const files = fs.readdirSync(path.join(here, 'src')).filter((f) => f.endsWith('.js')).sort();
const game = "(function(){\n'use strict';\n" + files.map((f) => `/* ---------- ${f} ---------- */\n` + read('src', f)).join('\n') + '\n})();\n';
const safe = (s) => s.replace(/<\/script/gi, '<\\/script');
const tpl = read('template.html'), cut = tpl.indexOf('<div id="app">');
const head = tpl.slice(0, cut), body = tpl.slice(cut);

const standalone = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="theme-color" content="#0b0e15">
${head}</head>
<body>
${body.replace('/*__SCRIPTS__*/', () => `<script>${safe(read('vendor', 'three.min.js'))}</script>\n<script>${safe(read('vendor', 'peerjs.min.js'))}</script>\n<script>${safe(game)}</script>`)}</body>
</html>
`;
fs.writeFileSync(path.join(here, '..', 'halfcourt-pro.html'), standalone);

const page = tpl.replace('/*__SCRIPTS__*/', () => `<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>\n<script>${safe(game)}</script>`);
fs.mkdirSync(path.join(here, 'dist'), { recursive: true });
fs.writeFileSync(path.join(here, 'dist', 'halfcourt-pro.page.html'), page);
fs.writeFileSync(path.join(here, 'dist', 'game.js'), game);
console.log('halfcourt-pro.html', (standalone.length / 1024).toFixed(0) + ' KB · page', (page.length / 1024).toFixed(0) + ' KB · game.js', (game.length / 1024).toFixed(0) + ' KB');
