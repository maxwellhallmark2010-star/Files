// node build.js  ->  writes ../mountain-trail.html (single, self-contained file)
const fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const out = read('template.html')
  .replace('/*__THREE__*/', () => read('../autumn-trail/vendor/three.min.js'))
  .replace('/*__GAME__*/', () => read('game.js'));
fs.writeFileSync(path.join(__dirname, '..', 'mountain-trail.html'), out);
console.log('wrote mountain-trail.html', (out.length / 1024).toFixed(0) + ' KB');
