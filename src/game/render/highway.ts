// One player's neck: the track, the gems coming down it and the judgement over it.
import type { Chart, SongEvent } from '../../../shared/song';
import type { ScoreEvent, Scoring } from '../../../shared/scoring';
import { HIGHWAYS, rgba, type HighwayTheme } from '../themes';
import { drawTargets, gemSprite, SPRITE_H, SPRITE_W } from './gems';
import { drawJudgement, JUDGE_COLORS, JUDGE_TEXT, type Judgement } from './judgement';
import { beatPulse } from './beat';
import { BOOST_COLOR, Particles } from './particles';
import type { HighwayLook, LaneLayout } from './types';

const Z = 2.5;
const NEAR = -0.2;
export class Highway {
  x = 0;
  y = 0;
  w = 100;
  h = 100;
  wobble = 0;
  /** 0 to 1 from a whammy bar. Makes held tails shake. */
  whammy = 0;
  dim = 0;
  energy = 0;
  private particles = new Particles();
  private beams: number[] = [];
  private targetFlash: { until: number; bad: boolean }[] = [];
  private missed = new Set<string>();
  private judge: Judgement | null = null;
  private first = 0;
  private lastTime = -Infinity;
  private shake = 0;
  private bolts: { points: [number, number][]; until: number }[] = [];
  private nextBolt = 0;
  private stars: [number, number, number][] = [];
  private flash = 0;

  constructor(
    public scoring: Scoring,
    public events: SongEvent[],
    public layout: LaneLayout,
    public look: HighwayLook,
  ) {
    for (let i = 0; i < 60; i++) this.stars.push([Math.random(), Math.random(), Math.random()]);
  }

  reset(scoring: Scoring, events: SongEvent[]) {
    this.scoring = scoring;
    this.events = events;
    this.missed.clear();
    this.particles.clear();
    this.judge = null;
    this.first = 0;
    this.lastTime = -Infinity;
  }

  private scale(depth: number) {
    return 1 / (1 + Z * depth);
  }
  private get strikeY() {
    return this.y + this.h * 0.8;
  }
  private get farY() {
    return this.y + this.h * 0.05;
  }
  private get nearHalf() {
    return this.w * 0.5 * (this.layout.columns > 6 ? 0.94 : 0.8);
  }
  private py(depth: number) {
    const far = this.scale(1);
    const vanish = (this.farY - this.strikeY * far) / (1 - far);
    return vanish + (this.strikeY - vanish) * this.scale(depth);
  }
  private half(depth: number) {
    return this.nearHalf * this.scale(depth);
  }
  private px(column: number, depth: number, timeMs = 0) {
    const centre =
      this.x + this.w / 2 + (this.wobble ? Math.sin(timeMs / 130 + depth * 7) * this.w * 0.035 * this.wobble : 0);
    return centre + ((column + 0.5) / this.layout.columns - 0.5) * 2 * this.half(depth);
  }
  private laneWidth(depth: number) {
    return (2 * this.half(depth)) / this.layout.columns;
  }
  targetPoint(column: number) {
    return { x: column < 0 ? this.x + this.w / 2 : this.px(column, 0), y: this.strikeY };
  }

  press(lane: number, now: number) {
    const column = this.layout.column(lane);
    this.beams[column < 0 ? this.layout.columns : column] = now;
  }

