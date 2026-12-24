import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { io } from 'socket.io-client';

async function startServer(env: Record<string, string>) {
  const server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: '0',
      FIXTURE_MUSIC: '0',
      FIREBASE_PROJECT_ID: '',
      FIREBASE_AUTH_EMULATOR_HOST: '',
      ELEVENLABS_API_KEY: '',
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exited = once(server, 'close');
  let output = '';
  server.stderr.setEncoding('utf8').on('data', chunk => {
    output += chunk;
  });
  const stop = async () => {
    server.kill();
    await exited;
  };
  try {
    const port = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`No port within 45 seconds. ${output}`)), 45_000);
      server.stdout.setEncoding('utf8').on('data', chunk => {
        output += chunk;
        const match = output.match(/Keyboard Shredder listening on port (\d+)/);
        if (!match) return;
        clearTimeout(timer);
        resolve(match[1]);
      });
      void exited.then(([code]) => {
        clearTimeout(timer);
        reject(new Error(`Server exited with code ${code}. ${output}`));
      }, reject);
    });
    return { origin: `http://127.0.0.1:${port}`, stop, log: () => output };
  } catch (error) {
    await stop();
    throw error;
  }
}

function seedTrack(data: string, id: string) {
  const folder = join(data, id);
  mkdirSync(folder, { recursive: true });
  copyFileSync(join('catalog', 'river-amp', 'chart.json'), join(folder, 'chart.json'));
  for (const file of ['master.mp3', 'lead.mp3', 'backing.mp3']) writeFileSync(join(folder, file), file);
  const db = new DatabaseSync(join(data, 'library.sqlite'));
  db.prepare(
    `INSERT INTO jobs (id, owner, prompt, seconds, request_key, stage, duration_ms, model)
     VALUES (?, 'test-player', 'Seeded riff', 30, 'seeded-request', 'ready', 30000, 'fixture')`,
  ).run(id);
  db.close();
}

test(
  'The server sends the page and song audio when its folders sit under a dotted path.',
  { timeout: 60_000 },
  async () => {
    const root = mkdtempSync(join(tmpdir(), 'shredder-server-'));
    const data = join(root, '.song-data');
    const frontend = join(root, '.dist');
    mkdirSync(frontend);
    writeFileSync(join(frontend, 'index.html'), '<!doctype html><title>Seeded page</title>');
    const server = await startServer({ SONG_DATA_DIR: data, STATIC_DIR: frontend, LOCAL_TEST_AUTH: '1' });
    const host = io(server.origin, { transports: ['websocket'], reconnection: false, auth: { token: 'test-player' } });
    try {
      const get = async (path: string) => {
        const response = await fetch(server.origin + path, {
          headers: { authorization: 'Bearer test-player' },
          signal: AbortSignal.timeout(5000),
        });
        return { status: response.status, body: await response.text() };
      };
      const page = await get('/menu');
      assert.equal(page.status, 200);
      assert.match(page.body, /Seeded page/);

      const id = 'seeded-track';
      seedTrack(data, id);
      const room = await host.timeout(5000).emitWithAck('create-duel', { songId: id, difficulty: 'easy' });
      assert.ok(room.id);
      for (const base of [`/api/songs/${id}/audio`, `/api/duels/${room.id}/audio`]) {
        assert.deepEqual(await get(base), { status: 200, body: 'master.mp3' });
        assert.deepEqual(await get(base + '/lead'), { status: 200, body: 'lead.mp3' });
        assert.deepEqual(await get(base + '/backing'), { status: 200, body: 'backing.mp3' });
      }
    } finally {
      host.disconnect();
      await server.stop();
      rmSync(root, { recursive: true, force: true });
    }
  },
);

