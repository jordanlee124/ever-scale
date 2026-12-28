// Everything on the canvas. Creatures are grown from a seed per scale, so new
// species keep appearing for as long as someone keeps playing.

// ground, two far layers, crumbs, prey, hunters, hunters' mark
const WORLDS = [
  ['#1d8a99', '#2596a4', '#187987', '#c9f2e4', '#ffd166', '#0b2f3a', '#ff5d4d'],
  ['#e2703a', '#ea7f4b', '#d06230', '#ffe3b8', '#fff27a', '#4a1524', '#fdf0d5'],
  ['#6a994e', '#77a65a', '#5c8842', '#eef5c1', '#ffc2d1', '#1f3520', '#ffb703'],
  ['#d8a7b8', '#e2b6c5', '#cc97aa', '#fff4f0', '#ffe066', '#5a1e4a', '#ffffff'],
  ['#2f6db5', '#3b7ac1', '#285fa0', '#d7ecff', '#ffb38a', '#0e1f45', '#ffe14d'],
  ['#e0b13c', '#e7bd52', '#d2a22e', '#fff8d9', '#ff8c61', '#43290a', '#e4312b'],
  ['#3d3557', '#494066', '#342d4b', '#d9cdf5', '#7ee0c0', '#110d1f', '#ff7b9c'],
  ['#b23a48', '#bf4a57', '#a0313f', '#ffd9d0', '#ffcf56', '#2c0a14', '#9be7e0'],
];
export const world = tier => WORLDS[tier % WORLDS.length];

const TAU = Math.PI * 2;
const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const CREAM = '#fff8e7', INK = '#1b1420', RED = '#ef3e36';

const genome = (tier, slot) => ({
  lobes: 2 + Math.floor(hash(tier % 9973, slot) * 6),
  depth: .05 + hash(tier % 9973, slot + 3) * .15,
  spikes: 5 + Math.floor(hash(tier % 9973, slot + 6) * 8),
  tail: hash(tier % 9973, slot + 9),
  eyes: 1 + Math.floor(hash(tier % 9973, slot + 12) * 3),
});

export class Painter {
  constructor(canvas) {
    this.c = canvas; this.x = canvas.getContext('2d');
    this.fx = []; this.shake = 0; this.lift = 0; this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.fit();
  }
  fit() {
    const box = this.c.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    this.w = box.width || 1; this.h = box.height || 1; this.dpr = dpr;
    this.c.width = Math.round(this.w * dpr); this.c.height = Math.round(this.h * dpr);
    this.s = Math.max(.9, this.h / 760, this.w / 1150);       // screen pixels per game pixel
    this.reach = Math.hypot(this.w, this.h) / 2 / this.s + 30; // half the diagonal, in game pixels
  }

  react(events, g) {
    const [, , , crumb, , hunter, mark] = world(g.tier);
    const puff = (e, n, color, v) => {
      for (let i = 0; i < n && this.fx.length < 260; i++) {
        const a = Math.random() * TAU, s = v * (.3 + Math.random()) * g.u;
        this.fx.push({ x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: .35 + Math.random() * .35, r: (2 + Math.random() * 4) * g.u, color });
      }
    };
    for (const e of events) {
      if (e.t === 'eat') puff(e, e.big ? 12 : 3, crumb, e.big ? 190 : 80);
      if (e.t === 'kill') { puff(e, e.apex ? 60 : 16, hunter, 240); puff(e, e.apex ? 40 : 6, mark, 260); if (e.apex) this.shake = 1; }
      if (e.t === 'burst') this.fx.push({ ring: e.r, x: e.x, y: e.y, vx: 0, vy: 0, t: 0, life: .35, color: CREAM });
      if (e.t === 'hurt') this.shake = Math.max(this.shake, .7);
    }
  }
  clear() { this.fx.length = 0; }

