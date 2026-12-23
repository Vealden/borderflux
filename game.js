'use strict';
{
const $ = id => document.getElementById(id), body = document.body;
const SECS = 18, FILM_SECS = 26, UNIT = 40000; // the world is 40000 map units wide (Mercator)
const FLOOR = 200, FULL = 1000, MAX_WRONG = 4, ROUNDS = 5;
const mx = lo => (lo + 180) / 360 * UNIT;
const my = la => UNIT / 2 - UNIT / (2 * Math.PI) * Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const css = getComputedStyle(document.documentElement), C = n => css.getPropertyValue('--' + n).trim();
const col = { sea: C('sea'), land: C('land'), red: C('red'), gold: C('gold'), ink: C('ink') };

/* Saved progress: only this browser, and the game works without it */
const KEY = 'borderflux1';
let save = { atlas: {}, best: 0, daily: {}, sound: true };
try { save = Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
save.bests = save.bests || { mixed: save.best || 0 }; // scores from before the levels were on mixed maps
if (!LEVELS[save.level]) save.level = 'easy';
const LV = { easy: ['Easy', 'Great powers with famous outlines'], medium: ['Medium', 'You know the names, but the shapes?'], hard: ['Hard', 'Lesser-known borders that shift fast'], mixed: ['Mixed', 'Anything from all three levels'] };
save.games = save.games || Object.entries(save.bests).filter(e => e[1]).map(([l, pts]) => ({ m: 'classic', l, pts, n: 5, d: '' }));
save.st = save.st || {}; save.days = save.days || (save.daily.day ? { [save.daily.day]: save.daily.pts } : {});
save.run = save.run || { last: save.daily.day || '', n: save.daily.day ? 1 : 0, max: save.daily.day ? 1 : 0 };
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };

/* Geometry */
const ringPath = (rings, grid) => { // rings are delta-encoded; grid > 0 gives a coarser copy
  const P = new Path2D();
  for (const r of rings) {
    let x = 0, y = 0, lx, ly, n = 0;
    for (let i = 0; i < r.length; i += 2) {
      x += r[i]; y += r[i + 1];
      if (n && grid && Math.abs(x - lx) < grid && Math.abs(y - ly) < grid) continue;
      n++ ? P.lineTo(x, y) : P.moveTo(x, y); lx = x; ly = y;
    }
    P.closePath();
  }
  return P;
};
let land = [], coarse = null, covers = {}, ready = false;
const borders = {}, asked = {};
// Each state's borders are their own file, fetched when first needed
const need = id => asked[id] || (asked[id] = fetch(`borders/${id}.json`).then(r => { if (!r.ok) throw r.status; return r.json(); }).then(s => { prep(s); borders[id] = s; }).catch(e => { delete asked[id]; throw e; }));
const prep = L => { // turn frame weights into start positions, 0..1
  const s = L.f.reduce((a, f) => a + f.w, 0); let t = 0;
  for (const f of L.f) { f.t = t; f.d = f.w / s; t += f.d; }
  // Camera path: smooth the frame boxes over time so the view glides
  L.cam = [];
  const raw = [];
  for (let i = 0; i <= 240; i++) {
    const b = L.f[at(L, i / 240)].b, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    raw.push([cx, cy, Math.log(Math.max(b[2] - b[0], 1300)), Math.log(Math.max(b[3] - b[1], 900))]);
  }
  for (let i = 0; i <= 240; i++) {
    const a = [0, 0, 0, 0]; let w = 0;
    for (let k = -16; k <= 16; k++) { const q = raw[clamp(i + k, 0, 240)], g = 1 - Math.abs(k) / 17; w += g; for (let j = 0; j < 4; j++) a[j] += q[j] * g; }
    L.cam.push(a.map(v => v / w));
  }
};
function at(L, p) { let i = L.f.length - 1; while (i > 0 && L.f[i].t > p) i--; return i; }
const yearAt = (L, p) => { const i = at(L, p), f = L.f[i], n = L.f[i + 1]; return Math.round(f.y + ((n ? n.y : L.end) - f.y) * clamp((p - f.t) / f.d, 0, 1)); };
const yr = y => y < 0 ? -y + ' BC' : y < 1000 ? 'AD ' + Math.max(y, 1) : '' + y;
const latest = (a, y) => { let r = a[0]; for (const e of a) if (e[0] <= y) r = e; return r; };
const pathOf = f => f.path || (f.path = ringPath(f.p));

/* Drawing */
const cv = $('map'), g = cv.getContext('2d'), lay = document.createElement('canvas'), lg = lay.getContext('2d');
let W = 1, H = 1, dpr = 1, dirty = true;
const user = { k: 1, x: 0, y: 0 };
const size = () => {
  const r = cv.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, 2);
  W = Math.max(1, r.width); H = Math.max(1, r.height);
  cv.width = lay.width = Math.round(W * dpr); cv.height = lay.height = Math.round(H * dpr); dirty = true;
};
const view = (L, p, w, h) => {
  const q = clamp(p, 0, 1) * 240, i = Math.floor(q), a = L.cam[i], b = L.cam[Math.min(240, i + 1)], t = q - i, m = a.map((v, j) => v + (b[j] - v) * t);
  return { cx: m[0], cy: m[1], s: Math.min(w * .7 / Math.exp(m[2]), h * .66 / Math.exp(m[3])) };
};
function landTo(c, s, x0, y0, x1, y1, stroke) {
  if (s < .07) { stroke ? c.stroke(coarse) : c.fill(coarse, 'evenodd'); return; }
  for (const l of land) {
    const b = l.b;
    if (b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1) continue;
    stroke ? c.stroke(l.p) : c.fill(l.p, 'evenodd');
  }
}
// o: {bare, labels, dot, near}
function paint(c, l, w, h, r, L, p, o, U) {
  const V = view(L, p, w, h), s = V.s * U.k, X = w / 2 - V.cx * s + U.x, Y = h / 2 - V.cy * s + U.y;
  const x0 = -X / s, y0 = -Y / s, x1 = (w - X) / s, y1 = (h - Y) / s;
  const reset = k => k.setTransform(r, 0, 0, r, 0, 0), world = k => k.setTransform(r * s, 0, 0, r * s, r * X, r * Y);
  reset(c); c.fillStyle = col.sea; c.fillRect(0, 0, w, h);
  c.lineJoin = 'round';
  world(c);
  if (!o.bare) { c.fillStyle = col.land; landTo(c, s, x0, y0, x1, y1); }
  let N = null;
  if (o.near) {
    for (const n of L.n) if (n.y <= yearAt(L, p)) N = n; N = N || L.n[0];
    lg_clear(l, w, h, r); world(l); l.lineJoin = 'round';
    for (const n of N.n) { n.path = n.path || ringPath(n.p); l.fillStyle = '#c3ccf1'; l.fill(n.path, 'evenodd'); l.strokeStyle = '#fff'; l.lineWidth = 2 / s; l.stroke(n.path); }
    l.globalCompositeOperation = 'destination-in'; l.fillStyle = '#000'; landMask(l, s, x0, y0, x1, y1);
    reset(c); c.drawImage(l.canvas, 0, 0, w, h); world(c);
  }
  // The state: gained land flashes gold, lost land fades out
  const i = at(L, p), f = L.f[i], b = L.f[i - 1], secs = (p - f.t) * SECS, t = b ? clamp(secs / Math.min(.9, f.d * SECS * .95), 0, 1) : 1;
  lg_clear(l, w, h, r); world(l); l.lineJoin = 'round';
  if (b && t < 1) { l.globalAlpha = .75 * (1 - t); l.fillStyle = col.red; l.fill(pathOf(b), 'evenodd'); l.globalAlpha = 1; }
  l.fillStyle = b && t < 1 ? mix(col.gold, col.red, t * t) : col.red; l.fill(pathOf(f), 'evenodd');
  if (b && t < 1) { l.save(); l.clip(pathOf(f), 'evenodd'); l.fillStyle = col.red; l.fill(pathOf(b), 'evenodd'); l.restore(); }
  l.strokeStyle = '#7d1409'; l.lineWidth = 1.6 / s; l.stroke(pathOf(f));
  l.globalCompositeOperation = 'destination-in'; l.fillStyle = '#000'; landMask(l, s, x0, y0, x1, y1);
  l.globalCompositeOperation = 'source-over';
  reset(c); c.drawImage(l.canvas, 0, 0, w, h);
  if (!o.bare) { world(c); c.strokeStyle = 'rgba(13,23,66,.5)'; c.lineWidth = .8 / s; landTo(c, s, x0, y0, x1, y1, true); reset(c); }
  c.textAlign = 'center'; c.textBaseline = 'middle';
  if (N) {
    l.setTransform(1, 0, 0, 1, 0, 0);
    const used = [];
    for (const n of N.n) {
      if (l.isPointInPath(pathOf(f), n.c[0], n.c[1], 'evenodd')) continue; // taken since this snapshot
      const x = n.c[0] * s + X, y = n.c[1] * s + Y, fs = w < 600 ? 12 : 14;
      c.font = `650 ${fs}px Archivo,Arial,sans-serif`;
      const lines = wrap(n.t), tw = Math.max(...lines.map(q => c.measureText(q).width)) + 8, th = lines.length * fs * 1.15;
      const B = [x - tw / 2, y - th / 2, x + tw / 2, y + th / 2];
      if (B[0] < 4 || B[2] > w - 4 || B[1] < 70 || B[3] > h - 6 || used.some(q => q[0] < B[2] && q[2] > B[0] && q[1] < B[3] && q[3] > B[1])) continue;
      used.push(B); c.lineWidth = 3.5; c.strokeStyle = 'rgba(255,255,255,.85)'; c.fillStyle = col.ink;
      lines.forEach((q, k) => { const yy = y + (k - (lines.length - 1) / 2) * fs * 1.15; c.strokeText(q, x, yy); c.fillText(q, x, yy); });
    }
  }
  if (o.dot && o.dot[2]) {
    const x = mx(o.dot[3]) * s + X, y = my(o.dot[2]) * s + Y;
    c.beginPath(); c.arc(x, y, 7, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 3.5; c.strokeStyle = col.ink; c.stroke();
    if (o.labels) { c.font = '800 16px Archivo,Arial,sans-serif'; const far = x + c.measureText(o.dot[1]).width > w - 80, dx = far ? -14 : 14; c.textAlign = far ? 'right' : 'left'; c.lineWidth = 4; c.strokeStyle = '#fff'; c.strokeText(o.dot[1], x + dx, y); c.fillStyle = col.ink; c.fillText(o.dot[1], x + dx, y); }
  }
}
const landMask = (l, s, a, b, c, d) => { // one fill, since destination-in erases outside each shape
  if (s < .07) return l.fill(coarse, 'evenodd');
  const P = new Path2D(); for (const q of land) { const k = q.b; if (!(k[2] < a || k[0] > c || k[3] < b || k[1] > d)) P.addPath(q.p); }
  l.fill(P, 'evenodd');
};
function lg_clear(l, w, h, r) { l.setTransform(r, 0, 0, r, 0, 0); l.globalCompositeOperation = 'source-over'; l.globalAlpha = 1; l.clearRect(0, 0, w, h); }
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => { a = hex(a); b = hex(b); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t))})`; };
const wrap = t => { if (t.length < 15) return [t]; const w = t.split(' '), m = t.length / 2; let a = w.shift(); while (w.length > 1 && (a + ' ' + w[0]).length <= m + 3) a += ' ' + w.shift(); return w.length ? [a, w.join(' ')] : [a]; };

/* Sound */
let ac;
const tone = (f, d = .12, when = 0, type = 'triangle', v = .12) => {
  if (!save.sound) return;
  try {
    ac = ac || new AudioContext(); if (ac.state === 'suspended') ac.resume();
    const o = ac.createOscillator(), a = ac.createGain(), t = ac.currentTime + when;
    o.type = type; o.frequency.value = f; a.gain.setValueAtTime(v, t); a.gain.exponentialRampToValueAtTime(.001, t + d);
    o.connect(a).connect(ac.destination); o.start(t); o.stop(t + d);
  } catch (e) {}
};
const chime = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .3, i * .09));

/* Game state */
const G = { level: 'mixed', mode: 'home', phase: 'demo', id: null, p: 0, far: 0, wrong: 0, tried: [], order: [], i: 0, results: [], streak: 0, bare: false, hold: false, wait: 0, tick: 0, lives: 3, rival: null, moments: [], dur: SECS };
const L = () => borders[G.id], S = () => STATES[G.id];
const film = () => G.phase === 'film';
const pot = () => {
  const base = FULL - (FULL - FLOOR) * G.far;
  return Math.round(base * .75 ** G.wrong * (G.bare ? 1.5 : 1));
};
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const ids = Object.keys(STATES);
const key = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), today = () => key(new Date());
const dailyId = () => { const d = new Date(), n = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); return ids[(n * 4 + 7) % ids.length]; };

function begin(mode, order, bare, more) {
  Object.assign(G, { mode, order, i: 0, results: [], streak: 0, bare, lives: 3, rival: null, challenge: false, moments: [] }, more); $('end').hidden = true;
  body.classList.add('playing'); scrollTo(0, 0); order.slice(0, ROUNDS).forEach(id => need(id).catch(() => {})); round();
}
function start(mode) {
  // States from the last game go to the back of the queue
  const old = save.last || [], pool = shuffle([...LEVELS[save.level]]), all = [...pool.filter(i => !old.includes(i)), ...pool.filter(i => old.includes(i))];
  const order = mode === 'endless' ? all : all.slice(0, ROUNDS);
  save.last = order.slice(0, ROUNDS); store(); G.level = save.level;
  begin(mode, order, mode !== 'year' && $('bare').checked);
}
function awaitMap(id, then) { // shows a waiting state until the borders are here
  const order = G.order; Object.assign(G, { phase: 'load', id: null }); clearFx(); body.classList.remove('film'); $('out').hidden = true; ui(); say('Loading the map');
  need(id).then(() => { if (G.phase === 'load' && G.order === order) then(); }).catch(() => { if (G.phase === 'load' && G.order === order) say('The map did not load. Go back to the start page and try again.', true); });
}
function round() {
  if (G.mode === 'endless' && G.i >= G.order.length) { // a new lap, never the same state twice in a row
    const lap = shuffle([...LEVELS[G.level]]); if (lap[0] === G.order[G.i - 1]) lap.push(lap.shift()); G.order.push(...lap);
  }
  if (!borders[G.order[G.i]]) return awaitMap(G.order[G.i], round);
  clearFx();
  if (G.mode === 'endless') G.order.slice(G.i + 1, G.i + 3).forEach(id => need(id).catch(() => {}));
  if (G.mode === 'year') return yearRound();
  G.dur = G.mode === 'endless' ? Math.max(6, SECS * .93 ** G.i) : SECS;
  Object.assign(G, { id: G.order[G.i], p: 0, far: 0, wrong: 0, tried: [], phase: 'play', wait: .7, tick: 0 });
  Object.assign(user, { k: 1, x: 0, y: 0 });
  body.classList.remove('film'); $('msg').textContent = ''; $('msg').className = ''; $('inp').value = '';
  ui(); say('Watch the red shape. Stop when you know it.'); $('stop').focus({ preventScroll: true });
}
function say(t, bad) { $('msg').textContent = t; $('msg').className = bad ? 'bad' : ''; }
function pause() {
  if (G.phase !== 'play') return;
  G.phase = 'guess'; tone(330, .1); ui(); $('inp').focus({ preventScroll: true });
  say(G.p >= 1 ? 'That was the whole timeline. Name it, or drag the bar back to look again.' : 'The points are frozen while you think. Drag the bar back to look again.');
}
function resume() { if (G.phase !== 'guess') return; G.phase = 'play'; if (G.p >= 1) G.p = 0; ui(); say(''); }
function toFilm() { G.phase = 'film'; G.wait = .4; body.classList.add('film'); if (G.p >= .98) G.p = 0; }

const isLast = () => G.mode === 'endless' ? G.lives < 1 : G.i + 1 >= G.order.length;
function verdict(sum) { // the panel under the map once a round is over
  const o = $('out'), last = isLast(); o.querySelector('h2').textContent = S().name; o.querySelector('.sum').textContent = sum; o.querySelector('.fact').textContent = S().fact;
  btns([[last ? (G.mode === 'daily' ? 'Finish' : 'See your score') : 'Next map', 'primary', last ? end : () => { G.i++; round(); }]]);
}
function finish(won) {
  const bonus = won && !G.wrong ? Math.min(200, 50 * G.streak) : 0, id = G.id;
  G.streak = won && !G.wrong ? G.streak + 1 : 0;
  const pts = (won ? pot() : 0) + bonus, secs = G.far * G.dur, tier = won && !G.wrong ? (G.far <= 4 / SECS ? 2 : G.far <= 8 / SECS ? 1 : 0) : 0;
  G.results.push({ id, pts, far: G.far, won, wrong: G.wrong, tier });
  const a = save.atlas[id] || { best: 0 }; a.best = Math.max(a.best, pts); save.atlas[id] = a;
  const s = save.st[id] || (save.st[id] = { n: 0, won: 0 }); s.n++; if (won) s.won++;
  if (won && !G.wrong && (!save.fast || secs < save.fast.secs)) save.fast = { id, secs };
  let life = '';
  if (G.mode === 'endless') { if (!won) { G.lives--; life = G.lives ? ` ${G.lives === 1 ? 'One life' : G.lives + ' lives'} left.` : ' That was your last life.'; } else if (tier === 2 && G.lives < 3) { G.lives++; life = ' You won a life back.'; } }
  if (G.mode === 'daily') {
    save.daily = { day: today(), pts, far: G.far, won, wrong: G.wrong }; save.days[today()] = pts;
    for (const k of Object.keys(save.days).sort().slice(0, -30)) delete save.days[k];
    if (save.run.last !== today()) save.run = { last: today(), n: run() + 1, max: Math.max(save.run.max, run() + 1) };
  }
  store();
  if (won) cheer(pts, tier, tier === 2 ? 'Lightning find!' : tier ? 'Quick find!' : S().name, tier ? `${S().name}, in ${secs.toFixed(1)} seconds` : 'points');
  else [300, 240, 190].forEach((f, i) => tone(f, .25, i * .14, 'sawtooth', .06));
  verdict((won ? `+${pts} points. You stopped in ${yr(yearAt(L(), G.far))}${bonus ? `, with ${bonus} streak bonus` : ''}.` : 'No points this time. ' + S().years + '.') + life);
  toFilm(); if (won) G.wait = tier ? 3.4 : 1.7; ui();
}

/* Find the year. Only moments with their own neighbour map are used, so the neighbours are right for the date */
const frameOf = (l, k) => l.f.findIndex(f => f.y === l.n[k].y);
const gap = (a, b) => Math.abs(a - b) - (a < 0 !== b < 0 ? 1 : 0); // there is no year 0
function yearRound() {
  const id = G.order[G.i], l = borders[id], ok = l.n.map((_, k) => k).filter(k => { const f = frameOf(l, k); return f > 0 && l.f[f].p.length; });
  if (!ok.includes(G.moments[G.i])) G.moments[G.i] = ok[Math.floor(Math.random() * ok.length)];
  const f = l.f[frameOf(l, G.moments[G.i])];
  Object.assign(G, { id, p: f.t + f.d * .97, far: 1, wrong: 0, tried: [], phase: 'year', wait: 0 }); Object.assign(user, { k: 1, x: 0, y: 0 });
  body.classList.remove('film'); const s = $('ys'); s.min = l.f[0].y; s.max = l.end; s.value = Math.round((l.f[0].y + l.end) / 2);
  $('yq').textContent = `${S().name}: what year is this?`; $('y0').textContent = yr(l.f[0].y); $('y1').textContent = yr(l.end); yearShow(); ui(); say('Look at the borders and the neighbours.'); s.focus({ preventScroll: true });
}
const yearShow = () => { const v = +$('ys').value; $('yv').textContent = yr(v); $('ys').setAttribute('aria-valuetext', yr(v)); };
$('ys').oninput = yearShow;
$('yb').onclick = e => { const d = e.target.dataset.d; if (d) { $('ys').value = +$('ys').value + +d; yearShow(); } };
$('yact').onsubmit = e => {
  e.preventDefault(); if (G.phase !== 'year') return;
  const l = L(), i = at(l, G.p), a = l.f[i].y, b = l.f[i + 1] ? Math.max(a, l.f[i + 1].y - 1) : l.end, v = +$('ys').value || 1, span = l.end - l.f[0].y;
  const off = v < a ? gap(v, a) : v > b ? gap(v, b) : 0, pts = Math.round(1000 * Math.exp(-off / Math.max(6, span * .1))), tier = !off ? 2 : off <= Math.max(2, span * .02) ? 1 : 0;
  G.results.push({ id: G.id, pts, far: pts / 1000, won: true, wrong: 0, tier, off }); G.guess = v;
  save.atlas[G.id] = save.atlas[G.id] || { best: 0 }; const y = save.yr || (save.yr = { n: 0, off: 0 }); y.n++; y.off += off; store();
  const yrs = `${off} year${off === 1 ? '' : 's'}`;
  cheer(pts, tier, tier === 2 ? 'Spot on!' : tier ? 'So close!' : `${yrs} off`, tier === 1 ? `${yrs} off` : tier ? S().name + ', ' + yr(v) : 'points');
  verdict(`+${pts} points. You said ${yr(v)}. These borders held ${a === b ? 'in ' + yr(a) : `from ${yr(a)} to ${yr(b)}`}.`);
  toFilm(); G.wait = tier ? 3.4 : 1.7; ui();
};

/* Challenge codes: mode, coastline, five states, the score to beat and, for years, the moments */
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', NOSCORE = 16383;
const check = n => { let c = 7n; while (n) { c = (c * 31n + (n & 255n)) % 251n; n >>= 8n; } return c; };
function encode(g, score) {
  let n = g.mode === 'year' ? 1n : 0n; const put = (v, b) => { n = (n << BigInt(b)) | BigInt(v); };
  put(g.bare ? 1 : 0, 1); for (const id of g.order) put(ids.indexOf(id), 7); put(Math.min(score, NOSCORE - 1), 14);
  if (g.mode === 'year') for (const m of g.moments) put(m, 4);
  n = (n << 8n) | check(n);
  let s = ''; for (let i = g.mode === 'year' ? 16 : 12; i--;) { s = B32[Number(n & 31n)] + s; n >>= 5n; }
  return s.match(/.{4}/g).join('-');
}
function decode(s) {
  const m = s.match(/\w{4}(-\w{4}){2,3}(?!\w)/); if (m) s = m[0]; // the whole challenge message can be pasted
  s = s.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
  if (s.length !== 12 && s.length !== 16 || [...s].some(c => !B32.includes(c))) return null;
  let n = 0n; for (const c of s) n = (n << 5n) | BigInt(B32.indexOf(c));
  const c = n & 255n; n >>= 8n; if (check(n) !== c) return null;
  const take = b => { const v = Number(n & ((1n << BigInt(b)) - 1n)); n >>= BigInt(b); return v; }, year = s.length === 16, moments = [];
  if (year) for (let i = 0; i < 5; i++) moments.unshift(take(4));
  const rival = take(14), order = []; for (let i = 0; i < 5; i++) order.unshift(ids[take(7)]);
  const bare = !!take(1); if (order.includes(undefined) || take(2) !== (year ? 1 : 0)) return null;
  return { mode: year ? 'year' : 'classic', order, bare, rival, moments };
}
$('ctog').onclick = () => { const f = $('cform'); f.hidden = !f.hidden; $('ctog').setAttribute('aria-expanded', !f.hidden); if (!f.hidden) $('cin').focus(); };
$('cform').onsubmit = e => {
  e.preventDefault(); const c = decode($('cin').value); if (!c) { $('cmsg').textContent = 'That code does not work. Check that every character is there.'; return; }
  $('cmsg').textContent = ''; $('cin').value = ''; begin(c.mode, c.order, c.bare, { rival: c.rival, moments: c.moments, challenge: true });
};
function btns(list) {
  const d = $('out').querySelector('.btns'); d.textContent = '';
  for (const [t, c, f] of list) { const b = document.createElement('button'); b.textContent = t; b.className = c; b.onclick = f; d.append(b); }
  d.firstChild.focus({ preventScroll: true });
}
function watch(id) { // atlas playback
  if (!borders[id]) { G.mode = 'atlas'; G.order = [id]; body.classList.add('playing'); scrollTo(0, 0); return awaitMap(id, () => watch(id)); }
  Object.assign(G, { mode: 'atlas', id, p: 0, far: 1, bare: false, order: [id], i: 0 }); Object.assign(user, { k: 1, x: 0, y: 0 });
  body.classList.add('playing'); scrollTo(0, 0); $('msg').textContent = '';
  const o = $('out'); o.querySelector('h2').textContent = S().name; o.querySelector('.sum').textContent = S().years; o.querySelector('.fact').textContent = S().fact;
  toFilm(); ui(); btns([['Back to the atlas', 'primary', () => { home(); document.querySelector('.atl').scrollIntoView(); }]]);
}
function guess(name) {
  const mine = S().name;
  if (name === mine) return finish(true);
  G.tried.push(name); G.wrong++; $('inp').value = ''; list();
  tone(180, .22, 0, 'sawtooth', .07);
  if (G.wrong >= MAX_WRONG) return finish(false);
  const opened = ['the year', 'the capital', 'the neighbours'][G.wrong - 1], left = MAX_WRONG - G.wrong;
  $('guess').classList.remove('shake'); void $('guess').offsetWidth; $('guess').classList.add('shake');
  ui(); hint(name); say(`Not ${name}. New hint: ${opened}. ${left === 1 ? 'One guess' : left + ' guesses'} left.`, true); $('inp').focus({ preventScroll: true });
}
/* Big moments: a new hint, a right answer, a fast one */
let later = 0, bits = [], rings = [], count = null;
const fx = $('fx'), fg = fx.getContext('2d');
function clearFx() { clearTimeout(later); bits = []; rings = []; count = null; $('reveal').hidden = $('cheer').hidden = fx.hidden = true; $('stage').classList.remove('miss'); }
function hint(name) {
  clearFx(); const y = yearAt(L(), G.p), cap = latest(S().capitals, y), i = G.wrong - 1;
  const box = document.createElement('div'), no = document.createElement('p'), lab = document.createElement('p'), big = document.createElement('b');
  no.className = 'no'; no.textContent = `Not ${name}`; lab.textContent = ['Hint: the year on the map is', cap[4] ? 'Hint: the capital' : 'Hint: the capital is', 'Last hint'][i];
  big.textContent = [yr(y), cap[4] || cap[1], 'See the neighbours'][i]; if (i === 1 && cap[4]) big.style.fontSize = 'clamp(24px,4vw,44px)';
  box.append(no, lab, big); $('reveal').replaceChildren(box); $('reveal').hidden = false; void $('stage').offsetWidth; $('stage').classList.add('miss');
  const li = $('hints').children[i]; li.classList.add('new');
  [392, 494, 587].forEach((f, k) => tone(f, .18, .25 + k * .08)); later = setTimeout(clearFx, 2200);
}
function cheer(pts, tier, title, sub) {
  clearFx(); const E = $('cheer'), [h, b, p] = E.firstElementChild.children;
  E.className = tier ? 'fast' : ''; h.textContent = title; p.textContent = sub; b.textContent = calm.matches ? pts : 0;
  E.hidden = false; E.firstElementChild.replaceWith(E.firstElementChild); if (!calm.matches) count = { b, pts, t: 0, d: tier ? 1.1 : .7 };
  chime();
  if (tier) {
    [[1047, .4], [1319, .48], [1568, .56], [2093, .7]].slice(0, tier + 2).forEach(([f, w]) => tone(f, .5, w)); tone(98, .6, 0, 'sine', .3);
    if (!calm.matches) {
      fx.hidden = false; fx.width = Math.round(W * dpr); fx.height = Math.round(H * dpr);
      const n = tier === 2 ? 220 : 90, cols = [col.gold, col.red, '#fff', '#7fa0ff'];
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = (.35 + Math.random()) * Math.max(W, H) * .85; bits.push({ x: W / 2, y: H / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v - H * .25, r: Math.random() * 6, w: (Math.random() - .5) * 14, s: 6 + Math.random() * 9, c: cols[i % 4], life: 1.8 + Math.random() * 1.2 }); }
      for (let i = 0; i < tier * 2; i++) rings.push({ t: -i * .16 });
    }
  }
  later = setTimeout(clearFx, tier ? 3400 : 1700);
}
function fxStep(dt) {
  if (count) { count.t += dt; const k = clamp(count.t / count.d, 0, 1); count.b.textContent = Math.round(count.pts * (1 - (1 - k) ** 3)); if (k === 1) count = null; }
  if (fx.hidden) return;
  fg.setTransform(dpr, 0, 0, dpr, 0, 0); fg.clearRect(0, 0, W, H);
  for (const r of rings) { r.t += dt; if (r.t < 0 || r.t > .9) continue; fg.beginPath(); fg.arc(W / 2, H / 2, r.t / .9 * Math.hypot(W, H) * .55, 0, 7); fg.lineWidth = 26 * (1 - r.t / .9); fg.strokeStyle = col.gold; fg.globalAlpha = 1 - r.t / .9; fg.stroke(); }
  for (const q of bits) {
    q.life -= dt; if (q.life <= 0) continue;
    const drag = Math.exp(-2.6 * dt); q.vx *= drag; q.vy = q.vy * drag + 620 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.r += q.w * dt;
    fg.save(); fg.globalAlpha = Math.min(1, q.life * 2); fg.translate(q.x, q.y); fg.rotate(q.r); fg.scale(1, Math.cos(q.r * 1.7)); fg.fillStyle = q.c; fg.fillRect(-q.s / 2, -q.s / 3, q.s, q.s * .66); fg.restore();
  }
}
$('cheer').onclick = () => { clearFx(); G.wait = 0; };
const RANKS = [[4600, 'Royal cartographer'], [3700, 'Surveyor'], [2600, 'Border guard'], [1400, 'Caravan guide'], [0, 'Lost traveller']];
const MODES = { classic: 'Five maps', endless: 'Endless', year: 'Find the year' }, num = n => n.toLocaleString('en');
const bestKey = (m, l) => m === 'classic' ? l : m + '-' + l;
const total = () => G.results.reduce((a, r) => a + r.pts, 0);
function end() {
  const sum = total(), daily = G.mode === 'daily', E = $('end'), named = G.results.filter(r => r.won).length, lv = LV[G.level][0];
  let sub;
  if (daily) sub = `${run() === 1 ? 'Day one of a new streak' : run() + ' days in a row'}. A new map arrives at midnight.`;
  else {
    save.games.push({ m: G.mode, l: G.challenge ? 'challenge' : G.level, pts: sum, n: G.mode === 'endless' ? named : G.results.length, d: today() });
    save.games = Object.keys(MODES).flatMap(m => save.games.filter(g => g.m === m).sort((a, b) => b.pts - a.pts).slice(0, 10));
    const k = bestKey(G.mode, G.level), old = save.bests[k] || 0;
    if (G.challenge) sub = sum > G.rival ? `You beat ${num(G.rival)} by ${num(sum - G.rival)}.` : sum === G.rival ? 'A draw, to the point.' : `${num(G.rival - sum)} short of the ${num(G.rival)} you had to beat.`;
    else if (sum > old) { save.bests[k] = sum; sub = `Your best score on ${lv} so far.`; } else sub = `Your best on ${lv} is ${num(old)}.`;
    store();
  }
  E.querySelector('h2').textContent = daily ? 'Daily map done' : G.challenge ? (sum > G.rival ? 'Challenge won' : sum === G.rival ? 'Challenge drawn' : 'Challenge lost') : G.mode === 'endless' ? `You named ${named} map${named === 1 ? '' : 's'}` : G.mode === 'year' ? 'Find the year' : RANKS.find(r => sum >= r[0])[1];
  E.querySelector('.big').textContent = num(sum); E.querySelector('.sub').textContent = sub;
  const R = $('rows'); R.textContent = '';
  for (const r of G.results) {
    const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('i'), u = document.createElement('u'), c = document.createElement('span');
    a.textContent = STATES[r.id].name + (r.off ? `, ${r.off} off` : ''); if (r.tier === 2) { const z = document.createElement('em'); z.textContent = r.off === 0 ? 'Spot on' : 'Lightning'; a.append(' ', z); } u.style.width = r.far * 100 + '%'; b.title = r.off === undefined ? `Watched ${Math.round(r.far * 100)}%` : `${r.pts} of 1,000 points`; b.append(u); c.textContent = r.won ? r.pts : 'Missed'; li.append(a, b, c); R.append(li);
  }
  $('cbox').hidden = daily || G.mode === 'endless'; if (!$('cbox').hidden) $('code').textContent = encode(G, sum); $('csend').textContent = 'Copy challenge';
  $('again').textContent = G.mode === 'endless' ? 'Try again' : 'Play five more'; $('again').hidden = daily;
  $('share').textContent = 'Copy result'; E.hidden = false; E.scrollTop = 0; (daily ? $('ehome') : $('again')).focus({ preventScroll: true }); G.phase = 'over';
}
const copy = async (b, text) => { try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch (e) { b.textContent = 'Copying is blocked here'; } };
$('csend').onclick = () => copy($('csend'), `I scored ${num(total())} on Borderflux${G.mode === 'year' ? ' (Find the year)' : ''}. Same five maps, can you beat me?\nChallenge code: ${$('code').textContent}`);
const shareText = () => {
  const sq = r => r.off !== undefined ? (r.tier === 2 ? '🎯' : r.pts > 600 ? '🟩' : r.pts > 250 ? '🟨' : '🟥') : !r.won ? '🟥' : r.wrong ? '🟨' : r.tier === 2 ? '⚡' : '🟩';
  const sum = total(), bar = G.results.map(sq).join('');
  return G.mode === 'daily' ? `Borderflux daily, ${today()}\n${bar} ${sum} points, watched ${Math.round(G.results[0].far * 100)}%` : `Borderflux, ${MODES[G.mode]}${G.challenge ? '' : ', ' + LV[G.level][0]}: ${sum.toLocaleString('en')} points\n${bar}`;
};
function demo(id, p) { // the unnamed map on the start page
  G.phase = 'idle';
  need(id).then(() => { if (G.mode !== 'home') return; Object.assign(G, { phase: 'demo', id, p, wait: 0 }); Object.assign(user, { k: 1, x: 0, y: 0 }); dirty = true; }).catch(() => {});
}
function home() {
  $('end').hidden = true; body.classList.remove('playing', 'film');
  clearFx(); Object.assign(G, { mode: 'home', bare: false, order: [] }); demo(ids[Math.floor(Math.random() * ids.length)], calm.matches ? .5 : .12);
  level();
  const d = save.daily.day === today(); $('dsub').textContent = d ? `Done: ${save.daily.pts}. ${run()}-day streak` : run() ? `Keep your ${run()}-day streak` : 'One try a day';
  $('bd').disabled = d; tiles(); board();
}
// The streak still stands if the last daily was today or yesterday
const back = n => { const d = new Date(); d.setDate(d.getDate() - n); return key(d); };
const run = () => save.run.last === back(0) || save.run.last === back(1) ? save.run.n : 0;
let tab = 'classic';
function board() {
  const el = (n, x) => { const e = document.createElement(n); if (x !== undefined) e.textContent = x; return e; };
  const st = Object.entries(save.st), n = st.reduce((a, s) => a + s[1].n, 0), won = st.reduce((a, s) => a + s[1].won, 0), any = n || save.games.length || save.yr || save.run.last;
  $('board').hidden = !any; $('nob').hidden = !!any; if (!any) return;
  $('fig').replaceChildren(...[
    [n ? Math.round(won / n * 100) + '%' : '0', 'of maps named', n ? `${won} of ${n}` : 'None played yet'],
    [save.fast ? save.fast.secs.toFixed(1) + ' s' : '–', 'fastest find', save.fast ? STATES[save.fast.id].name : 'Name one on the first try'],
    [run(), run() === 1 ? 'day streak' : 'days in a row', `Longest: ${save.run.max}`],
    [save.yr ? Math.round(save.yr.off / save.yr.n) : '–', 'years off, on average', save.yr ? `${save.yr.n} dates guessed` : 'Play Find the year'],
  ].map(([b, s, m]) => { const d = el('div'); d.append(el('b', b), el('span', s), el('small', m)); return d; }));
  $('bt').replaceChildren(...Object.entries(MODES).map(([m, s]) => { const b = el('button', s); b.setAttribute('aria-pressed', m === tab); b.onclick = () => { tab = m; board(); }; return b; }));
  const G10 = save.games.filter(g => g.m === tab);
  $('top10').replaceChildren(...(G10.length ? G10.map((g, i) => {
    const li = el('li'), s = el('span', g.l === 'challenge' ? 'Challenge' : LV[g.l][0]), d = g.d ? new Date(g.d + 'T12:00').toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Earlier';
    s.append(' ', el('small', (tab === 'endless' ? `${g.n} named, ` : '') + d)); li.append(el('i', i + 1), s, el('b', num(g.pts))); return li;
  }) : [el('li')].map(li => { li.style.display = 'block'; li.textContent = 'No games in this mode yet.'; return li; })));
  const days = Array.from({ length: 14 }, (_, i) => back(13 - i));
  $('days').replaceChildren(...days.map(d => { const li = el('li'), v = save.days[d]; if (v !== undefined) { li.className = 'on'; li.style.height = 12 + clamp(v / 10, 0, 100) * .88 + '%'; } li.title = d + (v === undefined ? ', not played' : `, ${v} points`); return li; }));
  $('dnote').textContent = `Played ${days.filter(d => save.days[d] !== undefined).length} of the last 14 days.`;
  const bad = st.filter(s => s[1].n > s[1].won).sort((a, b) => (b[1].n - b[1].won) - (a[1].n - a[1].won) || a[1].won - b[1].won).slice(0, 5);
  $('miss').replaceChildren(...(bad.length ? bad.map(([id, s]) => { const li = el('li', `${STATES[id].name}: missed ${s.n - s.won} of ${s.n}`), d = el('div'), u = el('u'); u.style.width = (s.n - s.won) / s.n * 100 + '%'; d.append(u); li.append(d); return li; }) : [el('li', 'None so far.')]));
}
function tiles() {
  const T = $('tiles'), found = ids.filter(i => save.atlas[i]), rest = ids.length - found.length; T.textContent = '';
  $('atxt').textContent = `${found.length} of ${ids.length} found. ${rest ? 'Play a map to open it here, then watch its history with years, capitals and events.' : 'You have opened them all.'}`;
  $('left').replaceChildren(...Array.from({ length: rest }, () => { const li = document.createElement('li'); li.textContent = '?'; return li; }));
  for (const id of found) {
    const a = save.atlas[id], b = document.createElement('button'), c = document.createElement('canvas'), s = document.createElement('span'), m = document.createElement('small');
    s.textContent = STATES[id].name; m.textContent = (a.best ? `Best ${a.best}. ` : '') + 'Watch'; s.append(m); b.append(c, s); b.onclick = () => watch(id); T.append(b);
    if (!covers[id]) continue;
    const t = document.createElement('canvas'); c.width = t.width = 480; c.height = t.height = 360;
    paint(c.getContext('2d'), t.getContext('2d'), 480, 360, 1, covers[id], 0, { bare: false }, { k: 1.1, x: 0, y: 0 });
  }
}

/* Interface */
function ui() {
  const ph = G.phase, F = film();
  $('stop').hidden = ph !== 'play'; $('guess').hidden = $('resume').hidden = $('skip').hidden = ph !== 'guess';
  const Y = ph === 'year', E = G.mode === 'endless';
  $('yact').hidden = !Y; $('meter').hidden = Y || (ph === 'load' && G.mode === 'year'); $('act').hidden = F || Y; $('msg').hidden = F; $('out').hidden = !F; $('pts').hidden = F;
  $('rnd').textContent = E ? `Map ${G.i + 1}` : G.mode === 'classic' || G.mode === 'year' ? `Map ${G.i + 1} of ${G.order.length}` : G.mode === 'daily' ? 'Daily map' : 'Atlas';
  const sum = total(), T = $('tot'); T.textContent = '';
  $('life').textContent = E ? '♥'.repeat(G.lives) + '♡'.repeat(3 - G.lives) : ''; $('life').setAttribute('aria-label', E ? `${G.lives} lives` : ''); $('life').hidden = !E;
  if (MODES[G.mode]) { const b = document.createElement('b'); b.textContent = sum.toLocaleString('en'); T.append(b, ' points'); }
  $('strk').textContent = MODES[G.mode] ? (G.challenge ? `Score to beat: ${num(G.rival)}` : E ? `${LV[G.level][0]}, ${G.dur.toFixed(0)}-second maps` : LV[G.level][0]) + (G.streak > 1 ? `, streak ${G.streak}` : '') : '';
  $('snd').textContent = save.sound ? 'Sound on' : 'Sound off'; $('snd').setAttribute('aria-pressed', save.sound);
  const H = $('hints'); H.textContent = '';
  const mk = $('mk'); mk.hidden = !(F && G.mode === 'year');
  if (!mk.hidden) { const l = L(); let i = l.f.length - 1; while (i > 0 && l.f[i].y > G.guess) i--; const f = l.f[i], q = f.t + f.d * clamp((G.guess - f.y) / (((l.f[i + 1] || { y: l.end }).y - f.y) || 1), 0, 1); mk.style.left = q * 100 + '%'; mk.className = q > .8 ? 'r' : ''; }
  if (!F && !Y && G.mode !== 'year') ['Year', 'Capital', 'Neighbours'].forEach((t, i) => {
    const li = document.createElement('li'); li.textContent = t;
    if (L() && G.wrong > i) { li.className = 'on'; const b = document.createElement('b'); b.id = 'h' + i; li.append(b); if (i === 2) b.textContent = 'On the map'; }
    else li.append(': locked');
    H.append(li);
  });
  live(); dirty = true;
}
function live() { // everything that follows the playhead
  if (G.mode === 'home' || !L()) return;
  const y = yearAt(L(), G.p), cap = latest(S().capitals, y), set = (e, t) => { if (e && e.textContent !== t) e.textContent = t; };
  $('head').style.left = G.p * 100 + '%';
  $('done').style.width = G.p * 100 + '%'; $('spent').style.width = (film() ? 0 : G.far * 100) + '%';
  if (!G.hold) $('bar').value = Math.round(G.p * 1000);
  $('bar').setAttribute('aria-valuetext', film() || G.wrong ? yr(y) : Math.round(G.p * 100) + '% of the timeline');
  set($('pts').firstElementChild, '' + pot());
  set($('h0'), yr(y)); set($('h1'), cap[4] || cap[1]);
  if (film()) { set($('when').children[0], yr(y)); set($('when').children[1], latest(S().events, y)[1]); }
}
const norm = s => s.toLowerCase().replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const NAMES = [...ids.map(i => ({ n: STATES[i].name, k: [STATES[i].name, ...STATES[i].alias].map(norm) })), ...DECOYS.map(n => ({ n, k: [norm(n)] }))].sort((a, b) => a.n.localeCompare(b.n));
let sel = 0, opts = [];
const exact = q => { q = norm(q); return q && NAMES.find(o => o.k.includes(q)); };
function list() {
  const q = norm($('inp').value), rank = o => Math.min(...o.k.map(k => k === q ? 0 : k.startsWith(q) ? 1 : k.includes(' ' + q) ? 2 : k.includes(q) ? 3 : 9));
  opts = q ? NAMES.filter(o => !G.tried.includes(o.n) && rank(o) < 9).sort((a, b) => rank(a) - rank(b)).slice(0, 7) : [];
  sel = 0; drawList();
}
function drawList() {
  const U = $('list'); U.textContent = ''; const show = opts.length && !(opts.length === 1 && opts[0].n === $('inp').value);
  U.hidden = !show; $('inp').setAttribute('aria-expanded', !!show);
  opts.forEach((o, i) => { const li = document.createElement('li'); li.textContent = o.n; li.id = 'o' + i; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', i === sel); li.onpointerdown = e => { e.preventDefault(); pick(o); }; U.append(li); });
  show ? $('inp').setAttribute('aria-activedescendant', 'o' + sel) : $('inp').removeAttribute('aria-activedescendant');
}
const pick = o => { $('inp').value = o.n; opts = []; drawList(); $('inp').focus({ preventScroll: true }); };
$('inp').oninput = list;
$('inp').onkeydown = e => {
  if (!opts.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : opts.length - 1)) % opts.length; drawList(); }
  if (e.key === 'Escape') { opts = []; drawList(); e.stopPropagation(); }
  if (e.key === 'Enter' && !$('list').hidden && !exact($('inp').value)) { e.preventDefault(); pick(opts[sel]); }
};
$('guess').onsubmit = e => {
  e.preventDefault(); const o = exact($('inp').value); opts = []; drawList();
  if (!o) return say($('inp').value ? 'Pick a state from the list. That one costs you nothing.' : 'Type the name of a state first.', true);
  if (G.tried.includes(o.n)) return say(`You already tried ${o.n}.`, true);
  guess(o.n);
};
$('stop').onclick = pause; $('resume').onclick = resume; $('skip').onclick = () => finish(false);
$('b5').onclick = () => start('classic'); $('be').onclick = () => start('endless'); $('by').onclick = () => start('year');
$('again').onclick = () => start(G.mode);
const level = () => {
  document.querySelector(`#lv [value=${save.level}]`).checked = true; $('lvt').textContent = LV[save.level][1] + '.';
  const b = save.bests[save.level]; if (ready) { const s = (m, e) => { const v = save.bests[bestKey(m, save.level)]; return v ? 'Best ' + num(v) : e; }; $('best').textContent = b ? 'Best ' + num(b) : 'About four minutes'; $('esub').textContent = s('endless', 'Three lives'); $('ysub').textContent = s('year', 'Date the borders'); }
};
$('lv').onchange = e => { save.level = e.target.value; store(); level(); };
$('bd').onclick = () => begin('daily', [dailyId()], $('bare').checked);
$('quit').onclick = $('ehome').onclick = home;
$('snd').onclick = () => { save.sound = !save.sound; store(); ui(); tone(520); };
$('share').onclick = () => copy($('share'), shareText());
const bar = $('bar');
bar.oninput = () => { // rewinding is free, but nobody can look ahead
  let v = bar.value / 1000; if (!film() && v > G.far) { v = G.far; bar.value = v * 1000; }
  G.p = v; live(); dirty = true;
};
bar.onpointerdown = () => { G.hold = true; };
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => { G.hold = false; });
addEventListener('keydown', e => {
  if (!body.classList.contains('playing') || !$('end').hidden) return;
  if (e.key === ' ' && G.phase === 'play' && !(e.target.closest && e.target.closest('#top,#zoom'))) { e.preventDefault(); pause(); }
});
addEventListener('keyup', e => { if (e.key === ' ' && e.target.id === 'stop') e.preventDefault(); });

