import { expect, type Page } from '@playwright/test';
import { difficultyNames } from '../../shared/difficulty';
import type { Difficulty } from '../../shared/song';
import { chartTime, playSong, waitForState } from '../helpers/player';
import {
  type GameServer,
  button,
  chooseSong,
  enterMenu,
  guestHeaders,
  heading,
  hudPoints,
  noteTimes,
  openMenu,
  points,
  quickPlay,
  results,
  score,
  scoredPoints,
  seedPlayer,
  songRow,
  start,
  stat,
  test,
  waitForPosition,
  waitForResults,
} from './fixtures';

test('A first-time guest clears River Amp on Easy and keeps five stars and a grade after reload.', async ({
  browserName,
  page,
  game,
}) => {
  test.skip(
    browserName === 'firefox',
    'Headless Firefox drops frames across note windows on this runner, preventing a deterministic full combo.',
  );
  await page.goto(game.url);
  await enterMenu(page);
  const welcome = page.getByRole('dialog', { name: 'What should the crowd call you?' });
  await expect(welcome.getByLabel('Stage name')).toBeFocused();
  await page.keyboard.type('Riff Captain');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(welcome.getByRole('button', { name: 'I am here to learn typing' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(welcome.getByRole('button', { name: 'Skip to the menu' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(welcome).toBeHidden();

  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.menu-preview')).toContainText('World tour');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  const river = songRow(page, 'River Amp');
  await expect(river).toBeVisible();
  const selected = page.getByRole('listbox', { name: 'Songs' }).getByRole('option', { selected: true });
  const riverIndex = await river.evaluate(row => Array.from(row.parentElement!.children).indexOf(row));
  if ((await river.getAttribute('aria-selected')) === 'true') {
    await page.keyboard.press('ArrowDown');
    await expect(selected).not.toContainText('River Amp');
    await page.keyboard.press('ArrowUp');
  } else {
    for (let step = 0; step < riverIndex; step++) await page.keyboard.press('ArrowDown');
  }
  await expect(river).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('group', { name: 'Difficulty' })).toContainText('Easy');
  await page.keyboard.press('Enter');
  await expect(button(page, 'Start')).toBeFocused();
  await page.keyboard.press('Enter');
  await waitForState(page, 'playing');
  await playSong(page);
  await waitForResults(page, 'Full combo');
  const final = (await scoredPoints(page)).toLocaleString();
  await expect(score(page)).toHaveText(final);
  await expect(stat(page, 'Missed')).toHaveText('0');
  await expect(results(page).getByRole('img', { name: /^5 out of 5 stars/ })).toBeVisible();
  await expect(page.getByTestId('final-score')).toHaveText(final);
  await expect(results(page).getByText('First clear', { exact: true })).toBeVisible();
  await expect(results(page).getByText(/^\+[1-9][\d,]* XP$/)).toBeVisible();
  await expect(results(page).getByRole('heading', { name: 'Leaderboard You are #1' })).toBeVisible();
  const entry = results(page).getByRole('listitem').filter({ hasText: 'Riff Captain' });
  await expect(entry.locator('span')).toHaveText('1');
  await expect(entry).toContainText(final);
  const grade = await results(page).locator('[aria-label^="Grade "]').innerText();
  await page.reload();
  await expect(river.getByRole('img', { name: '5 of 5 stars' })).toBeVisible();
  await expect(river.locator('[data-grade]')).toHaveText(grade);
});

for (const difficulty of ['hard', 'easy'] as const) {
  const hard = difficulty === 'hard';
  test(
    hard
      ? 'Missing every Hard note ends River Amp early and leaves the leaderboard empty.'
      : 'Missing every Easy note finishes River Amp and awards zero stars.',
    async ({ page, game }) => {
      await quickPlay(page, game.url, 'River Amp', difficulty);
      await start(page);
      await waitForResults(page, hard ? 'Booed off stage' : 'Rough night');
      await expect(results(page).getByRole('img', { name: '0 out of 5 stars' })).toBeVisible();
      if (hard) {
        const madeIt = results(page).getByText(/^Made it \d+% of the way$/);
        await expect(madeIt).toBeVisible();
        expect(Number((await madeIt.innerText()).match(/\d+/)?.[0])).toBeLessThan(100);
        const response = await page.request.get(`${game.url}/api/scores/river-amp/hard`, {
          headers: await guestHeaders(page),
        });
        expect(response.ok()).toBe(true);
        expect((await response.json()).entries).toEqual([]);
      } else {
        await expect(page.getByTestId('final-score')).toHaveText('0');
        await expect(results(page).getByText(/Made it .* of the way/)).toHaveCount(0);
      }
    },
  );
}

test('Escape freezes playback for 500 ms and a re-held sustain scores after the resume count-in.', async ({
  browserName,
  page,
  game,
}) => {
  test.skip(
    browserName === 'firefox',
    'Headless Firefox on this runner can miss the isolated sustain before the pause, which prevents measuring the regrip award.',
  );
  await quickPlay(page, game.url);
  const sustain = (await noteTimes(page)).find(note => note.lanes.length === 1 && note.durationMs >= 400)!;
  expect(sustain).toBeDefined();
  await start(page);
  const code = await page.evaluate(note => {
    const { session, players } = window.__shredder!;
    const code = players[0].keys[note.lanes[0]];
    return new Promise<string>(resolve => {
      const frame = () => {
        if (session.time() < note.timeMs) return void requestAnimationFrame(frame);
        window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
        resolve(code);
      };
      requestAnimationFrame(frame);
    });
  }, sustain);
  const pause = page.getByRole('dialog', { name: 'Paused' });
  await expect(pause).toBeVisible();
  await expect(pause.getByRole('button', { name: 'Resume' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(pause.getByRole('button', { name: 'Restart' })).toBeFocused();
  const frozen = await chartTime(page);
  await new Promise(resolve => setTimeout(resolve, 500));
  expect(await chartTime(page)).toBe(frozen);
  const before = await scoredPoints(page);
  expect(before).toBeGreaterThan(0);
  await pause.getByRole('button', { name: 'Resume' }).click();
  await expect(page.locator('.count-in')).toHaveText(/^[1-4]$/);
  await page.keyboard.down(code);
  try {
    await expect(score(page)).toHaveText(String(before + 30), { timeout: 6000 });
  } finally {
    await page.keyboard.up(code);
  }
  await waitForResults(page);
  await expect(results(page).getByText(/^Paused runs stay off the leaderboard\./)).toBeVisible();
  expect(await leaderboardEntries(page, game)).toEqual([]);
});

test('A Blacktop Sparks hit brings the lead guitar into the mix and adjacent missed notes stay silent.', async ({
  browserName,
  page,
  game,
}) => {
  test.skip(
    browserName === 'firefox',
    'The headless Firefox analyser returned zero samples for the audible backing stem on this runner.',
  );
  await page.addInitScript(() => {
    const meters: AnalyserNode[] = [];
    const connect = AudioBufferSourceNode.prototype.connect;
    AudioBufferSourceNode.prototype.connect = function (
      this: AudioBufferSourceNode,
      ...args: Parameters<AudioNode['connect']>
    ) {
      const destination = args[0];
      if (this.buffer && this.buffer.duration > 10 && destination instanceof GainNode) {
        const meter = this.context.createAnalyser();
        meter.fftSize = 512;
        destination.connect(meter);
        meters.push(meter);
      }
      return Reflect.apply(connect, this, args);
    } as AudioBufferSourceNode['connect'];
    Object.assign(window, {
      stemSamples: () =>
        meters.slice(0, 2).map(meter => {
          const samples = new Float32Array(meter.fftSize);
          meter.getFloatTimeDomainData(samples);
          return Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
        }),
    });
  });
  await quickPlay(page, game.url, 'Blacktop Sparks');
  const triplet = (await noteTimes(page)).filter(note => note.timeMs > 300 && !note.durationMs).slice(0, 3);
  await start(page);
  const levels = await page.evaluate(notes => {
    const { session, players } = window.__shredder!;
    const sample = (window as unknown as { stemSamples(): number[] }).stemSamples;
    const hit = notes[1];
    const code = players[0].keys[hit.lanes[0]];
    const peaks = notes.map(() => [0, 0]);
    let pressed = false;
    let released = false;
    return new Promise<number[][]>(resolve => {
      const frame = () => {
        const time = session.time();
        if (time >= hit.timeMs && !pressed) {
          pressed = true;
          window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
        }
        if (pressed && !released && time >= hit.timeMs + 40) {
          released = true;
          window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
        }
        notes.forEach((note, index) => {
          if (time >= note.timeMs + 25 && time < note.timeMs + 230) {
            sample().forEach((level, stem) => {
              peaks[index][stem] = Math.max(peaks[index][stem], level);
            });
          }
        });
        if (time >= notes[2].timeMs + 230) resolve(peaks);
        else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  }, triplet);
  for (const [backing] of levels) expect(backing).toBeGreaterThan(0.003);
  expect(levels[0][1]).toBeLessThan(0.0001);
  expect(levels[1][1]).toBeGreaterThan(0.003);
  expect(levels[2][1]).toBeLessThan(0.0001);
  await expect.poll(() => hudPoints(page)).toBeGreaterThan(0);
});

test('Space leaves an uncharged amp alone, a full amp keeps its icon and label uncovered, and Space then doubles the next note award.', async ({
  browserName,
  page,
  game,
}) => {
  test.skip(
    browserName === 'firefox',
    'Headless Firefox drops timed hits on this runner before the amp reaches full charge for the comparison note.',
  );
  await quickPlay(page, game.url);
  const notes = await noteTimes(page);
  const target = notes[20];
  expect(target.durationMs).toBe(0);
  expect(notes[19].timeMs + notes[19].durationMs).toBeLessThan(target.timeMs - 150);
  const amp = page.getByRole('meter', { name: 'Amp charge' });

  const measure = async (boost: boolean) => {
    if (boost) {
      await expect(amp).toHaveAttribute('data-ready', 'true');
      await expect(amp).toHaveAttribute('aria-valuenow', '100');
    }
    const sample = await page.evaluate(
      async ({ target, boost }) => {
        const { session, players } = window.__shredder!;
        const scoring = session.scorings[0];
        const press = (code: string) => {
          window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
          window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
        };

        if (boost) press('Space');
        while (session.time() < target.timeMs - 8 && session.state === 'playing') {
          await new Promise(requestAnimationFrame);
        }
        const before = scoring.score;
        const combo = scoring.combo;
        press(players[0].keys[target.lanes[0]]);
        return {
          award: scoring.score - before,
          combo,
          boostsUsed: scoring.boostsUsed,
          offset: scoring.hitOffsets.get(target.id),
        };
      },
      { target, boost },
    );
    expect(sample.offset, 'The comparison note must score').toBeDefined();
    expect(Math.abs(sample.offset!)).toBeLessThanOrEqual(45);
    return sample;
  };

  await start(page);
  await Promise.all([
    playSong(page, { until: target.timeMs - 350 }),
    (async () => {
      await waitForPosition(page, 450);
      await expect(amp).toHaveAttribute('data-ready', 'false');
      await page.keyboard.press('Space');
      const used = await page.evaluate(() => window.__shredder!.session.scorings[0].boostsUsed);
      expect(used).toBe(0);
      await expect(amp).toHaveAttribute('data-boost', 'false');
    })(),
  ]);
  await expect(amp).toHaveAttribute('data-ready', 'true');
  const normal = await measure(false);
  expect(normal.boostsUsed).toBe(0);
  expect(normal.award).toBeGreaterThan(0);

  await page.keyboard.press('Escape');
  const paused = page.getByRole('dialog', { name: 'Paused' });
  await expect(paused).toBeVisible();
  const gaps = await amp.evaluate(meter => {
    const tube = meter.querySelector('.tube')!;
    const [pulse] = tube.getAnimations();
    pulse.pause();
    pulse.currentTime = pulse.effect!.getComputedTiming().duration as number;
    const box = tube.getBoundingClientRect();
    return {
      icon: box.top - meter.querySelector('svg')!.getBoundingClientRect().bottom,
      label: meter.querySelector('span')!.getBoundingClientRect().top - box.bottom,
    };
  });
  expect(gaps.icon, 'pixels between the icon and the tube at its largest').toBeGreaterThanOrEqual(0);
  expect(gaps.label, 'pixels between the tube at its largest and the label').toBeGreaterThanOrEqual(0);
  await paused.getByRole('button', { name: 'Restart' }).click();
  await waitForState(page, 'playing');
  await playSong(page, { until: target.timeMs - 350 });
  const boosted = await measure(true);
  expect(boosted.boostsUsed).toBe(1);
  expect(boosted.combo).toBe(normal.combo);
  expect(boosted.award).toBe(2 * normal.award);
  await expect(amp).toHaveAttribute('data-ready', 'false');
  await expect(amp).toHaveAttribute('data-boost', 'true');
  await expect(amp).toHaveAttribute('data-boost', 'false', { timeout: 12_000 });
  await expect
    .poll(() => amp.evaluate(element => (element as HTMLElement).style.getPropertyValue('--level')))
    .toBe('0');
});

test('A River Amp challenge link sets a 100-point target and confirms when the guest beats Rival.', async ({
  page,
  game,
}) => {
  await seedPlayer(page);
  await page.goto(game.url + '/?c=river-amp~easy~100~Rival');
  await expect(heading(page, 'River Amp').first()).toBeVisible();
  const ready = page.locator('.ready-card');
  await expect(ready.getByText('Challenge', { exact: true })).toBeVisible();
  await expect(ready.getByText('Beat Rival: 100')).toBeVisible();
  await start(page);
  await playSong(page);
  await waitForResults(page);
  await expect(results(page).getByText(/^You beat Rival by /)).toBeVisible();
});

test('The daily challenge starts the song from the daily API and shows the guest on the menu leaderboard.', async ({
  page,
  game,
}) => {
  await openMenu(page, game.url);
  const headers = await guestHeaders(page);
  const response = await page.request.get(game.url + '/api/daily', { headers });
  expect(response.ok()).toBe(true);
  const daily = (await response.json()) as { dateKey: string; songId: string; title: string; difficulty: Difficulty };
  const dailyButton = button(page, /^Daily challenge/);
  const loaded = page.waitForResponse(
    reply => new URL(reply.url()).pathname === `/api/songs/${daily.songId}` && reply.ok(),
  );
  await dailyButton.focus();
  await expect(page.locator('.menu-preview')).toContainText(`${daily.title} on ${difficultyNames[daily.difficulty]}`);
  await dailyButton.click();
  await loaded;
  await expect(heading(page, daily.title).first()).toBeVisible();
  await start(page);
  await playSong(page);
  await waitForResults(page);
  await expect(results(page).getByRole('heading', { name: /daily #1/ })).toBeVisible();
  const board = await page.request.get(game.url + '/api/daily', { headers });
  expect(board.ok()).toBe(true);
  const { dateKey, entries } = await board.json();
  expect(dateKey).toBe(daily.dateKey);
  expect(entries).toEqual([expect.objectContaining({ rank: 1, you: true, score: expect.any(Number) })]);
  await button(page, 'Back to menu').press('Enter');
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
  await dailyButton.focus();
  await expect(page.locator('.menu-preview')).toContainText(
    `Your best today: ${entries[0].score.toLocaleString()}. Play again to beat it before the day ends.`,
  );
  const row = page.locator('.menu-preview').getByRole('listitem');
  await expect(row).toContainText(entries[0].name);
  await expect(row).toContainText(entries[0].score.toLocaleString());
});

async function configureSolo(page: Page, url: string, song: string, calibration?: number) {
  await openMenu(page, url);
  await button(page, 'Settings').click();
  const remap = button(page, /^Remap lane 1, current key A$/).first();
  await remap.click();
  await page.keyboard.press('Q');
  await expect(button(page, 'Remap lane 1, current key Q')).toBeVisible();
  if (calibration !== undefined) {
    const offset = page.getByRole('spinbutton', { name: /Timing offset/ });
    await offset.fill(String(calibration));
    await expect(offset).toHaveValue(String(calibration));
  }
  await button(page, 'Back').click();
  await button(page, 'Quick play').click();
  await chooseSong(page, song);
  await expect(page.getByLabel('Lane keys').locator('kbd').first()).toHaveText('Q');
}

test('Remapping lane 1 to Q scores with Q and leaves the former A key unable to hit the note.', async ({
  browserName,
  page,
  game,
}) => {
  test.skip(
    browserName === 'firefox',
    'Headless Firefox on this runner repeatedly missed the chart windows for the isolated remapped-key hits.',
  );
  await configureSolo(page, game.url, 'Blacktop Sparks');
  const [first, ...later] = (await noteTimes(page)).filter(note => note.lanes[0] === 0);
  await start(page);
  await page.evaluate(
    noteTime =>
      new Promise<void>(resolve => {
        const { session } = window.__shredder!;
        const frame = () => {
          if (session.time() < noteTime - 35) return void requestAnimationFrame(frame);
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', bubbles: true }));
          window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA', bubbles: true }));
          resolve();
        };
        requestAnimationFrame(frame);
      }),
    first.timeMs,
  );
  await waitForPosition(page, first.timeMs + 250);
  await expect(score(page)).toHaveText('0');
  await page.evaluate(
    times =>
      new Promise<void>(resolve => {
        const { session } = window.__shredder!;
        let index = 0;
        const frame = () => {
          const time = session.time();
          if (session.scorings[0].score > 0 || session.state === 'finished') return resolve();
          while (index < times.length && time > times[index] + 100) index++;
          if (index === times.length) return resolve();
          if (time >= times[index] - 45) {
            index++;
            window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', bubbles: true }));
            window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ', bubbles: true }));
          }
          requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      }),
    later.map(note => note.timeMs),
  );
  await expect.poll(() => hudPoints(page)).toBeGreaterThan(0);
});

test('A +100 ms timing offset makes a lane-1 press 100 ms after the audio beat Perfect.', async ({ page, game }) => {
  await configureSolo(page, game.url, 'Midnight Toll', 100);
  const notes = (await noteTimes(page)).filter(note => note.lanes[0] === 0);
  expect(notes.length).toBeGreaterThan(0);
  await start(page);
  const shot = await page.evaluate(async notes => {
    const { session } = window.__shredder!;
    for (const note of notes) {
      const target = note.timeMs + 100;
      while (session.rawTime() < target && session.state === 'playing') {
        await new Promise(resolve => setTimeout(resolve, 4));
      }
      if (session.state !== 'playing') break;
      const lateness = session.rawTime() - note.timeMs;
      if (lateness > 130) continue;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ', bubbles: true }));
      return { lateness, judgedOffset: session.scorings[0].hitOffsets.get(note.id) };
    }
    throw new Error(`No lane-1 hit window was sampled. Last position: ${session.rawTime()} ms (${session.state}).`);
  }, notes);
  expect(shot.lateness).toBeGreaterThanOrEqual(100);
  expect(shot.lateness).toBeLessThanOrEqual(130);
  expect(shot.judgedOffset).toBeDefined();
  expect(Math.abs(shot.judgedOffset!)).toBeLessThanOrEqual(45);
  await expect(score(page)).toHaveText('100');
  await waitForResults(page, 'Rough night');
  await expect(stat(page, 'Perfect')).toHaveText('1');
});

async function leaderboardEntries(page: Page, game: GameServer) {
  const response = await page.request.get(`${game.url}/api/scores/river-amp/easy`, {
    headers: await guestHeaders(page),
  });
  expect(response.ok()).toBe(true);
  return (await response.json()).entries;
}

const songProgress = (page: Page) =>
  page
    .getByRole('img', { name: 'Star progress' })
    .evaluate(element => Number((element as HTMLElement).style.getPropertyValue('--progress')));

test('Song map section 3 starts at 25% of the song, loops at 37.5%, and adds no leaderboard score.', async ({
  page,
  game,
}) => {
  await quickPlay(page, game.url);
  await start(page);
  await playSong(page);
  await waitForResults(page);
  await expect(results(page).getByRole('heading', { name: /Leaderboard You are #1/ })).toBeVisible();
  const before = await leaderboardEntries(page, game);
  const submissions: string[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/scores')
      submissions.push(request.url());
  });

  await expect(page.getByText('Song map', { exact: true })).toBeVisible();
  await button(page, /^Practice section 3\b/).click();
  await expect(page.getByText('Section practice', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Section' }).getByRole('button', { name: /^Section 3, / }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, '75% speed')).toHaveAttribute('aria-pressed', 'true');
  const duration = await page.evaluate(() => window.__shredder!.chart.durationMs);
  await expect.poll(() => chartTime(page)).toBe(Math.round(duration * 0.25));
  await expect.poll(() => songProgress(page)).toBeCloseTo(0.25, 3);
  await start(page);
  const [end] = await Promise.all([
    page.waitForFunction(
      () => {
        const session = window.__shredder?.session;
        return session?.state === 'finished' && { time: session.rawTime() };
      },
      undefined,
      { timeout: 20_000 },
    ),
    playSong(page),
  ]);
  expect(await end.jsonValue()).toEqual({ time: Math.round(duration * 0.375) });
  await page.waitForFunction(() => window.__shredder?.session.counting, undefined, { timeout: 10_000 });
  const restart = await page.waitForFunction(
    () => {
      const session = window.__shredder?.session;
      return session?.state === 'playing' && !session.counting && { time: session.rawTime() };
    },
    undefined,
    { timeout: 10_000 },
  );
  const resumed = await restart.jsonValue();
  if (!resumed) throw new Error('The loop did not restart playback.');
  const { time } = resumed;
  expect(time).toBeGreaterThanOrEqual(Math.round(duration * 0.25));
  expect(time).toBeLessThan(Math.round(duration * 0.25) + 150);
  await expect(page.locator('#results-title')).toHaveCount(0);
  await expect(page.getByLabel('Paused', { exact: true })).toHaveCount(0);
  expect(await leaderboardEntries(page, game)).toEqual(before);
  expect(submissions).toEqual([]);
});

async function activePlaybackSeconds(page: Page) {
  return page.evaluate(async () => {
    const { session } = window.__shredder!;
    while (session.counting) await new Promise(requestAnimationFrame);
    const start = performance.now();
    while (session.state === 'playing') await new Promise(requestAnimationFrame);
    return (performance.now() - start) / 1000;
  });
}

test('Slow-mo takes at least 1.25 times as many real seconds as regular playback and keeps its score off the leaderboard.', async ({
  page,
  game,
}) => {
  await quickPlay(page, game.url);
  await start(page);
  const [regular] = await Promise.all([activePlaybackSeconds(page), playSong(page)]);
  await waitForResults(page);
  await expect(results(page).getByRole('heading', { name: /Leaderboard You are #1/ })).toBeVisible();
  const before = await leaderboardEntries(page, game);
  await button(page, 'Back to songs').click();
  await expect(songRow(page, 'River Amp')).toHaveAttribute('aria-selected', 'true');
  await button(page, /^Slow-mo/).click();
  await expect(page.getByText('Slow-mo runs are for practice and stay off the board.')).toBeVisible();
  await button(page, 'Play').click();
  await start(page);
  const [slow] = await Promise.all([activePlaybackSeconds(page), playSong(page)]);
  await waitForResults(page);
  expect(
    slow / regular,
    `Slow-mo took ${slow.toFixed(2)} seconds against ${regular.toFixed(2)} seconds at regular speed`,
  ).toBeGreaterThanOrEqual(1.25);
  await expect.poll(async () => points(await page.getByTestId('final-score').innerText())).toBeGreaterThan(0);
  await expect(results(page).getByRole('heading', { name: /Leaderboard/ })).toHaveCount(0);
  expect(await leaderboardEntries(page, game)).toEqual(before);
});

type GuitarSample = { buttons: number[]; timestamp: number };

type GuitarWindow = typeof window & {
  setGuitarButtons(buttons: number[]): void;
  setGuitarSource(read: () => GuitarSample): void;
};

test('A standard guitar controller strums through the menu and hits every song note while counting a wrong-fret strum as one stray press.', async ({
  page,
  game,
}) => {
  await page.addInitScript(() => {
    let held: number[] = [];
    let read = (): GuitarSample => ({ buttons: held, timestamp: performance.now() });
    const guitar = window as GuitarWindow;
    guitar.setGuitarButtons = buttons => {
      held = buttons;
    };
    guitar.setGuitarSource = source => {
      read = source;
    };
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => {
        const sample = read();
        return [
          {
            id: 'Test Guitar',
            index: 0,
            connected: true,
            mapping: 'standard',
            axes: [0, 0, 0, 0],
            timestamp: sample.timestamp,
            buttons: Array.from({ length: 17 }, (_, index) => {
              const pressed = sample.buttons.includes(index);
              return { pressed, touched: pressed, value: Number(pressed) };
            }),
          },
          null,
          null,
          null,
        ];
      },
    });
  });
  await openMenu(page, game.url);
  const guitarPress = (control: number) =>
    page.evaluate(async control => {
      const { setGuitarButtons } = window as GuitarWindow;
      setGuitarButtons([control]);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      setGuitarButtons([]);
      await new Promise(requestAnimationFrame);
    }, control);
  await expect(page.locator('.menu-preview')).toContainText('Quick play');
  await guitarPress(13);
  await expect(page.locator('.menu-preview')).toContainText('World tour');
  await guitarPress(0);
  await expect(heading(page, 'World tour')).toBeVisible();
  await guitarPress(1);
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
  await button(page, 'Quick play').click();
  await chooseSong(page, 'River Amp');
  await expect(page.getByText(/Test Guitar connected. Hold the frets and strum on each note./)).toBeVisible();
  await page.evaluate(() => {
    const { __shredder, setGuitarSource } = window as GuitarWindow;
    const { session, players } = __shredder!;
    const fret = [0, 1, 3, 2, 4];
    const strokes = players[0].events.map(note => ({
      at: note.timeMs,
      until: note.timeMs + note.durationMs,
      frets: note.lanes.map(lane => fret[lane]),
    }));
    const wrongAt = strokes[1].at - 200;
    const wrongFret = fret.find(button => !strokes[0].frets.includes(button))!;
    strokes.splice(1, 0, { at: wrongAt, until: wrongAt, frets: [wrongFret] });

    let index = 0;
    let active: GuitarSample | undefined;
    let held: (typeof strokes)[number] | undefined;
    setGuitarSource(() => {
      const now = performance.now();
      if (session.state !== 'playing' || session.counting) return { buttons: [], timestamp: now };
      if (active) return active;
      const time = session.time();
      const next = strokes[index];
      if (next && time >= next.at) {
        index++;
        held = next;
        // The device reports when the strum happened, even if the browser polls it late.
        active = { buttons: [...next.frets, 13], timestamp: now - (time - next.at) };
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            active = undefined;
          }),
        );
        return active;
      }
      return { buttons: held && time < held.until ? held.frets : [], timestamp: now };
    });
  });
  await start(page);
  await waitForResults(page, 'Standing ovation');
  await expect(stat(page, 'Notes hit')).toHaveText('100%');
  await expect(stat(page, 'Stray presses')).toHaveText('1');
});

test(
  'Escape and then Enter pause and resume a song even when the mouse rests where Quit appears.',
  { tag: '@smoke' },
  async ({ page, game }) => {
    await seedPlayer(page);
    await page.goto(`${game.url}/songs`);
    await chooseSong(page, 'River Amp');
    await button(page, 'Start').click();
    await expect(page.locator('.stage')).toHaveAttribute('data-state', 'playing');
    await page.keyboard.press('Escape');
    const quit = await button(page, 'Quit').boundingBox();
    await page.keyboard.press('Escape');
    await expect(page.locator('.stage')).toHaveAttribute('data-state', 'playing');
    await page.mouse.move(quit!.x + 20, quit!.y + 20);
    await page.keyboard.press('Escape');
    await expect(button(page, 'Resume')).toBeFocused();
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await expect(page.locator('.stage')).toHaveAttribute('data-state', 'playing');
  },
);
