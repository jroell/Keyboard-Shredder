// How each sound is made, from oscillators and filtered noise. No audio files.
import {
  contour,
  env,
  FLOOR,
  sweep,
  rand,
  note,
  burst,
  blip,
  bell,
  shimmer,
  pluck,
  sparkle,
  distChord,
  crowdSwell,
  type Voice,
} from './voice';

export type SfxName =
  | 'ui-move'
  | 'ui-select'
  | 'ui-back'
  | 'ui-error'
  | 'ui-toggle'
  | 'hit-perfect'
  | 'hit-great'
  | 'hit-good'
  | 'miss'
  | 'wrong'
  | 'combo-break'
  | 'combo-milestone'
  | 'mult-up'
  | 'boost-ready'
  | 'boost-on'
  | 'boost-off'
  | 'sustain-end'
  | 'count-tick'
  | 'count-go'
  | 'star'
  | 'star-gold'
  | 'score-tick'
  | 'grade-stamp'
  | 'new-record'
  | 'level-up'
  | 'unlock'
  | 'achievement'
  | 'xp-tick'
  | 'crowd-cheer'
  | 'crowd-roar'
  | 'crowd-boo'
  | 'crowd-clap'
  | 'fail'
  | 'word-complete'
  | 'whoosh'
  | 'attack'
  | 'riff';

export type Params = {
  t: number;
  pan: number;
  inten: number;
  k: number;
  lane: number;
  bright: number;
  lvl: number;
};

type Builder = (v: Voice, p: Params) => void;

const SCALE = [0, 3, 5, 7, 10];

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const num = (x: unknown, fallback: number) => (typeof x === 'number' && Number.isFinite(x) ? x : fallback);
const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

function laneFreq(lane: number): number {
  const l = clamp(Math.round(lane), 0, 9);
  return midiHz(64 + SCALE[l % 5] + 12 * Math.floor(l / 5));
}