  /** leap: 0..1 while the camera pulls out to the next scale, otherwise 0. */
  frame(g, dt, time, leap = 0) {
    const { x, w, h, dpr } = this, pal = world(g.tier), p = g.p;
    const ease = leap * leap * (3 - 2 * leap);
    const z0 = this.s / g.u, r0 = g.r;
    // During a leap the world shrinks tenfold but the player stays the hero of the shot.
    const zoom = z0 * 10 ** -ease;
    this.shake = Math.max(0, this.shake - dt * 3);
    const jolt = this.still ? 0 : this.shake * 9;

    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ground(pal, g, zoom, ease);
    if (ease) {
      // The next world floods in from the edges.
      const next = world(g.tier + 1), R = Math.hypot(w, h) / 2 * (1.05 - ease);
      x.fillStyle = next[0]; x.beginPath(); x.rect(0, 0, w, h); if (R > 0) x.arc(w / 2, h / 2 - this.lift, R, 0, TAU, true); x.fill();
    }
    x.translate(w / 2 + (Math.random() - .5) * jolt, h / 2 - this.lift + (Math.random() - .5) * jolt);
    x.scale(zoom, zoom); x.translate(-p.x, -p.y);

    const rank = { crumb: 0, prey: 1, hunter: 2, apex: 3 };
    for (const e of [...g.es].sort((a, b) => rank[a.kind] - rank[b.kind])) this.creature(e, g, pal, time);
    for (const s of g.shots) {
      x.fillStyle = s.mine ? CREAM : pal[6]; x.strokeStyle = s.mine ? RED : pal[5]; x.lineWidth = s.r * .45;
      x.beginPath(); x.arc(s.x, s.y, s.r, 0, TAU); x.fill(); x.stroke();
    }
    for (const f of this.fx) {
      f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt;
      const q = Math.max(0, 1 - f.t / f.life);
      if (f.ring) { x.globalAlpha = q; x.strokeStyle = f.color; x.lineWidth = 5 * g.u * q; x.beginPath(); x.arc(f.x, f.y, f.ring * (1.1 - q * .7), 0, TAU); x.stroke(); x.globalAlpha = 1; }
      else { x.fillStyle = f.color; x.beginPath(); x.arc(f.x, f.y, f.r * q, 0, TAU); x.fill(); }
    }
    this.fx = this.fx.filter(f => f.t < f.life);

    // Shown at its next starting size by the end of the leap: 22 px, not 36 / 10.
    const end = 22 * this.s / (r0 * z0) * 10;
    this.player(g, time, ease ? 1 + (end - 1) * ease : 1);

    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (g.law === 'dusk' && !ease) {
      const m = Math.hypot(w, h) / 2, v = x.createRadialGradient(w / 2, h / 2, 95 * this.s, w / 2, h / 2, 215 * this.s);
      v.addColorStop(0, pal[5] + '00'); v.addColorStop(1, pal[5] + 'f2');
      x.fillStyle = v; x.fillRect(w / 2 - m, h / 2 - m, m * 2, m * 2);
    }
    if (g.apex && !g.apex.dead && !ease) this.pointer(g, pal);
  }

