// The sound effects player: one bus, a cap on voices and the crowd bed.
import { BUILDERS, clamp, num, type Params, type SfxName } from './recipes';
import { noop, Voice, type Bus, type CrowdBed } from './voice';

export type { SfxName };

export type SfxOptions = {
  lane?: number;
  pan?: number;
  intensity?: number;
  at?: number;
  pitch?: number;
};

const MAX_VOICES = 96;
const CROWD_MAX = 0.22;

export const SFX_NAMES: readonly SfxName[] = Object.freeze(Object.keys(BUILDERS) as SfxName[]);

const HIT_NAMES: ReadonlySet<SfxName> = new Set<SfxName>(['hit-perfect', 'hit-great', 'hit-good']);

function resolve(ctx: AudioContext, o: SfxOptions): Params {
  const now = ctx.currentTime;
  const inten = clamp(num(o.intensity, 0.5), 0, 1);
  return {
    t: Math.max(num(o.at, now), now),
    pan: clamp(num(o.pan, 0), -1, 1),
    inten,
    k: 2 ** (clamp(num(o.pitch, 0), -24, 24) / 12),
    lane: num(o.lane, 0),
    bright: 0.7 + 0.6 * inten,
    lvl: 0.7 + 0.6 * inten,
  };
}

function resumeQuietly(ctx: AudioContext): void {
  Promise.resolve(ctx.resume()).catch(noop);
}

function smooth(param: AudioParam, target: number, now: number, constant = 0.1): void {
  param.cancelScheduledValues(now);
  param.setTargetAtTime(target, now, constant);
}

/** Loudness trims measured from offline renders, so quiet ticks stay audible over the music. */
const TRIM: Partial<Record<SfxName, number>> = {
  'ui-move': 3.2,
  'ui-toggle': 3,
  'ui-select': 1.7,
  'ui-back': 1.7,
  'ui-error': 2,
  'hit-perfect': 2.6,
  'hit-great': 2.6,
  'hit-good': 2.6,
  miss: 1.4,
  wrong: 1.6,
  'combo-break': 2.2,
  'mult-up': 3.2,
  'sustain-end': 2,
  'count-tick': 3.6,
  'count-go': 3,
  'score-tick': 3.2,
  'xp-tick': 3.2,
  star: 1.7,
  'grade-stamp': 2.2,
  'crowd-clap': 2.6,
  'crowd-cheer': 1.6,
  'crowd-boo': 1.9,
  attack: 2.2,
  whoosh: 1.4,
  fail: 1.3,
};

export class Sfx {
  enabled = true;
  hitSounds = true;
  private ctxRef: AudioContext | null = null;
  private owned = false;
  private disposed = false;
  private bus: Bus | null = null;
  private level = 0.7;

  constructor(context?: AudioContext) {
    if (context) this.ctxRef = context;
  }

  get context(): AudioContext | null {
    return this.ctxRef;
  }

  get volume(): number {
    return this.level;
  }

  set volume(value: number) {
    this.level = clamp(num(value, this.level), 0, 1);
    const bus = this.bus;
    if (!bus) return;
    try {
      const now = bus.ctx.currentTime;
      bus.master.gain.cancelScheduledValues(now);
      bus.master.gain.setTargetAtTime(this.level, now, 0.02);
    } catch {
      noop();
    }
  }

  attach(context: AudioContext): void {
    this.disposed = false;
    if (context === this.ctxRef) return;
    this.teardown();
    this.closeOwned();
    this.ctxRef = context;
    this.owned = false;
  }

  play(name: SfxName, options: SfxOptions = {}): void {
    if (!this.enabled) return;
    if (!this.hitSounds && HIT_NAMES.has(name)) return;
    let voice: Voice | null = null;
    try {
      const build = BUILDERS[name];
      if (!build) return;
      const ctx = this.ensureContext();
      if (!ctx || ctx.state === 'closed') return;
      if (ctx.state !== 'running') resumeQuietly(ctx);
      const bus = this.busFor(ctx);
      if (bus.active >= MAX_VOICES) return;
      const params = resolve(ctx, options ?? {});
      voice = new Voice(ctx, bus, params.lvl * (TRIM[name] ?? 1), params.pan);
      build(voice, params);
      voice.seal();
    } catch {
      voice?.dispose();
    }
  }

