import { expect } from '@playwright/test';
import { TYPING_LESSONS } from '../../shared/typing';
import { playSong } from '../helpers/player';
import {
  button,
  heading,
  noteTimes,
  openMenu,
  results,
  score,
  scoredPoints,
  start,
  stat,
  test,
  waitForPosition,
  waitForResults,
} from './fixtures';

for (const passes of [true, false]) {
  test(
    passes
      ? 'Typing F and J correctly passes the first lesson with positive WPM and keeps D and K unlocked after reload.'
      : 'Typing the wrong letters in F and J leaves D and K locked.',
    async ({ browserName, page, game }) => {
      test.skip(
        passes && browserName === 'firefox',
        'Headless Firefox dropped enough timed keystrokes on this runner to reach only 65% accuracy against the 80% lesson target.',
      );
      await openMenu(page, game.url);
      await button(page, 'Typing academy').click();
      await expect(button(page, /^D and K Locked\b/)).toBeDisabled();
      await button(page, /^F and J Open\b/).click();
      if (!passes) await button(page, 'Keep the beat').click();
      await start(page);
      if (passes) {
        await playSong(page);
        await waitForResults(page, 'Lesson passed');
        await expect.poll(async () => Number(await page.getByTestId('final-score').innerText())).toBeGreaterThan(0);
        await expect(results(page).getByText(/Unlocked: D and K/)).toBeVisible();
        await page.reload();
        await expect(button(page, /^F and J Passed\b/)).toBeEnabled();
        await expect(button(page, /^D and K Open\b/)).toBeEnabled();
      } else {
        const notes = await noteTimes(page);
        for (const note of notes.slice(0, 3)) {
          await waitForPosition(page, note.timeMs);
          await page.keyboard.press('K');
        }
        await waitForResults(page, 'Keep practicing');
        await expect(stat(page, 'Accuracy')).toHaveText('0%');
        await button(page, 'Back to academy').click();
        await expect(button(page, /^D and K Locked\b/)).toBeDisabled();
      }
    },
  );
}

test('Typing wait mode holds the first letter for 5 seconds without a miss and passes when the player types every letter.', async ({
  page,
  game,
}) => {
  await openMenu(page, game.url);
  await button(page, 'Typing academy').click();
  await button(page, /^F and J Open\b/).click();
  await expect(button(page, 'The song waits for me')).toHaveAttribute('aria-pressed', 'true');
  const notes = await noteTimes(page);
  await start(page);
  await waitForPosition(page, notes[0].timeMs);
  const waited = await page.evaluate(async () => {
    const { session } = window.__shredder!;
    const start = performance.now();
    let furthest = session.time();
    while (performance.now() - start < 5000) {
      await new Promise(requestAnimationFrame);
      furthest = Math.max(furthest, session.time());
    }
    return { furthest, misses: session.scorings[0].misses };
  });
  expect(waited.furthest).toBeCloseTo(notes[0].timeMs, 0);
  expect(waited.misses).toBe(0);
  await expect(score(page)).toHaveText('0');
  await playSong(page);
  await waitForResults(page, 'Lesson passed');
  await expect(stat(page, 'Correct letters')).toHaveText(String(notes.length));
  await expect(stat(page, 'Wrong keys')).toHaveText('0');
  await expect(stat(page, 'Accuracy')).toHaveText('100%');
  await expect(results(page).getByRole('img', { name: '3 out of 3 stars' })).toBeVisible();
});

test('Capital letters scores a letter with Shift and counts the same letter without Shift as one stray press.', async ({
  page,
  game,
}) => {
  const earlier = TYPING_LESSONS.slice(
    0,
    TYPING_LESSONS.findIndex(lesson => lesson.id === 'capital-words'),
  );
  await page.addInitScript(
    ids => {
      localStorage.setItem(
        'ks:lessons',
        JSON.stringify(Object.fromEntries(ids.map(id => [id, { bestAccuracy: 100, bestWpm: 60, stars: 3, plays: 1 }]))),
      );
    },
    earlier.map(lesson => lesson.id),
  );
  await openMenu(page, game.url);
  await button(page, 'Typing academy').click();
  await expect(heading(page, /Capitals and punctuation/)).toBeVisible();
  await button(page, /^Capital letters Open\b/).click();
  const notes = await noteTimes(page);
  const capital = await page.evaluate(() => {
    const { events, keys } = window.__shredder!.players[0];
    const index = events.findIndex(note => keys[note.lanes[0]].startsWith('Shift+'));
    return { index, timeMs: events[index].timeMs, key: keys[events[index].lanes[0]] };
  });
  await start(page);
  await playSong(page, { until: capital.index ? notes[capital.index - 1].timeMs + 50 : -1 });
  await waitForPosition(page, capital.timeMs);
  const letter = capital.key.slice('Shift+Key'.length);
  const before = await scoredPoints(page);
  await page.keyboard.press(`Key${letter}`);
  expect(await scoredPoints(page)).toBe(before);
  await playSong(page, { from: capital.index });
  await waitForResults(page, 'Lesson passed');
  await expect(stat(page, 'Correct letters')).toHaveText(String(notes.length));
  await expect(stat(page, 'Wrong keys')).toHaveText('1');
});
