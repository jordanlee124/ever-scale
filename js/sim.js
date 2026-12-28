// The rules of the game, with no drawing and no browser APIs.
//
// Two ideas make it endless:
//  1. Sizes in play are always relative. Each scale is played with a radius
//     between R0 and R1; at the end the world is divided by ten and play goes on.
//  2. Power and threat are stored as log10 values. Combat only uses the
//     difference between them, so no number ever overflows.

export const R0 = 12;
export const R1 = R0 * Math.sqrt(10);
export const APEX_EVERY = 5;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pow = l => 10 ** clamp(l, -9, 9);

export const T = {          // tuning, checked with `npm run balance`
  hpLin: .055, hpQuad: .0034,      // enemy toughness per scale
  atkLin: .036, atkQuad: .0016,    // enemy bite per scale
  bite: .2,                        // health lost to an even hit
  hunterHp: 4, apexHp: 20,
  fire: 2.4, maxFire: 8, maxShots: 9, maxOrbs: 8, maxGrow: 1.7,
  need: 85, minScale: 10,                        // food for one scale
  coreDmg: .012, coreArmor: .006,  // permanent log-power per core
};

export const MUTATIONS = {
  spines: { name: 'Spines', text: k => `Shots hit ${times(.17 * k)} harder`, add: (s, k) => { s.dmg += .17 * k; } },
  frenzy: { name: 'Frenzy', text: k => `Fire ${times(.12 * k)} faster`, add: (s, k) => { s.rate += .12 * k; } },
  volley: { name: 'Volley', text: k => `${k} more ${k > 1 ? 'shots' : 'shot'} each time you fire`, add: (s, k) => { s.shots += k; } },
  hide: { name: 'Thick hide', text: k => `Bites hurt ${times(.13 * k)} less`, add: (s, k) => { s.armor += .13 * k; } },
  gut: { name: 'Deep gut', text: k => `Food grows you ${times(.07 * k)} faster`, add: (s, k) => { s.gut += .07 * k; } },
  pull: { name: 'Gravity', text: k => `Pull food from ${times(.13 * k)} farther`, add: (s, k) => { s.pull += .13 * k; } },
  fins: { name: 'Fins', text: () => 'Swim faster and hit a little harder', add: (s, k) => { s.fins += .08 * k; s.dmg += .06 * k; } },
  moons: { name: 'Moons', text: k => `${k} more ${k > 1 ? 'moons' : 'moon'} circling you, cutting hunters`, add: (s, k) => { s.orbs += k; } },
  leech: { name: 'Leech', text: k => `Kills heal ${times(.2 * k)} more, and bites hurt a little less`, add: (s, k) => { s.leech += .2 * k; s.armor += .05 * k; } },
  burst: { name: 'Burst', text: k => `Hunters explode on death, ${times(.17 * k)} harder`, add: (s, k) => { s.burst += .17 * k; } },
};
function times(l) {
  if (l > 6) return `10^${Math.floor(l)}×`;
  const v = 10 ** l;
  return (v < 10 ? v.toFixed(2) : Math.round(v).toLocaleString('en-US')) + '×';
}

export const LAWS = {
  calm: { name: 'Calm water', text: 'Nothing unusual here.' },
  swarm: { name: 'Swarm', text: 'Twice the hunters, half as tough.' },
  titans: { name: 'Titans', text: 'Hunters are huge and tough, and burst into far more food.' },
  glass: { name: 'Glass', text: 'You hit twice as hard. So do they.' },
  current: { name: 'Current', text: 'A steady current pushes everything one way.' },
  dusk: { name: 'Dusk', text: 'You can only see what is close.' },
  rush: { name: 'Rush', text: 'Hunters are faster, and food counts for more.' },
  echo: { name: 'Echo', text: 'Slain hunters split in two.' },
};

export const baseStats = () => ({ dmg: 0, rate: 0, shots: 1, armor: 0, gut: 0, pull: 0, fins: 0, orbs: 0, leech: 0, burst: -Infinity });

export const threat = tier => ({
  hp: T.hpLin * tier + T.hpQuad * tier * tier,
  atk: T.atkLin * tier + T.atkQuad * tier * tier,
});

