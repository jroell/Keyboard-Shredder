import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RunSummary } from '../shared/progression';
import { Scoring } from '../shared/scoring';
import type { SongEvent } from '../shared/song';
import { TOUR_TRACKS } from '../shared/tour';
import { nextStep } from '../src/game/next-step';
import type { RunSetup } from '../src/game/run';
import { summarizeRun } from '../src/game/summary';

const notes = (count: number): SongEvent[] =>
  Array.from({ length: count }, (_, i) => ({ id: `n${i}`, timeMs: 1000 + i * 500, lanes: [0], durationMs: 0 }));

/** Scoring for a chart where the player hit the first `hits` notes dead on time and let the rest pass. */
function played(events: SongEvent[], hits: number) {
  const scoring = new Scoring(events, 100);
  for (const event of events.slice(0, hits)) {
    scoring.press(0, event.timeMs);
    scoring.release(0, event.timeMs + 20);
  }
  scoring.tick(Infinity);
  return scoring;
}

function result(songId: string, failed: boolean, hits: number, total = 10) {
  const events = notes(total);
  const summary = { songId, failed, perfects: hits, greats: 0, goods: 0, totalNotes: total, wrongKeys: 0 };
  return {
    summary: { ...summary, score: hits * 100, rating: failed ? 20 : 90 } as RunSummary,
    outcome: {} as never,
    events,
    scorings: [played(events, hits)],
    troubles: [],
  };
}

const songs = [
  { id: 'first', title: 'First' },
  { id: 'second', title: 'Second' },
];

test('After a failed run the results offer the same song one difficulty easier, without sudden death.', () => {
  const setup: RunSetup = { mode: 'quickplay', difficulty: 'medium', mods: ['mirror', 'sudden'] };
  const step = nextStep(result('first', true, 2), setup, songs, {}, 10_000);
  assert.deepEqual(step, {
    label: 'Try Easy',
    action: { type: 'play', songId: 'first', setup: { mode: 'quickplay', difficulty: 'easy', mods: ['mirror'] } },
  });
});

test('After a cleared tour song the results offer the next song on the tour.', () => {
  const [first, second] = TOUR_TRACKS;
  const setup: RunSetup = { mode: 'tour', difficulty: 'easy', mods: [], tour: true };
  const step = nextStep(result(first.id, false, 10), setup, songs, { [first.id]: 100 }, 10_000);
  assert.deepEqual(step, { label: `Next: ${second.title}`, action: { type: 'play', songId: second.id, setup } });
});

test('After the last song of a headline set the results offer the whole set again from zero.', () => {
  const set = { name: 'Night one', ids: ['first', 'second'], index: 1, score: 900, ratings: [88], scores: [900] };
  const setup: RunSetup = { mode: 'tour', difficulty: 'easy', mods: [], set };
  const step = nextStep(result('second', false, 10), setup, songs, {}, 10_000);
  assert.equal(step?.label, 'Play the set again');
  assert.deepEqual(step.action, {
    type: 'play',
    songId: 'first',
    setup: { ...setup, set: { ...set, index: 0, score: 0, ratings: [], scores: [], weak: [] } },
  });
});

test('A party battle between different difficulties goes to the better timing rating, not the higher score.', () => {
  const beginner = notes(4);
  const hard = notes(30);
  const scorings = [played(beginner, 4), played(hard, 18)];
  assert.ok(scorings[1].score > scorings[0].score, 'the Hard player should have more points');
  const battle = (difficulties: ['beginner' | 'hard', 'hard']) =>
    summarizeRun({
      failed: false,
      song: { id: 'first' },
      durationMs: 20_000,
      setup: {
        mode: 'party',
        difficulty: difficulties[0],
        mods: [],
        party: { coop: false, names: ['Riley', 'Sam'], difficulties },
      },
      players: [{ events: beginner }, { events: hard }],
      scorings,
      session: { confused: [], wait: false, firstKeyAt: 0, lastKeyAt: 0, playedToMs: 20_000 },
      playerName: 'Riley',
    });
  const mixed = battle(['beginner', 'hard']);
  assert.equal(mixed.summary.won, true);
  assert.equal(mixed.seatSummary(1).won, false);
  const level = battle(['hard', 'hard']);
  assert.equal(level.summary.won, false);
  assert.equal(level.seatSummary(1).won, true);
});
