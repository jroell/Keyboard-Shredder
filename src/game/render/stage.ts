// The canvas behind the run: the crowd along the bottom and one highway per player.
import type { Chart } from '../../../shared/song';
import { beatPulse } from './beat';
import type { Highway } from './highway';

type Fan = { x: number; row: number; size: number; phase: number; arms: number; light: boolean };

export class StageRenderer {
  highways: Highway[] = [];
  /** 0 to 1. Drives how hard the crowd jumps and how many hands go up. */
  mood = 0.5;
  showCrowd = true;
  calm = false;
  private fans: Fan[] = [];
  private ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private last = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    for (let i = 0; i < 64; i++) {
      this.fans.push({
        x: (i + Math.random() * 0.8) / 64,
        row: i % 3,
        size: 0.8 + Math.random() * 0.5,
        phase: Math.random() * 6.28,
        arms: Math.random(),
        light: Math.random() < 0.3,
      });
    }
    this.resize();
  }

  private drawCrowd(chart: Chart, timeMs: number, now: number) {
    const ctx = this.ctx;
    const pulse = beatPulse(chart, timeMs);
    const mood = this.mood;
    const unit = Math.max(9, Math.min(this.width, this.height * 1.6) / 60);
    const boosting = this.highways.some(highway => highway.scoring.boosting(timeMs));
    ctx.save();
    for (let row = 2; row >= 0; row--) {
      const shade = 4 + row * 5;
      ctx.fillStyle = `rgb(${shade + 4},${shade},${shade + 9})`;
      ctx.strokeStyle = ctx.fillStyle;
      for (const fan of this.fans) {
        if (fan.row !== row) continue;
        const radius = unit * fan.size * (1 - row * 0.14);
        const jump = this.calm
          ? 0
          : (2 + 16 * mood) * pulse * (0.5 + 0.5 * Math.sin(fan.phase * 3)) + Math.sin(now / 600 + fan.phase) * 2;
        const x = fan.x * this.width;
        const y = this.height - radius * (0.2 + row * 1.25) - jump;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(x - radius * 1.35, y + radius * 0.8, radius * 2.7, radius * 3);
        if (fan.arms < mood * 1.1 - 0.25) {
          const sway = this.calm ? 0 : Math.sin(now / 240 + fan.phase) * radius * 0.5;
          ctx.lineWidth = radius * 0.55;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x - radius * 1.1, y + radius);
          ctx.lineTo(x - radius * 1.5 + sway, y - radius * 1.9);
          ctx.moveTo(x + radius * 1.1, y + radius);
          ctx.lineTo(x + radius * 1.5 + sway, y - radius * 1.9);
          ctx.stroke();
          if (fan.light && (mood > 0.8 || boosting)) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const lx = x + radius * 1.5 + sway;
            const ly = y - radius * 2.2;
            const glow = ctx.createRadialGradient(lx, ly, 0, lx, ly, radius * 1.6);
            glow.addColorStop(0, boosting ? 'rgba(125,249,255,.9)' : 'rgba(255,230,150,.9)');
            glow.addColorStop(1, 'rgba(255,200,120,0)');
            ctx.fillStyle = glow;
            ctx.fillRect(lx - radius * 1.6, ly - radius * 1.6, radius * 3.2, radius * 3.2);
            ctx.restore();
          }
        }
      }
    }
    ctx.restore();
  }

  resize() {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    this.width = this.canvas.clientWidth || 800;
    this.height = this.canvas.clientHeight || 600;
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.arrange();
  }

  arrange() {
    const count = this.highways.length || 1;
    const slot = this.width / count;
    this.highways.forEach((highway, index) => {
      const wide = highway.layout.columns > 6;
      const narrow = this.width < 700;
      const width = Math.min(
        slot * (count > 1 ? 0.96 : wide || narrow ? 1 : 0.74),
        this.height * (wide ? 1.55 : narrow ? 1.25 : 1.02),
      );
      highway.w = width;
      highway.h = this.height;
      highway.x = slot * index + (slot - width) / 2;
      highway.y = 0;
    });
  }

  setHighways(highways: Highway[]) {
    this.highways = highways;
    this.arrange();
  }

  draw(chart: Chart, timeMs: number) {
    const now = performance.now();
    const dt = Math.min(64, this.last ? now - this.last : 16);
    this.last = now;
    this.ctx.clearRect(0, 0, this.width, this.height);
    if (this.showCrowd) this.drawCrowd(chart, timeMs, now);
    for (const highway of this.highways) highway.draw(this.ctx, chart, timeMs, now, dt);
  }
}
