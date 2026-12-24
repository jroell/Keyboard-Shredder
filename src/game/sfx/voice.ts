// One sound being played: its audio nodes, its envelopes and the noise it can draw on.
export const FLOOR = 0.0001;
const NOISE_SECONDS = 2;

export const noop = () => undefined;

export type NoiseKind = 'white' | 'pink';
export type Contour = ReadonlyArray<readonly [number, number]>;

/** The shared output every voice plays into. */
export type Bus = {
  ctx: AudioContext;
  master: GainNode;
  comp: DynamicsCompressorNode;
  active: number;
  crowd: CrowdBed | null;
};

export type CrowdBed = {
  voice: Voice;
  gain: GainNode;
  depth: GainNode;
  band: BiquadFilterNode;
  level: number;
};

function buildCurve(drive: number) {
  const n = 512;
  const curve = new Float32Array(n);
  const norm = Math.tanh(drive);
  for (let i = 0; i < n; i += 1) {
    curve[i] = Math.tanh(drive * ((i * 2) / (n - 1) - 1)) / norm;
  }
  return curve;
}

const curves = new Map<number, ReturnType<typeof buildCurve>>();

function driveCurve(drive: number) {
  let curve = curves.get(drive);
  if (!curve) {
    curve = buildCurve(drive);
    curves.set(drive, curve);
  }
  return curve;
}

const noiseCache = new WeakMap<AudioContext, Partial<Record<NoiseKind, AudioBuffer>>>();

function makeNoise(ctx: AudioContext, kind: NoiseKind): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * NOISE_SECONDS));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  if (kind === 'white') {
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
  }
  return buffer;
}

function noiseBuffer(ctx: AudioContext, kind: NoiseKind): AudioBuffer {
  let cache = noiseCache.get(ctx);
  if (!cache) {
    cache = {};
    noiseCache.set(ctx, cache);
  }
  let buffer = cache[kind];
  if (!buffer) {
    buffer = makeNoise(ctx, kind);
    cache[kind] = buffer;
  }
  return buffer;
}

export class Voice {
  readonly out: GainNode;
  private readonly nodes: AudioNode[] = [];
  private readonly sources: AudioScheduledSourceNode[] = [];
  private live = 0;
  private done = false;

  constructor(
    readonly ctx: AudioContext,
    private readonly bus: Bus,
    gain: number,
    pan: number,
  ) {
    this.out = this.add(ctx.createGain());
    this.out.gain.value = gain;
    let tail: AudioNode = this.out;
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      const panner = this.add(ctx.createStereoPanner());
      panner.pan.value = pan;
      this.out.connect(panner);
      tail = panner;
    }
    tail.connect(bus.master);
    bus.active += 1;
  }

  add<T extends AudioNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }

  gain(value: number): GainNode {
    const node = this.add(this.ctx.createGain());
    node.gain.value = value;
    return node;
  }

  filter(type: BiquadFilterType, frequency: number, q = 1): BiquadFilterNode {
    const node = this.add(this.ctx.createBiquadFilter());
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    return node;
  }

  shaper(drive: number): WaveShaperNode {
    const node = this.add(this.ctx.createWaveShaper());
    node.curve = driveCurve(drive);
    node.oversample = '2x';
    return node;
  }

  osc(type: OscillatorType, frequency: number, start: number, stop?: number): OscillatorNode {
    const node = this.add(this.ctx.createOscillator());
    node.type = type;
    node.frequency.value = frequency;
    this.track(node);
    node.start(start);
    if (stop !== undefined) node.stop(stop);
    return node;
  }

  noise(start: number, stop?: number, kind: NoiseKind = 'white'): AudioBufferSourceNode {
    const node = this.add(this.ctx.createBufferSource());
    node.buffer = noiseBuffer(this.ctx, kind);
    node.loop = true;
    this.track(node);
    node.start(start, Math.random() * (NOISE_SECONDS / 2));
    if (stop !== undefined) node.stop(stop);
    return node;
  }

  stopAt(when: number): void {
    for (const source of this.sources) {
      try {
        source.stop(when);
      } catch {
        noop();
      }
    }
  }

  seal(): void {
    if (this.live === 0) this.dispose();
  }

  dispose(): void {
    if (this.done) return;
    this.done = true;
    this.bus.active -= 1;
    for (const node of this.nodes) {
      try {
        node.disconnect();
      } catch {
        noop();
      }
    }
  }

  private track(source: AudioScheduledSourceNode): void {
    this.live += 1;
    this.sources.push(source);
    source.onended = () => {
      this.live -= 1;
      if (this.live <= 0) this.dispose();
    };
  }
}

