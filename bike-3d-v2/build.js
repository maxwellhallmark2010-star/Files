// node build.js -> ../bike-3d-v2.html (single self-contained file)
const fs = require('fs'), p = require('path'), read = f => fs.readFileSync(p.join(__dirname, f), 'utf8');
const out = read('template.html').replace('/*__THREE__*/', () => read('../autumn-trail/vendor/three.min.js')).replace('/*__GAME__*/', () => read('bike.js'));
fs.writeFileSync(p.join(__dirname, '..', 'bike-3d-v2.html'), out);
console.log('wrote bike-3d-v2.html', (out.length / 1024 | 0) + ' KB');