export class Game {
  constructor({ cores = 0, tier = 0, rng = Math.random, saved = null, reach = 420 } = {}) {
    this.rng = rng; this.cores = cores; this.reach = reach;
    this.tier = 0; this.stats = baseStats(); this.taken = {}; this.kills = 0; this.time = 0;
    this.law = 'calm';
    if (saved) {
      this.tier = saved.tier; this.from = saved.from || 0; this.law = saved.law; this.kills = saved.kills; this.time = saved.time;
      this.taken = { ...saved.taken };
      Object.assign(this.stats, saved.stats);
      if (saved.stats.burst == null) this.stats.burst = -Infinity; // JSON has no -Infinity
    } else {
      // A head start drafts one mutation for every scale it skips.
      while (this.tier < tier) { this.take(this.draft()[0]); this.tier++; }
      this.from = this.tier;
      if (tier) this.law = this.rollLaw();
    }
    this.p = { x: 0, y: 0, vx: 0, vy: 0, hp: 1, safe: 1.5, a: 0 };
    this.g = 0; this.belly = 0; this.es = []; this.shots = []; this.events = [];
    this.cool = 0; this.orbit = 0; this.state = 'play'; this.apex = null;
    this.wind = this.rng() * TAU;
    this.populate(true);
  }

  save() {
    const { tier, from, law, kills, time, taken, stats } = this;
    return { tier, from, law, kills, time, taken: { ...taken }, stats: { ...stats } };
  }

  get r() { return R0 * 10 ** (this.g / 2); }
  /** World units per screen pixel: the camera pulls back as you grow. */
  get u() { return this.r / (22 + 14 * this.g); }
  get isApexScale() { return this.tier % APEX_EVERY === APEX_EVERY - 1; }

  /** Effective power. Anything past what a screen can show turns into damage. */
  get power() {
    const s = this.stats, core = this.cores;
    const over = (l, cap) => Math.max(0, l - Math.log10(cap));
    const rate = Math.log10(T.fire) + s.rate;
    const dmg = s.dmg + core * T.coreDmg + over(rate, T.maxFire) + over(Math.log10(s.shots), T.maxShots)
      + over(s.gut, T.maxGrow) + (s.orbs ? over(Math.log10(s.orbs), T.maxOrbs) : 0);
    return {
      dmg, armor: s.armor + core * T.coreArmor,
      rate: Math.min(T.maxFire, 10 ** Math.min(rate, 3)),
      shots: Math.min(T.maxShots, s.shots), orbs: Math.min(T.maxOrbs, s.orbs),
      speed: 165 * (1 + .6 * (1 - 10 ** -s.fins)),
      pull: 40 + 150 * (1 - 10 ** -s.pull),
      gut: s.gut + Math.max(0, s.pull - 1) * .3,
    };
  }

  // ---- mutations ---------------------------------------------------------
  rollRank(bonus = 0) {
    let k = 1 + Math.floor(this.tier / 15) + bonus;
    while (this.rng() < .27) k++;
    return k;
  }
  draft(bonus = 0) {
    const keys = Object.keys(MUTATIONS), out = [];
    while (out.length < 3) {
      const key = keys.splice(Math.floor(this.rng() * keys.length), 1)[0];
      out.push({ key, rank: this.rollRank(bonus) });
    }
    return out;
  }
  take({ key, rank }) {
    const s = this.stats;
    if (key === 'burst' && s.burst === -Infinity) s.burst = -.5;
    MUTATIONS[key].add(s, rank);
    this.taken[key] = (this.taken[key] || 0) + rank;
  }
  rollLaw() {
    if (this.tier < 2) return 'calm';
    const keys = Object.keys(LAWS).filter(k => k !== this.law && k !== 'calm');
    return keys[Math.floor(this.rng() * keys.length)];
  }

  // ---- scaling up --------------------------------------------------------
  /** Growth is full: stop play and offer mutations. The caller shows them, then calls leap(). */
  finishScale() {
    this.state = 'leap';
    const wasApex = this.isApexScale;
    this.offer = this.draft(wasApex ? 1 : 0);
    this.nextLaw = (this.tier++, this.rollLaw());
    this.tier--;
    this.events.push({ t: 'leap' });
  }
  /** Divide the old world by ten, so what hunted you is now crumbs. */
  leap(choice) {
    this.take(choice);
    this.tier++; this.law = this.nextLaw; this.g = 0; this.belly = 0; this.apex = null; this.shots = [];
    const p = this.p;
    for (const e of this.es) {
      e.x = (e.x - p.x) / 10; e.y = (e.y - p.y) / 10; e.r = Math.max(1.6, e.r / 10);
      e.vx = e.vy = 0; e.kind = 'crumb'; e.food = .25; e.old = true; e.type = null;
    }
    p.x = p.y = 0; p.hp = Math.min(1, p.hp + .35); p.safe = 1.5;
    this.wind = this.rng() * TAU;
    this.populate(true);
    this.state = 'play';
  }