export function env(param: AudioParam, t: number, peak: number, atk: number, dur: number): void {
  param.setValueAtTime(FLOOR, t);
  param.linearRampToValueAtTime(Math.max(peak, FLOOR * 2), t + atk);
  param.exponentialRampToValueAtTime(FLOOR, t + Math.max(dur, atk + 0.005));
}

export function contour(param: AudioParam, t: number, points: Contour): void {
  param.setValueAtTime(FLOOR, t);
  for (const [dt, value] of points) param.linearRampToValueAtTime(Math.max(value, FLOOR), t + dt);
}

export function sweep(param: AudioParam, t: number, from: number, to: number, dur: number): void {
  param.setValueAtTime(Math.max(from, FLOOR), t);
  param.exponentialRampToValueAtTime(Math.max(to, FLOOR), t + dur);
}

export const rand = (a: number, b: number) => a + Math.random() * (b - a);

type NoteSpec = {
  type: OscillatorType;
  f: number;
  to?: number;
  fdur?: number;
  t: number;
  dur: number;
  peak: number;
  atk?: number;
  detune?: number;
  dest?: AudioNode;
};

export function note(v: Voice, s: NoteSpec): OscillatorNode {
  const g = v.gain(FLOOR);
  const o = v.osc(s.type, s.f, s.t, s.t + s.dur + 0.03);
  if (s.detune) o.detune.value = s.detune;
  if (s.to !== undefined) sweep(o.frequency, s.t, s.f, s.to, s.fdur ?? s.dur);
  o.connect(g);
  g.connect(s.dest ?? v.out);
  env(g.gain, s.t, s.peak, s.atk ?? 0.004, s.dur);
  return o;
}

type BurstSpec = {
  t: number;
  dur: number;
  peak: number;
  type: BiquadFilterType;
  f: number;
  to?: number;
  fdur?: number;
  q?: number;
  atk?: number;
  kind?: NoiseKind;
  contour?: Contour;
  dest?: AudioNode;
};

export function burst(v: Voice, s: BurstSpec): GainNode {
  const src = v.noise(s.t, s.t + s.dur + 0.03, s.kind);
  const filter = v.filter(s.type, s.f, s.q ?? 1);
  if (s.to !== undefined) sweep(filter.frequency, s.t, s.f, s.to, s.fdur ?? s.dur);
  const g = v.gain(FLOOR);
  src.connect(filter);
  filter.connect(g);
  g.connect(s.dest ?? v.out);
  if (s.contour) contour(g.gain, s.t, s.contour);
  else env(g.gain, s.t, s.peak, s.atk ?? 0.002, s.dur);
  return g;
}

export function blip(v: Voice, f: number, t: number, dur: number, peak: number): void {
  note(v, { type: 'triangle', f, t, dur, peak });
  note(v, { type: 'sine', f: f * 2, t, dur: dur * 0.8, peak: peak * 0.35 });
}

const BELL_PARTIALS = [
  [1, 1, 1],
  [2.76, 0.45, 0.55],
  [5.4, 0.22, 0.35],
  [8.93, 0.1, 0.22],
] as const;

export function bell(v: Voice, f: number, t: number, dur: number, peak: number): void {
  const root = Math.min(f, 12000);
  for (const [ratio, amp, life] of BELL_PARTIALS) {
    if (root * ratio > 15000) continue;
    note(v, { type: 'sine', f: root * ratio, t, dur: dur * life, peak: peak * amp, atk: 0.002 });
  }
}

