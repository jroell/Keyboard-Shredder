import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const folder = new URL('../src/styles/', import.meta.url);
const styles = readdirSync(folder)
  .map(file => readFileSync(new URL(file, folder), 'utf8'))
  .join('\n');

test('Every animation named in the stylesheets has keyframes, including the low amp warning and the key being remapped.', () => {
  const defined = new Set([...styles.matchAll(/@keyframes ([\w-]+)/g)].map(match => match[1]));
  const used = new Set(
    [...styles.matchAll(/\banimation:([^;]+);/g)].flatMap(([, value]) =>
      // Split between animations, but not inside steps() or cubic-bezier().
      value
        .split(/,(?![^(]*\))/)
        .map(part => part.trim().split(/\s+/)[0])
        .filter(name => name !== 'none'),
    ),
  );
  assert.ok(used.size > 10, `expected more than 10 animations, found ${used.size}`);
  assert.deepEqual(
    [...used].filter(name => !defined.has(name)),
    [],
  );
});
