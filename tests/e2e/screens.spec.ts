import { expect, type Request } from '@playwright/test';
import { waitForState } from '../helpers/player';
import {
  button,
  chooseSong,
  enterMenu,
  heading,
  hudPoints,
  noteTimes,
  openMenu,
  seedPlayer,
  songRow,
  start,
  test,
  waitForPosition,
  waitForResults,
} from './fixtures';

test.describe('Phone layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test(
    'At 390 × 844 px the phone screens fit horizontally and a touch pad scores a note.',
    { tag: '@smoke' },
    async ({ page, game }) => {
      const fits = () => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
      await openMenu(page, game.url);
      await fits();
      await button(page, 'Quick play').click();
      await expect(heading(page, 'Quick play')).toBeVisible();
      await fits();
      await chooseSong(page, 'River Amp');
      const notes = (await noteTimes(page)).filter(event => event.timeMs >= 1500 && !event.durationMs).slice(0, 4);
      await start(page);
      for (const note of notes) {
        const pad = button(page, `Play lane ${note.lanes[0] + 1}`);
        await expect(pad).toBeVisible();
        const box = (await pad.boundingBox())!;
        await waitForPosition(page, note.timeMs - 50);
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        await waitForPosition(page, note.timeMs + 250);
        if ((await hudPoints(page)) > 0) break;
      }
      await expect.poll(() => hudPoints(page)).toBeGreaterThan(0);
      await waitForResults(page, 'Rough night');
      await fits();
    },
  );

  test(
    'A touch pad held down while the song pauses still scores a note after Resume.',
    { tag: '@smoke' },
    async ({ page, game }) => {
      await openMenu(page, game.url);
      await button(page, 'Quick play').click();
      await chooseSong(page, 'River Amp');
      const taps = (await noteTimes(page)).filter(event => event.lanes.length === 1 && !event.durationMs);
      const lane = taps.find(event => event.timeMs >= 3000)!.lanes[0];
      const notes = taps.filter(event => event.timeMs >= 3000 && event.lanes[0] === lane).slice(0, 4);
      await start(page);
      const pad = button(page, `Play lane ${lane + 1}`);
      await pad.hover();
      await page.mouse.down();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
      await page.mouse.up();
      expect(await hudPoints(page)).toBe(0);
      await button(page, 'Resume').click();
      await waitForState(page, 'playing');
      const box = (await pad.boundingBox())!;
      for (const note of notes) {
        await waitForPosition(page, note.timeMs - 50);
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        await waitForPosition(page, note.timeMs + 250);
        if ((await hudPoints(page)) > 0) break;
      }
      expect(await hudPoints(page)).toBeGreaterThan(0);
    },
  );
});

test(
  'On the title screen nothing is drawn over the tagline from 360 to 2560 px wide, and the footer links do not start the game.',
  { tag: '@smoke' },
  async ({ page, game }) => {
    await seedPlayer(page);
    await page.goto(game.url);
    await expect(button(page, 'Press any key')).toBeVisible();
    for (const [width, height] of [
      [360, 740],
      [844, 390],
      [1024, 768],
      [1440, 900],
      [2560, 1440],
    ]) {
      await page.setViewportSize({ width, height });
      const [neck, logo, tagline] = await Promise.all(
        ['.demo-highway', '.logo', '.title-tag'].map(selector => page.locator(selector).boundingBox()),
      );
      expect(neck!.y + neck!.height, `neck at ${width} px`).toBeLessThanOrEqual(tagline!.y);
      expect(logo!.y + logo!.height, `logo at ${width} px`).toBeLessThanOrEqual(tagline!.y);
    }
    const source = page.getByRole('link', { name: 'Source' });
    await source.focus();
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('link', { name: 'By Jason Roell' })).toBeFocused();
    await page.route('https://github.com/**', route => route.fulfill({ body: 'Source code' }));
    await source.click();
    await expect(page).toHaveURL('https://github.com/jroell/Keyboard-Shredder');
  },
);

test(
  'The title screen opens the main menu while the server settings are still loading.',
  { tag: '@smoke' },
  async ({ page, game }) => {
    await seedPlayer(page);
    await page.route('**/api/config', () => {});
    await page.goto(game.url);
    await enterMenu(page);
    await button(page, 'Quick play').click();
    await expect(songRow(page, 'River Amp')).toBeVisible();
  },
);