  // ---- spawning ----------------------------------------------------------
  populate(first) {
    const area = clamp((this.reach / 420) ** 2, .8, 2.4), L = this.law;
    const want = {
      crumb: 34 * area, prey: 8 * area,
      hunter: (3.6 + 3 * this.g + Math.min(2, this.tier * .12)) * (L === 'swarm' ? 2 : L === 'titans' ? .75 : 1) * Math.sqrt(area),
    };
    const have = { crumb: 0, prey: 0, hunter: 0 };
    for (const e of this.es) if (!e.old && have[e.kind] != null) have[e.kind]++;
    for (const k in want) {
      if (first && k === 'hunter') continue;
      let n = Math.floor(want[k]) - have[k];
      if (!first) n = Math.min(n, k === 'crumb' ? 3 : 1);
      while (n-- > 0) this.spawn(k, first);
    }
  }
  spawn(kind, anywhere, at) {
    const { rng, r, u } = this, a = rng() * TAU;
    const d = this.reach * u * (anywhere ? .2 + rng() : 1.02 + rng() * .3);
    const e = {
      kind, x: at ? at.x : this.p.x + Math.cos(a) * d, y: at ? at.y : this.p.y + Math.sin(a) * d,
      vx: 0, vy: 0, a: rng() * TAU, seed: rng() * 1000, hit: 0, cut: 0,
    };
    if (kind === 'crumb') { e.r = r * (.16 + rng() * .16); e.food = .5; }
    if (kind === 'prey') { e.r = r * (.45 + rng() * .4); e.food = 1.6; }
    if (kind === 'hunter') {
      const L = this.law, t = this.tier;
      e.r = r * (1.25 + rng() * .85) * (L === 'titans' ? 1.5 : 1);
      e.hp = e.max = T.hunterHp * (e.r / r / 1.6) * (L === 'swarm' ? .5 : L === 'titans' ? 1.5 : 1);
      e.food = 3;
      const roll = rng();
      e.type = t >= 5 && roll < .25 ? 'dasher' : t >= 2 && roll < .5 ? 'spitter' : 'chaser';
      e.cool = 1.5 + rng() * 2;
    }
    if (kind === 'apex') {
      e.r = r * 3.1; e.hp = e.max = T.apexHp; e.food = 0; e.type = 'apex'; e.cool = 2; e.turn = 0; e.age = 0;
      this.apex = e; this.p.hp = Math.min(1, this.p.hp + .4); this.events.push({ t: 'apex' });
    }
    this.es.push(e);
    return e;
  }