  onScore(event: ScoreEvent, now: number) {
    if (event.type === 'hit') {
      const detail = event.judgement === 'Perfect' ? '' : event.offsetMs < 0 ? 'EARLY' : 'LATE';
      this.judge = this.look.plainHits
        ? { text: 'NICE', color: JUDGE_COLORS.Great, at: now, detail: '' }
        : { text: JUDGE_TEXT[event.judgement], color: JUDGE_COLORS[event.judgement], at: now, detail };
      for (const lane of event.lanes)
        this.burst(
          lane,
          event.judgement === 'Perfect' ? 1 : event.judgement === 'Great' ? 0.7 : 0.45,
          now,
          event.boosted,
        );
      if (event.judgement === 'Perfect' && !this.look.calm) this.flash = Math.min(1, this.flash + 0.25);
    } else if (event.type === 'miss') {
      this.missed.add(event.event.id);
      this.judge = { text: 'MISS', color: JUDGE_COLORS.Miss, at: now, detail: '' };
      for (const lane of event.lanes) this.flashTarget(lane, now, true);
      this.shake = Math.max(this.shake, event.brokeCombo >= 10 ? 9 : 4);
    } else if (event.type === 'wrong') {
      this.judge = { text: 'OOPS', color: JUDGE_COLORS['Wrong key'], at: now, detail: '' };
      for (const lane of event.lanes) this.flashTarget(lane, now, true);
      this.shake = Math.max(this.shake, 3);
    } else if (event.type === 'drop') {
      this.judge = { text: 'DROPPED', color: JUDGE_COLORS['Sustain dropped'], at: now, detail: '' };
    } else if (event.type === 'sustain') {
      for (const lane of event.lanes) this.burst(lane, 0.5, now, false);
    } else if (event.type === 'boost') {
      this.shake = 16;
      this.flash = 1;
      for (let i = 0; i < 70; i++) {
        const side = i % 2 ? 1 : -1;
        const depth = Math.random();
        this.particles.spawn(
          'spark',
          this.x + this.w / 2 + side * this.half(depth),
          this.py(depth),
          side * (60 + Math.random() * 260),
          -80 - Math.random() * 260,
          500 + Math.random() * 500,
          3,
          BOOST_COLOR,
        );
      }
    }
  }

  celebrate(strength: number) {
    this.particles.celebrate(this.x, this.w, this.strikeY, this.h, strength);
  }

  private flashTarget(lane: number, now: number, bad: boolean) {
    const column = this.layout.column(lane);
    this.targetFlash[column < 0 ? this.layout.columns : column] = { until: now + 220, bad };
  }

  private burst(lane: number, power: number, now: number, boosted: boolean) {
    const column = this.layout.column(lane);
    this.flashTarget(lane, now, false);
    const { x, y } = this.targetPoint(column);
    const unit = this.laneWidth(0);
    const { fx, calm } = this.look;
    this.particles.burst({
      x,
      y,
      color: boosted ? BOOST_COLOR : this.layout.color(lane),
      unit,
      spread: column < 0 ? this.nearHalf * 1.6 : unit * 0.5,
      ring: column < 0 ? this.nearHalf : unit * 0.55,
      power,
      now,
      fx,
      calm,
    });
    if (fx === 'lightning' && !calm) {
      const points: [number, number][] = [[x, y]];
      let bx = x;
      for (let step = 1; step <= 6; step++) {
        bx += (Math.random() - 0.5) * unit * 0.7;
        points.push([bx, y - step * this.h * 0.035 * (0.6 + power)]);
      }
      this.bolts.push({ points, until: now + 110 });
    }
  }

  draw(ctx: CanvasRenderingContext2D, chart: Chart, timeMs: number, now: number, dt: number) {
    const { layout, scoring, look } = this;
    const theme: HighwayTheme = HIGHWAYS[look.theme] ?? HIGHWAYS.classic;
    const boosting = scoring.boosting(timeMs);
    const pulse = beatPulse(chart, timeMs);
    const columns = layout.columns;
    if (timeMs < this.lastTime - 200) this.first = 0;
    this.lastTime = timeMs;
    this.energy += ((boosting ? 1 : Math.min(1, scoring.combo / 40)) - this.energy) * Math.min(1, dt / 300);
    this.shake *= Math.exp(-dt / 90);
    this.flash *= Math.exp(-dt / 140);

    ctx.save();
    if (this.shake > 0.3 && !look.calm)
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake * 0.6);
    const cx = this.x + this.w / 2;
    const yFar = this.py(1);
    const yNear = Math.min(this.y + this.h, this.py(NEAR));
    const nearDepth = NEAR;

