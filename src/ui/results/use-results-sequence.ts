// What happens over the first few seconds of the results screen: the score counts up, then sounds and confetti.
import { useEffect, useState, type RefObject } from 'react';
import confetti from 'canvas-confetti';
import { sfx } from '../../game/sfx';
import type { RunResult } from '../../game/run';

export function useCountUp(target: number, delay: number, duration = 1100) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let frame = 0;
    let ticks = 0;
    const begin = performance.now() + delay;
    const step = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - begin) / duration));
      const eased = 1 - (1 - progress) ** 3;
      setValue(Math.round(target * eased));
      if (progress > 0 && progress < 1 && ticks++ % 3 === 0) sfx.play('score-tick');
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, delay, duration]);
  return value;
}

type Sequence = {
  result: RunResult;
  /** The button that takes focus when the screen opens. */
  primary: RefObject<HTMLButtonElement | null>;
  stars: number;
  starSlots: number;
  /** How full the experience bar was and is, from 0 to 1. */
  before: number;
  after: number;
  leveled: boolean;
  calm: boolean;
};

/** Plays the reward sequence once per result, and returns how full to draw the experience bar. */
export function useResultsSequence({ result, primary, stars, starSlots, before, after, leveled, calm }: Sequence) {
  const { summary, outcome } = result;
  const failed = summary.failed;
  const [xpShown, setXpShown] = useState(before);
  useEffect(() => {
    primary.current?.focus({ preventScroll: true });
    document.querySelector('.results-layer')?.scrollTo(0, 0);
    document.querySelector('.stage')?.scrollTo(0, 0);
    window.scrollTo(0, 0);
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (ms: number, run: () => void) => timers.push(setTimeout(run, ms));
    if (!failed) {
      for (let index = 0; index < Math.min(starSlots, stars); index++)
        later(350 + index * 190, () => sfx.play('star', { pitch: index * 2 }));
      if (stars === 6) later(350 + 5 * 190, () => sfx.play('star-gold'));
    }
    later(2050, () => sfx.play('grade-stamp'));
    if (outcome.newBest && !failed && !outcome.firstClear) later(2300, () => sfx.play('new-record'));
    later(2500, () => setXpShown(leveled ? 1 : after));
    if (leveled) {
      later(3300, () => {
        sfx.play('level-up');
        setXpShown(after);
        if (!calm)
          void confetti({ particleCount: 140, spread: 100, origin: { y: 0.65 }, disableForReducedMotion: true });
      });
    }
    outcome.achievements.forEach((_, index) => later(3000 + index * 450, () => sfx.play('achievement')));
    if (outcome.unlocked.length) later(3700, () => sfx.play('unlock'));
    if (!failed && (summary.fullCombo || summary.stars >= 5) && !calm) {
      later(
        600,
        () => void confetti({ particleCount: 90, spread: 80, origin: { y: 0.3 }, disableForReducedMotion: true }),
      );
    }
    return () => timers.forEach(clearTimeout);
    // oxlint-disable-next-line react/exhaustive-deps -- The sequence plays once per result.
  }, [result]);
  return xpShown;
}