export function shimmer(v: Voice, f: number, t: number, dur: number, peak: number): void {
  for (const ratio of [2, 2.012, 3.02]) {
    if (f * ratio > 15000) continue;
    note(v, { type: 'sine', f: f * ratio, t: t + 0.02, dur, peak, atk: Math.min(0.08, dur * 0.2) });
  }
}

export function pluck(v: Voice, f: number, t: number, dur: number, peak: number, bright: number): void {
  const cutoff = Math.min(f * bright, 14000);
  const lp = v.filter('lowpass', cutoff, 0.8);
  sweep(lp.frequency, t, cutoff, Math.max(f * 1.2, 200), dur);
  const g = v.gain(FLOOR);
  const sawLevel = v.gain(0.55);
  const triLevel = v.gain(0.35);
  const saw = v.osc('sawtooth', f, t, t + dur + 0.03);
  const tri = v.osc('triangle', f, t, t + dur + 0.03);
  tri.detune.value = 7;
  saw.connect(sawLevel);
  tri.connect(triLevel);
  sawLevel.connect(lp);
  triLevel.connect(lp);
  lp.connect(g);
  g.connect(v.out);
  env(g.gain, t, peak, 0.002, dur);
}

export function sparkle(v: Voice, t: number, peak: number): void {
  burst(v, { t, dur: 0.05, peak, type: 'bandpass', f: 6000, q: 3, atk: 0.001 });
  note(v, { type: 'sine', f: 6000, t, dur: 0.03, peak: peak * 0.4, atk: 0.001 });
}

export function distChord(
  v: Voice,
  freqs: number[],
  t: number,
  dur: number,
  peak: number,
  drive: number,
  cutoff: number,
  atk = 0.004,
): void {
  const pre = v.gain(0.6 / freqs.length);
  const ws = v.shaper(drive);
  const lp = v.filter('lowpass', cutoff, 0.9);
  sweep(lp.frequency, t, cutoff, Math.max(cutoff * 0.35, 300), dur);
  const g = v.gain(FLOOR);
  pre.connect(ws);
  ws.connect(lp);
  lp.connect(g);
  g.connect(v.out);
  for (const f of freqs) {
    for (const cents of [-8, 8]) {
      const o = v.osc('sawtooth', f, t, t + dur + 0.03);
      o.detune.value = cents;
      o.connect(pre);
    }
  }
  env(g.gain, t, peak, atk, dur);
}

function crowdContour(dur: number, peak: number): Contour {
  return [
    [dur * 0.3, peak],
    [dur * 0.65, peak * 0.9],
    [dur, 0],
  ];
}

export function crowdSwell(
  v: Voice,
  p: { t: number; k: number },
  dur: number,
  peak: number,
  whoos: number,
  low: number,
): void {
  const swell = burst(v, {
    t: p.t,
    dur,
    peak,
    type: 'bandpass',
    f: 800,
    to: 2500,
    q: 0.9,
    kind: 'pink',
    contour: crowdContour(dur, peak),
  });
  const wobble = v.osc('sine', rand(3, 4.5), p.t, p.t + dur + 0.03);
  const depth = v.gain(peak * 0.18);
  wobble.connect(depth);
  depth.connect(swell.gain);
  if (low > 0) {
    burst(v, {
      t: p.t,
      dur,
      peak: low,
      type: 'lowpass',
      f: 420,
      q: 0.7,
      kind: 'pink',
      contour: crowdContour(dur, low),
    });
  }
  for (let i = 0; i < whoos; i += 1) {
    const start = p.t + rand(0.05, dur * 0.55);
    const f0 = rand(520, 760) * p.k;
    const len = rand(0.28, 0.42);
    for (const cents of [-14, 11]) {
      note(v, {
        type: 'sine',
        f: f0,
        to: f0 * rand(1.25, 1.6),
        t: start,
        dur: len,
        peak: 0.04,
        atk: 0.06,
        detune: cents,
      });
    }
  }
}
