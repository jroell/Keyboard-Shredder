// What a run is, and the rules about one that more than one screen needs.
import type { ModId } from '../../shared/modifiers';
import type { RunMode, RunSummary } from '../../shared/progression';
import type { Scoring } from '../../shared/scoring';
import type { Difficulty, SongEvent } from '../../shared/song';
import type { KeyStats, TypingChart, TypingLesson, TypingOptions } from '../../shared/typing';
import type { Outcome } from '../state/progress';
import type { InputLog } from './session';

export type RunSetup = {
  mode: RunMode;
  difficulty: Difficulty;
  mods: ModId[];
  typing?: { options: TypingOptions; lesson?: TypingLesson };
  /** `seats` holds the saved player id in each seat, or null for a guest or the computer. Each saved player earns their own XP. */
  party?: {
    coop: boolean;
    cpu?: number;
    names: [string, string];
    difficulties?: [Difficulty, Difficulty];
    seats?: [string | null, string | null];
  };
  /** Several songs played back to back as one set, with a running total. */
  /** `weak` holds each finished song's costliest section, so the set summary can open practice there. */
  set?: {
    name: string;
    ids: string[];
    index: number;
    score: number;
    ratings: number[];
    scores?: number[];
    weak?: number[];
  };
  /** Loop one part of the song at a chosen speed. Nothing is saved or ranked. */
  practice?: { startMs: number; endMs: number; rate: number };
  tour?: boolean;
  daily?: string;
  challenge?: { name: string; score: number };
  tutorial?: boolean;
};

export type RunResult = {
  summary: RunSummary;
  outcome: Outcome;
  log: InputLog;
  scorings: Scoring[];
  events: SongEvent[];
  /** Party: saved players other than the active one who were credited on their own profiles, and whether the active player sat out. */
  credited?: { name: string; xp: number; level: number; leveled: boolean }[];
  spectator?: boolean;
  /** Party rematch: each seat's best streak from the round before. */
  goals?: number[];
  keyStats?: KeyStats;
  typing?: TypingChart;
  typingAccuracy?: number;
  hitOffsetMs: number | null;
  /** Signed timing of every hit in ms. Negative is early. */
  offsets: number[];
  windowMs: number;
  /** The run was paused at least once. */
  paused: boolean;
  /** Every moment that cost points or the streak: a missed note, a stray press or a hold let go early. */
  troubles: { timeMs: number; kind: 'miss' | 'stray' | 'drop'; streak: number }[];
  /** A typing run where the song waited for each letter, so timing was not judged. */
  waited: boolean;
};

export const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

/** Timing windows for typing runs. Typing is judged on the letter more than the millisecond, so they are generous. */
export const TYPING_WINDOWS: Record<Difficulty, number> = {
  beginner: 260,
  easy: 240,
  medium: 176,
  hard: 136,
  expert: 104,
};

/** A song is split into this many sections for practice and for the results timeline. */
export const SECTIONS = 8;

/** The section of a finished run that cost the most: missed notes, stray presses and holds let go early. */
export function weakestSection(result: Pick<RunResult, 'events' | 'scorings' | 'troubles'>, durationMs: number) {
  const size = durationMs / SECTIONS;
  const scoring = result.scorings[0];
  const cost = Array.from({ length: SECTIONS }, (_, index) => {
    const inside = (timeMs: number) => timeMs >= index * size && timeMs < (index + 1) * size;
    const judged = result.events.filter(event => inside(event.timeMs) && scoring.consumed.has(event.id));
    return (
      judged.filter(event => !scoring.hitOffsets.has(event.id)).length +
      result.troubles.filter(item => item.kind !== 'miss' && inside(item.timeMs)).length
    );
  });
  return cost.indexOf(Math.max(...cost));
}

/** A song counts as cleared in this run when 60% of its notes were hit, with stray presses counted against it. */
export function songCleared(summary: Pick<RunSummary, 'perfects' | 'greats' | 'goods' | 'totalNotes' | 'wrongKeys'>) {
  return (
    (summary.perfects + summary.greats + summary.goods) / Math.max(1, summary.totalNotes + summary.wrongKeys) >= 0.6
  );
}
