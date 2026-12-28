import { Game, MUTATIONS, LAWS, autopilot, coresFor, headStart } from './sim.js';
import { Painter } from './draw.js';
import { fmtLog, fmtSize, rankName, scaleName } from './format.js';
import { sound } from './sound.js';

const $ = id => document.getElementById(id);
const KEY = 'ever-scale-1';
const LEAP = 1.5;

// ---- saved progress ------------------------------------------------------
const blank = { best: 0, cores: 0, runs: 0, run: null, muted: false };
let save = { ...blank };
try { save = { ...blank, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* play on without a save */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage is off */ } };

const paint = new Painter($('c'));
let game, mode, leapT = 0, clock = 0;         // mode: title | play | leap | pick | rest | end
sound.on = !save.muted;

function show(id) {
  for (const s of document.querySelectorAll('.sheet')) s.hidden = s.id !== id;
  $('hud').hidden = id === 'title' || id === 'end';
}
let toastTimer;
function toast(text) {
  $('toast').textContent = text; $('toast').classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 1900);
}
const cap = s => s[0].toUpperCase() + s.slice(1);

// ---- screens -------------------------------------------------------------
function title() {
  mode = 'title'; show('title');
  game = new Game({ tier: 0, reach: paint.reach });
  $('go').textContent = save.run ? `Continue as ${scaleName(save.run.tier)}` : 'Play';
  const n = headStart(save.best);
  $('skip').hidden = !(save.run || n > 0);
  $('skip').textContent = n > 0 ? `New run from ${scaleName(n)}` : 'New run';
  if (save.best) $('record').textContent = `Biggest so far: ${scaleName(save.best)}, scale ${(save.best + 1).toLocaleString('en-US')}`;
}
function start(opts) {
  // Leaving a run for a new one still pays out what it earned.
  if (save.run && !opts.saved) { save.cores += coresFor(save.run); save.runs++; }
  sound.wake();
  game = new Game({ cores: save.cores, reach: paint.reach, ...opts });
  paint.clear(); save.run = game.save(); store();
  mode = 'play'; show(null); enter();
}
function enter() {
  $('law').textContent = game.law === 'calm' ? '' : `${LAWS[game.law].name}: ${LAWS[game.law].text}`;
  toast(cap(scaleName(game.tier)));
}