test(
  'The server caches hashed assets for a year, answers 404 for unknown paths and reports a malformed request as JSON.',
  { timeout: 60_000 },
  async () => {
    const root = mkdtempSync(join(tmpdir(), 'shredder-server-'));
    const frontend = join(root, 'dist');
    mkdirSync(join(frontend, 'assets'), { recursive: true });
    writeFileSync(join(frontend, 'index.html'), '<!doctype html><title>Seeded page</title>');
    writeFileSync(join(frontend, 'robots.txt'), 'User-agent: *');
    writeFileSync(join(frontend, 'assets', 'app-1a2b3c.js'), 'export {};');
    const server = await startServer({
      SONG_DATA_DIR: join(root, 'data'),
      STATIC_DIR: frontend,
      LOCAL_TEST_AUTH: '1',
    });
    try {
      const get = async (path: string, init: RequestInit = {}) => {
        const response = await fetch(server.origin + path, { ...init, signal: AbortSignal.timeout(5000) });
        assert.equal(response.headers.get('x-content-type-options'), 'nosniff', path);
        assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin', path);
        return { status: response.status, cache: response.headers.get('cache-control'), body: await response.text() };
      };
      assert.deepEqual(await get('/assets/app-1a2b3c.js'), {
        status: 200,
        cache: 'public, max-age=31536000, immutable',
        body: 'export {};',
      });
      const missing = await get('/assets/none.js');
      assert.equal(missing.status, 404);
      assert.doesNotMatch(missing.body, /Seeded page/);
      assert.doesNotMatch(missing.cache ?? '', /immutable/);
      assert.deepEqual(await get('/robots.txt'), { status: 200, cache: 'no-cache', body: 'User-agent: *' });

      for (const path of ['/', '/menu', '/songs', '/online?duel=abc', '/settings/']) {
        const page = await get(path);
        assert.equal(page.status, 200, path);
        assert.equal(page.cache, 'no-cache', path);
        assert.match(page.body, /Seeded page/, path);
      }
      for (const path of ['/none', '/songs/none', '/wp-login.php']) {
        const page = await get(path);
        assert.equal(page.status, 404, path);
        assert.match(page.body, /Seeded page/, path);
      }

      const malformed = await get('/api/profile', {
        method: 'PUT',
        headers: { authorization: 'Bearer test-player', 'content-type': 'application/json' },
        body: '{"name":',
      });
      assert.equal(malformed.status, 400);
      assert.deepEqual(JSON.parse(malformed.body), { error: 'The request could not be read.' });
    } finally {
      await server.stop();
      rmSync(root, { recursive: true, force: true });
    }
  },
);