test(
  'Escape skips the welcome dialog, closes the Switch player list with focus back on its button, and the song list is reachable with Tab.',
  { tag: '@smoke' },
  async ({ page, game }) => {
    await page.goto(`${game.url}/menu`);
    const welcome = page.getByRole('dialog', { name: 'What should the crowd call you?' });
    await expect(welcome.getByLabel('Stage name')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(welcome).toHaveCount(0);

    const switcher = button(page, 'Switch player');
    await switcher.click();
    await expect(page.getByRole('list', { name: 'Players on this device' })).toBeVisible();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('list', { name: 'Players on this device' })).toHaveCount(0);
    await expect(switcher).toBeFocused();
    await switcher.click();
    await heading(page, 'Keyboard Shredder').click();
    await expect(page.getByRole('list', { name: 'Players on this device' })).toHaveCount(0);

    await button(page, 'Quick play').click();
    await expect(songRow(page, 'River Amp')).toBeVisible();
    const songs = page.getByRole('listbox', { name: 'Songs' });
    for (let press = 0; press < 40 && !(await songs.evaluate(list => list === document.activeElement)); press++)
      await page.keyboard.press('Tab');
    await expect(songs).toBeFocused();
    const active = songs.getByRole('option', { selected: true });
    await page.keyboard.press('ArrowDown');
    await expect(songs).toHaveAttribute('aria-activedescendant', (await active.getAttribute('id'))!);
  },
);

test(
  'On a phone 360 px wide, Switch player opens a list that stays on the screen and changes who is playing.',
  { tag: '@smoke' },
  async ({ page, game }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await seedPlayer(page, 'Bartholomew Longstringer');
    await page.addInitScript(() => {
      localStorage.setItem('ks:profiles', JSON.stringify(['p1']));
      localStorage.setItem('ks:p1:save', JSON.stringify({ name: 'Mo', seenTutorial: true }));
    });
    await page.goto(`${game.url}/menu`);
    await button(page, 'Switch player').click();
    const players = page.getByRole('list', { name: 'Players on this device' });
    await expect(players).toBeInViewport({ ratio: 1 });
    await players.getByRole('button', { name: /Mo/ }).click();
    await expect(page.getByText('Now playing as Mo.')).toBeVisible();
  },
);

test(
  'With reduced motion set in the system, the title keeps still and songs start in calm mode until the player turns it off in Settings.',
  { tag: '@smoke' },
  async ({ page, game }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seedPlayer(page);
    await page.goto(game.url);
    await expect(button(page, 'Press any key')).toBeVisible();
    // Once the picture and the font are in, two views a second apart are the same.
    await expect(async () => {
      const first = await page.screenshot();
      await new Promise(resolve => setTimeout(resolve, 1000));
      expect((await page.screenshot()).equals(first)).toBe(true);
    }).toPass({ timeout: 15_000 });

    await page.goto(`${game.url}/songs`);
    await chooseSong(page, 'River Amp');
    await expect(page.locator('.stage')).toHaveAttribute('data-calm', 'true');

    await page.goto(`${game.url}/settings`);
    const calm = page.getByRole('checkbox', { name: 'Reduce flashes and screen shake' });
    await expect(calm).toBeChecked();
    await calm.uncheck();
    await page.reload();
    await expect(calm).not.toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-calm', 'false');
  },
);

test(
  'Quick play fits a 1024 × 768 px window with Play and the key hints in view, and the Genre list narrows the songs.',
  { tag: '@smoke' },
  async ({ page, game }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await seedPlayer(page);
    await page.goto(`${game.url}/songs`);
    await expect(songRow(page, 'River Amp')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(768);
    await expect(button(page, 'Play')).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('difficulty ·')).toBeInViewport({ ratio: 1 });
    await page.getByRole('combobox', { name: 'Genre' }).selectOption('Blues');
    await expect(songRow(page, 'Blacktop Sparks')).toHaveCount(0);
    await expect(songRow(page, 'River Amp')).toBeVisible();
  },
);

test(
  'The browser Back button leaves a song for the song list, then the song list for the main menu, then the menu for the title.',
  { tag: '@smoke' },
  async ({ page, game }) => {
    await openMenu(page, game.url);
    await expect(page).toHaveTitle('Main menu · Keyboard Shredder');
    await button(page, 'Quick play').click();
    await expect(page).toHaveURL(`${game.url}/songs`);
    await expect(heading(page, 'Quick play')).toBeFocused();
    await chooseSong(page, 'River Amp');
    await expect(page).toHaveTitle('River Amp · Keyboard Shredder');
    await start(page);
    await page.goBack();
    await expect(page.locator('.stage')).toHaveCount(0);
    await expect(songRow(page, 'River Amp')).toBeVisible();
    await expect(page).toHaveTitle('Quick play · Keyboard Shredder');
    await page.goBack();
    await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    // Leaving with the game's own Back button must not leave the song list behind in the history.
    await button(page, 'Quick play').click();
    await button(page, 'Back').click();
    await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    await page.goBack();
    await expect(button(page, 'Press any key')).toBeVisible();
    await expect(page).toHaveURL(`${game.url}/`);
  },
);

