import type { Chart } from '../../../shared/song';

/** 1 on each beat of the song, fading towards 0 until the next one. */
export function beatPulse(chart: Chart, timeMs: number) {
  const beats = chart.beatsMs;
  let low = 0;
  let high = beats.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (beats[middle] <= timeMs) low = middle;
    else high = middle - 1;
  }
  const beat = beats[low];
  if (beat === undefined || beat > timeMs) return 0;
  const length = (beats[low + 1] ?? beat + 60_000 / chart.bpm) - beat;
  return Math.exp(-4 * Math.min(1, (timeMs - beat) / Math.max(120, length)));
}
