import { expect } from '@playwright/test';
import { playSong } from '../helpers/player';
import { button, enterMenu, openMenu, points, results, seedPlayer, start, test, waitForResults } from './fixtures';

for (const computer of [false, true]) {
  test(
    computer
      ? 'The Legend computer scores on the second party highway without player-two key presses.'
      : 'Player 1 wins a one-keyboard party battle against Player 2 hitting half the notes.',
    { tag: computer ? '@smoke' : [] },
    async ({ page, game }) => {
      await openMenu(page, game.url, 'Player 1');
      await button(page, 'Party mode').click();
      await page.getByRole('combobox', { name: 'Song', exact: true }).selectOption('river-amp');
      if (computer) {
        const legend = 'Computer: legend';
        const opponent = page
          .getByRole('combobox')
          .filter({ has: page.getByRole('option', { name: legend, exact: true }) });
        await opponent.selectOption({ label: legend });
      }
      await button(page, 'Start').click();
      await expect(page.locator('.ready-party .ready-keys').first().locator('kbd')).toHaveText([
        'A',
        'S',
        'D',
        'F',
        'G',
      ]);
      await expect(page.locator('.ready-party .ready-keys').last().locator('kbd')).toHaveText([
        'H',
        'J',
        'K',
        'L',
        ';',
      ]);
      await start(page);
      if (computer) {
        await expect.poll(async () => points(await page.getByTestId('score').last().innerText())).toBeGreaterThan(0);
      } else {
        await Promise.all([playSong(page), playSong(page, { player: 1, accuracy: 0.5 })]);
        await waitForResults(page, 'Player 1 wins');
        const [winner, runnerUp] = await page.locator('.party-results > div > strong').allTextContents();
        expect(points(runnerUp)).toBeGreaterThan(0);
        expect(points(winner)).toBeGreaterThan(points(runnerUp));
      }
    },
  );
}

test('A Beginner party player beats a higher-scoring Hard player by finishing with the higher timing rating.', async ({
  page,
  game,
}) => {
  await openMenu(page, game.url, 'Player 1');
  await button(page, 'Party mode').click();
  await page.getByRole('combobox', { name: 'Song', exact: true }).selectOption('river-amp');
  const levels = page.getByRole('combobox', { name: 'Difficulty', exact: true });
  await levels.nth(0).selectOption('beginner');
  await levels.nth(1).selectOption('hard');
  await button(page, 'Start').click();
  await expect(page.getByText(/Click Start when you are both ready/)).toBeVisible();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await expect(page.locator('.stage')).toHaveAttribute('data-state', 'ready');
  await start(page);
  await Promise.all([playSong(page), playSong(page, { player: 1, accuracy: 0.85 })]);
  await waitForResults(page, 'Player 1 wins');
  const players = page.locator('.party-results > div');
  const [firstRating, secondRating] = (await players.locator('strong').allTextContents()).map(parseFloat);
  const [beginner, hard] = (await players.getByText(/timing rating · [\d,]+ points/).allTextContents()).map(line =>
    points(line.match(/([\d,]+) points/)![1]),
  );
  expect(beginner).toBeGreaterThan(0);
  expect(beginner).toBeLessThan(hard);
  expect(firstRating).toBeGreaterThan(secondRating);
  await button(page, 'Change song or players').click();
  await expect(levels.nth(0)).toHaveValue('beginner');
  await expect(levels.nth(1)).toHaveValue('hard');
  await expect(page.getByRole('combobox', { name: 'Song', exact: true })).toHaveValue('river-amp');
});

test("A party battle with two saved players saves each player's XP and notes hit on their own profile.", async ({
  page,
  game,
}) => {
  await seedPlayer(page, 'Mia');
  await page.addInitScript(() => {
    if (localStorage.getItem('ks:profiles')) return;
    localStorage.setItem('ks:profiles', JSON.stringify(['sam']));
    localStorage.setItem('ks:sam:save', JSON.stringify({ name: 'Sam', seenTutorial: true }));
  });
  await page.goto(game.url);
  await enterMenu(page);
  await button(page, 'Party mode').click();
  // Mia is the active player. Sam takes seat 1, which moves nobody into seat 2 until Mia is chosen there.
  await page.getByRole('combobox', { name: 'Player 1 profile' }).selectOption('sam');
  await expect(page.getByRole('combobox', { name: 'Player 2 profile' })).toHaveValue('guest');
  await page.getByRole('combobox', { name: 'Player 2 profile' }).selectOption('');
  await page.getByRole('combobox', { name: 'Song', exact: true }).selectOption('river-amp');
  await button(page, 'Start').click();
  await start(page);
  await Promise.all([playSong(page), playSong(page, { player: 1, accuracy: 0.5 })]);
  await waitForResults(page, 'Sam wins');
  const saves = await page.evaluate(() => ({
    mia: JSON.parse(localStorage.getItem('ks:save')!),
    sam: JSON.parse(localStorage.getItem('ks:sam:save')!),
  }));
  expect(saves.sam.xp).toBeGreaterThan(saves.mia.xp);
  expect(saves.mia.xp).toBeGreaterThan(0);
  expect(saves.sam.totals.notesHit).toBeGreaterThan(saves.mia.totals.notesHit);
  await expect(
    results(page).locator('.xp-mini').filter({ hasText: 'Sam' }).getByText(`+${saves.sam.xp} XP`, { exact: true }),
  ).toBeVisible();
  await expect(
    results(page).locator('.xp-panel:not(.xp-mini)').getByText(`+${saves.mia.xp} XP`, { exact: true }),
  ).toBeVisible();
});