  // ---- one step ----------------------------------------------------------
  /** input: a vector of length 0..1 */
  step(dt, input) {
    if (this.state !== 'play') return;
    const { p, law } = this, pw = this.power, th = threat(this.tier), u = this.u, r = this.r;
    this.time += dt;
    p.safe = Math.max(0, p.safe - dt);

    const k = 1 - Math.exp(-dt * 9);
    p.vx += (input.x * pw.speed * u - p.vx) * k;
    p.vy += (input.y * pw.speed * u - p.vy) * k;
    const wx = law === 'current' ? Math.cos(this.wind) * 48 * u : 0, wy = law === 'current' ? Math.sin(this.wind) * 48 * u : 0;
    p.x += (p.vx + wx) * dt; p.y += (p.vy + wy) * dt;
    if (input.x || input.y) p.a = Math.atan2(input.y, input.x);

    const edge = law === 'glass' ? .3 : 0;
    const hurt = pow(pw.dmg - th.hp + edge);
    const bite = T.bite * pow(th.atk - pw.armor + edge);
    // The apex gets angrier the longer it lives, so no fight can stall.
    const rage = this.apex ? 10 ** (Math.max(0, (this.apex.age += dt) - 30) / 40) : 1;
    const quick = (law === 'rush' ? 1.25 : 1) * (1 + Math.min(.25, this.tier * .008));
    const grow = clamp(pow(pw.gut - .012 * this.tier), .6, T.maxGrow) * (law === 'rush' ? 1.3 : 1) / T.need;

    let target = null, best = 300 * u;
    this.orbit += dt * 2.6;
    const orbR = r + 34 * u, born = [];

    for (const e of this.es) {
      let dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1e-6;
      dx /= d; dy /= d;
      const foe = e.kind === 'hunter' || e.kind === 'apex';
      const edible = e.kind !== 'apex' && e.r < r * .92;
      e.edible = edible;
      let sp = 0, sx = dx, sy = dy;
      if (e.kind === 'prey' && d < 130 * u) { sp = -72 * u * quick; e.a = Math.atan2(-dy, -dx); }
      else if (e.kind === 'prey') { sp = 24 * u; sx = Math.cos(e.a); sy = Math.sin(e.a); }
      else if (foe && edible) { sp = -86 * u * quick; e.a = Math.atan2(-dy, -dx); }
      else if (foe) {
        e.a = Math.atan2(dy, dx); e.cool -= dt;
        sp = (e.kind === 'apex' ? 62 : e.type === 'chaser' ? 104 : e.type === 'dasher' ? 66 : 74) * u * quick;
        if (e.type === 'spitter') {
          if (d < 190 * u) sp *= -.4;
          if (e.cool < 0 && d < 340 * u) { e.cool = 2.6; this.spit(e, e.a, 150); }
        } else if (e.type === 'dasher') {
          if (e.cool < .5) sp = 0;                       // a tell before the lunge
          if (e.cool < 0) { e.vx = dx * 480 * u; e.vy = dy * 480 * u; e.cool = 2.8; }
        } else if (e.type === 'apex' && e.cool < 0) {
          e.cool = 2.3; e.turn++;
          if (e.turn % 3 === 0) { e.vx = dx * 420 * u; e.vy = dy * 420 * u; }
          else { const n = 8 + Math.min(8, Math.floor(this.tier / 10)); for (let i = 0; i < n; i++) this.spit(e, i / n * TAU + e.turn * .3, 120); }
        }
      }
      const drag = 1 - Math.exp(-dt * 3.2);
      e.vx += (sx * sp - e.vx) * drag; e.vy += (sy * sp - e.vy) * drag;
      if (edible && e.kind !== 'prey' || e.kind === 'prey' && edible) {
        const reach = r + pw.pull * u;
        if (d < reach + e.r) { const f = (foe ? 120 : 290) * u * dt; e.x += dx * f; e.y += dy * f; }
      }
      e.x += (e.vx + wx * .8) * dt; e.y += (e.vy + wy * .8) * dt;
      e.hit = Math.max(0, e.hit - dt * 6); e.cut = Math.max(0, e.cut - dt);

      d = Math.hypot(p.x - e.x, p.y - e.y);
      if (foe && !edible) {
        if (d - e.r < best) { best = d - e.r; target = e; }
        for (let i = 0; i < pw.orbs && e.cut <= 0; i++) {
          const a = this.orbit + i / pw.orbs * TAU;
          if (Math.hypot(p.x + Math.cos(a) * orbR - e.x, p.y + Math.sin(a) * orbR - e.y) < e.r + 8 * u) { e.cut = .3; this.damage(e, hurt * .8); }
        }
        if (d < (r + e.r) * .88) this.bitten(bite * (e === this.apex ? rage : 1), e, u);
      } else if (edible && d < r * .9 + e.r * .35) {
        e.dead = true;
        const f = e.old ? .1 : e.food;
        this.belly += f * grow;
        p.hp = Math.min(1, p.hp + f * .004);
        this.events.push({ t: 'eat', x: e.x, y: e.y, r: e.r, big: e.kind === 'hunter' });
        if (e.kind === 'hunter') this.kills++;
      }
      if (d > this.reach * u * 1.7 && e !== this.apex) e.dead = true;
    }

    // Food is digested at a limited pace, so a feast never skips a whole scale.
    const gulp = Math.min(this.belly, dt / T.minScale, 1 - this.g);
    this.g += gulp; this.belly = Math.min(this.belly - gulp, .25);
    if (this.g > 1 - 1e-9) this.g = 1;

    // firing
    this.cool -= dt;
    if (target && this.cool <= 0) {
      this.cool = 1 / pw.rate;
      const a = Math.atan2(target.y - p.y, target.x - p.x);
      for (let i = 0; i < pw.shots; i++) {
        const b = a + (i - (pw.shots - 1) / 2) * .17;
        this.shots.push({ mine: true, x: p.x + Math.cos(b) * r, y: p.y + Math.sin(b) * r, vx: Math.cos(b) * 430 * u, vy: Math.sin(b) * 430 * u, life: .85, r: 5 * u });
      }
      this.events.push({ t: 'fire' });
    }
    for (const s of this.shots) {
      s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.mine) {
        for (const e of this.es) {
          if (e.dead || e.edible || !e.max || Math.hypot(e.x - s.x, e.y - s.y) > e.r + s.r) continue;
          s.life = 0; this.damage(e, hurt); break;
        }
      } else if (Math.hypot(p.x - s.x, p.y - s.y) < r * .85 + s.r) { s.life = 0; this.bitten(bite * .7 * rage, s, u); }
    }
    this.shots = this.shots.filter(s => s.life > 0);

