import { expect, type Browser, type Page } from '@playwright/test';
import { playSong, waitForState } from '../helpers/player';
import { button, guestHeaders, heading, openMenu, points, seedPlayer, songTimeout, test } from './fixtures';

async function withOnlineGuest(
  browser: Browser,
  page: Page,
  url: string,
  coop: boolean,
  run: (guest: Page, invite: string) => Promise<void>,
) {
  const context = await browser.newContext();
  try {
    const guest = await context.newPage();
    await openMenu(page, url, 'Host');
    if (coop) {
      await button(page, 'World tour').click();
      await button(page, 'Tour with a friend').click();
    } else {
      await button(page, 'Play online').click();
      await page.getByRole('combobox', { name: 'Track', exact: true }).selectOption('river-amp');
    }
    await page.getByLabel(coop ? 'Co-op difficulty' : 'Duel difficulty').selectOption('easy');
    await button(page, 'Create invite').click();
    const invite = await page.getByLabel('Invite link').inputValue();
    await seedPlayer(guest, 'Guest');
    await guest.goto(invite);
    await expect(button(guest, 'Ready up')).toBeEnabled();
    expect((await guestHeaders(page)).Authorization).not.toBe((await guestHeaders(guest)).Authorization);
    await button(page, 'Ready up').click();
    await button(guest, 'Ready up').click();
    await run(guest, invite);
  } finally {
    await context.close();
  }
}

const finalOnlineScores = (page: Page) => page.locator('.duel-finale .party-results > div > strong');

test('Two guests see matching final scores and the duel loser sees Your opponent won.', async ({
  browser,
  page,
  game,
}) => {
  await withOnlineGuest(browser, page, game.url, false, async guest => {
    await Promise.all([waitForState(page, 'playing'), waitForState(guest, 'playing')]);
    await Promise.all([playSong(page), playSong(guest, { accuracy: 0.5 })]);
    await expect(heading(page, 'You won')).toBeVisible({ timeout: songTimeout });
    await expect(heading(guest, 'Your opponent won')).toBeVisible({ timeout: songTimeout });
    const scores = await finalOnlineScores(page).allTextContents();
    expect(scores).toHaveLength(2);
    expect(points(scores[1])).toBeGreaterThan(0);
    expect(points(scores[0])).toBeGreaterThan(points(scores[1]));
    await expect(finalOnlineScores(guest)).toHaveText(scores);
  });
});

test('Two co-op guests reach the team target and continue to Midnight Toll on the same invite.', async ({
  browser,
  browserName,
  page,
  game,
}) => {
  test.skip(
    browserName === 'firefox',
    'Two headless Firefox contexts miss enough input windows on this runner to fall short of the co-op point target.',
  );
  await withOnlineGuest(browser, page, game.url, true, async (guest, invite) => {
    const meter = page.getByRole('progressbar', { name: 'Team target' });
    const target = Number(await meter.getAttribute('max'));
    expect(target).toBeGreaterThan(0);
    await Promise.all([waitForState(page, 'playing'), waitForState(guest, 'playing')]);
    await Promise.all([playSong(page), playSong(guest)]);
    await expect(heading(page, 'Song cleared')).toBeVisible({ timeout: songTimeout });
    await expect(heading(guest, 'Song cleared')).toBeVisible({ timeout: songTimeout });
    const scores = await finalOnlineScores(page).allTextContents();
    expect(scores).toHaveLength(2);
    expect(scores.map(points).every(value => value > 0)).toBe(true);
    const sum = scores.map(points).reduce((total, value) => total + value, 0);
    expect(sum).toBeGreaterThanOrEqual(target);
    await expect(
      page.getByText(`${sum.toLocaleString()} of ${target.toLocaleString()} team points · Next up Midnight Toll`),
    ).toBeVisible();
    await button(page, 'Continue tour').click();
    for (const player of [page, guest]) {
      await expect(heading(player, 'Midnight Toll').first()).toBeVisible();
      await expect(button(player, 'Ready up')).toBeEnabled();
      await expect(player).toHaveURL(invite);
    }
  });
});

test(
  'An invite in the old form, on the front page address, still opens the game, and the browser Back button leaves it.',
  { tag: '@smoke' },
  async ({ browser, page, game }) => {
    await openMenu(page, game.url, 'Host');
    await button(page, 'Play online').click();
    await button(page, 'Create invite').click();
    const invite = new URL(await page.getByLabel('Invite link').inputValue());
    const context = await browser.newContext();
    try {
      const guest = await context.newPage();
      await seedPlayer(guest, 'Guest');
      await guest.goto(`${game.url}/?duel=${invite.searchParams.get('duel')}`);
      await expect(button(guest, 'Ready up')).toBeEnabled();
      await expect(guest).toHaveURL(invite.href);
      await expect(page.getByText('Both players are here. Ready up to start.')).toBeVisible();
      await page.goBack();
      await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
      await expect(guest.getByText('A player left the duel.')).toBeVisible();
    } finally {
      await context.close();
    }
  },
);

test(
  'A bad online invite shows why it failed and lets the guest start their own game.',
  { tag: '@smoke' },
  async ({ page, game }) => {
    await seedPlayer(page);
    await page.goto(game.url + '/?duel=missing-room');
    await expect(heading(page, 'This invite did not work')).toBeVisible();
    await expect(page.getByText(/^The game was not found or has ended\./)).toBeVisible();
    await button(page, 'Start my own game').click();
    await expect(heading(page, 'This invite did not work')).toHaveCount(0);
    await page.getByRole('combobox', { name: 'Track', exact: true }).selectOption('river-amp');
    await button(page, 'Create invite').click();
    const invite = new URL(await page.getByLabel('Invite link').inputValue());
    expect(invite.searchParams.get('duel')).toBeTruthy();
    expect(invite.searchParams.get('duel')).not.toBe('missing-room');
  },
);
