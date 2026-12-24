// Turns a finished session's counters into the numbers that are saved and shown. Nothing here writes anything.
import { finalScore } from '../../shared/modifiers';
import type { RunSummary } from '../../shared/progression';
import { gradeFor, isFullCombo, starsFor } from '../../shared/rating';
import type { Scoring } from '../../shared/scoring';
import type { Song, SongEvent } from '../../shared/song';
import { baseKey, wpm, type KeyStats, type TypingChart } from '../../shared/typing';
import type { RunSetup } from './run';

export type FinishedRun = {
  failed: boolean;
  song: Pick<Song, 'id' | 'genre'>;
  durationMs: number;
  setup: RunSetup;
  /** The chart each seat played, in seat order. */
  players: { events: SongEvent[] }[];
  scorings: Scoring[];
  typing?: TypingChart;
  /** What the session knows that the scores do not. */
  session: {
    /** Lanes the learner was meant to press when they hit a wrong key. */
    confused: readonly number[];
    wait: boolean;
    firstKeyAt: number;
    lastKeyAt: number;
    playedToMs: number;
  };
  /** The name of the player signed in on this device. */
  playerName: string;
};

function keyStatsFor(typing: TypingChart, events: SongEvent[], scoring: Scoring, run: FinishedRun) {
  const keyStats: KeyStats = {};
  const statFor = (lane: number) => (keyStats[baseKey(typing.keys[lane])] ??= { attempts: 0, hits: 0, timingTotal: 0 });
  for (const event of events) {
    if (run.failed && !scoring.consumed.has(event.id)) continue;
    const stat = statFor(event.lanes[0]);
    const offset = scoring.hitOffsets.get(event.id);
    stat.attempts++;
    if (offset !== undefined) {
      stat.hits++;
      stat.timingTotal += Math.abs(offset);
    }
  }
  for (const lane of run.session.confused) statFor(lane).attempts++;
  return keyStats;
}

export function summarizeRun(run: FinishedRun) {
  const { failed, song, setup, players, scorings, typing, session } = run;
  const [scoring, other] = scorings;
  const tally = scoring.tally;
  const events = players[0].events;
  const span = events.length ? events.at(-1)!.timeMs - events[0].timeMs : 0;
  // Players on different difficulties are compared by timing rating, not score.
  const fair = !!setup.party?.difficulties && setup.party.difficulties[0] !== setup.party.difficulties[1];
  const partyWin =
    setup.party && !setup.party.coop && other
      ? fair
        ? scoring.rating > other.rating
        : scoring.score > other.score
      : undefined;
  const summary: RunSummary = {
    songId: song.id,
    mode: setup.mode,
    difficulty: setup.difficulty,
    mods: setup.mods,
    score: finalScore(scoring.score, setup.mods),
    rating: scoring.rating,
    stars: failed ? 0 : starsFor(tally),
    grade: gradeFor(tally, failed),
    perfects: scoring.perfects,
    greats: scoring.greats,
    goods: scoring.goods,
    misses: scoring.misses,
    wrongKeys: scoring.wrongKeys,
    totalNotes: events.length,
    bestCombo: scoring.bestCombo,
    fullCombo: !failed && isFullCombo(tally),
    failed,
    boostsUsed: scoring.boostsUsed,
    durationMs: Math.max(0, Math.min(run.durationMs, session.playedToMs)),
    // Party rewards belong to the profile that is signed in on this device, so a win only counts when that player sat in seat 1.
    won: partyWin && setup.party && !setup.party.seats && setup.party.names[0] !== run.playerName ? false : partyWin,
    // In wait mode speed is the learner's own: letters after the first, over the time from first key to last.
    wpm: typing
      ? session.wait
        ? wpm(Math.max(0, scoring.hits - 1), Math.max(1000, session.lastKeyAt - session.firstKeyAt))
        : wpm(scoring.hits, Math.max(1000, span))
      : undefined,
    lessonId: setup.typing?.lesson?.id,
    genre: song.genre,
  };

  /** The same run as seen from one seat, for crediting each saved player in a party. */
  const seatSummary = (seat: number): RunSummary => {
    if (seat === 0 || !other) return { ...summary, won: partyWin };
    const theirs = other.tally;
    return {
      ...summary,
      difficulty: setup.party?.difficulties?.[1] ?? setup.difficulty,
      score: finalScore(other.score, setup.mods),
      rating: other.rating,
      stars: starsFor(theirs),
      grade: gradeFor(theirs, false),
      perfects: other.perfects,
      greats: other.greats,
      goods: other.goods,
      misses: other.misses,
      wrongKeys: other.wrongKeys,
      totalNotes: players[1].events.length,
      bestCombo: other.bestCombo,
      fullCombo: isFullCombo(theirs),
      boostsUsed: other.boostsUsed,
      won: partyWin === undefined ? undefined : fair ? other.rating > scoring.rating : other.score > scoring.score,
    };
  };

  // One decimal, rounded down, so 100% is only ever shown for a clean passage.
  const attempts = scoring.hits + scoring.misses + scoring.wrongKeys;
  return {
    summary,
    seatSummary,
    keyStats: typing ? keyStatsFor(typing, events, scoring, run) : undefined,
    typingAccuracy: typing ? (attempts ? Math.floor((1000 * scoring.hits) / attempts) / 10 : 0) : undefined,
  };
}