export const BUILDERS: Record<SfxName, Builder> = {
  'ui-move': (v, p) => {
    note(v, { type: 'triangle', f: 960 * p.k, to: 700 * p.k, t: p.t, dur: 0.04, peak: 0.12, atk: 0.002 });
  },
  'ui-select': (v, p) => {
    blip(v, 660 * p.k, p.t, 0.07, 0.15);
    blip(v, 990 * p.k, p.t + 0.05, 0.07, 0.15);
  },
  'ui-back': (v, p) => {
    blip(v, 990 * p.k, p.t, 0.06, 0.14);
    blip(v, 660 * p.k, p.t + 0.05, 0.065, 0.14);
  },
  'ui-error': (v, p) => {
    const lp = v.filter('lowpass', 1100, 0.7);
    lp.connect(v.out);
    note(v, { type: 'square', f: 110 * p.k, to: 98 * p.k, t: p.t, dur: 0.18, peak: 0.13, atk: 0.006, dest: lp });
    note(v, { type: 'square', f: 116.5 * p.k, to: 103 * p.k, t: p.t, dur: 0.18, peak: 0.1, atk: 0.006, dest: lp });
  },
  'ui-toggle': (v, p) => {
    note(v, { type: 'sine', f: 1500 * p.k, to: 900 * p.k, t: p.t, dur: 0.06, peak: 0.12, atk: 0.001 });
    burst(v, { t: p.t, dur: 0.02, peak: 0.1, type: 'bandpass', f: 3500, q: 1.5, atk: 0.001 });
  },

  'hit-perfect': (v, p) => {
    pluck(v, laneFreq(p.lane) * p.k, p.t, 0.14, 0.3, 9 * p.bright);
    sparkle(v, p.t, 0.1);
  },
  'hit-great': (v, p) => {
    pluck(v, laneFreq(p.lane) * p.k, p.t, 0.13, 0.24, 6 * p.bright);
  },
  'hit-good': (v, p) => {
    pluck(v, laneFreq(p.lane) * p.k, p.t, 0.12, 0.18, 3.5 * p.bright);
  },
  miss: (v, p) => {
    const lp = v.filter('lowpass', 500, 1);
    sweep(lp.frequency, p.t, 500, 140, 0.16);
    lp.connect(v.out);
    note(v, { type: 'sawtooth', f: 90 * p.k, to: 70 * p.k, t: p.t, dur: 0.16, peak: 0.26, atk: 0.003, dest: lp });
    note(v, {
      type: 'sawtooth',
      f: 90 * p.k,
      to: 70 * p.k,
      t: p.t,
      dur: 0.16,
      peak: 0.18,
      atk: 0.003,
      detune: 45,
      dest: lp,
    });
    burst(v, { t: p.t, dur: 0.03, peak: 0.08, type: 'bandpass', f: 1800, q: 1, atk: 0.001 });
  },
  wrong: (v, p) => {
    const lp = v.filter('lowpass', 2600, 0.7);
    lp.connect(v.out);
    note(v, { type: 'square', f: 440 * p.k, t: p.t, dur: 0.09, peak: 0.1, atk: 0.001, dest: lp });
    note(v, { type: 'square', f: 466.16 * p.k, t: p.t, dur: 0.09, peak: 0.1, atk: 0.001, dest: lp });
    burst(v, { t: p.t, dur: 0.012, peak: 0.12, type: 'highpass', f: 3000, atk: 0.001 });
  },
  'combo-break': (v, p) => {
    const peak = 0.16 + 0.24 * p.inten;
    burst(v, { t: p.t, dur: 0.28, peak, type: 'bandpass', f: 3200, to: 260, q: 4, atk: 0.004 });
    const lp = v.filter('lowpass', 2500, 0.8);
    lp.connect(v.out);
    note(v, { type: 'sawtooth', f: 700 * p.k, to: 110 * p.k, t: p.t, dur: 0.28, peak: peak * 0.35, dest: lp });
  },

  'combo-milestone': (v, p) => {
    const count = 4 + Math.floor(p.inten * 2.99);
    const base = 67 + Math.round(p.inten * 9);
    const steps = [0, 4, 7, 12, 16, 19];
    for (let i = 0; i < count; i += 1) {
      const f = midiHz(base + steps[i]) * p.k;
      const t = p.t + i * 0.05;
      note(v, { type: 'triangle', f, t, dur: 0.2, peak: 0.14 });
      note(v, { type: 'sine', f: f * 2, t, dur: 0.16, peak: 0.05 });
    }
    const last = midiHz(base + steps[count - 1]) * p.k;
    shimmer(v, last, p.t + (count - 1) * 0.05, 0.3, 0.05);
  },
  'mult-up': (v, p) => {
    const lp = v.filter('lowpass', 5000, 0.8);
    lp.connect(v.out);
    note(v, { type: 'sawtooth', f: 300 * p.k, to: 1500 * p.k, t: p.t, dur: 0.15, peak: 0.13, atk: 0.01, dest: lp });
    note(v, { type: 'sine', f: 600 * p.k, to: 3000 * p.k, t: p.t, dur: 0.15, peak: 0.1, atk: 0.01 });
    burst(v, { t: p.t, dur: 0.01, peak: 0.12, type: 'highpass', f: 4000, atk: 0.001 });
  },
  'boost-ready': (v, p) => {
    const lp = v.filter('lowpass', 500, 2);
    sweep(lp.frequency, p.t, 500, 3500, 0.26);
    lp.connect(v.out);
    const g = v.gain(FLOOR);
    g.connect(lp);
    contour(g.gain, p.t, [
      [0.24, 0.17],
      [0.3, 0],
    ]);
    const a = v.osc('sawtooth', 196 * p.k, p.t, p.t + 0.34);
    const b = v.osc('sawtooth', 196 * p.k, p.t, p.t + 0.34);
    b.detune.value = 22;
    sweep(a.frequency, p.t, 196 * p.k, 262 * p.k, 0.26);
    sweep(b.frequency, p.t, 196 * p.k, 262 * p.k, 0.26);
    a.connect(g);
    b.connect(g);
    const buzz = v.osc('sine', 48, p.t, p.t + 0.34);
    const buzzDepth = v.gain(0.04);
    buzz.connect(buzzDepth);
    buzzDepth.connect(g.gain);
    bell(v, 1174.7 * p.k, p.t + 0.26, 0.24, 0.2);
  },
  'boost-on': (v, p) => {
    note(v, { type: 'sine', f: 150 * p.k, to: 40 * p.k, t: p.t, dur: 1.0, fdur: 0.7, peak: 0.42, atk: 0.01 });
    note(v, { type: 'sine', f: 300 * p.k, to: 80 * p.k, t: p.t, dur: 0.8, fdur: 0.7, peak: 0.14, atk: 0.01 });
    burst(v, {
      t: p.t,
      dur: 1.1,
      peak: 0.2,
      type: 'bandpass',
      f: 300,
      to: 6500,
      fdur: 0.5,
      q: 2,
      contour: [
        [0.5, 0.2],
        [1.1, 0],
      ],
    });
    const hit = p.t + 0.48;
    burst(v, { t: hit, dur: 0.15, peak: 0.2, type: 'lowpass', f: 1500, atk: 0.002 });
    distChord(v, [82.41 * p.k, 123.47 * p.k, 164.81 * p.k], hit, 0.62, 0.3, 5, 3200);
  },
  'boost-off': (v, p) => {
    const lp = v.filter('lowpass', 3200, 1);
    sweep(lp.frequency, p.t, 3200, 150, 0.55);
    lp.connect(v.out);
    note(v, { type: 'sawtooth', f: 800 * p.k, to: 60 * p.k, t: p.t, dur: 0.58, fdur: 0.55, peak: 0.22, dest: lp });
    note(v, { type: 'sine', f: 140 * p.k, to: 35 * p.k, t: p.t, dur: 0.55, peak: 0.22 });
    burst(v, { t: p.t, dur: 0.5, peak: 0.08, type: 'bandpass', f: 3000, to: 200, q: 1.2, atk: 0.01 });
  },
  'sustain-end': (v, p) => {
    bell(v, 1568 * p.k, p.t, 0.12, 0.15);
  },

  'count-tick': (v, p) => {
    note(v, { type: 'triangle', f: 1500 * p.k, to: 900 * p.k, t: p.t, dur: 0.05, peak: 0.2, atk: 0.001 });
    burst(v, { t: p.t, dur: 0.04, peak: 0.08, type: 'highpass', f: 7000, atk: 0.001 });
  },
  'count-go': (v, p) => {
    note(v, { type: 'triangle', f: 1760 * p.k, t: p.t, dur: 0.3, peak: 0.2, atk: 0.003 });
    note(v, { type: 'sine', f: 2640 * p.k, t: p.t, dur: 0.25, peak: 0.1, atk: 0.003 });
    burst(v, { t: p.t, dur: 0.06, peak: 0.14, type: 'bandpass', f: 5000, q: 1.5, atk: 0.001 });
  },
  star: (v, p) => {
    const f = 1046.5 * p.k;
    bell(v, f, p.t, 0.5, 0.2);
    shimmer(v, f, p.t, 0.5, 0.05);
  },
  'star-gold': (v, p) => {
    const root = 1046.5 * p.k;
    [1, 1.2599, 1.4983, 2].forEach((ratio, i) => {
      bell(v, root * ratio, p.t + i * 0.035, 1.2 - i * 0.05, 0.08);
    });
    shimmer(v, root, p.t, 1.2, 0.05);
    shimmer(v, root * 1.5, p.t + 0.05, 1.0, 0.03);
    burst(v, { t: p.t, dur: 0.1, peak: 0.06, type: 'highpass', f: 8000, atk: 0.002 });
  },
  'score-tick': (v, p) => {
    note(v, { type: 'triangle', f: 1800 * p.k, t: p.t, dur: 0.025, peak: 0.07, atk: 0.001 });
  },
  'grade-stamp': (v, p) => {
    note(v, { type: 'sine', f: 120 * p.k, to: 45 * p.k, t: p.t, dur: 0.35, fdur: 0.25, peak: 0.5, atk: 0.002 });
    burst(v, { t: p.t, dur: 0.08, peak: 0.28, type: 'lowpass', f: 3500, atk: 0.001 });
    burst(v, { t: p.t, dur: 0.05, peak: 0.15, type: 'bandpass', f: 900, q: 1, atk: 0.001 });
  },
  'new-record': (v, p) => {
    const lp = v.filter('lowpass', 3200, 0.8);
    lp.connect(v.out);
    const lick = [
      { m: 72, at: 0, dur: 0.17, harmony: 4 },
      { m: 76, at: 0.16, dur: 0.17, harmony: 4 },
      { m: 79, at: 0.32, dur: 0.58, harmony: 5 },
    ];
    for (const n of lick) {
      const t = p.t + n.at;
      const f = midiHz(n.m) * p.k;
      note(v, { type: 'sawtooth', f, t, dur: n.dur, peak: 0.11, atk: 0.015, dest: lp });
      note(v, { type: 'sawtooth', f, t, dur: n.dur, peak: 0.07, atk: 0.015, detune: 9, dest: lp });
      note(v, { type: 'triangle', f: midiHz(n.m + n.harmony) * p.k, t, dur: n.dur, peak: 0.1, atk: 0.015, dest: lp });
    }
    bell(v, midiHz(91) * p.k, p.t + 0.32, 0.55, 0.1);
  },

  'level-up': (v, p) => {
    const chord = [72, 76, 79, 84];
    chord.forEach((m, i) => {
      const f = midiHz(m) * p.k;
      note(v, { type: 'triangle', f, t: p.t + i * 0.09, dur: 0.25, peak: 0.15 });
      note(v, { type: 'sine', f: f * 2, t: p.t + i * 0.09, dur: 0.2, peak: 0.05 });
    });
    const hold = p.t + 0.36;
    for (const m of chord)
      note(v, { type: 'triangle', f: midiHz(m) * p.k, t: hold, dur: 0.94, peak: 0.075, atk: 0.02 });
    note(v, { type: 'sine', f: midiHz(48) * p.k, t: hold, dur: 0.9, peak: 0.12, atk: 0.02 });
    bell(v, midiHz(96) * p.k, hold, 0.9, 0.07);
    shimmer(v, midiHz(84) * p.k, hold, 0.94, 0.05);
  },
  unlock: (v, p) => {
    const chords: Array<[number, number[]]> = [
      [0, [84, 88, 91, 95]],
      [0.24, [89, 93, 96, 100]],
    ];
    for (const [at, notes] of chords) {
      notes.forEach((m, i) => bell(v, midiHz(m) * p.k, p.t + at + i * 0.03, at === 0 ? 0.5 : 0.55, 0.09));
      burst(v, { t: p.t + at, dur: 0.08, peak: 0.05, type: 'highpass', f: 8000, atk: 0.002 });
    }
  },
  achievement: (v, p) => {
    [84, 88, 91].forEach((m, i) => bell(v, midiHz(m) * p.k, p.t + i * 0.035, 0.6, 0.13));
    note(v, { type: 'sine', f: 100 * p.k, to: 50 * p.k, t: p.t, dur: 0.3, fdur: 0.25, peak: 0.35, atk: 0.003 });
  },
  'xp-tick': (v, p) => {
    note(v, { type: 'sine', f: 2400 * p.k, t: p.t, dur: 0.025, peak: 0.07, atk: 0.001 });
  },
  'crowd-cheer': (v, p) => {
    crowdSwell(v, p, 1.6, 0.3, 3 + Math.floor(Math.random() * 2), 0);
  },
  'crowd-roar': (v, p) => {
    crowdSwell(v, p, 2.8, 0.4, 5, 0.25);
  },
  'crowd-boo': (v, p) => {
    burst(v, {
      t: p.t,
      dur: 1.5,
      peak: 0.24,
      type: 'bandpass',
      f: 320,
      q: 1.1,
      kind: 'pink',
      contour: [
        [0.4, 0.24],
        [1.0, 0.24],
        [1.5, 0],
      ],
    });
    const lp = v.filter('lowpass', 700, 0.8);
    lp.connect(v.out);
    const count = 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < count; i += 1) {
      note(v, {
        type: 'sawtooth',
        f: rand(145, 155) * p.k,
        to: rand(108, 115) * p.k,
        t: p.t + rand(0, 0.45),
        dur: 1.0,
        fdur: 0.9,
        peak: 0.07,
        atk: 0.12,
        detune: rand(-12, 12),
        dest: lp,
      });
    }
  },
  'crowd-clap': (v, p) => {
    const count = 6 + Math.floor(Math.random() * 5);
    for (let i = 0; i < count; i += 1) {
      burst(v, {
        // Claps spread over the whole half second, so the effect always lasts its full length.
        t: p.t + (i / (count - 1)) * 0.44 + rand(0, 0.02),
        dur: rand(0.025, 0.04),
        peak: rand(0.08, 0.16),
        type: 'bandpass',
        f: rand(1500, 2800),
        q: 1.2,
        atk: 0.001,
      });
    }
  },

  fail: (v, p) => {
    burst(v, { t: p.t, dur: 0.55, peak: 0.22, type: 'bandpass', f: 4500, to: 180, q: 6, atk: 0.01 });
    const lp = v.filter('lowpass', 1800, 0.8);
    sweep(lp.frequency, p.t, 1800, 300, 1.3);
    lp.connect(v.out);
    for (const f of [220, 261.63, 329.63]) {
      for (const cents of [-12, 13]) {
        note(v, {
          type: 'sawtooth',
          f: f * p.k,
          to: (f * p.k) / 2,
          t: p.t + 0.05,
          dur: 1.3,
          fdur: 1.25,
          peak: 0.06,
          atk: 0.03,
          detune: cents,
          dest: lp,
        });
      }
    }
  },
  'word-complete': (v, p) => {
    bell(v, 1174.7 * p.k, p.t, 0.12, 0.14);
    bell(v, 1568 * p.k, p.t + 0.06, 0.12, 0.16);
  },
  whoosh: (v, p) => {
    burst(v, {
      t: p.t,
      dur: 0.35,
      peak: 0.2,
      type: 'bandpass',
      f: 400 * p.k,
      to: 3500 * p.k,
      q: 1.4,
      contour: [
        [0.14, 0.2],
        [0.35, 0],
      ],
    });
    burst(v, {
      t: p.t,
      dur: 0.3,
      peak: 0.06,
      type: 'highpass',
      f: 2500,
      contour: [
        [0.12, 0.06],
        [0.3, 0],
      ],
    });
  },
  attack: (v, p) => {
    const stop = p.t + 0.43;
    const square = v.osc('square', 1800 * p.k, p.t, stop);
    sweep(square.frequency, p.t, 1800 * p.k, 120 * p.k, 0.4);
    const mod = v.osc('sine', 260, p.t, stop);
    sweep(mod.frequency, p.t, 260, 70, 0.4);
    const ring = v.gain(0);
    mod.connect(ring.gain);
    square.connect(ring);
    const lp = v.filter('lowpass', 6000, 0.7);
    const g = v.gain(FLOOR);
    ring.connect(lp);
    lp.connect(g);
    g.connect(v.out);
    env(g.gain, p.t, 0.26, 0.004, 0.4);
    burst(v, { t: p.t, dur: 0.04, peak: 0.1, type: 'bandpass', f: 5000, q: 2, atk: 0.001 });
  },
  riff: (v, p) => {
    const lick = [
      { m: 52, at: 0, dur: 0.2 },
      { m: 55, at: 0.18, dur: 0.2 },
      { m: 57, at: 0.36, dur: 0.34 },
    ];
    for (const n of lick) {
      distChord(v, [midiHz(n.m) * p.k], p.t + n.at, n.dur, 0.24, 6, 2800 * p.bright);
    }
  },
};
