// The word that pops up over the neck after a note: PERFECT, MISS and the rest.
export type Judgement = { text: string; color: string; at: number; detail: string };

export const JUDGE_COLORS: Record<string, string> = {
  Perfect: '#ffe45c',
  Great: '#5cff9d',
  Good: '#6cc6ff',
  Miss: '#ff5a5a',
  'Wrong key': '#ff8a8a',
  'Sustain dropped': '#ff9c6b',
};
export const JUDGE_TEXT: Record<string, string> = {
  Perfect: 'PERFECT',
  Great: 'GREAT',
  Good: 'GOOD',
  Miss: 'MISS',
  'Wrong key': 'OOPS',
  'Sustain dropped': 'DROPPED',
};

/** Draws the latest judgement, centred on `x` and drifting up from `baseline` until it fades. */
export function drawJudgement(
  ctx: CanvasRenderingContext2D,
  judge: Judgement,
  { x, baseline, width, now }: { x: number; baseline: number; width: number; now: number },
) {
  const age = now - judge.at;
  if (age > 620) return;
  const pop = 1 + 0.45 * Math.exp(-age / 55);
  const size = Math.max(20, Math.min(54, width * 0.085)) * pop;
  const y = baseline - age * 0.02;
  ctx.save();
  ctx.globalAlpha = Math.min(1, (620 - age) / 200);
  ctx.font = `800 italic ${Math.round(size)}px "Barlow Condensed", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.16;
  ctx.strokeStyle = 'rgba(8,4,14,.9)';
  ctx.strokeText(judge.text, x, y);
  ctx.fillStyle = judge.color;
  ctx.fillText(judge.text, x, y);
  if (judge.detail) {
    ctx.font = `800 ${Math.round(size * 0.36)}px "Barlow Condensed", system-ui, sans-serif`;
    ctx.lineWidth = size * 0.08;
    ctx.strokeText(judge.detail, x, y + size * 0.62);
    ctx.fillStyle = '#ffffffd0';
    ctx.fillText(judge.detail, x, y + size * 0.62);
  }
  ctx.restore();
}