    // deaths can set off more deaths, so walk a growing list
    const dying = this.es.filter(e => e.max && e.hp <= 0 && !e.dead);
    for (let i = 0; i < dying.length; i++) {
      const e = dying[i];
      if (e.dead) continue;
      e.dead = true; this.kills++;
      p.hp = Math.min(1, p.hp + .012 * clamp(10 ** Math.min(this.stats.leech, 3), 1, 12));
      this.events.push({ t: 'kill', x: e.x, y: e.y, r: e.r, apex: e === this.apex });
      if (e === this.apex) continue;
      const n = law === 'titans' ? 9 : 5;
      for (let j = 0; j < n; j++) born.push({ kind: 'crumb', x: e.x + (this.rng() - .5) * e.r * 1.6, y: e.y + (this.rng() - .5) * e.r * 1.6, food: .75 });
      if (law === 'echo' && !e.half) for (const s of [-1, 1]) born.push({ kind: 'hunter', x: e.x + s * e.r * .6, y: e.y, half: true, rr: e.r * .72 });
      if (this.stats.burst > -Infinity) {
        const dmg = hurt * 4 * pow(this.stats.burst), R = e.r + 80 * u;
        this.events.push({ t: 'burst', x: e.x, y: e.y, r: R });
        for (const o of this.es) if (o.max && !o.dead && !o.edible && Math.hypot(o.x - e.x, o.y - e.y) < R + o.r) { this.damage(o, dmg); if (o.hp <= 0) dying.push(o); }
      }
    }
    for (const b of born) {
      const e = this.spawn(b.kind, false, b);
      if (b.food) e.food = b.food;
      if (b.half) { e.half = true; e.r = b.rr; e.hp = e.max = e.max * .5; }
    }
    this.es = this.es.filter(e => !e.dead);
    this.populate(false);

    if (p.hp <= 0) { this.state = 'over'; this.events.push({ t: 'over' }); return; }
    if (this.g >= 1) {
      if (!this.isApexScale || (this.apex && this.apex.dead)) this.finishScale();
      else if (!this.apex) this.spawn('apex', false);
    }
  }
  spit(e, a, v) {
    const u = this.u;
    this.shots.push({ x: e.x + Math.cos(a) * e.r, y: e.y + Math.sin(a) * e.r, vx: Math.cos(a) * v * u, vy: Math.sin(a) * v * u, life: 3.2, r: 7 * u });
  }
  damage(e, n) { e.hp -= n; e.hit = 1; }
  bitten(n, from, u) {
    const p = this.p;
    if (p.safe > 0) return;
    p.hp -= n; p.safe = .8;
    const a = Math.atan2(p.y - from.y, p.x - from.x);
    p.vx = Math.cos(a) * 420 * u; p.vy = Math.sin(a) * 420 * u;
    this.events.push({ t: 'hurt' });
  }
}

/** A plain but competent player: used for the title screen and for balance runs. */
export function autopilot(g) {
  const { p, u } = g;
  let x = 0, y = 0, best = null, score = Infinity;
  for (const e of g.es) {
    const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1;
    if (e.kind !== 'apex' && e.r < g.r * .92) {
      const s = d / (e.old ? .2 : e.food);
      if (s < score) { score = s; best = [dx / d, dy / d]; }
    } else if (e.max) {
      const gap = (d - e.r - g.r) / u;
      if (gap < 110) { const w = (110 - gap) / 45; x -= dx / d * w; y -= dy / d * w; }
    }
  }
  for (const s of g.shots) if (!s.mine) {
    const dx = s.x - p.x, dy = s.y - p.y, d = Math.hypot(dx, dy) || 1;
    if (d < 90 * u) { x -= dx / d - s.vy / 200 / u; y -= dy / d + s.vx / 200 / u; }
  }
  if (best) { x += best[0]; y += best[1]; }
  const l = Math.hypot(x, y);
  return l > 1 ? { x: x / l, y: y / l } : { x, y };
}

/** What a finished run leaves behind. A head start alone earns nothing: you have to climb. */
export const coresFor = run => (run.tier > (run.from || 0) ? run.tier : 0);
export const headStart = best => Math.floor(best / 2);
