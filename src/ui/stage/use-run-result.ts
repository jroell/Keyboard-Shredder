import { useCallback, useState, type RefObject } from 'react';
import { playbackRate } from '../../../shared/modifiers';
import type { SaveData } from '../../../shared/progression';
import type { Chart, Song } from '../../../shared/song';
import type { TypingChart } from '../../../shared/typing';
import type { RunResult, RunSetup } from '../../game/run';
import type { GameSession, Match, PlayerSetup } from '../../game/session';
import { summarizeRun } from '../../game/summary';
import { completeRun, creditPlayer, type Outcome } from '../../state/progress';
import { currentPlayer } from '../../state/store';

function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

type RunSources = {
  session: RefObject<GameSession | null>;
  matchRef: RefObject<Match | undefined>;
  troubles: RefObject<RunResult['troubles']>;
  /** Each seat's best streak from the round before a party rematch. */
  partyGoals: RefObject<number[] | null>;
  players: PlayerSetup[];
  typing: TypingChart | undefined;
  setup: RunSetup;
  song: Song;
  chart: Chart;
  bot: number | undefined;
  save: SaveData;
};

/** The finished run, and the function that sums it up, saves it and shows it. */
export function useRunResult({
  session,
  matchRef,
  troubles,
  partyGoals,
  players,
  typing,
  setup,
  song,
  chart,
  bot,
  save,
}: RunSources) {
  const [result, setResult] = useState<RunResult>();
  const finish = useCallback(
    (failed: boolean) => {
      const game = session.current;
      if (!game) return;
      const scoring = game.scorings[0];
      const events = players[0].events;
      const offsets = [...scoring.hitOffsets.values()];
      const { summary, seatSummary, keyStats, typingAccuracy } = summarizeRun({
        failed,
        song,
        durationMs: chart.durationMs,
        setup,
        players,
        scorings: game.scorings,
        typing,
        session: {
          confused: game.confused,
          wait: game.wait,
          firstKeyAt: game.firstKeyAt,
          lastKeyAt: game.lastKeyAt,
          playedToMs: game.rawTime(),
        },
        playerName: save.name || 'Player 1',
      });
      // Slow-mo is practice: it earns nothing and leaves records alone.
      const counted = bot === undefined && !matchRef.current && !setup.practice && playbackRate(setup.mods) === 1;
      // In party mode each saved player is credited on their own profile. The active profile's result fills the XP panel.
      const seats = setup.party?.seats;
      const credited: { name: string; xp: number; level: number; leveled: boolean }[] = [];
      const activeSeat = seats ? seats.indexOf(currentPlayer) : 0;
      if (seats && counted) {
        seats.forEach((id, index) => {
          if (id === null || id === currentPlayer) return;
          const reward = creditPlayer(id, seatSummary(index));
          if (reward) credited.push({ name: setup.party!.names[index], ...reward });
        });
      }
      const outcome =
        counted && activeSeat >= 0
          ? completeRun(seats ? seatSummary(activeSeat) : summary, {
              tourAccuracy: setup.tour
                ? Math.floor((100 * scoring.hits) / Math.max(1, events.length + scoring.wrongKeys))
                : undefined,
              lesson: setup.typing?.lesson,
              typingAccuracy,
              keyStats,
              daily: setup.daily,
            })
          : ({
              save,
              xp: { total: 0, parts: [] },
              levelBefore: 0,
              levelAfter: 0,
              unlocked: [],
              achievements: [],
              newBest: false,
              firstClear: false,
              previousBest: 0,
              streak: { days: save.streak.days, extended: false },
            } as Outcome);
      setResult({
        summary,
        outcome,
        log: game.logs[0],
        scorings: [...game.scorings],
        events,
        keyStats,
        typing,
        typingAccuracy,
        hitOffsetMs: offsets.length >= 20 ? median(offsets) : null,
        offsets,
        windowMs: players[0].windowMs,
        paused: game.paused,
        waited: game.wait,
        troubles: [...troubles.current],
        credited,
        spectator: !!seats && activeSeat < 0,
        goals: partyGoals.current ?? undefined,
      });
    },
    // oxlint-disable-next-line react/exhaustive-deps -- The refs are read when the run ends, not tracked.
    [players, typing, setup, song, chart.durationMs, bot, save],
  );

  return { result, setResult, finish };
}