const ART = {
  spines: '<path d="M26 3l6 14 14-6-6 14 9 9-15 1-1 14-10-10-11 7 3-14-13-6 13-6-4-14 12 6z" fill="#ef3e36"/><circle cx="26" cy="26" r="10" fill="#1b1420"/>',
  frenzy: '<g fill="#ef3e36"><circle cx="9" cy="26" r="5"/><circle cx="23" cy="26" r="6"/></g><circle cx="40" cy="26" r="9" fill="#1b1420"/>',
  volley: '<g fill="#ef3e36"><circle cx="40" cy="8" r="6"/><circle cx="45" cy="26" r="6"/><circle cx="40" cy="44" r="6"/></g><circle cx="15" cy="26" r="11" fill="#1b1420"/>',
  hide: '<circle cx="26" cy="26" r="22" fill="#e6b45c"/><circle cx="26" cy="26" r="13" fill="#1b1420"/>',
  gut: '<path d="M26 26L46 13A24 24 0 1 0 46 39z" fill="#1b1420"/><circle cx="43" cy="26" r="6" fill="#ef3e36"/>',
  pull: '<g fill="none" stroke="#ef3e36" stroke-width="4"><circle cx="26" cy="26" r="22" stroke-dasharray="16 7"/><circle cx="26" cy="26" r="14" stroke-dasharray="10 5"/></g><circle cx="26" cy="26" r="7" fill="#1b1420"/>',
  fins: '<path d="M4 8q16 4 18 18Q20 40 4 44q8-18 0-36z" fill="#ef3e36"/><ellipse cx="33" cy="26" rx="16" ry="12" fill="#1b1420"/>',
  moons: '<circle cx="26" cy="26" r="19" fill="none" stroke="#e6b45c" stroke-width="3"/><circle cx="26" cy="26" r="9" fill="#1b1420"/><circle cx="26" cy="7" r="6" fill="#ef3e36"/><circle cx="26" cy="45" r="6" fill="#ef3e36"/>',
  leech: '<path d="M26 5q17 21 17 30a17 14 0 0 1-34 0Q9 26 26 5z" fill="#ef3e36"/><path d="M26 27v14M19 34h14" stroke="#fff" stroke-width="5"/>',
  burst: '<g stroke="#ef3e36" stroke-width="5" stroke-linecap="round"><path d="M26 4v8M26 40v8M4 26h8M40 26h8M10 10l6 6M36 36l6 6M42 10l-6 6M16 36l-6 6"/></g><circle cx="26" cy="26" r="9" fill="#1b1420"/>',
};
function offer() {
  mode = 'pick';
  const law = LAWS[game.nextLaw];
  $('pickname').textContent = `Now the size of ${scaleName(game.tier + 1)}`;
  $('picknote').textContent = `Next world: ${law.name}. ${law.text} Choose a mutation.`;
  $('cards').innerHTML = game.offer.map(({ key, rank }, i) => `<button class="card" data-i="${i}"><svg viewBox="0 0 52 52" aria-hidden="true">${ART[key]}</svg><b>${MUTATIONS[key].name}${rank > 1 ? ` <em>${rankName(rank)}</em>` : ''}</b><span>${MUTATIONS[key].text(rank)}</span></button>`).join('');
  // A thumb still steering must not pick a card by accident.
  $('cards').classList.add('wait'); setTimeout(() => $('cards').classList.remove('wait'), 450);
  show('pick');
}
function choose(i) {
  if (mode !== 'pick' || !game.offer[i] || $('cards').classList.contains('wait')) return;
  game.leap(game.offer[i]); paint.clear();
  save.best = Math.max(save.best, game.tier); save.run = game.save(); store();
  mode = 'play'; show(null); enter();
}
function rest() {
  if (mode !== 'play') return;
  mode = 'rest'; stopStick();
  const pw = game.power, rows = [
    ['Scale', (game.tier + 1).toLocaleString('en-US')], ['Damage', fmtLog(pw.dmg)], ['Toughness', fmtLog(pw.armor)],
    ['Cores (permanent)', save.cores.toLocaleString('en-US')],
    ...Object.entries(game.taken).map(([k, n]) => [MUTATIONS[k].name, rankName(n)]),
  ];
  $('stats').innerHTML = rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  $('mute').textContent = sound.on ? 'Turn sound off' : 'Turn sound on';
  show('rest');
}
function over() {
  mode = 'end'; stopStick();
  const gained = coresFor(game), record = game.tier >= save.best && game.tier > 0;
  save.cores += gained; save.runs++; save.best = Math.max(save.best, game.tier); save.run = null; store();
  $('endname').textContent = `Eaten at the size of ${scaleName(game.tier)}`;
  $('endnote').textContent = (gained ? `You keep ${gained.toLocaleString('en-US')} ${gained > 1 ? 'cores' : 'core'}, and each one makes every later run stronger. ` : 'Grow at least one scale in a run to earn cores that make every later run stronger. ')
    + (record ? 'This is your biggest yet.' : `Your biggest is ${scaleName(save.best)}.`);
  const n = headStart(save.best);
  $('again').textContent = n ? `Go again from ${scaleName(n)}` : 'Go again';
  $('low').hidden = !n;
  setTimeout(() => mode === 'end' && show('end'), 900);
}

