import type { Options } from 'canvas-confetti';

/** Fires confetti. The code loads the first time, because most visits never reach a celebration. */
export async function celebrate(options: Options) {
  try {
    const { default: confetti } = await import('canvas-confetti');
    await confetti({ ...options, disableForReducedMotion: true });
  } catch {
    /* The results are complete without it. */
  }
}
