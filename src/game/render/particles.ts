// Sparks, embers, confetti and the other short-lived shapes a hit throws up.
import { rgba } from '../themes';
import { ellipse } from './gems';

export const BOOST_COLOR = '#7df9ff';

type Particle = {
  kind: 'spark' | 'ember' | 'ring' | 'confetti' | 'glyph' | 'pixel' | 'text';
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  age: number;
  size: number;
  color: string;
  spin?: number;
  text?: string;
  gravity?: number;
};

type Burst = {
  x: number;
  y: number;
  color: string;
  /** The width of one lane at the strike line. */
  unit: number;
  /** How wide the spray is, and the radius of the ring that expands from it. */
  spread: number;
  ring: number;
  power: number;
  now: number;
  /** The equipped hit effect. */
  fx: string;
  calm: boolean;
};

export class Particles {
  private items: Particle[] = [];

  clear() {
    this.items = [];
  }

  spawn(
    kind: Particle['kind'],
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    color: string,
    gravity = 0,
    text?: string,
  ) {
    if (this.items.length > 700) this.items.splice(0, 100);
    this.items.push({ kind, x, y, vx, vy, life, age: 0, size, color, gravity, text, spin: Math.random() * 6 });
  }

  /** A struck fret: an expanding ring, a spray in the equipped style and a flame lick. */
  burst({ x, y, color, unit, spread, ring, power, fx, calm }: Burst) {
    const count = Math.round((calm ? 6 : 14) * power) + 4;
    this.spawn('ring', x, y, 0, 0, 260, ring, color);
    for (let i = 0; i < count; i++) {
      const sx = x + (Math.random() - 0.5) * spread;
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.5;
      const speed = (180 + Math.random() * 420) * (0.6 + power * 0.6);
      if (fx === 'flames')
        this.spawn(
          'ember',
          sx,
          y,
          (Math.random() - 0.5) * 70,
          -140 - Math.random() * 320 * power,
          300 + Math.random() * 380,
          unit * (0.1 + Math.random() * 0.14),
          i % 3 ? '#ff8a1f' : '#ffd91f',
        );
      else if (fx === 'confetti')
        this.spawn(
          'confetti',
          sx,
          y,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          600 + Math.random() * 400,
          4 + Math.random() * 4,
          i % 2 ? color : '#ffffff',
          1100,
        );
      else if (fx === 'notes')
        this.spawn(
          'glyph',
          sx,
          y,
          Math.cos(angle) * speed * 0.5,
          Math.sin(angle) * speed * 0.6,
          700 + Math.random() * 300,
          unit * 0.3,
          color,
          0,
          i % 2 ? '♪' : '♫',
        );
      else if (fx === 'pixels')
        this.spawn(
          'pixel',
          sx,
          y,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          450 + Math.random() * 250,
          4 + Math.random() * 5,
          i % 2 ? color : '#ffffff',
          900,
        );
      else
        this.spawn(
          'spark',
          sx,
          y,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          260 + Math.random() * 300,
          2 + Math.random() * 2,
          i % 3 ? color : '#ffffff',
          900,
        );
    }
    // The classic flame lick above a struck fret.
    for (let i = 0; i < (calm ? 2 : 5); i++) {
      this.spawn(
        'ember',
        x + (Math.random() - 0.5) * spread * 0.7,
        y - 4,
        (Math.random() - 0.5) * 40,
        -180 - Math.random() * 240 * power,
        220 + Math.random() * 200,
        unit * (0.16 + Math.random() * 0.12),
        color,
      );
    }
  }

  /** Confetti across the neck, for a full combo or a long streak. */
  celebrate(left: number, width: number, bottom: number, height: number, strength: number) {
    const colors = ['#ffe45c', '#ff5d8f', '#35d6e8', '#5cff9d', '#ffffff'];
    for (let i = 0; i < 40 + 80 * strength; i++) {
      this.spawn(
        'confetti',
        left + width * Math.random(),
        bottom - height * 0.1 * Math.random(),
        (Math.random() - 0.5) * 500,
        -300 - Math.random() * 500,
        1100 + Math.random() * 900,
        5 + Math.random() * 5,
        colors[i % colors.length],
        900,
      );
    }
  }

  draw(ctx: CanvasRenderingContext2D, dt: number) {
    const seconds = dt / 1000;
    ctx.save();
    let write = 0;
    for (const particle of this.items) {
      particle.age += dt;
      if (particle.age >= particle.life) continue;
      this.items[write++] = particle;
      particle.vy += (particle.gravity ?? 0) * seconds;
      particle.x += particle.vx * seconds;
      particle.y += particle.vy * seconds;
      const life = 1 - particle.age / particle.life;
      ctx.globalAlpha = Math.min(1, life * 1.6);
      if (particle.kind === 'spark') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = particle.color;
        ctx.lineWidth = particle.size * life + 0.5;
        ctx.beginPath();
        ctx.moveTo(particle.x, particle.y);
        ctx.lineTo(particle.x - particle.vx * 0.035, particle.y - particle.vy * 0.035);
        ctx.stroke();
      } else if (particle.kind === 'ember') {
        ctx.globalCompositeOperation = 'lighter';
        const radius = particle.size * (0.4 + life * 0.8);
        const glow = ctx.createRadialGradient(particle.x, particle.y, 0, particle.x, particle.y, radius);
        glow.addColorStop(0, 'rgba(255,255,255,.9)');
        glow.addColorStop(0.3, rgba(particle.color, 0.8));
        glow.addColorStop(1, rgba(particle.color, 0));
        ctx.fillStyle = glow;
        ctx.fillRect(particle.x - radius, particle.y - radius, radius * 2, radius * 2);
      } else if (particle.kind === 'ring') {
        ctx.globalCompositeOperation = 'lighter';
        const grow = 1 + (1 - life) * 1.4;
        ctx.strokeStyle = particle.color;
        ctx.lineWidth = 4 * life + 0.5;
        ellipse(ctx, particle.x, particle.y, particle.size * grow, particle.size * grow * 0.42);
        ctx.stroke();
      } else if (particle.kind === 'glyph' || particle.kind === 'text') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = particle.color;
        ctx.font = `800 ${Math.round(particle.size)}px "Barlow Condensed", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(particle.text ?? '', particle.x, particle.y);
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = particle.color;
        if (particle.kind === 'pixel')
          ctx.fillRect(Math.round(particle.x), Math.round(particle.y), particle.size, particle.size);
        else {
          ctx.save();
          ctx.translate(particle.x, particle.y);
          ctx.rotate((particle.spin ?? 0) + particle.age / 90);
          ctx.fillRect(-particle.size / 2, -particle.size / 4, particle.size, particle.size / 2);
          ctx.restore();
        }
      }
    }
    this.items.length = write;
    ctx.restore();
  }
}