test(
  'Reloading the World tour screen opens the World tour again, and Back goes to the main menu.',
  { tag: '@smoke' },
  async ({ page, game }) => {
    await seedPlayer(page);
    await page.goto(`${game.url}/tour`);
    await expect(heading(page, 'World tour')).toBeVisible();
    await page.reload();
    await expect(heading(page, 'World tour')).toBeVisible();
    await button(page, 'Back').click();
    await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    await expect(page).toHaveURL(`${game.url}/menu`);
  },
);

test(
  'A bad challenge link shows Link not found and lets the guest pick a song or return to the main menu.',
  { tag: '@smoke' },
  async ({ page, game }) => {
    await seedPlayer(page);
    await page.goto(game.url + '/?c=nope');
    const dialog = page.getByRole('dialog', { name: 'Link not found' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Main menu' })).toBeEnabled();
    await dialog.getByRole('button', { name: 'Pick a song' }).click();
    await expect(heading(page, 'Quick play')).toBeVisible();
    // The title screen behind the dialog must not pull the guest back to the menu a moment later.
    await page.waitForTimeout(700);
    await expect(heading(page, 'Quick play')).toBeVisible();
    await expect(dialog).toHaveCount(0);
  },
);

test(
  'A screen whose code cannot be downloaded says it did not load, goes back to the menu, and opens after Reload and try again.',
  { tag: '@smoke' },
  async ({ page, game }) => {
    const code = /\/assets\/SongSelect-[\w-]+\.js$/;
    await page.route(code, route => route.abort());
    await openMenu(page, game.url);
    await button(page, 'Quick play').click();
    const failed = heading(page, 'This screen did not load');
    await expect(failed).toBeVisible();
    await button(page, 'Back to menu').click();
    await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    await button(page, 'Quick play').click();
    await expect(failed).toBeVisible();
    await page.unroute(code);
    await button(page, 'Reload and try again').click();
    await expect(songRow(page, 'River Amp')).toBeVisible();
  },
);

test(
  'Quick play opens with the network off once the main menu has had time to fetch it in the background.',
  { tag: '@smoke' },
  async ({ page, context, game }) => {
    const loading = new Set<Request>();
    page.on('request', request => {
      if (/\/assets\/.+\.js$/.test(request.url())) loading.add(request);
    });
    page.on('requestfinished', request => loading.delete(request));
    const fetched = page.waitForEvent('requestfinished', request => /\/SongSelect-[\w-]+\.js$/.test(request.url()));
    await openMenu(page, game.url);
    await fetched;
    await expect.poll(() => loading.size).toBe(0);
    await context.setOffline(true);
    try {
      await button(page, 'Quick play').click();
      await expect(songRow(page, 'River Amp')).toBeVisible();
    } finally {
      await context.setOffline(false);
    }
  },
);

test(
  'When the setlist does not load, the menu and Quick play say so, and Try again brings the songs in.',
  { tag: '@smoke' },
  async ({ page, game }) => {
    let broken = true;
    await page.route('**/api/songs', route => (broken ? route.fulfill({ status: 503, body: '{}' }) : route.continue()));
    await openMenu(page, game.url);
    await expect(page.getByRole('alert')).toContainText('The setlist did not load.');
    await button(page, 'Quick play').click();
    await expect(page.getByRole('main').getByText('The setlist did not load.')).toBeVisible();
    broken = false;
    await button(page, 'Try again').click();
    await expect(songRow(page, 'River Amp')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  },
);

test(
  "Daily challenge opens today's song when it is selected after the first request for it failed.",
  { tag: '@smoke' },
  async ({ page, game }) => {
    let broken = true;
    await page.route('**/api/daily', route => (broken ? route.abort() : route.continue()));
    await openMenu(page, game.url);
    await button(page, /^Daily challenge/).click();
    await expect(page.getByRole('alert')).toContainText("Could not load today's challenge.");
    broken = false;
    await button(page, /^Daily challenge/).click();
    await expect(button(page, 'Start')).toBeEnabled();
    await expect(page.locator('.stage')).toContainText('Daily challenge');
  },
);
