// Everything that can grow forever is stored as a base-10 logarithm, so these
// helpers turn logarithms into something a person can read.

const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const sup = n => String(n).replace(/[-0-9]/g, c => SUP[c]);
const short = n => (n >= 100 ? Math.round(n) : n >= 10 ? +n.toFixed(1) : +n.toFixed(2)).toLocaleString('en-US');

export function fmtLog(l) {
  if (l < 6) return short(10 ** l);
  const e = Math.floor(l + 1e-9);
  return e < 1e6 ? `${(10 ** (l - e)).toFixed(1)}×10${sup(e)}` : `10${sup(e)}`;
}

const UNITS = [
  [-Infinity, -6, 'µm'], [-3, -3, 'mm'], [-2, -2, 'cm'], [0, 0, 'm'], [3, 3, 'km'], [9, 9, 'million km'],
  [15.976, 15.976, 'light years'], [21.976, 21.976, 'million light years'], [24.976, 24.976, 'billion light years'],
];

/** log10 of metres to text. */
export function fmtSize(l) {
  if (l > 28) return `${fmtLog(l)} m`;
  let unit = UNITS[0];
  for (const u of UNITS) if (l >= u[0] - 1e-9) unit = u;
  return `${short(10 ** (l - unit[1]))} ${unit[2]}`;
}

// One landmark per scale, each about ten times wider than the last.
const LANDMARKS = [
  'a bacterium', 'a blood cell', 'a dust mite', 'a grain of sand', 'a ladybird', 'a mouse', 'a dog',
  'a blue whale', 'a cathedral', 'a mountain', 'a city', 'a small moon', 'a dwarf planet', 'the Earth', 'Jupiter',
  'the Sun', 'a giant star', 'a red supergiant', 'the inner planets', 'the solar system', 'a comet cloud',
  'a small nebula', 'a star cluster', 'a great nebula', 'a giant star cloud', 'a dwarf galaxy', 'the Milky Way',
  'a galaxy group', 'a galaxy cluster', 'a supercluster', 'a cosmic wall', 'the cosmic web', 'the seen universe',
];
const A = ['O', 'Va', 'Ke', 'Thu', 'Mi', 'Zo', 'Ra', 'Ely', 'Xu', 'Ny', 'Go', 'Si', 'Ba'];
const B = ['ma', 'lo', 'ri', 'then', 'ka', 'vu', 'dra', 'ne', 'phi', 'so', 'ul'];
const C = ['n', 'r', 's', 'x', 'l', 'th', ''];

/** Names never run out: past the known universe they are generated. */
export function scaleName(tier) {
  if (tier < LANDMARKS.length) return LANDMARKS[tier];
  const k = tier - LANDMARKS.length;
  const nth = Math.floor(k / 1001) + 1;
  return `the ${A[k % 13]}${B[k % 11]}${C[k % 7]}verse${nth > 1 ? ' ' + nth.toLocaleString('en-US') : ''}`;
}

export function rankName(n) {
  if (n > 39) return n.toLocaleString('en-US');
  let s = '';
  for (const [v, r] of [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) while (n >= v) { s += r; n -= v; }
  return s;
}