    // Bed.
    const bedPath = () => {
      ctx.beginPath();
      ctx.moveTo(cx - this.half(1), yFar);
      ctx.lineTo(cx + this.half(1), yFar);
      ctx.lineTo(cx + this.half(nearDepth), this.py(nearDepth));
      ctx.lineTo(cx - this.half(nearDepth), this.py(nearDepth));
      ctx.closePath();
    };
    const bed = ctx.createLinearGradient(0, yFar, 0, yNear);
    const far = boosting ? '#04162e' : theme.bedFar;
    const near = boosting ? '#0a2a55' : theme.bedNear;
    bed.addColorStop(0, rgba(far.slice(0, 7), 0));
    bed.addColorStop(0.1, rgba(far.slice(0, 7), 0.9));
    bed.addColorStop(1, rgba(near.slice(0, 7), 0.97));
    bedPath();
    ctx.fillStyle = bed;
    ctx.fill();
    ctx.save();
    bedPath();
    ctx.clip();
    this.pattern(ctx, theme, timeMs, pulse, boosting);

    // Lane tints and dividers.
    for (let column = 0; column < columns; column++) {
      const tint = ctx.createLinearGradient(0, this.py(0.9), 0, this.strikeY);
      const color = layout.targets[column]?.color ?? '#ffffff';
      tint.addColorStop(0, rgba(color, 0));
      tint.addColorStop(1, rgba(color, 0.13 + 0.05 * pulse));
      ctx.fillStyle = tint;
      ctx.beginPath();
      ctx.moveTo(this.px(column - 0.5, 1, timeMs), yFar);
      ctx.lineTo(this.px(column + 0.5, 1, timeMs), yFar);
      ctx.lineTo(this.px(column + 0.5, nearDepth, timeMs), this.py(nearDepth));
      ctx.lineTo(this.px(column - 0.5, nearDepth, timeMs), this.py(nearDepth));
      ctx.fill();
      const beamAge = now - (this.beams[column] ?? -Infinity);
      if (beamAge < 180) {
        const beam = ctx.createLinearGradient(0, this.py(0.55), 0, this.strikeY);
        beam.addColorStop(0, rgba(color, 0));
        beam.addColorStop(1, rgba(color, 0.42 * (1 - beamAge / 180)));
        ctx.fillStyle = beam;
        ctx.fill();
      }
    }
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = boosting ? rgba(BOOST_COLOR, 0.35) : theme.lane;
    for (let line = 1; line < columns; line++) {
      ctx.beginPath();
      ctx.moveTo(this.px(line - 0.5, 1, timeMs), yFar);
      ctx.lineTo(this.px(line - 0.5, nearDepth, timeMs), this.py(nearDepth));
      ctx.stroke();
    }

    // Beat lines travel with the notes.
    const beats = chart.beatsMs;
    for (let i = 0; i < beats.length; i++) {
      const delta = beats[i] - timeMs;
      if (delta < look.lookahead * nearDepth) continue;
      if (delta > look.lookahead) break;
      const depth = delta / look.lookahead;
      const y = this.py(depth);
      const down = chart.downbeatsMs.includes(beats[i]);
      ctx.strokeStyle = down ? theme.downbeat : theme.fret;
      ctx.lineWidth = (down ? 3.5 : 1.5) * this.scale(depth) + 0.5;
      ctx.beginPath();
      ctx.moveTo(cx - this.half(depth), y);
      ctx.lineTo(cx + this.half(depth), y);
      ctx.stroke();
    }
    ctx.restore();

