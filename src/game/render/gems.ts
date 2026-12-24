// Gems and the rings they land on.
import { mix, rgba } from '../themes';
import type { LaneLayout } from './types';

export const SPRITE_W = 220;
export const SPRITE_H = 150;
const sprites = new Map<string, HTMLCanvasElement>();

export function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
}

function shapePath(ctx: CanvasRenderingContext2D, skin: string) {
  ctx.beginPath();
  if (skin === 'star') {
    for (let i = 0; i < 10; i++) {
      const radius = i % 2 ? 22 : 50;
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
  } else if (skin === 'heart') {
    ctx.moveTo(0, 40);
    ctx.bezierCurveTo(-70, -5, -40, -55, 0, -22);
    ctx.bezierCurveTo(40, -55, 70, -5, 0, 40);
  } else if (skin === 'bolt') {
    for (const [x, y] of [
      [10, -50],
      [-30, 6],
      [-4, 6],
      [-14, 50],
      [32, -10],
      [6, -10],
    ])
      ctx.lineTo(x, y);
  } else if (skin === 'diamond') {
    for (const [x, y] of [
      [0, -46],
      [52, 0],
      [0, 46],
      [-52, 0],
    ])
      ctx.lineTo(x, y);
  } else if (skin === 'skull') {
    ctx.arc(0, -8, 40, Math.PI * 0.95, Math.PI * 2.05);
    ctx.lineTo(26, 34);
    ctx.lineTo(-26, 34);
  }
  ctx.closePath();
}

export function gemSprite(skin: string, color: string) {
  const key = `${skin}|${color}`;
  const cached = sprites.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = SPRITE_W * 2;
  canvas.height = SPRITE_H * 2;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);
  const cx = SPRITE_W / 2;
  const cy = 82;
  const halo = ctx.createRadialGradient(cx, cy, 10, cx, cy, 105);
  halo.addColorStop(0, rgba(color, 0.55));
  halo.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, SPRITE_W, SPRITE_H);
  ellipse(ctx, cx, cy + 13, 80, 30);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  if (skin === 'pixel') {
    const block = 12;
    const rows = ['..XXXXXXXX..', '.XXXXXXXXXX.', 'XXXXXXXXXXXX', '.XXXXXXXXXX.', '..XXXXXXXX..'];
    rows.forEach((row, r) =>
      [...row].forEach((cell, c) => {
        if (cell !== 'X') return;
        const edge = r === 0 || r === rows.length - 1 || row[c - 1] !== 'X' || row[c + 1] !== 'X';
        ctx.fillStyle = edge ? mix(color, '#000000', 0.45) : r < 2 ? mix(color, '#ffffff', 0.35) : color;
        ctx.fillRect(cx - 72 + c * block, cy - 30 + r * block, block, block);
      }),
    );
    ctx.fillStyle = '#ffffffd0';
    ctx.fillRect(cx - 36, cy - 18, block * 2, block);
    sprites.set(key, canvas);
    return canvas;
  }
  const rim = ctx.createLinearGradient(0, cy - 32, 0, cy + 34);
  rim.addColorStop(0, '#ffffff');
  rim.addColorStop(0.5, '#b9b9c4');
  rim.addColorStop(1, '#55555f');
  ellipse(ctx, cx, cy, 76, 32);
  ctx.fillStyle = rim;
  ctx.fill();
  ellipse(ctx, cx, cy - 1, 70, 28);
  ctx.fillStyle = '#0b0b10';
  ctx.fill();
  const dome = ctx.createRadialGradient(cx - 12, cy - 16, 4, cx, cy - 2, 66);
  dome.addColorStop(0, mix(color, '#ffffff', 0.75));
  dome.addColorStop(0.35, color);
  dome.addColorStop(1, mix(color, '#000000', 0.55));
  if (skin === 'classic' || skin === 'round') {
    ellipse(ctx, cx, cy - 4, skin === 'round' ? 58 : 63, skin === 'round' ? 27 : 24);
    ctx.fillStyle = dome;
    ctx.fill();
    if (skin === 'classic') {
      ellipse(ctx, cx, cy - 10, 27, 9.5);
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      ctx.fill();
      ellipse(ctx, cx, cy - 10, 27, 9.5);
      ctx.strokeStyle = 'rgba(0,0,0,.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ellipse(ctx, cx, cy - 4, 40, 17);
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ellipse(ctx, cx - 18, cy - 14, 16, 5);
      ctx.fillStyle = 'rgba(255,255,255,.6)';
      ctx.fill();
    }
  } else {
    ellipse(ctx, cx, cy - 2, 62, 24);
    ctx.fillStyle = mix(color, '#000000', 0.72);
    ctx.fill();
    ctx.save();
    ctx.translate(cx, cy - 6);
    ctx.scale(1.12, 0.52);
    shapePath(ctx, skin);
    const fill = ctx.createRadialGradient(-10, -18, 2, 0, 0, 60);
    fill.addColorStop(0, mix(color, '#ffffff', 0.8));
    fill.addColorStop(0.4, color);
    fill.addColorStop(1, mix(color, '#000000', 0.35));
    ctx.fillStyle = skin === 'skull' ? '#f4f1e8' : fill;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = skin === 'skull' ? color : 'rgba(255,255,255,.9)';
    ctx.stroke();
    if (skin === 'skull') {
      ctx.fillStyle = '#0b0b10';
      for (const x of [-15, 15]) {
        ellipse(ctx, x, -8, 9, 11);
        ctx.fill();
      }
      ctx.fillRect(-2, 8, 4, 10);
    } else if (skin === 'diamond') {
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-52, 0);
      ctx.lineTo(52, 0);
      ctx.moveTo(0, -46);
      ctx.lineTo(-20, 0);
      ctx.lineTo(0, 46);
      ctx.lineTo(20, 0);
      ctx.lineTo(0, -46);
      ctx.stroke();
    }
    ctx.restore();
  }
  sprites.set(key, canvas);
  return canvas;
}

