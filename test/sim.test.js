import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, MUTATIONS, coresFor, R0, autopilot, threat } from '../js/sim.js';
import { fmtLog, fmtSize, scaleName, rankName } from '../js/format.js';
import { rng } from './rng.js';

const finite = g => {
  for (const v of [g.p.x, g.p.y, g.p.hp, g.g, g.r, g.power.dmg, g.power.speed, g.power.pull]) assert.ok(Number.isFinite(v));
  for (const e of g.es) assert.ok(Number.isFinite(e.x + e.y + e.r), e.kind);
};
const play = (g, seconds) => {
  for (let i = 0; i < seconds * 30 && g.state !== 'over'; i++) {
    g.p.hp = 1; g.step(1 / 30, autopilot(g)); g.events.length = 0;
    if (g.state === 'leap') g.leap(g.offer[0]);
  }
};

test('an immortal player keeps scaling', () => {
  const g = new Game({ rng: rng(1) });
  play(g, 400);
  assert.ok(g.tier >= 8, `only reached ${g.tier}`);
  finite(g);
});

test('the maths still works a million scales in', () => {
  const g = new Game({ tier: 1e6, cores: 1e12, rng: rng(2) });
  play(g, 120);
  assert.ok(g.tier > 1e6);
  assert.ok(Number.isFinite(threat(g.tier).hp));
  finite(g);
});

test('leaping turns the old world into food', () => {
  const g = new Game({ rng: rng(3) });
  g.g = 1;
  const hunter = g.spawn('hunter', false, { x: 100, y: 0 });
  g.finishScale(); g.leap(g.offer[0]);
  assert.equal(hunter.kind, 'crumb');
  assert.ok(hunter.r < R0);
  assert.equal(g.tier, 1); assert.equal(g.r, R0);
});

test('an apex must die before its scale ends', () => {
  const g = new Game({ tier: 4, rng: rng(4) });
  g.g = 1; g.p.safe = 99;
  g.step(1 / 60, { x: 0, y: 0 });
  assert.ok(g.apex); assert.equal(g.state, 'play');
  g.apex.hp = 0;
  g.step(1 / 60, { x: 0, y: 0 });
  assert.equal(g.state, 'leap');
});

test('every mutation raises some power, at any rank', () => {
  for (const key in MUTATIONS) {
    const g = new Game({ rng: rng(5) }), before = JSON.stringify(g.stats);
    g.take({ key, rank: 500 });
    assert.notEqual(JSON.stringify(g.stats), before, key);
    assert.ok(MUTATIONS[key].text(500).length > 5);
    finite(g);
  }
});

test('a run survives being saved and loaded', () => {
  const g = new Game({ tier: 9, rng: rng(6) });
  const h = new Game({ saved: JSON.parse(JSON.stringify(g.save())), rng: rng(7) });
  assert.deepEqual(h.stats, g.stats); assert.equal(h.tier, 9); assert.equal(h.law, g.law);
});

test('a head start earns no cores until you climb', () => {
  const g = new Game({ tier: 9, rng: rng(8) });
  assert.equal(coresFor(g), 0);
  g.finishScale(); g.leap(g.offer[0]);
  assert.equal(coresFor(g), 10); assert.equal(coresFor(g.save()), 10);
});

test('names and numbers', () => {
  assert.equal(fmtSize(-6), '1 µm'); assert.equal(fmtSize(0), '1 m'); assert.equal(fmtSize(4), '10 km');
  assert.equal(fmtLog(3), '1,000'); assert.equal(fmtLog(12), '1.0×10¹²');
  assert.equal(rankName(14), 'XIV');
  assert.equal(scaleName(6), 'a dog');
  const names = new Set(Array.from({ length: 5000 }, (_, i) => scaleName(i)));
  assert.equal(names.size, 5000);
});
