import type { Options } from 'canvas-confetti';

/** Fires confetti. The code loads the first time, because most visits never reach a celebration. */
export async function celebrate(options: Options) {
  try {
    const { default: confetti } = await import('canvas-confetti');
    const done = confetti({ ...options, disableForReducedMotion: true });
    // The library draws on its own canvas at the end of the page. It says nothing to a screen reader.
    document.querySelector('body > canvas')?.setAttribute('aria-hidden', 'true');
    await done;
  } catch {
    /* The results are complete without it. */
  }
}