// ---- input ---------------------------------------------------------------
const keys = new Set(); let from = null, to = null, finger = null;
const DIRS = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
function stopStick() { from = to = finger = null; keys.clear(); }
function input() {
  let x = 0, y = 0;
  if (from) { x = (to.x - from.x) / 44; y = (to.y - from.y) / 44; if (Math.hypot(x, y) < .15) x = y = 0; }
  for (const k of keys) { x += DIRS[k][0]; y += DIRS[k][1]; }
  const l = Math.hypot(x, y);
  return l > 1 ? { x: x / l, y: y / l } : { x, y };
}
const c = $('c');
c.addEventListener('pointerdown', e => {
  sound.wake();
  if (mode !== 'play' || finger != null) return;
  finger = e.pointerId; from = { x: e.clientX, y: e.clientY }; to = { ...from };
  try { c.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
});
c.addEventListener('pointermove', e => {
  if (e.pointerId !== finger) return;
  to = { x: e.clientX, y: e.clientY };
  // The stick follows a long drag, so turning back is always quick.
  const dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy);
  if (d > 70) { from.x += dx * (1 - 70 / d); from.y += dy * (1 - 70 / d); }
});
for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, e => { if (e.pointerId === finger) from = to = finger = null; });
addEventListener('keydown', e => {
  if (DIRS[e.code]) { keys.add(e.code); e.preventDefault(); }
  if (e.repeat) return;
  if (e.code === 'Escape' || e.code === 'KeyP') mode === 'play' ? rest() : mode === 'rest' && resume();
  if (/^Digit[123]$/.test(e.code)) choose(+e.code[5] - 1);
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', rest);
document.addEventListener('visibilitychange', () => document.hidden && rest());
new ResizeObserver(() => { paint.fit(); if (game) game.reach = paint.reach; }).observe(c);

const resume = () => { sound.wake(); mode = 'play'; show(null); };
$('go').onclick = () => start(save.run ? { saved: save.run } : {});
$('skip').onclick = () => start({ tier: headStart(save.best) });
$('again').onclick = () => start({ tier: headStart(save.best) });
$('low').onclick = () => start({});
$('pause').onclick = rest;
$('resume').onclick = resume;
$('mute').onclick = () => { sound.on = !sound.on; save.muted = !sound.on; store(); $('mute').textContent = sound.on ? 'Turn sound off' : 'Turn sound on'; };
$('cards').onclick = e => { const b = e.target.closest('.card'); if (b) choose(+b.dataset.i); };

// ---- loop ----------------------------------------------------------------
const STEP = 1 / 60; let last = 0, owed = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(.1, (now - last) / 1000 || 0); last = now; clock += dt;
  if (mode === 'title' || mode === 'play') {
    owed += dt;
    while (owed >= STEP && game.state === 'play') { owed -= STEP; game.step(STEP, mode === 'title' ? autopilot(game) : input()); }
    if (game.state !== 'play') owed = 0;
    paint.react(game.events, game);
    if (mode === 'play') for (const e of game.events) sound.play(e.t, game.g);
    if (mode === 'play' && game.events.some(e => e.t === 'apex')) toast('The apex has found you');
    game.events.length = 0;
    if (mode === 'title' && game.state !== 'play') { if (game.state === 'leap') game.leap(game.offer[0]); else game = new Game({ reach: paint.reach }); }
    else if (game.state === 'leap') { mode = 'leap'; leapT = 0; stopStick(); }
    else if (game.state === 'over') over();
  } else if (mode === 'leap') {
    leapT += dt / LEAP;
    if (leapT >= 1) { leapT = 1; offer(); }
  }
  const zooming = mode === 'leap' || mode === 'pick' ? Math.max(.001, leapT) : 0;
  // On a phone the mutation sheet covers the middle, so slide the view up above it.
  const lift = mode === 'pick' && paint.w < 760 ? paint.h * .27 : 0;
  paint.lift += (lift - paint.lift) * (lift ? Math.min(1, dt * 8) : 1);
  paint.frame(game, dt, clock, zooming);
  if (from && mode === 'play') paint.stick(from, to);
  hud(zooming);
}
let shown = '';
function hud(zoom) {
  const e = -6 + game.tier + game.g / 2 + zoom / 2, boss = game.apex && !game.apex.dead;
  const text = cap(scaleName(game.tier + (zoom >= 1 ? 1 : 0)));
  if (text !== shown) $('name').textContent = shown = text;
  $('size').textContent = fmtSize(e);
  $('bar').classList.toggle('apex', !!boss);
  $('fill').style.clipPath = `inset(0 ${(100 - 100 * (boss ? Math.max(0, game.apex.hp / game.apex.max) : game.g)).toFixed(1)}% 0 0 round 6px)`;
}

title();
requestAnimationFrame(tick);
// Lets a test drive the page.
window.everScale = { get game() { return game; }, get mode() { return mode; }, choose, autopilot };
