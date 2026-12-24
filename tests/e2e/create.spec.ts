import { expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Job, Song } from '../../shared/song';
import { playSong } from '../helpers/player';
import {
  button,
  chooseSong,
  generationTimeout,
  guestHeaders,
  heading,
  hudPoints,
  noteTimes,
  openMenu,
  seedPlayer,
  songRow,
  start,
  studioHeaders,
  test,
} from './fixtures';

test.describe('Generated music', () => {
  test.use({ fixtureMusic: true });

  async function expectTrackReady(page: Page) {
    const start = button(page, 'Start');
    const error = page.getByRole('alert');
    await expect(start.or(error)).toBeVisible({ timeout: generationTimeout });
    await expect(error).toBeHidden();
    await expect(start).toBeVisible();
  }

  async function generate(page: Page, url: string) {
    await openMenu(page, url);
    await button(page, 'Create a track').click();
    await page.getByLabel('Describe your music').fill('Blues rock with a gritty guitar riff and ringing power chords');
    await page.getByLabel('Length').selectOption('30');
    const created = page.waitForResponse(
      response => new URL(response.url()).pathname === '/api/generations' && response.request().method() === 'POST',
    );
    await button(page, 'Generate track').click();
    const response = await created;
    expect(response.status()).toBe(202);
    return (await response.json()) as Job;
  }

  test('A generated 30-second track scores a key press and remains in Quick play after a server restart.', async ({
    page,
    game,
  }) => {
    const job = await generate(page, game.url);
    await expect(page.getByRole('progressbar', { name: 'Generating track' })).toBeVisible();
    await expectTrackReady(page);
    const response = await page.request.get(`${game.url}/api/songs/${job.id}`, { headers: studioHeaders });
    expect(response.ok()).toBe(true);
    const { song } = (await response.json()) as { song: Song };
    expect(song.model).toBe('fixture');
    expect(song.hasStemMix).toBe(true);
    expect(Math.abs(song.durationMs - 30_000)).toBeLessThanOrEqual(4000);
    const firstNote = (await noteTimes(page))[0];
    await start(page);
    await playSong(page, { until: firstNote.timeMs + 200 });
    await expect.poll(() => hudPoints(page)).toBeGreaterThan(0);
    await game.restart();
    await openMenu(page, game.url);
    await button(page, 'Quick play').click();
    await expect(songRow(page, song.title)).toBeVisible();
    await chooseSong(page, song.title);
    await expect(button(page, 'Start')).toBeVisible();
  });

  test.describe('Failed separation', () => {
    test.use({ failFirstSeparation: true });

    test('Retry chart analysis makes a failed 30-second separation playable from the saved recording.', async ({
      page,
      game,
    }) => {
      const job = await generate(page, game.url);
      await expect(page.getByRole('alert')).toContainText('did not return a usable guitar stem', {
        timeout: generationTimeout,
      });
      const original = await readFile(join(game.data, job.id, 'master.mp3'));
      await button(page, 'Retry chart analysis').click();
      await expect(page.getByRole('progressbar', { name: 'Generating track' })).toBeVisible();
      await expectTrackReady(page);
      const saved = await page.request.get(`${game.url}/api/songs/${job.id}/audio`, { headers: studioHeaders });
      expect(saved.ok()).toBe(true);
      expect((await saved.body()).equals(original)).toBe(true);
      const recording = await page.request.get(`${game.url}/api/songs/${job.id}`, { headers: studioHeaders });
      expect(recording.ok()).toBe(true);
      const { song } = (await recording.json()) as { song: Song };
      await expect(heading(page, song.title).first()).toBeVisible();
    });
  });
});

test(
  'With the music service offline, the Create a track screen says so and offers Quick play.',
  { tag: '@smoke' },
  async ({ page, game }) => {
    await page.route('**/api/config', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), musicEnabled: false } });
    });
    await seedPlayer(page);
    await page.goto(`${game.url}/create`);
    await expect(heading(page, 'Making tracks is offline')).toBeVisible();
    await expect(button(page, 'Generate track')).toHaveCount(0);
    await button(page, 'Open quick play').click();
    await expect(songRow(page, 'River Amp')).toBeVisible();
  },
);

test(
  'The generation API returns HTTP 403 for a guest requesting a 30-second track.',
  { tag: '@smoke' },
  async ({ page, game }) => {
    await openMenu(page, game.url);
    const response = await page.request.post(game.url + '/api/generations', {
      headers: await guestHeaders(page),
      data: { prompt: 'Blues rock with a gritty guitar riff', durationSeconds: 30, key: 'guest-composition-request' },
    });
    expect(response.status()).toBe(403);
    expect(await response.json()).toEqual({ error: 'Sign in to create your own tracks.' });
  },
);