  crowd(level: number): void {
    try {
      const ctx = this.ctxRef;
      if (!ctx || this.disposed || ctx.state === 'closed') return;
      const target = this.enabled ? clamp(num(level, 0), 0, 1) : 0;
      const bus = this.busFor(ctx);
      let bed = bus.crowd;
      if (!bed) {
        if (target <= 0) return;
        if (ctx.state !== 'running') resumeQuietly(ctx);
        bed = this.startBed(ctx, bus);
        bus.crowd = bed;
      } else if (Math.abs(bed.level - target) < 0.002) {
        return;
      }
      bed.level = target;
      const now = ctx.currentTime;
      smooth(bed.gain.gain, target * CROWD_MAX, now);
      smooth(bed.depth.gain, target * CROWD_MAX * 0.35, now);
      smooth(bed.band.frequency, 700 + target * 1900, now);
    } catch {
      noop();
    }
  }

  stopCrowd(): void {
    const bus = this.bus;
    const bed = bus?.crowd;
    if (!bus || !bed) return;
    bus.crowd = null;
    try {
      const now = bus.ctx.currentTime;
      smooth(bed.gain.gain, 0, now, 0.05);
      bed.voice.stopAt(now + 0.3);
    } catch {
      bed.voice.dispose();
    }
  }

  dispose(): void {
    this.teardown();
    this.closeOwned();
    this.ctxRef = null;
    this.disposed = true;
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed) return null;
    if (this.ctxRef && this.ctxRef.state !== 'closed') return this.ctxRef;
    this.ctxRef = null;
    const scope = globalThis as unknown as {
      AudioContext?: new () => AudioContext;
      webkitAudioContext?: new () => AudioContext;
    };
    const Ctor = scope.AudioContext ?? scope.webkitAudioContext;
    if (!Ctor) return null;
    this.ctxRef = new Ctor();
    this.owned = true;
    return this.ctxRef;
  }

  private busFor(ctx: AudioContext): Bus {
    if (this.bus && this.bus.ctx === ctx) return this.bus;
    const master = ctx.createGain();
    master.gain.value = this.level;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 12;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.18;
    master.connect(comp);
    comp.connect(ctx.destination);
    this.bus = { ctx, master, comp, active: 0, crowd: null };
    return this.bus;
  }

  private startBed(ctx: AudioContext, bus: Bus): CrowdBed {
    const voice = new Voice(ctx, bus, 1, 0);
    try {
      const now = ctx.currentTime;
      const band = voice.filter('bandpass', 700, 0.5);
      const gain = voice.gain(0);
      const depth = voice.gain(0);
      band.connect(gain);
      gain.connect(voice.out);
      depth.connect(gain.gain);
      voice.noise(now, undefined, 'pink').connect(band);
      voice.osc('sine', 0.4, now).connect(depth);
      return { voice, gain, depth, band, level: -1 };
    } catch (error) {
      voice.stopAt(ctx.currentTime);
      voice.dispose();
      throw error;
    }
  }

  private teardown(): void {
    this.stopCrowd();
    const bus = this.bus;
    this.bus = null;
    if (!bus) return;
    for (const node of [bus.master, bus.comp]) {
      try {
        node.disconnect();
      } catch {
        noop();
      }
    }
  }

  private closeOwned(): void {
    const ctx = this.ctxRef;
    if (!ctx || !this.owned) return;
    this.owned = false;
    try {
      Promise.resolve(ctx.close()).catch(noop);
    } catch {
      noop();
    }
  }
}

export const sfx = new Sfx();
