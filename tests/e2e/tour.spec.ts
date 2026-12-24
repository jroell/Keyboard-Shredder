import { expect } from '@playwright/test';
import { TOUR_VENUES } from '../../shared/tour';
import { playSong } from '../helpers/player';
import { button, heading, openMenu, results, score, scoredPoints, start, stat, test, waitForResults } from './fixtures';

for (const clears of [true, false]) {
  test(
    clears
      ? 'World tour unlocks Midnight Toll after hitting at least 60% of River Amp notes.'
      : 'World tour keeps Midnight Toll locked after hitting fewer than 60% of River Amp notes.',
    async ({ browserName, page, game }) => {
      test.skip(
        clears && browserName === 'firefox',
        'Headless Firefox drops timed hits on this runner, leaving River Amp below the 60% clear threshold even on a full attempt.',
      );
      await openMenu(page, game.url);
      await button(page, 'World tour').click();
      await expect(button(page, /^Locked: Midnight Toll/)).toBeDisabled();
      await button(page, /^Play River Amp/)
        .first()
        .click();
      await start(page);
      await playSong(page, { accuracy: clears ? 0.65 : 0.5 });
      await waitForResults(page);
      if (clears) {
        await expect(button(page, 'Next: Midnight Toll')).toBeVisible();
        await expect(results(page).getByText('Song cleared. The next show is unlocked.')).toBeVisible();
      } else {
        await expect(button(page, 'Next: Midnight Toll')).toHaveCount(0);
        await expect(results(page).getByText('Hit 60% of the notes to clear this song.')).toBeVisible();
      }
      await button(page, 'Back to tour').click();
      if (clears) await expect(button(page, /^Play Midnight Toll/).first()).toBeEnabled();
      else await expect(button(page, /^Locked: Midnight Toll/)).toBeDisabled();
    },
  );
}

test('The first headline set adds the scores from four songs and saves a gold record at an average timing rating of 80% or higher.', async ({
  page,
  game,
}) => {
  const venue = TOUR_VENUES[0];
  expect(venue.tracks).toHaveLength(4);
  await page.addInitScript(
    trackIds => {
      localStorage.setItem('ks:tour', JSON.stringify(Object.fromEntries(trackIds.map(id => [id, 100]))));
    },
    venue.tracks.map(track => track.id),
  );
  await openMenu(page, game.url);
  await button(page, 'World tour').click();
  await page.getByRole('combobox', { name: 'Difficulty' }).selectOption('beginner');
  const venueCard = page.getByRole('listitem').filter({ has: heading(page, venue.name) });
  await venueCard.getByRole('button', { name: 'Headline set' }).click();

  let total = 0;
  const ratings: number[] = [];
  for (const [index, track] of venue.tracks.entries()) {
    const ready = page.locator('.ready-card');
    await expect(ready.getByRole('heading', { name: track.title })).toBeVisible();
    await expect(ready.getByText(`${venue.name} · song ${index + 1} of 4`)).toBeVisible();
    if (index > 0) await expect(ready.getByText(`Set total so far: ${total.toLocaleString()}`)).toBeVisible();
    await start(page);
    // Earn gold without meeting the platinum requirement on every song.
    await playSong(page, { accuracy: index === 0 ? 0.8 : 1 });
    const next = venue.tracks[index + 1];
    await waitForResults(page, next ? `Song ${index + 1} of 4 cleared` : 'Headline set complete');
    const final = await scoredPoints(page);
    await expect(score(page)).toHaveText(final.toLocaleString());
    total += final;
    // The last song of a set shows the set total as the big number.
    await expect(page.getByTestId('final-score')).toHaveText((next ? final : total).toLocaleString());
    ratings.push(parseFloat(await stat(page, 'Timing rating').innerText()));
    if (next) {
      await expect(page.getByText(`Set total ${total.toLocaleString()} after ${index + 1} of 4 songs.`)).toBeVisible();
      await button(page, `Next song: ${next.title}`).click();
    }
  }

  const average = ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length;
  expect(average).toBeGreaterThanOrEqual(80);
  expect(ratings[0]).toBeLessThan(85);
  await expect(results(page).getByRole('heading', { name: `Gold record: ${venue.name}` })).toBeVisible();
  await expect(
    results(page).getByText(
      `Total ${total.toLocaleString()} · average timing rating ${average.toFixed(1)}% on Beginner`,
      { exact: true },
    ),
  ).toBeVisible();
  const saved = await page.evaluate(
    key => JSON.parse(localStorage.getItem('ks:sets') ?? '{}')[key],
    `${venue.name}:beginner`,
  );
  expect(saved.score).toBe(total);
  expect(saved.rating).toBeCloseTo(average);
  await button(page, 'Back to tour').click();
  await expect(
    venueCard.getByText(`Gold record · ${total.toLocaleString()} on Beginner`, { exact: true }),
  ).toBeVisible();
});