    // Rails.
    const railColor = boosting ? BOOST_COLOR : theme.rail;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const side of [-1, 1]) {
      for (const [width, alpha] of [
        [14, 0.1 + 0.2 * this.energy + 0.12 * pulse],
        [5, 0.75],
      ] as const) {
        ctx.strokeStyle = rgba(width > 6 ? (boosting ? BOOST_COLOR : theme.glow) : railColor, alpha);
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(cx + side * this.half(1), yFar);
        ctx.lineTo(cx + side * this.half(nearDepth), this.py(nearDepth));
        ctx.stroke();
      }
    }
    if (boosting && !look.calm) {
      if (now > this.nextBolt) {
        this.nextBolt = now + 70;
        const side = Math.random() < 0.5 ? -1 : 1;
        const start = Math.random() * 0.8;
        const points: [number, number][] = [];
        for (let step = 0; step <= 6; step++) {
          const depth = start + step * 0.035;
          points.push([cx + side * this.half(depth) + (Math.random() - 0.5) * 26, this.py(depth)]);
        }
        this.bolts.push({ points, until: now + 120 });
      }
    }
    if (!look.calm && (boosting || scoring.combo >= 30) && Math.random() < 0.7) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const depth = Math.random() * 0.75 - 0.1;
      const hot = boosting ? BOOST_COLOR : Math.random() < 0.5 ? '#ff7a18' : '#ffd91f';
      this.particles.spawn(
        'ember',
        cx + side * this.half(depth),
        this.py(depth),
        side * (10 + Math.random() * 50),
        -90 - Math.random() * 200,
        350 + Math.random() * 350,
        this.w * (0.012 + Math.random() * 0.02) * this.scale(depth),
        hot,
      );
    }
    this.bolts = this.bolts.filter(bolt => bolt.until > now);
    for (const bolt of this.bolts) {
      ctx.strokeStyle = 'rgba(210,250,255,.95)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      bolt.points.forEach(([bx, by], index) => (index ? ctx.lineTo(bx, by) : ctx.moveTo(bx, by)));
      ctx.stroke();
    }
    // Strike line.
    ctx.strokeStyle = rgba(boosting ? BOOST_COLOR : '#ffffff', 0.5 + 0.3 * pulse);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - this.half(0), this.strikeY);
    ctx.lineTo(cx + this.half(0), this.strikeY);
    ctx.stroke();
    ctx.restore();

    this.drawTargets(ctx, timeMs, now, false);

    // Notes, far to near.
    while (
      this.first < this.events.length &&
      this.events[this.first].timeMs + this.events[this.first].durationMs < timeMs - 450
    )
      this.first++;
    const visible: SongEvent[] = [];
    for (let i = this.first; i < this.events.length; i++) {
      const event = this.events[i];
      if (event.timeMs > timeMs + look.lookahead) break;
      const consumed = scoring.consumed.has(event.id);
      if (consumed && !scoring.sustaining.has(event.id) && !this.missed.has(event.id)) continue;
      visible.push(event);
    }
    for (let i = visible.length - 1; i >= 0; i--) this.drawNote(ctx, visible[i], timeMs, now);

    this.drawTargets(ctx, timeMs, now, true);
    this.particles.draw(ctx, dt);
    if (this.judge && look.showJudgement !== false)
      drawJudgement(ctx, this.judge, {
        x: this.x + this.w / 2,
        baseline: this.strikeY - this.h * 0.2,
        width: this.w,
        now,
      });
    if (this.flash > 0.02 && !look.calm) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(cx, this.strikeY, 10, cx, this.strikeY, this.w * 0.7);
      glow.addColorStop(0, rgba(boosting ? BOOST_COLOR : theme.glow, 0.22 * this.flash));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(this.x, this.y, this.w, this.h);
      ctx.restore();
    }
    if (this.dim > 0) {
      ctx.fillStyle = `rgba(6,4,10,${this.dim})`;
      ctx.fillRect(this.x, this.y, this.w, this.h);
    }
    ctx.restore();
  }

  private pattern(
    ctx: CanvasRenderingContext2D,
    theme: HighwayTheme,
    timeMs: number,
    pulse: number,
    boosting: boolean,
  ) {
    const cx = this.x + this.w / 2;
    if (boosting) {
      const glow = ctx.createLinearGradient(0, this.farY, 0, this.strikeY);
      glow.addColorStop(0, 'rgba(60,180,255,0)');
      glow.addColorStop(1, `rgba(60,180,255,${0.16 + 0.12 * pulse})`);
      ctx.fillStyle = glow;
      ctx.fillRect(this.x, this.y, this.w, this.h);
      return;
    }
    if (theme.pattern === 'stars') {
      for (const [sx, sy, phase] of this.stars) {
        const depth = (sy + timeMs / 9000) % 1;
        const alpha = 0.35 + 0.5 * Math.sin(timeMs / 400 + phase * 9);
        ctx.fillStyle = `rgba(220,228,255,${Math.max(0, alpha)})`;
        ctx.fillRect(cx + (sx - 0.5) * 2 * this.half(1 - depth), this.py(1 - depth), 2, 2);
      }
    } else if (theme.pattern === 'lava') {
      for (let i = 0; i < 5; i++) {
        const depth = (i / 5 + timeMs / 7000) % 1;
        const y = this.py(1 - depth);
        const x = cx + Math.sin(i * 2.4 + timeMs / 1900) * this.half(1 - depth) * 0.7;
        const radius = this.w * 0.2 * this.scale(1 - depth);
        const blob = ctx.createRadialGradient(x, y, 0, x, y, radius);
        blob.addColorStop(0, `rgba(255,120,30,${0.22 + 0.1 * pulse})`);
        blob.addColorStop(1, 'rgba(255,60,0,0)');
        ctx.fillStyle = blob;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
    } else if (theme.pattern === 'ice' || theme.pattern === 'gold') {
      const sweep = ((timeMs / 2600) % 1.6) - 0.3;
      const y = this.py(1 - sweep);
      const sheen = ctx.createLinearGradient(0, y - 60, 0, y + 60);
      const tone = theme.pattern === 'ice' ? '220,248,255' : '255,236,160';
      sheen.addColorStop(0, `rgba(${tone},0)`);
      sheen.addColorStop(0.5, `rgba(${tone},.16)`);
      sheen.addColorStop(1, `rgba(${tone},0)`);
      ctx.fillStyle = sheen;
      ctx.fillRect(this.x, y - 60, this.w, 120);
    } else if (theme.pattern === 'sun') {
      const y = this.py(1) + this.h * 0.02;
      const sun = ctx.createLinearGradient(0, y - this.h * 0.02, 0, y + this.h * 0.2);
      sun.addColorStop(0, 'rgba(255,211,110,.5)');
      sun.addColorStop(1, 'rgba(255,95,191,0)');
      ctx.fillStyle = sun;
      ctx.beginPath();
      ctx.arc(cx, y + this.h * 0.03, this.w * 0.14, Math.PI, 0);
      ctx.fill();
    } else if (theme.pattern === 'wood') {
      ctx.fillStyle = 'rgba(255,225,180,.035)';
      for (let i = 0; i < 9; i++) {
        const offset = (i / 9 - 0.5) * 2;
        ctx.beginPath();
        ctx.moveTo(cx + offset * this.half(1), this.py(1));
        ctx.lineTo(cx + (offset + 0.07) * this.half(1), this.py(1));
        ctx.lineTo(cx + (offset + 0.07) * this.half(NEAR), this.py(NEAR));
        ctx.lineTo(cx + offset * this.half(NEAR), this.py(NEAR));
        ctx.fill();
      }
    }
    if (theme.pattern === 'grid' || theme.pattern === 'sun') {
      ctx.strokeStyle = rgba(theme.glow, 0.16 + 0.1 * pulse);
      ctx.lineWidth = 1;
      const step = 250;
      for (let line = -(timeMs % step); line < this.look.lookahead; line += step) {
        const depth = line / this.look.lookahead;
        if (depth < NEAR) continue;
        const y = this.py(depth);
        ctx.beginPath();
        ctx.moveTo(cx - this.half(depth), y);
        ctx.lineTo(cx + this.half(depth), y);
        ctx.stroke();
      }
    }
  }

  private drawTargets(ctx: CanvasRenderingContext2D, timeMs: number, now: number, top: boolean) {
    drawTargets(
      ctx,
      {
        layout: this.layout,
        held: this.scoring.held,
        unit: this.laneWidth(0),
        y: this.strikeY,
        xOf: column => this.px(column, 0, timeMs),
        flashes: this.targetFlash,
      },
      now,
      top,
    );
  }

  private drawNote(ctx: CanvasRenderingContext2D, event: SongEvent, timeMs: number, now: number) {
    const { layout, scoring, look } = this;
    const sustaining = scoring.sustaining.has(event.id);
    const missed = this.missed.has(event.id);
    const raw = (event.timeMs - timeMs) / look.lookahead;
    const depth = sustaining ? 0 : Math.max(NEAR, raw);
    if (!sustaining && raw < NEAR && event.timeMs + event.durationMs < timeMs) return;
    const scale = this.scale(depth);
    const y = this.py(depth);
    let alpha = Math.min(1, (1 - raw) * 6);
    if (look.hidden && !sustaining) alpha *= Math.max(0, Math.min(1, (raw - 0.18) * 5));
    if (missed) alpha *= 0.45;
    if (alpha <= 0.01 && !event.durationMs) return;
    const unit = this.laneWidth(depth);
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);

    if (event.durationMs > 0) {
      const tailDepth = Math.min(1, Math.max(NEAR, (event.timeMs + event.durationMs - timeMs) / look.lookahead));
      if (tailDepth > depth) {
        for (const lane of event.lanes) {
          const column = layout.column(lane);
          const color = missed ? '#666672' : layout.color(lane);
          const jitter = sustaining ? Math.sin(now / 28 + lane) * unit * (0.03 + 0.16 * this.whammy) : 0;
          const x0 = this.px(column, depth, timeMs) + jitter;
          const x1 = this.px(column, tailDepth, timeMs);
          const w0 = unit * (sustaining ? 0.2 : 0.14);
          const w1 = this.laneWidth(tailDepth) * (sustaining ? 0.2 : 0.14);
          ctx.fillStyle = rgba(color, sustaining ? 0.95 : 0.8);
          ctx.beginPath();
          ctx.moveTo(x1 - w1, this.py(tailDepth));
          ctx.lineTo(x1 + w1, this.py(tailDepth));
          ctx.lineTo(x0 + w0, y);
          ctx.lineTo(x0 - w0, y);
          ctx.fill();
          ctx.fillStyle = sustaining ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.35)';
          ctx.beginPath();
          ctx.moveTo(x1 - w1 * 0.3, this.py(tailDepth));
          ctx.lineTo(x1 + w1 * 0.3, this.py(tailDepth));
          ctx.lineTo(x0 + w0 * 0.3, y);
          ctx.lineTo(x0 - w0 * 0.3, y);
          ctx.fill();
          if (sustaining && Math.random() < 0.6) {
            this.particles.spawn(
              'spark',
              x0 + (Math.random() - 0.5) * unit * 0.4,
              y,
              (Math.random() - 0.5) * 240,
              -120 - Math.random() * 300,
              220,
              2.2,
              Math.random() < 0.5 ? '#ffffff' : color,
              700,
            );
          }
        }
      }
    }
    if (sustaining) {
      ctx.restore();
      return;
    }

    const columns = event.lanes.map(lane => layout.column(lane));
    if (event.lanes.length > 1) {
      const xs = columns.map(column => this.px(column, depth, timeMs));
      ctx.strokeStyle = missed ? 'rgba(160,160,170,.6)' : 'rgba(255,255,255,.85)';
      ctx.lineWidth = Math.max(2, 9 * scale);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(Math.min(...xs), y);
      ctx.lineTo(Math.max(...xs), y);
      ctx.stroke();
    }
    for (const lane of event.lanes) {
      const column = layout.column(lane);
      // Gems keep their lane color in overdrive, so the next chord stays readable.
      const color = missed ? '#666672' : layout.color(lane);
      const label = layout.gemLabel(lane);
      if (column < 0) {
        const half = this.half(depth) * 0.92;
        const height = Math.max(4, unit * 0.2);
        ctx.fillStyle = rgba(color, 0.92);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1, 3 * scale);
        ctx.beginPath();
        ctx.roundRect(this.x + this.w / 2 - half, y - height / 2, half * 2, height, height / 2);
        ctx.fill();
        ctx.stroke();
        if (scale > 0.45) {
          ctx.fillStyle = '#16102a';
          ctx.font = `800 ${Math.round(height * 0.72)}px "Barlow Condensed", system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('SPACE', this.x + this.w / 2, y + 1);
        }
        continue;
      }
      const x = this.px(column, depth, timeMs);
      const width = unit * (layout.columns > 6 ? 0.98 : 0.86) * (SPRITE_W / 152);
      const height = (width * SPRITE_H) / SPRITE_W;
      ctx.drawImage(
        gemSprite(label && layout.columns > 6 ? 'round' : look.gem, color),
        x - width / 2,
        y - (height * 82) / SPRITE_H,
        width,
        height,
      );
      if (label) {
        const size = Math.max(9, unit * (layout.columns > 6 ? 0.46 : 0.3));
        ctx.font = `800 ${size}px "Barlow Condensed", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = Math.max(2, size * 0.16);
        ctx.strokeStyle = 'rgba(0,0,0,.85)';
        ctx.strokeText(label, x, y - size * 0.16);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, x, y - size * 0.16);
      }
    }
    ctx.restore();
  }
}
