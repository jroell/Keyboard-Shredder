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
    return { origin: `http://127.0.0.1:${port}`, stop };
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
