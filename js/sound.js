// Small synthesised sounds; no audio files. Starts on the first touch.
let ctx = null, out = null, last = {};
export const sound = {
  on: true,
  wake() {
    try {
      if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); out = ctx.createGain(); out.gain.value = .16; out.connect(ctx.destination); }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch { ctx = null; }
  },
  play(name, g = 0) {
    if (!this.on || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - (last[name] || -1) < (name === 'fire' ? .11 : .05)) return;
    last[name] = now;
    const tone = (f0, f1, len, type = 'sine', vol = 1, wait = 0) => {
      const o = ctx.createOscillator(), v = ctx.createGain(), t = now + wait;
      o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
      v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(.001, t + len);
      o.connect(v); v.connect(out); o.start(t); o.stop(t + len);
    };
    if (name === 'eat') tone(420 + g * 380, 640 + g * 500, .08, 'sine', .55);
    if (name === 'fire') tone(300, 170, .06, 'triangle', .22);
    if (name === 'kill') tone(190, 50, .2, 'square', .4);
    if (name === 'hurt') tone(150, 45, .3, 'sawtooth', .8);
    if (name === 'apex') { tone(70, 50, .9, 'sawtooth', .9); tone(74, 48, .9, 'square', .4); }
    if (name === 'leap') [0, 4, 7, 12, 16].forEach((n, i) => tone(220 * 2 ** (n / 12), 440 * 2 ** (n / 12), .5, 'triangle', .5, i * .09));
    if (name === 'over') tone(300, 40, 1.1, 'triangle', 1);
  },
};