type Rings = {
  layout: LaneLayout;
  /** Lanes whose keys are down. */
  held: Iterable<number>;
  /** The width of one lane at the strike line. */
  unit: number;
  /** The strike line. */
  y: number;
  xOf: (column: number) => number;
  /** Rings lit by a recent hit or miss, by column. */
  flashes: { until: number; bad: boolean }[];
};

/** Draws the rings along the strike line. Call it below the gems, then again with `top` for the glows and key labels. */
export function drawTargets(ctx: CanvasRenderingContext2D, rings: Rings, now: number, top: boolean) {
  const { layout, unit, xOf } = rings;
  const held = new Set<number>();
  for (const lane of rings.held) held.add(layout.column(lane));
  const fontSize = Math.max(11, Math.min(26, unit * 0.3));
  for (let column = 0; column < layout.columns; column++) {
    const target = layout.targets[column];
    const x = xOf(column);
    const y = rings.y;
    const rx = unit * 0.43;
    const ry = rx * 0.42;
    const color = target.color;
    const down = held.has(column);
    const flash = rings.flashes[column];
    const flashing = flash && flash.until > now ? (flash.until - now) / 220 : 0;
    // A typing lesson leaves out the rings it does not use. A song chart draws its unused lanes faint, so the neck keeps five lanes.
    if (target.hidden && !down && !flashing) continue;
    if (target.unused && !down && !flashing) {
      if (!top) {
        ellipse(ctx, x, y, rx, ry);
        ctx.lineWidth = 2;
        ctx.strokeStyle = rgba(color, 0.22);
        ctx.stroke();
      }
      continue;
    }
    if (!top) {
      ellipse(ctx, x, y + 3, rx * 1.06, ry * 1.1);
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.fill();
      ellipse(ctx, x, y, rx, ry);
      ctx.fillStyle = '#0a0a10';
      ctx.fill();
      ctx.lineWidth = Math.max(2.5, unit * 0.05);
      ctx.strokeStyle = flashing && flash.bad ? '#ff3b46' : color;
      ctx.stroke();
      ellipse(ctx, x, y, rx * 0.62, ry * 0.62);
      ctx.strokeStyle = rgba(color, 0.55);
      ctx.lineWidth = 2;
      ctx.stroke();
      continue;
    }
    if (down || flashing) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const bad = !!flashing && flash.bad;
      const glowColor = bad ? '#ff3b46' : color;
      const strength = Math.max(down ? 0.55 : 0, flashing);
      const glow = ctx.createRadialGradient(x, y, 0, x, y, rx * 1.7);
      glow.addColorStop(0, rgba(bad ? '#ff3b46' : '#ffffff', 0.75 * strength));
      glow.addColorStop(0.35, rgba(glowColor, 0.7 * strength));
      glow.addColorStop(1, rgba(glowColor, 0));
      ctx.fillStyle = glow;
      ellipse(ctx, x, y, rx * 1.7, ry * 1.9);
      ctx.fill();
      ctx.restore();
    }
    if (target.label) {
      const width = Math.max(fontSize * 1.5, ctx.measureText(target.label).width + 12);
      const top = y + ry + unit * 0.12;
      ctx.fillStyle = down ? color : 'rgba(10,10,16,.88)';
      ctx.strokeStyle = rgba(color, 0.9);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x - width / 2, top + (down ? 2 : 0), width, fontSize * 1.45, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = down ? '#0a0a10' : '#ffffff';
      ctx.font = `800 ${fontSize}px "Barlow Condensed", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(target.label, x, top + fontSize * 0.76 + (down ? 2 : 0));
    }
  }
}