/* Map panning and zooming */
const ptr = new Map(); let pinch = 0;
const zoom = (f, x = W / 2, y = H / 2) => { const k = clamp(user.k * f, .25, 8); f = k / user.k; user.x = (x - W / 2) * (1 - f) + user.x * f; user.y = (y - H / 2) * (1 - f) + user.y * f; user.k = k; dirty = true; };
cv.onpointerdown = e => { if (G.mode === 'home') return; cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.offsetX, e.offsetY]); pinch = 0; };
cv.onpointermove = e => {
  const o = ptr.get(e.pointerId); if (!o) return;
  const n = [e.offsetX, e.offsetY];
  if (ptr.size === 1) { user.x += n[0] - o[0]; user.y += n[1] - o[1]; }
  ptr.set(e.pointerId, n);
  if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; }
  dirty = true;
};
cv.onpointerup = cv.onpointercancel = e => { ptr.delete(e.pointerId); pinch = 0; };
cv.addEventListener('wheel', e => { if (G.mode === 'home') return; e.preventDefault(); zoom(Math.exp(-e.deltaY * .0015), e.offsetX, e.offsetY); }, { passive: false });
$('zi').onclick = () => zoom(1.5); $('zo').onclick = () => zoom(1 / 1.5); $('zr').onclick = () => { Object.assign(user, { k: 1, x: 0, y: 0 }); dirty = true; };

