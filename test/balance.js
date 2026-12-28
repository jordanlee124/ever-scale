// Plays many runs with the autopilot to see how far each generation gets.
// `npm run balance` uses one process per player; `node test/balance.js 3` plays only player 3.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Game, autopilot, coresFor, headStart } from '../js/sim.js';
import { rng } from './rng.js';

const PLAYERS = 4, RUNS = 8, MAX_SECONDS = 1800;
const only = process.argv[2];
if (only == null) {
  for (let s = 0; s < PLAYERS; s++) fork(fileURLToPath(import.meta.url), [s]);
} else {
  const s = +only, out = [];
  let cores = 0, best = 0;
  for (let i = 0; i < RUNS; i++) {
    const start = headStart(best), g = new Game({ cores, tier: start, rng: rng(s * 100 + i) }), marks = [0];
    while (g.state !== 'over' && g.time < MAX_SECONDS) {
      g.step(1 / 30, autopilot(g)); g.events.length = 0;
      if (g.state === 'leap') { marks.push(g.time); g.leap(g.offer.reduce((a, b) => (b.rank > a.rank ? b : a))); }
    }
    cores += coresFor(g); best = Math.max(best, g.tier);
    const each = marks.slice(1).map((t, j) => t - marks[j]).sort((a, b) => a - b);
    const mid = Math.round(each[each.length >> 1] || 0);
    out.push(`${start}→${g.tier}${g.state === 'over' ? '' : ' (time up)'}${g.isApexScale ? ' apex' : ''} ${mid}s`);
  }
  console.log(`player ${s}: ${out.join(' | ')}`);
}
