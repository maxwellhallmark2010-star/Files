/* ============================================================
   UI — menus (team select, The Lab, court, settings, online)
   and the in-game HUD. Plain DOM, rebuilt per screen.
   ============================================================ */
const $ = (id) => document.getElementById(id);
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k]; if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v;
    else if (k === 'value') e.value = v; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const slug = (s) => 'f-' + String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-');

const UI = {
  root: null, hud: null, overlay: null, screen: '', tab: 'body', first: false, pauseOpen: false, endOpen: false, cache: {}, rebuildT: 0, courtT: 0, lobbyTick: null, lobbyT: 0, helpT: 0, tags: new Map(),

  init() {
    this.root = $('ui'); this.hud = $('hud'); this.overlay = $('overlay');
    $('pauseBtn').addEventListener('click', () => { Sfx.init(); this.togglePause(); });
    Net.onClosed = (why) => { Game.endToMenu(); this.show('online', { msg: why || 'Disconnected.' }); };
    this.setTeamVars();
    // drag the court to orbit your player in the menus
    const cv = $('gl'); let drag = null;
    cv.addEventListener('pointerdown', (e) => { if (Game.mode === 'menu') { drag = { x: e.clientX, id: e.pointerId }; } });
    window.addEventListener('pointermove', (e) => { if (drag && e.pointerId === drag.id) { Game.menuCam.ang -= (e.clientX - drag.x) * 0.012; Game.menuCam.auto = 0; drag.x = e.clientX; } });
    window.addEventListener('pointerup', () => { drag = null; }); window.addEventListener('pointercancel', () => { drag = null; });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.screen === 'hud' && !Net.active && !this.pauseOpen && !this.endOpen) this.togglePause(); });
  },
  setTeamVars() { const t = TEAMS[Store.data.ap.team], st = document.documentElement.style; st.setProperty('--t1', t.c1); st.setProperty('--t2', t.c2); st.setProperty('--t1ink', inkOn(t.c1)); },
  click(fn) { return (e) => { Sfx.init(); Sfx.click(); fn(e); }; },
  queueRebuild() { clearTimeout(this.rebuildT); this.rebuildT = setTimeout(() => Game.rebuildMe(), 40); },
  queueCourt() { clearTimeout(this.courtT); this.courtT = setTimeout(() => Game.buildCourt(), 140); },

  show(name, arg) {
    this.screen = name; this.root.textContent = ''; this.closeOverlay(); this.lobbyTick = null;
    const inGame = name === 'hud'; this.hud.hidden = !inGame;
    if (inGame) { this.cache = {}; this.helpT = 9; this.buildHud(); return; }
    this.root.append(this['scr_' + name](arg || {}));
  },

  /* ---------- widgets ---------- */
  chips(label, opts, cur, pick) {
    const box = h('div', { class: 'chips', role: 'group', 'aria-label': label });
    opts.forEach((o, i) => box.append(h('button', { type: 'button', class: 'chip', 'aria-pressed': String(i === cur), onclick: this.click(() => { [...box.children].forEach((c, j) => c.setAttribute('aria-pressed', String(j === i))); pick(i); }) }, o)));
    return h('div', { class: 'field' }, h('div', { class: 'lbl', text: label }), box);
  },
  swatches(label, cols, cur, pick) {
    const box = h('div', { class: 'chips', role: 'group', 'aria-label': label });
    cols.forEach((c, i) => box.append(h('button', { type: 'button', class: 'sw', style: 'background:' + c, 'aria-label': label + ' ' + (i + 1), 'aria-pressed': String(i === cur), onclick: this.click(() => { [...box.children].forEach((x, j) => x.setAttribute('aria-pressed', String(j === i))); pick(i); }) })));
    return h('div', { class: 'field' }, h('div', { class: 'lbl', text: label }), box);
  },
  slider(label, min, max, step, val, fmt, input) {
    const out = h('i', { text: fmt(val) }), id = slug(label);
    const inp = h('input', { type: 'range', id, min, max, step, value: val, oninput: () => { const v = +inp.value; out.textContent = fmt(v); input(v); } });
    return h('div', { class: 'field' }, h('label', { for: id }, label, out), inp);
  },
  text(label, val, max, ph, input, type) {
    const id = slug(label), inp = h('input', { type: type || 'text', id, maxlength: max, placeholder: ph || '', value: val, autocomplete: 'off', spellcheck: 'false', inputmode: type === 'number' ? 'numeric' : null, oninput: () => input(inp.value) });
    return h('div', { class: 'field' }, h('label', { for: id, text: label }), inp);
  },
  btn(label, fn, cls) { return h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick: this.click(fn) }, h('span', { text: label })); },

  /* ---------- screens ---------- */
  scr_title() {
    Game.setMenuView('hub'); Game.menuAnim = 'dribble';
    return h('div', { class: 'panel' },
      h('div', { class: 'kicker', text: LEAGUE.name + ' · one rim · half court' }),
      h('h1', { class: 'brand', html: 'Halfcourt<br><b>Pro</b>' }),
      h('p', { class: 'lede', text: 'Pick a team, build your baller, and get buckets on a single hoop. Work on your shot in the gym, play the CPU 1-on-1, or run it online with a join code.' }),
      h('div', { class: 'row end' }, this.btn('Tip off', () => (Store.data.created ? this.show('hub') : this.show('team', { first: true })))));
  },
  scr_hub() {
    Game.setMenuView('hub'); Game.menuAnim = 'dribble'; const S = Store.data, ap = S.ap, t = TEAMS[ap.team];
    const item = (title, sub, fn, cls) => h('button', { type: 'button', class: 'mi ' + (cls || ''), onclick: this.click(fn) }, h('b', { text: title }), h('span', { text: sub }));
    return h('div', { class: 'panel tall' },
      h('h1', { class: 'brand sm', html: 'Halfcourt <b>Pro</b>' }),
      h('div', { class: 'card' }, h('div', { class: 'num', text: '#' + ap.num }), h('div', { class: 'who' }, h('b', { text: ap.name }), h('span', { text: `${POSITIONS[ap.pos].name} · ${fmtHeight(ap.height)} · ${t.city} ${t.name}` }))),
      h('nav', { class: 'menu' },
        item('My Baller Gym', 'Practice with the ball rack', () => { Game.startPractice(); this.show('hud'); }, 'primary'),
        item('Quick Game', `1-on-1 vs CPU · first to ${S.settings.target}`, () => { Game.startCpu(); this.show('hud'); }),
        item('Online', 'Quick play, host, or join by code', () => this.show('online')),
        item('My Baller', 'Look, jersey, animations', () => this.show('creator')),
        item('Team', `${t.city} ${t.name}`, () => this.show('team')),
        item('Court', S.court.env === 'indoor' ? 'Indoor gym' : 'Outdoor park', () => this.show('court')),
        item('Settings', 'Controls, camera, sound', () => this.show('settings'))));
  },
  scr_team(arg) {
    Game.setMenuView('body'); Game.menuAnim = 'hold'; const S = Store.data; if (arg.first) this.first = true;
    const list = h('div', { class: 'teams' });
    const draw = () => {
      list.textContent = '';
      for (const conf of ['East', 'West']) {
        list.append(h('h3', { text: conf + 'ern Conference', style: 'grid-column:1/-1' }));
        TEAMS.filter((t) => t.conf === conf).forEach((t) => list.append(h('button', { type: 'button', class: 'team', 'aria-pressed': String(S.ap.team === t.id), onclick: this.click(() => { S.ap.team = t.id; Store.save(); this.setTeamVars(); Game.rebuildMe(); this.queueCourt(); draw(); }) },
          h('i', { class: 'dot', style: `background:${t.c1};border-color:${t.c2}` }), h('div', {}, h('b', { text: t.name }), h('span', { text: t.city + ' · ' + t.abbr })))));
      }
    };
    draw();
    return h('div', { class: 'panel wide tall' }, h('div', { class: 'kicker', text: LEAGUE.name }), h('h2', { text: 'Pick your team' }),
      h('p', { class: 'note', text: 'Your team sets your jersey and the colors of your home gym.' }), list,
      h('div', { class: 'row end' }, this.btn(this.first ? 'Next: build your baller' : 'Done', () => (this.first ? this.show('creator', { first: true }) : this.show('hub')))));
  },
  scr_creator(arg) {
    const S = Store.data, ap = S.ap; if (arg.first) { this.first = true; this.tab = 'body'; }
    const body = h('div', { class: 'stack' }), tabs = h('div', { class: 'tabs', role: 'tablist' });
    const TABS = [['body', 'Body'], ['face', 'Face'], ['hair', 'Hair'], ['jersey', 'Jersey'], ['gear', 'Gear'], ['moves', 'Moves']];
    const change = () => { Store.save(); this.queueRebuild(); };
    const render = () => {
      tabs.textContent = ''; TABS.forEach(([id, label]) => tabs.append(h('button', { type: 'button', class: 'tab', role: 'tab', 'aria-selected': String(this.tab === id), onclick: this.click(() => { this.tab = id; render(); }) }, label)));
      body.textContent = ''; Game.setMenuView({ body: 'body', face: 'face', hair: 'face', jersey: 'jersey', gear: 'gear', moves: 'moves' }[this.tab]); Game.menuAnim = this.tab === 'moves' ? 'dribble' : 'hold';
      this['tab_' + this.tab](body, ap, change, render);
    };
    render();
    return h('div', { class: 'panel tall' }, h('div', { class: 'kicker', text: 'My Baller' }), h('h2', { text: 'The Lab' }), tabs, body,
      h('div', { class: 'row end' }, this.btn(this.first ? 'Enter the league' : 'Done', () => { S.created = true; Store.save(); this.first = false; this.show('hub'); }), h('span', { class: 'note', text: 'Drag the court to turn your player.' })));
  },
  tab_body(el, ap, change, render) {
    const keys = Object.keys(POSITIONS), bars = h('div', { class: 'bars' });
    const draw = () => { bars.textContent = ''; const r = ratingsFor(ap); for (const k in RATING_NAMES) bars.append(h('span', { text: RATING_NAMES[k] }), h('i', {}, h('b', { style: `width:${r[k]}%` })), h('em', { text: r[k] })); };
    draw();
    el.append(
      this.chips('Position', keys, keys.indexOf(ap.pos), (i) => { ap.pos = keys[i]; ap.height = POSITIONS[ap.pos].h; change(); render(); }),
      this.slider('Height', 67, 89, 1, ap.height, fmtHeight, (v) => { ap.height = v; change(); draw(); }),
      this.chips('Build', BUILDS, ap.build, (i) => { ap.build = i; change(); draw(); }),
      this.swatches('Skin tone', SKINS, ap.skin, (i) => { ap.skin = i; change(); }),
      h('h3', { text: POSITIONS[ap.pos].name + ' ratings' }), bars);
  },
  tab_face(el, ap, change) {
    el.append(this.chips('Eye shape', EYE_TYPES, ap.eyes, (i) => { ap.eyes = i; change(); }), this.swatches('Eye color', EYE_COLORS, ap.eyeColor, (i) => { ap.eyeColor = i; change(); }),
      this.chips('Nose', NOSE_TYPES, ap.nose, (i) => { ap.nose = i; change(); }), this.chips('Facial hair', FACIAL, ap.facial, (i) => { ap.facial = i; change(); }));
  },
  tab_hair(el, ap, change) {
    el.append(this.chips('Hair style', HAIR_STYLES, ap.hair, (i) => { ap.hair = i; change(); }), this.swatches('Hair color', HAIR_COLORS, ap.hairColor, (i) => { ap.hairColor = i; change(); }));
  },
  tab_jersey(el, ap, change, render) {
    const j = ap.jersey, pal = ['#f7f7f5', '#14161c', '#d7263d', '#1f6feb', '#f9c80e', '#22a06b', '#ff7a1a', '#6c3483', '#0e7c86', '#e84393', '#7f8c8d', '#5a2d0c'];
    const pickCol = (label, key) => { const sw = this.swatches(label, pal, pal.indexOf(j[key]), (i) => { j[key] = pal[i]; inp.value = pal[i]; change(); }); const inp = h('input', { type: 'color', id: slug(label + ' custom'), value: j[key], 'aria-label': label + ' custom', oninput: () => { j[key] = inp.value; change(); } }); sw.lastChild.append(inp); return sw; };
    el.append(this.chips('Jersey', JERSEY_STYLES, j.style, (i) => { j.style = i; change(); render(); }));
    if (j.style === 3) el.append(pickCol('Jersey color', 'color'), pickCol('Trim color', 'trim'));
    el.append(
      h('div', { class: 'row', style: 'align-items:flex-start' },
        h('div', { style: 'flex:2 1 160px;min-width:0' }, this.text('Name on back', ap.name, 12, 'ROOKIE', (v) => { ap.name = v.toUpperCase().replace(/[^A-Z0-9 .'-]/g, '').slice(0, 12) || 'ROOKIE'; change(); })),
        h('div', { style: 'flex:1 1 80px;min-width:0' }, this.text('Number', ap.num, 2, '0', (v) => { ap.num = clamp(parseInt(v, 10) || 0, 0, 99); change(); }, 'number'))),
      this.chips('Lettering font', JERSEY_FONTS.map((f) => f.name), j.font, (i) => { j.font = i; change(); }),
      this.slider('Lettering size', 0.6, 1.4, 0.05, j.size, (v) => Math.round(v * 100) + '%', (v) => { j.size = v; change(); }));
  },
  tab_gear(el, ap, change) {
    el.append(this.swatches('Shoes', SHOE_COLORS, ap.shoes, (i) => { ap.shoes = i; change(); }), this.chips('Headband', ['Off', 'On'], ap.band, (i) => { ap.band = i; change(); }), this.chips('Shooting sleeve', ['Off', 'On'], ap.sleeve, (i) => { ap.sleeve = i; change(); }));
  },
  tab_moves(el, ap, change) {
    el.append(
      this.chips('Jump shot', SHOT_STYLES.map((s) => s.name), ap.shot, (i) => { ap.shot = i; change(); }),
      this.chips('Shot arc', SHOT_ARCS.map((s) => s.name), ap.arc, (i) => { ap.arc = i; change(); }),
      this.chips('Dribble style', DRIBBLE_STYLES.map((s) => s.name), ap.dribble, (i) => { ap.dribble = i; change(); }),
      h('div', { class: 'row' }, this.btn('Preview jump shot', () => setTimeout(() => Game.previewShot(), 80), 'ghost')),
      h('p', { class: 'note', text: 'Quick Release gets the ball out fast with a smaller window to time. High Release hangs longer and is harder to block.' }));
  },
  scr_court() {
    Game.setMenuView('court'); Game.menuAnim = 'hold'; const S = Store.data, c = S.court, box = h('div', { class: 'stack' }), TOD = ['day', 'sunset', 'night'];
    const change = () => { Store.save(); this.queueCourt(); };
    const render = () => {
      box.textContent = ''; const fl = FLOORS[c.env], key = c.env === 'indoor' ? 'floorIn' : 'floorOut';
      box.append(
        this.chips('Venue', ['Indoor gym', 'Outdoor park'], c.env === 'indoor' ? 0 : 1, (i) => { c.env = i ? 'outdoor' : 'indoor'; change(); render(); }),
        this.chips('Floor', fl.map((f) => f.name), fl.findIndex((f) => f.id === c[key]), (i) => { c[key] = fl[i].id; change(); }),
        c.env === 'outdoor' ? this.chips('Time of day', ['Day', 'Sunset', 'Night'], TOD.indexOf(c.tod), (i) => { c.tod = TOD[i]; change(); }) : null,
        this.chips('Paint', ['Team colors', 'Custom'], c.teamColors ? 0 : 1, (i) => { c.teamColors = !i; change(); render(); }),
        c.teamColors ? null : this.swatches('Paint color', PAINT_COLORS, PAINT_COLORS.indexOf(c.paint), (i) => { c.paint = PAINT_COLORS[i]; change(); }),
        this.swatches('Line color', LINE_COLORS, LINE_COLORS.indexOf(c.lines), (i) => { c.lines = LINE_COLORS[i]; change(); }),
        this.chips('Net', ['Nylon', 'Chain'], c.net === 'chain' ? 1 : 0, (i) => { c.net = i ? 'chain' : 'nylon'; change(); }),
        this.chips('Backboard', ['Glass', 'White steel'], c.board === 'white' ? 1 : 0, (i) => { c.board = i ? 'white' : 'glass'; change(); }),
        this.text('Center court logo', c.logo, 8, TEAMS[S.ap.team].abbr, (v) => { c.logo = v.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 8); change(); }));
    };
    render();
    return h('div', { class: 'panel tall' }, h('div', { class: 'kicker', text: 'Court' }), h('h2', { text: 'Home floor' }), box, h('div', { class: 'row end' }, this.btn('Done', () => this.show('hub'))));
  },
  settingsFields(inGame) {
    const s = Store.data.settings, save = () => Store.save(), C = ['auto', 'pc', 'mobile'], Q = ['auto', 'low', 'med', 'high'], T = [11, 15, 21];
    return [
      this.chips('Controls', ['Auto', 'PC keyboard', 'Mobile touch'], C.indexOf(s.controls), (i) => { s.controls = C[i]; Input.applyMode(s.controls); this.cache = {}; this.buildHelp(); save(); }),
      this.chips('Camera', ['Close', 'Broadcast', 'Far'], s.camera, (i) => { s.camera = i; save(); }),
      this.slider('Volume', 0, 100, 5, Math.round(s.volume * 100), (v) => v + '%', (v) => { s.volume = v / 100; Sfx.setVolume(s.volume); save(); }),
      this.chips('Shot meter', ['On', 'Off'], s.meter ? 0 : 1, (i) => { s.meter = !i; save(); }),
      this.chips('Shot arc trail', ['On', 'Off'], s.trail ? 0 : 1, (i) => { s.trail = !i; save(); }),
      this.chips('Graphics', ['Auto', 'Low', 'Medium', 'High'], Q.indexOf(s.quality), (i) => { s.quality = Q[i]; save(); App.setQuality(s.quality, true); }),
      inGame ? null : this.chips('CPU difficulty', DIFFICULTY.map((d) => d.name), s.difficulty, (i) => { s.difficulty = i; save(); }),
      inGame ? null : this.chips('Games to', T.map(String), T.indexOf(s.target), (i) => { s.target = T[i]; save(); }),
    ];
  },
  keysTable() {
    const rows = [['W A S D', 'Move'], ['Shift', 'Sprint'], ['Space / click', 'Hold to shoot, release at the top of the jump. Tap for a pump fake.'], ['Q · R', 'Crossover · behind the back'], ['F · X', 'Spin move · step back'], ['E', 'Grab a ball from the rack · steal on defense'], ['Space', 'Jump to contest or rebound (no ball)'], ['Esc', 'Menu']];
    const g = h('div', { class: 'keys' }); rows.forEach((r) => g.append(h('b', { text: r[0] }), h('span', { text: r[1] }))); return g;
  },
  scr_settings() {
    Game.setMenuView('hub'); Game.menuAnim = 'dribble';
    return h('div', { class: 'panel tall' }, h('div', { class: 'kicker', text: 'Settings' }), h('h2', { text: 'Game setup' }), h('div', { class: 'stack' }, ...this.settingsFields(false), h('h3', { text: 'Keyboard' }), this.keysTable(),
      h('p', { class: 'note', text: 'Touch: left thumb moves (push to the edge to sprint), hold SHOOT and let go at the top. CROSS with the stick pulled back goes behind the back.' })),
      h('div', { class: 'row end' }, this.btn('Done', () => this.show('hub'))));
  },
  scr_online(arg) {
    Game.setMenuView('hub'); Game.menuAnim = 'dribble';
    const status = h('p', { class: 'note', text: 'Checking the connection…' }), msg = h('p', { class: 'note err', role: 'status', text: arg.msg || '' });
    const code = h('input', { type: 'text', id: 'f-join-code', maxlength: 8, placeholder: 'CODE', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Join code', style: 'flex:1 1 120px;width:auto' });
    const btns = [], busy = (v, text) => { btns.forEach((b) => { b.disabled = v; }); if (text != null) { msg.className = 'note'; msg.textContent = text; } };
    const fail = (e) => { busy(false); msg.className = 'note err'; msg.textContent = (e && e.message) || 'Something went wrong. Try again.'; };
    const run = (label, fn) => async () => { busy(true, label); try { Online.reset(); Net.publish(Online.state()); await fn(); if (this.screen === 'online') this.show('lobby'); else Net.leave(); } catch (e) { if (this.screen === 'online') fail(e); } };
    const q = this.btn('Quick play', run('Looking for an opponent…', () => Net.quickPlay())), hb = this.btn('Host a session', run('Opening a session…', () => Net.host(2)), 'ghost'), jb = this.btn('Join', run('Joining…', () => Net.join(code.value)), 'ghost');
    btns.push(q, hb, jb); busy(true);
    code.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !jb.disabled) jb.click(); });
    Net.detect().then((k) => {
      status.textContent = k === 'peer' ? 'Direct player-to-player connection. Share your code with a friend anywhere.' : k === 'room' ? 'Connected through this shared page. Friends need this page open with edit or contributor access.' : 'Online play is not available in this view. Open the standalone game page in a browser to play online.';
      if (k) busy(false);
    });
    return h('div', { class: 'panel tall' }, h('div', { class: 'kicker', text: 'Online' }), h('h2', { text: 'Run it with someone' }), status,
      h('h3', { text: 'Quick play' }), h('p', { class: 'note', text: '1-on-1 against the next player looking for a game.' }), h('div', { class: 'row' }, q),
      h('h3', { text: 'Private session' }), h('p', { class: 'note', text: 'Host to get a join code, or type a friend’s code.' }), h('div', { class: 'row' }, hb), h('div', { class: 'row' }, code, jb), msg,
      h('div', { class: 'row end' }, this.btn('Back', () => { Net.leave(); this.show('hub'); }, 'ghost')));
  },
  scr_lobby() {
    Game.setMenuView('hub'); Game.menuAnim = 'dribble'; const list = h('div', { class: 'plist' }), info = h('p', { class: 'note', role: 'status' }), S = Store.data;
    const start = this.btn('Start', () => { if (Net.isHost) Online.hostStart(Online.lobbyMode); });
    const mode = Net.isHost && !Net.quick ? this.chips('Mode', ['1-on-1 game', 'Shootaround'], Online.lobbyMode === 'shoot' ? 1 : 0, (i) => { Online.lobbyMode = i ? 'shoot' : '1v1'; Net.max = i ? 4 : 2; this.lobbyTick(); }) : null;
    this.lobbyTick = () => {
      list.textContent = ''; list.append(h('div', {}, S.ap.name + ' (you)', h('span', { text: Net.isHost ? 'Host' : 'Joined' })));
      for (const [id, p] of Net.peers) list.append(h('div', {}, (p.s && p.s.n) || 'Connecting…', h('span', { text: id === Net.hostId ? 'Host' : 'Joined' })));
      const n = Net.peers.size + 1, m = Online.lobbyMode;
      if (Net.quick) info.textContent = n < 2 ? 'Waiting for an opponent. Stay on this screen…' : 'Opponent found. Tipping off…';
      else if (Net.isHost) { info.textContent = m === '1v1' ? (n < 2 ? 'Share this code. Press Start once your opponent is in.' : n > 2 ? '1-on-1 needs exactly two players.' : 'Ready when you are.') : 'Up to 4 players. Start any time; friends can join mid-session.'; start.disabled = m === '1v1' && n !== 2; }
      else info.textContent = (m === '1v1' ? '1-on-1 game' : 'Shootaround') + ' · waiting for the host to start…';
    };
    this.lobbyTick();
    return h('div', { class: 'panel center' }, h('div', { class: 'kicker', text: Net.quick ? 'Quick play' : 'Join code' }), Net.quick ? h('h2', { text: 'Finding a game' }) : h('div', { class: 'code', text: Net.code }),
      mode, list, info, h('div', { class: 'row' }, Net.isHost && !Net.quick ? start : null, this.btn('Leave', () => { Game.endToMenu(); this.show('online'); }, 'ghost')));
  },

  /* ---------- overlays ---------- */
  closeOverlay() { this.overlay.hidden = true; this.overlay.textContent = ''; this.pauseOpen = false; this.endOpen = false; Game.paused = false; },
  blocking() { return this.pauseOpen || this.endOpen; },
  togglePause() {
    if (this.screen !== 'hud' || this.endOpen) return; if (this.pauseOpen) { this.closeOverlay(); return; }
    this.pauseOpen = true; Game.paused = true; this.overlay.hidden = false; this.overlay.textContent = '';
    this.overlay.append(h('div', { class: 'modal', role: 'dialog', 'aria-label': 'Menu' }, h('h2', { text: Net.active ? 'Menu' : 'Paused' }),
      Net.active ? h('p', { class: 'note', text: (Net.quick ? '' : 'Join code ' + Net.code + ' · ') + 'The game keeps running while this is open.' }) : null,
      h('div', { class: 'row' }, this.btn('Resume', () => this.closeOverlay()), Net.active && Net.isHost && !Net.quick ? this.btn('Back to lobby', () => Online.hostStop(), 'ghost') : null, this.btn('Quit to menu', () => { Game.endToMenu(); this.show('hub'); }, 'ghost')),
      ...this.settingsFields(true), Input.mode === 'pc' ? this.keysTable() : null));
  },
  showEnd(won) {
    const G = Game, s = G.rules.s, me = G.me, opp = G.opponentOf(me), st = G.stats; this.pauseOpen = false; this.endOpen = true; this.overlay.hidden = false; this.overlay.textContent = '';
    const again = !Net.active ? this.btn('Run it back', () => { Game.startCpu(); this.show('hud'); }) : Net.isHost ? this.btn('Rematch', () => Online.rematch()) : h('span', { class: 'note', text: 'Waiting for the host to start a rematch…' });
    this.overlay.append(h('div', { class: 'modal', role: 'dialog', 'aria-label': 'Final score' }, h('div', { class: 'kicker', text: 'Final' }), h('h2', { class: won ? 'good' : 'bad', text: won ? 'You win' : 'You lose' }),
      h('div', { class: 'final' }, h('div', {}, String(s.sc[me.id] || 0), h('small', { text: me.ap.name })), h('i', { text: 'to ' + s.target }), h('div', {}, String(opp ? s.sc[opp.id] || 0 : 0), h('small', { text: opp ? opp.ap.name : 'Opponent' }))),
      h('p', { class: 'note', text: `You shot ${st.makes}/${st.att} from the field, ${st.makes3}/${st.att3} from three, with ${st.swish} swishes.` }),
      h('div', { class: 'row' }, again, this.btn('Menu', () => { Game.endToMenu(); this.show('hub'); }, 'ghost'))));
  },
  hideEnd() { if (this.endOpen) this.closeOverlay(); },
  opponentLeft() {
    if (this.screen !== 'hud') return; this.pauseOpen = false; this.endOpen = true; this.overlay.hidden = false; this.overlay.textContent = '';
    this.overlay.append(h('div', { class: 'modal', role: 'dialog' }, h('h2', { text: 'Opponent left' }), h('p', { class: 'note', text: 'The other player disconnected, so this game is over.' }), h('div', { class: 'row' }, this.btn('Menu', () => { Game.endToMenu(); this.show('hub'); }))));
  },

  /* ---------- HUD ---------- */
  buildHud() {
    const bug = $('bug'); bug.textContent = '';
    const side = (cls) => { const ab = h('span', { class: 'ab' }), sc = h('span', { class: 'sc', text: '0' }); bug.append(h('div', { class: 'side ' + cls }, ab, sc)); return { ab, sc }; };
    this.bugL = side(''); this.bugClock = h('b', { text: '24' }); this.bugTo = h('span', { text: '' }); this.bugMid = h('div', { class: 'mid' }, this.bugClock, this.bugTo); bug.append(this.bugMid); this.bugR = side('r');
    const stat = $('stat'); stat.textContent = ''; this.statBig = h('b'); this.statSub = h('span'); stat.append(this.statBig, this.statSub);
    $('tags').textContent = ''; this.tags.clear(); this.buildHelp();
  },
  buildHelp() { const el = $('help'); if (!el) return; el.innerHTML = Input.mode === 'pc' ? '<b>WASD</b> move · <b>Shift</b> sprint · hold <b>Space</b> shoot · <b>Q R F X</b> dribble moves · <b>E</b> grab / steal · <b>Esc</b> menu' : ''; },
  tick(dt) {
    if (this.screen === 'hud') this.hudFrame(dt);
    else if (this.lobbyTick) { this.lobbyT += dt; if (this.lobbyT > 0.3) { this.lobbyT = 0; if (this.screen === 'lobby') this.lobbyTick(); } }
  },
  hudFrame(dt) {
    const G = Game, c = this.cache, me = G.me; if (!me) return;
    const set = (key, el, v) => { if (c[key] !== v) { c[key] = v; el.textContent = v; } }, vis = (id, v) => { if (c['v' + id] !== v) { c['v' + id] = v; $(id).hidden = !v; } };
    const r = G.rules, opp = r ? G.opponentOf(me) : null;
    vis('bug', !!r);
    if (r) {
      const s = r.s, paint = (side, p, key) => { if (!p) return; const t = TEAMS[p.ap.team], k = p.id + t.id + p.ap.name; if (c[key] !== k) { c[key] = k; side.ab.textContent = p.ap.name.slice(0, 8); side.ab.style.background = t.c1; side.ab.style.color = inkOn(t.c1); } };
      paint(this.bugL, me, 'bl'); paint(this.bugR, opp, 'br');
      set('sl', this.bugL.sc, String(s.sc[me.id] || 0)); set('sr', this.bugR.sc, String(opp ? s.sc[opp.id] || 0 : 0));
      const ck = Math.max(0, Math.ceil(s.clock)); set('ck', this.bugClock, String(ck)); set('to', this.bugTo, 'TO ' + s.target);
      if (c.low !== ck <= 5) { c.low = ck <= 5; this.bugMid.classList.toggle('low', c.low); }
      const st = s.phase === 'check' ? 'Check ball' : s.phase === 'live' && s.clear ? (s.off === me.id ? 'Clear it — take the ball past the arc' : 'Defend — they have to clear it') : '';
      vis('state', !!st); if (st) set('st', $('state'), st);
    } else vis('state', false);
    // stat block
    const st = G.stats, pct = st.att ? Math.round((st.makes / st.att) * 100) + '%' : '—';
    if (G.mode === 'practice') { set('sb', this.statBig, st.makes + '/' + st.att); set('ss', this.statSub, `FG ${pct} · 3PT ${st.makes3}/${st.att3}\nStreak ${st.streak} · Best ${st.best}`); }
    else if (G.mode === 'online' && G.sub === 'shoot') { let t = `You ${st.makes}/${st.att}`; for (const p of G.players.values()) if (p !== me) t += `\n${p.ap.name} ${p.stat.m}/${p.stat.a}`; set('sb', this.statBig, Net.code && !Net.quick ? Net.code : ''); set('ss', this.statSub, t); }
    else { set('sb', this.statBig, ''); set('ss', this.statSub, st.att ? `FG ${st.makes}/${st.att} · ${pct}` : ''); }
    // toast + shot feedback
    const tv = G.toast.t > 0 && !!G.toast.msg; vis('toast', tv); if (tv) set('tm', $('toast'), G.toast.msg);
    const f = G.fb, fv = f.t > 0; vis('fb', fv);
    if (fv) { set('f1', $('fbRel'), f.rel); set('f2', $('fbSub'), f.sub); set('f3', $('fbRes'), f.res); if (c.fc !== f.cls) { c.fc = f.cls; $('fbRel').className = f.cls; } if (c.fr !== f.resCls) { c.fr = f.resCls; $('fbRes').className = f.resCls; } }
    // shot meter
    const m = G.meter, mv = Store.data.settings.meter && (m.on || m.flash > 0); vis('meter', mv);
    if (mv) {
      const el = $('meter'), span = 1.3; el.style.left = Math.round(m.x) + 'px'; el.style.top = Math.round(m.y) + 'px';
      $('meterFill').style.height = clamp((m.u / span) * 100, 0, 100) + '%';
      const lo = clamp((m.c - m.hw) / span, 0, 1), hi = clamp((m.c + m.hw) / span, 0, 1), w = $('meterWin'); w.style.bottom = lo * 100 + '%'; w.style.height = Math.max(3, (hi - lo) * 100) + '%';
      const cls = m.flash > 0 && !m.on ? m.cls : m.flash > 0 ? m.cls : ''; if (c.mc !== cls) { c.mc = cls; el.className = cls; }
    }
    // prompts + touch labels
    const near = G.nearRack(me) && !me.ball, canSteal = !!(r && opp && opp.ball && !me.ball), touch = Input.mode === 'mobile';
    const pr = near ? (touch ? 'Tap GRAB for a ball' : '<b>E</b> — grab a ball') : G.hasRack() && !me.ball && !G.balls.some((b) => b.state === 'free') ? 'Head to the ball rack' : '';
    vis('prompt', !!pr); if (pr && c.pr !== pr) { c.pr = pr; $('prompt').innerHTML = pr; }
    if (this.helpT > 0) { this.helpT -= dt; if (this.helpT <= 0) $('help').textContent = ''; }
    if (touch) {
      set('b1', $('bShoot'), me.ball ? 'Shoot' : 'Jump'); set('b2', $('bGrab'), canSteal ? 'Steal' : 'Grab');
      const dis = (id, v) => { if (c['d' + id] !== v) { c['d' + id] = v; $(id).disabled = v; } };
      dis('bGrab', !(near || canSteal)); dis('bCross', !me.ball); dis('bSpin', !me.ball); dis('bStep', !me.ball);
    }
    // name tags over other players
    const seen = new Set();
    for (const p of G.players.values()) {
      if (p === me) continue; seen.add(p.id); let el = this.tags.get(p.id);
      if (!el) { el = h('span', { text: p.ap.name }); $('tags').append(el); this.tags.set(p.id, el); }
      if (el.textContent !== p.ap.name) el.textContent = p.ap.name;
      _g3.set(p.pos.x, p.rig.dims.H + 0.22 + p.rig.group.position.y, p.pos.z).project(G.cam);
      const on = _g3.z < 1 && Math.abs(_g3.x) < 1.1; el.hidden = !on;
      if (on) { el.style.left = Math.round((_g3.x * 0.5 + 0.5) * App.w) + 'px'; el.style.top = Math.round((-_g3.y * 0.5 + 0.5) * App.h) + 'px'; }
    }
    for (const [id, el] of this.tags) if (!seen.has(id)) { el.remove(); this.tags.delete(id); }
  },
};
