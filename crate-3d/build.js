// node build.js -> ../crate-3d.html (single self-contained file)
const fs = require('fs'), p = require('path'), read = f => fs.readFileSync(p.join(__dirname, f), 'utf8');
const out = read('template.html').replace('/*__THREE__*/', () => read('../autumn-trail/vendor/three.min.js')).replace('/*__GAME__*/', () => read('crate.js'));
fs.writeFileSync(p.join(__dirname, '..', 'crate-3d.html'), out);
console.log('wrote crate-3d.html', (out.length / 1024 | 0) + ' KB');
