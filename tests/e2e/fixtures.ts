// A real server on its own port and data folder for each test, and the steps the browser tests share.
import { expect, test as base, type Browser, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DIFFICULTIES, difficultyNames } from '../../shared/difficulty';
import type { Difficulty } from '../../shared/song';
import { waitForState } from '../helpers/player';

export const studioHeaders = { Authorization: 'Bearer test-player' };

export const songTimeout = 140_000;

export const generationTimeout = 320_000;

async function stop(child: ChildProcess) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill();
  const force = setTimeout(() => child.kill('SIGKILL'), 5000);
  try {
    await exited;
  } finally {
    clearTimeout(force);
  }
}

async function launch(data: string, fixtureMusic: boolean, failFirstSeparation: boolean) {
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: '0',
      SONG_DATA_DIR: data,
      LOCAL_TEST_AUTH: fixtureMusic ? '1' : '0',
      FIXTURE_MUSIC: fixtureMusic ? '1' : '0',
      FIXTURE_FAIL_FIRST_SEPARATION: failFirstSeparation ? '1' : '0',
      FIREBASE_PROJECT_ID: '',
      FIREBASE_AUTH_EMULATOR_HOST: '',
      ELEVENLABS_API_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  let spawnError: Error | undefined;
  child.on('error', error => {
    spawnError = error;
  });
  child.stdout.on('data', chunk => {
    output += chunk;
  });
  child.stderr.on('data', chunk => {
    output += chunk;
  });
  try {
    let port: string | undefined;
    await expect
      .poll(
        () => {
          if (spawnError) throw spawnError;
          if (child.exitCode !== null) throw new Error(output);
          port = output.match(/Keyboard Shredder listening on port (\d+)/)?.[1];
          return port;
        },
        { timeout: 40_000, message: 'The local game server should announce its loopback port' },
      )
      .toBeTruthy();
    return { child, url: `http://127.0.0.1:${port}`, output: () => output };
  } catch (error) {
    await stop(child);
    throw new Error(output || 'The local game server did not announce a port.', { cause: error });
  }
}

export type GameServer = { url: string; data: string; restart(): Promise<void> };

export const test = base.extend<{ game: GameServer; fixtureMusic: boolean; failFirstSeparation: boolean }>({
  fixtureMusic: [false, { option: true }],
  failFirstSeparation: [false, { option: true }],
  game: async ({ fixtureMusic, failFirstSeparation }, use, info) => {
    const data = await mkdtemp(join(tmpdir(), '.ks-e2e-'));
    let server: Awaited<ReturnType<typeof launch>> | undefined;
    try {
      server = await launch(data, fixtureMusic, failFirstSeparation);
      await use({
        data,
        get url() {
          return server!.url;
        },
        async restart() {
          await stop(server!.child);
          server = await launch(data, fixtureMusic, failFirstSeparation);
        },
      });
    } finally {
      try {
        if (server) {
          if (info.status !== info.expectedStatus) await info.attach('server log', { body: server.output() });
          await stop(server.child);
        }
      } finally {
        await rm(data, { recursive: true, force: true });
      }
    }
  },
});

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });

export const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { name, exact: typeof name === 'string' });

export const score = (page: Page) => page.getByTestId('score').first();

export const songRow = (page: Page, title: string) =>
  page.getByRole('option').filter({ has: page.getByText(title, { exact: true }) });

export const results = (page: Page) => page.getByRole('region').filter({ has: page.locator('#results-title') });

export const points = (value: string | null) => Number(value?.replace(/,/g, ''));

export const hudPoints = async (page: Page) => points(await score(page).textContent());

export const scoredPoints = (page: Page) => page.evaluate(() => window.__shredder!.session.scorings[0].score);

export async function seedPlayer(page: Page, name = 'Tester') {
  await page.addInitScript(name => {
    if (!localStorage.getItem('ks:save')) {
      localStorage.setItem('ks:save', JSON.stringify({ name, seenTutorial: true }));
    }
  }, name);
}

export async function enterMenu(page: Page) {
  await expect(button(page, /^(Press any key|Tap to play)$/)).toBeEnabled();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
}

export async function openMenu(page: Page, url: string, name?: string) {
  await seedPlayer(page, name);
  await page.goto(url);
  await enterMenu(page);
}

export async function guestHeaders(page: Page) {
  const token = await page.evaluate(() => localStorage.getItem('ks:guest'));
  expect(token).toMatch(/^guest-[0-9a-f]{32}$/);
  return { Authorization: `Bearer ${token}` };
}

export async function selectChart(page: Page, title: string, difficulty: Difficulty = 'easy') {
  const row = songRow(page, title);
  await expect(row).toBeVisible();
  if ((await row.getAttribute('aria-selected')) !== 'true') await row.click();
  const group = page.getByRole('group', { name: 'Difficulty' });
  const label = group.locator('[data-level]');
  await expect(label).toBeVisible();
  const current = DIFFICULTIES.indexOf((await label.getAttribute('data-level')) as Difficulty);
  const delta = DIFFICULTIES.indexOf(difficulty) - current;
  for (let step = 0; step < Math.abs(delta); step++) {
    await group.getByRole('button', { name: delta > 0 ? 'Harder' : 'Easier' }).click();
  }
  await expect(group).toContainText(difficultyNames[difficulty]);
  await expect(group.getByText(/^\d+ notes? · \d+ chords? · \d+ holds?$/)).toBeVisible();
}

export async function chooseSong(page: Page, title: string, difficulty: Difficulty = 'easy') {
  await selectChart(page, title, difficulty);
  await button(page, 'Play').press('Enter');
  await expect(heading(page, title).first()).toBeVisible();
}

export async function quickPlay(page: Page, url: string, title = 'River Amp', difficulty: Difficulty = 'easy') {
  await openMenu(page, url);
  await button(page, 'Quick play').click();
  await chooseSong(page, title, difficulty);
}

export async function start(page: Page) {
  await button(page, 'Start').click();
  await waitForState(page, 'playing');
}

export async function waitForResults(page: Page, name?: string | RegExp) {
  await expect(page.locator('#results-title')).toBeVisible({ timeout: songTimeout });
  if (name) await expect(heading(page, name)).toBeVisible();
}

export function stat(page: Page, label: string) {
  return results(page)
    .locator('dl > div')
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator('dd');
}

export async function noteTimes(page: Page) {
  await page.waitForFunction(() => !!window.__shredder?.players[0]);
  return page.evaluate(() => window.__shredder!.players[0].events);
}

export async function waitForPosition(page: Page, ms: number) {
  await page.waitForFunction(
    time => {
      const session = window.__shredder?.session;
      return session?.state === 'playing' && !session.counting && session.rawTime() >= time;
    },
    ms,
    { timeout: 20_000 },
  );
}

/** A host and a guest in one online game, both ready, so the song is about to start. */
export async function withOnlineGuest(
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