function studio(origin: string, player: string) {
  const send = async (path: string, body?: object) => {
    const response = await fetch(origin + '/api/generations' + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${player}`, 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(5000),
    });
    return { status: response.status, body: (await response.json()) as { id: string; stage?: string; error?: string } };
  };
  return {
    make: (key: string) => send('', { prompt: 'Blues riff', durationSeconds: 30, key: `request-${player}-${key}` }),
    retry: (id: string) => send(`/${id}/retry`, {}),
    async failed(id: string) {
      for (let attempt = 0; attempt < 100; attempt++) {
        const { body } = await send(`/${id}`);
        if (body.stage === 'failed') return body.error;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw new Error(`Track ${id} did not fail within 5 seconds.`);
    },
  };
}

test(
  'Making tracks stops at 3 per account and 4 in total within 24 hours, on a database from before the limits.',
  { timeout: 60_000 },
  async () => {
    const data = mkdtempSync(join(tmpdir(), 'shredder-server-'));
    const db = new DatabaseSync(join(data, 'library.sqlite'), { timeout: 5000 });
    db.exec(`
      CREATE TABLE jobs (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, prompt TEXT NOT NULL, seconds INTEGER NOT NULL,
        request_key TEXT NOT NULL, stage TEXT NOT NULL, error TEXT, duration_ms INTEGER,
        audio_hash TEXT, chart_hash TEXT, model TEXT NOT NULL, separating INTEGER NOT NULL DEFAULT 0, UNIQUE(owner, request_key)
      );
      INSERT INTO jobs (id, owner, prompt, seconds, request_key, stage, model)
      VALUES ('old-track', 'test-one', 'Old riff', 30, 'old-request-key', 'failed', 'fixture');
    `);
    mkdirSync(join(data, 'old-track'));
    writeFileSync(join(data, 'old-track', 'master.mp3'), 'master.mp3');
    // The audio tools are switched off, so every track fails at once.
    const server = await startServer({
      SONG_DATA_DIR: data,
      LOCAL_TEST_AUTH: '1',
      FIXTURE_MUSIC: '1',
      UV_BIN: '/usr/bin/false',
      MAX_TRACKS_PER_DAY: '4',
    });
    try {
      const one = studio(server.origin, 'test-one');
      const two = studio(server.origin, 'test-two');
      const first = await one.make('a');
      assert.equal(first.status, 202);
      assert.equal((await one.make('a')).body.id, first.body.id);
      assert.equal((await one.make('b')).status, 202);
      assert.equal((await one.make('c')).status, 202);
      assert.deepEqual(await one.make('d'), {
        status: 429,
        body: { error: 'You have made 3 tracks in the last 24 hours. Try again tomorrow.' },
      });
      assert.equal((await two.make('a')).status, 202);
      assert.deepEqual(await two.make('b'), {
        status: 429,
        body: { error: 'The studio has reached its limit for today. Try again tomorrow.' },
      });
      const rows = db.prepare("SELECT COUNT(*) AS made FROM jobs WHERE id <> 'old-track'").get();
      assert.equal(rows?.made, 4);

      // A day later the same account can make tracks again.
      db.prepare('UPDATE jobs SET created_at = created_at - ?').run(24 * 60 * 60 * 1000 + 1);
      assert.equal((await one.make('d')).status, 202);

      for (let attempt = 0; attempt < 3; attempt++) {
        assert.equal((await one.retry('old-track')).status, 202);
        await one.failed('old-track');
      }
      assert.deepEqual(await one.retry('old-track'), {
        status: 429,
        body: { error: 'This track has failed too many times. Start a new one.' },
      });
    } finally {
      db.close();
      await server.stop();
      rmSync(data, { recursive: true, force: true });
    }
  },
);

test(
  'A rejected music key is logged, tells the player that making tracks is offline and uses up none of their 3 tracks.',
  { timeout: 60_000 },
  async () => {
    const data = mkdtempSync(join(tmpdir(), 'shredder-server-'));
    const refuse = `globalThis.fetch = async () => new Response('{}', { status: 401 });`;
    const server = await startServer({
      SONG_DATA_DIR: data,
      LOCAL_TEST_AUTH: '1',
      ELEVENLABS_API_KEY: 'not-a-real-key',
      NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(refuse)}`,
    });
    try {
      const player = studio(server.origin, 'test-player');
      for (const key of ['a', 'b', 'c', 'd']) {
        const { status, body } = await player.make(key);
        assert.equal(status, 202, key);
        assert.equal(
          await player.failed(body.id),
          'Making tracks is offline right now. Every song in Quick play still works.',
        );
      }
      assert.match(server.log(), /ElevenLabs rejected ELEVENLABS_API_KEY with HTTP 401/);
      assert.doesNotMatch(server.log(), /not-a-real-key/);
    } finally {
      await server.stop();
      rmSync(data, { recursive: true, force: true });
    }
  },
);

test(
  'Without a music key the server refuses new tracks with HTTP 503 and says so in its log.',
  { timeout: 60_000 },
  async () => {
    const data = mkdtempSync(join(tmpdir(), 'shredder-server-'));
    const server = await startServer({ SONG_DATA_DIR: data, LOCAL_TEST_AUTH: '1' });
    try {
      const config = await (await fetch(server.origin + '/api/config')).json();
      assert.equal(config.musicEnabled, false);
      assert.equal(config.tracksPerDay, 3);
      assert.deepEqual(await studio(server.origin, 'test-player').make('a'), {
        status: 503,
        body: { error: 'Making tracks is offline right now. Every song in Quick play still works.' },
      });
      assert.match(server.log(), /ELEVENLABS_API_KEY is not set/);
    } finally {
      await server.stop();
      rmSync(data, { recursive: true, force: true });
    }
  },
);