  ground(pal, g, zoom, ease) {
    const { x, w, h, s } = this, p = g.p;
    x.fillStyle = pal[0]; x.fillRect(0, 0, w, h);
    // Large soft shapes on two depths give a sense of speed and of size.
    for (const [layer, depth, cell] of [[1, .35, 330], [2, .6, 250]]) {
      const size = cell * s * (1 - .55 * ease), ox = p.x * zoom * depth, oy = p.y * zoom * depth;
      x.fillStyle = pal[layer]; x.beginPath();
      const i0 = Math.floor((ox - w / 2) / size) - 1, i1 = Math.ceil((ox + w / 2) / size) + 1;
      const j0 = Math.floor((oy - h / 2) / size) - 1, j1 = Math.ceil((oy + h / 2) / size) + 1;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const a = hash(i + layer * 57, j + g.tier % 997), b = hash(j - layer * 31, i);
        const cx = (i + a) * size - ox + w / 2, cy = (j + b) * size - oy + h / 2, r = size * (.16 + a * b * .5);
        const n = 3 + g.tier % 4;
        for (let k = 0; k <= 32; k++) {
          const t = k / 32 * TAU, q = r * (1 + .2 * Math.sin(t * n + a * 9));
          k ? x.lineTo(cx + Math.cos(t) * q, cy + Math.sin(t) * q) : x.moveTo(cx + q, cy + 0);
        }
        x.closePath();
      }
      x.fill();
    }
  }

  blob(r, lobes, depth, spin, n = 28) {
    const x = this.x;
    x.beginPath();
    for (let i = 0; i <= n; i++) {
      const t = i / n * TAU, q = r * (1 + depth * Math.sin(t * lobes + spin));
      i ? x.lineTo(Math.cos(t) * q, Math.sin(t) * q) : x.moveTo(Math.cos(t) * q, Math.sin(t) * q);
    }
    x.closePath();
  }
  eye(ex, ey, r, look = .3) {
    const x = this.x;
    x.fillStyle = '#fff'; x.beginPath(); x.arc(ex, ey, r, 0, TAU); x.fill();
    x.fillStyle = INK; x.beginPath(); x.arc(ex + r * look, ey, r * .58, 0, TAU); x.fill();
  }

  creature(e, g, pal, time) {
    const x = this.x, r = e.r;
    x.save(); x.translate(e.x, e.y);
    if (e.kind === 'crumb') {
      const G = genome(g.tier, 0);
      x.fillStyle = e.old ? pal[4] : pal[3];
      x.rotate(e.seed + time * .4);
      if (r * this.s / g.u < 3) { x.beginPath(); x.arc(0, 0, r, 0, TAU); } else this.blob(r, G.lobes, .16, 0, 14);
      x.fill(); x.restore(); return;
    }
    const slot = e.kind === 'prey' ? 1 : e.type === 'chaser' ? 2 : e.type === 'spitter' ? 3 : e.type === 'dasher' ? 4 : 5;
    const G = genome(g.tier, slot), prey = e.kind === 'prey', soft = prey || e.edible;
    const beat = time * (prey ? 9 : 5) + e.seed;
    x.rotate(e.a);
    const body = e.hit > .3 ? CREAM : prey ? pal[4] : pal[5];
    // tail
    x.strokeStyle = body; x.lineCap = 'round'; x.lineWidth = r * .32;
    const tails = G.tail < .5 ? 1 : 3;
    for (let i = 0; i < tails; i++) {
      const o = (i - (tails - 1) / 2) * r * .5, sway = Math.sin(beat + i) * r * .35;
      x.beginPath(); x.moveTo(-r * .7, o); x.quadraticCurveTo(-r * 1.2, o + sway, -r * (1.45 + G.tail * .3), o - sway); x.stroke();
    }
    // spikes say "do not touch"; they fold away once you outgrow the creature
    if (!soft) {
      x.fillStyle = body; x.beginPath();
      const n = e.kind === 'apex' ? 18 : G.spikes, L = 1.3 + .05 * Math.sin(beat);
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU, b = .8 / n * 3;
        x.moveTo(Math.cos(a - b) * r * .9, Math.sin(a - b) * r * .9);
        x.lineTo(Math.cos(a) * r * L, Math.sin(a) * r * L);
        x.lineTo(Math.cos(a + b) * r * .9, Math.sin(a + b) * r * .9);
      }
      x.fill();
    }
    x.fillStyle = body; this.blob(r, G.lobes, G.depth * .6, beat * .3, e.kind === 'apex' ? 64 : 32); x.fill();
    // lit upper side
    x.save(); x.clip(); x.rotate(-e.a); x.globalAlpha = .16; x.fillStyle = '#fff';
    x.beginPath(); x.arc(-r * .3, -r * .4, r * .85, 0, TAU); x.fill(); x.restore();
    if (e.type === 'dasher' && e.cool < .5 && !soft) { x.strokeStyle = pal[6]; x.lineWidth = r * .14; x.beginPath(); x.arc(0, 0, r * 1.45, -.7, .7); x.stroke(); }
    if (prey) { this.eye(r * .42, -r * .32, r * .24); this.eye(r * .42, r * .32, r * .24); }
    else {
      const eyes = e.kind === 'apex' ? 5 : G.eyes;
      for (let i = 0; i < eyes; i++) {
        const o = (i - (eyes - 1) / 2) * r * (eyes > 3 ? .34 : .46), q = r * (eyes > 3 ? .16 : .23);
        x.fillStyle = soft ? '#fff' : pal[6]; x.beginPath(); x.arc(r * .3 - Math.abs(o) * .3, o, q, 0, TAU); x.fill();
        x.fillStyle = INK; x.beginPath(); x.arc(r * .3 - Math.abs(o) * .3 + q * .35, o, q * .5, 0, TAU); x.fill();
      }
      if (!soft) { // teeth
        x.fillStyle = CREAM; x.beginPath();
        for (let i = -2; i <= 2; i++) { const a = i * .26; x.moveTo(Math.cos(a - .1) * r * .98, Math.sin(a - .1) * r * .98); x.lineTo(Math.cos(a) * r * .74, Math.sin(a) * r * .74); x.lineTo(Math.cos(a + .1) * r * .98, Math.sin(a + .1) * r * .98); }
        x.fill();
      }
    }
    if (e.max && e.hp < e.max && !soft) {
      x.rotate(-e.a - Math.PI / 2);
      x.lineWidth = Math.max(r * .09, 3 * g.u); x.strokeStyle = pal[6];
      x.beginPath(); x.arc(0, 0, r * 1.5, 0, TAU * Math.max(0, e.hp / e.max)); x.stroke();
    }
    x.restore();
  }

  player(g, time, scale) {
    const { x } = this, p = g.p, r = g.r * scale, u = g.u, pw = g.power, k = g.taken;
    x.save(); x.translate(p.x, p.y);
    if (p.hp < 1 && scale === 1) {
      x.lineWidth = 4 * u; x.lineCap = 'round';
      x.strokeStyle = '#0003'; x.beginPath(); x.arc(0, 0, r + 12 * u, 0, TAU); x.stroke();
      x.strokeStyle = p.hp < .35 ? RED : CREAM; x.beginPath(); x.arc(0, 0, r + 12 * u, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0, p.hp)); x.stroke();
    }
    if (scale === 1) for (let i = 0; i < pw.orbs; i++) {
      const a = g.orbit + i / pw.orbs * TAU, R = r + 34 * u;
      x.fillStyle = CREAM; x.strokeStyle = RED; x.lineWidth = 2.5 * u;
      x.beginPath(); x.arc(Math.cos(a) * R, Math.sin(a) * R, 7 * u, 0, TAU); x.fill(); x.stroke();
    }
    if (p.safe > 0 && Math.floor(time * 14) % 2 && scale === 1 && g.time > 1.6) x.globalAlpha = .45;
    x.rotate(p.a);
    // The body wears its mutations: spines, fins and extra eyes.
    const beat = time * 8;
    x.strokeStyle = CREAM; x.lineCap = 'round'; x.lineWidth = r * .3;
    const fins = Math.min(5, 1 + (k.fins || 0));
    for (let i = 0; i < fins; i++) {
      const o = (i - (fins - 1) / 2) * r * .4, sway = Math.sin(beat + i * .8) * r * .35;
      x.beginPath(); x.moveTo(-r * .6, o); x.quadraticCurveTo(-r * 1.2, o + sway, -r * 1.6, o * 1.3 - sway); x.stroke();
    }
    const spines = Math.min(16, (k.spines || 0) * 2 + (k.burst || 0));
    x.fillStyle = RED;
    for (let i = 0; i < spines; i++) {
      const a = .9 + (i + .5) / spines * (TAU - 1.8);
      x.beginPath(); x.moveTo(Math.cos(a - .16) * r * .9, Math.sin(a - .16) * r * .9); x.lineTo(Math.cos(a) * r * 1.34, Math.sin(a) * r * 1.34); x.lineTo(Math.cos(a + .16) * r * .9, Math.sin(a + .16) * r * .9); x.fill();
    }
    x.fillStyle = CREAM; this.blob(r, 3, .035, beat * .5, 36); x.fill();
    if (k.hide) { x.strokeStyle = '#e6cfa6'; x.lineWidth = r * Math.min(.22, .06 + k.hide * .03); x.stroke(); }
    x.save(); x.clip(); x.rotate(-p.a); x.fillStyle = '#d9b98a55'; x.beginPath(); x.rect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4); x.arc(-r * .22, -r * .26, r * 1.02, 0, TAU, true); x.fill(); x.restore();
    const extra = Math.min(3, Math.floor(((k.volley || 0) + (k.frenzy || 0)) / 2));
    this.eye(r * .34, 0, r * .46);
    for (let i = 0; i < extra; i++) this.eye(-r * .3, (i - (extra - 1) / 2) * r * .5, r * .17);
    x.restore();
  }

  pointer(g, pal) {
    const { x, w, h, s } = this, e = g.apex, k = s / g.u, dx = (e.x - g.p.x) * k, dy = (e.y - g.p.y) * k;
    if (Math.abs(dx) < w / 2 && Math.abs(dy) < h / 2) return;
    const a = Math.atan2(dy, dx), q = Math.min((w / 2 - 34) / Math.abs(Math.cos(a) || 1e-6), (h / 2 - 110) / Math.abs(Math.sin(a) || 1e-6));
    x.save(); x.translate(w / 2 + Math.cos(a) * q, h / 2 + Math.sin(a) * q); x.rotate(a);
    x.fillStyle = pal[5]; x.strokeStyle = pal[6]; x.lineWidth = 3;
    x.beginPath(); x.moveTo(18, 0); x.lineTo(-10, 13); x.lineTo(-10, -13); x.closePath(); x.fill(); x.stroke(); x.restore();
  }

  stick(from, to) {
    const { x } = this;
    x.fillStyle = '#ffffff2e'; x.beginPath(); x.arc(from.x, from.y, 52, 0, TAU); x.fill();
    const dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy) || 1, q = Math.min(d, 52) / d;
    x.fillStyle = '#ffffff80'; x.beginPath(); x.arc(from.x + dx * q, from.y + dy * q, 22, 0, TAU); x.fill();
  }
}