/* Clock */
let last = 0;
function step(now) {
  requestAnimationFrame(step);
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  fxStep(dt);
  if (!ready || !L()) return;
  const run = G.phase === 'play' || G.phase === 'film' || (G.phase === 'demo' && !calm.matches);
  if (run && !G.hold) {
    if (G.wait > 0) G.wait -= dt;
    else if (G.p < 1) {
      G.p = Math.min(1, G.p + dt / (G.phase === 'play' ? G.dur : FILM_SECS));
      if (G.phase === 'play') {
        G.far = Math.max(G.far, G.p);
        const k = Math.floor(G.p * SECS); if (k > G.tick) { G.tick = k; tone(G.p > .6 ? 260 : 200, .05, 0, 'sine', .05); }
      }
      dirty = true; live();
      if (G.p >= 1) { if (G.phase === 'play') pause(); else if (G.phase === 'demo') { demo(ids[(ids.indexOf(G.id) + 4) % ids.length], 0); } }
    }
  }
  if (dirty) {
    dirty = false; const F = film(), hint = G.mode !== 'home', y = yearAt(L(), G.p);
    paint(g, lg, W, H, dpr, L(), G.p, { bare: G.bare && !F, labels: F, near: F || G.phase === 'year' || (hint && G.wrong > 2), dot: F || (hint && G.wrong > 1) ? latest(S().capitals, y) : null }, user);
  }
}

