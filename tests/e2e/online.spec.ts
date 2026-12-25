import { expect, type Page, type WebSocketRoute } from '@playwright/test';
import { playSong, waitForState } from '../helpers/player';
import { button, heading, openMenu, points, seedPlayer, songTimeout, test, withOnlineGuest } from './fixtures';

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

/** Stands between one page and the game server, so a test can cut that player off. */
async function gameLink(page: Page) {
  let up = true;
  let socket: WebSocketRoute | undefined;
  await page.routeWebSocket(/\/socket\.io\//, route => {
    // A reply that no game server would send fails a try at once, as an unreachable server does.
    if (!up) return route.send('unreachable');
    socket = route;
    route.connectToServer();
  });
  return {
    /** The network goes away, so every automatic try fails. */
    async drop() {
      up = false;
      await socket!.close();
    },
    restore() {
      up = true;
    },
    /** The server closes the connection, after which the browser does not try again by itself. */
    kick() {
      socket!.send('41');
    },
  };
}

test('When every automatic try to reach an online lobby has failed, Reconnect brings the host back.', async ({
  page,
  game,
}) => {
  const link = await gameLink(page);
  await openMenu(page, game.url, 'Host');
  await button(page, 'Play online').click();
  await button(page, 'Create invite').click();
  await expect(page.getByText('Waiting for an opponent…')).toBeVisible();
  await link.drop();
  await expect(page.getByText('Reconnecting to the game…')).toBeVisible();
  // Eight tries with growing waits take about half a minute.
  await expect(page.getByText('Connection to the game lost.')).toBeVisible({ timeout: 70_000 });
  // The notice is the only alert: the failed tries add no wording of their own.
  await expect(page.getByRole('alert')).toHaveCount(1);
  link.restore();
  await button(page, 'Reconnect').click();
  await expect(page.getByText(/Reconnecting to the game|Connection to the game lost/)).toHaveCount(0);
  // The server holds the difficulty, so it only changes if the host is connected again.
  await page.getByRole('combobox', { name: /^Your difficulty/ }).selectOption('hard');
  await expect(page.getByRole('complementary', { name: 'Duel scoreboard' }).getByText('Hard')).toBeVisible();
});

test('A player cut off during an online song, and again on the final scores, can press Reconnect each time.', async ({
  browser,
  page,
  game,
}) => {
  const link = await gameLink(page);
  await withOnlineGuest(browser, page, game.url, false, async () => {
    const lost = page.getByText('Connection to the game lost.');
    await waitForState(page, 'playing');
    link.kick();
    await expect(lost).toBeVisible();
    const notice = page.getByText(/Reconnecting to the game|Connection to the game lost/);
    await button(page, 'Reconnect').click();
    await expect(notice).toHaveCount(0);

    await expect(heading(page, 'Draw')).toBeVisible({ timeout: songTimeout });
    await expect(button(page, 'Rematch')).toBeEnabled();
    link.kick();
    await expect(lost).toBeVisible();
    await expect(button(page, 'Rematch')).toBeDisabled();
    await button(page, 'Reconnect').click();
    await expect(notice).toHaveCount(0);
    await expect(button(page, 'Rematch')).toBeEnabled();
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