/* Keep a running game across page updates */
self.claude?.hot?.snapshot(() => ({ mode: G.mode, order: G.order, i: G.results.length, results: G.results, streak: G.streak, bare: G.bare, level: G.level, lives: G.lives, rival: G.rival, challenge: G.challenge, moments: G.moments }));
const boot = d => {
  d = d || {};
  if (MODES[d.mode] && d.order && (d.mode === 'endless' ? d.lives > 0 : d.i < d.order.length)) { Object.assign(G, { mode: d.mode, lives: d.lives ?? 3, rival: d.rival ?? null, challenge: !!d.challenge, moments: d.moments || [], order: d.order, i: d.i, results: d.results, streak: d.streak, bare: d.bare, level: LV[d.level] ? d.level : 'mixed' }); body.classList.add('playing'); round(); }
  else home();
};
const obs = new ResizeObserver(size); obs.observe($('stage'));
document.fonts?.ready.then(() => { dirty = true; if (ready && G.mode === 'home') tiles(); });
for (const b of ['b5', 'be', 'by', 'bd']) $(b).disabled = true; $('best').textContent = 'Loading the map';
Promise.all(['land.json', 'covers.json'].map(u => fetch(u).then(r => { if (!r.ok) throw r.status; return r.json(); }))).then(([a, b]) => {
  land = a.map(r => { let x = 0, y = 0, q = [1e9, 1e9, -1e9, -1e9]; const o = r[0]; for (let i = 0; i < o.length; i += 2) { x += o[i]; y += o[i + 1]; q = [Math.min(q[0], x), Math.min(q[1], y), Math.max(q[2], x), Math.max(q[3], y)]; } return { b: q, p: ringPath(r) }; });
  coarse = ringPath(a.flat().filter(r => r.length > 12), 14);
  for (const s of b) { const c = { end: 0, n: [], f: [{ y: 0, w: 1, b: s.b, p: s.p }] }; prep(c); covers[s.id] = c; }
  ready = true; for (const b of ['b5', 'be', 'by']) $(b).disabled = false; size();
  tiles();
  const h = self.claude?.hot; h?.ready ? h.ready(boot) : boot(h?.data);
  requestAnimationFrame(step);
}).catch(() => { $('best').textContent = 'The map did not load. Reload the page.'; });
}
