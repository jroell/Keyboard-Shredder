// What the stage does when the session reports something: sound, callouts and screen state.
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { isFullCombo } from '../../../shared/rating';
import type { ScoreEvent, Scoring } from '../../../shared/scoring';
import type { TypingChart } from '../../../shared/typing';
import type { LaneLayout } from '../../game/render/types';
import type { StageRenderer } from '../../game/render/stage';
import type { RunResult, RunSetup } from '../../game/run';
import type { GameSession, Match, PlayerSetup, SessionEvent, SessionState } from '../../game/session';
import { sfx } from '../../game/sfx';
import type { KeyboardHandle } from '../KeyboardGuide';

type PracticePass = { hits: number; total: number; rating: number; drops: number };
export type PracticePasses = { last: PracticePass; best: PracticePass; count: number };

export type StageHooks = {
  session: RefObject<GameSession | null>;
  renderer: RefObject<StageRenderer | null>;
  keyboard: RefObject<KeyboardHandle | null>;
  troubles: RefObject<RunResult['troubles']>;
  countTimer: RefObject<ReturnType<typeof setTimeout> | undefined>;
  matchRef: RefObject<Match | undefined>;
  setup: RunSetup;
  players: PlayerSetup[];
  layouts: LaneLayout[];
  typing: TypingChart | undefined;
  callout: (text: string, kind?: string, player?: number) => void;
  finish: (failed: boolean) => void;
  setState: (state: SessionState) => void;
  setError: (message: string) => void;
  setCount: (count: number | null) => void;
  setPasses: Dispatch<SetStateAction<PracticePasses | undefined>>;
  setPauseIndex: (index: number) => void;
};

export function handleSessionEvent(event: SessionEvent, stage: StageHooks) {
  const { session, renderer, keyboard, troubles, countTimer, matchRef } = stage;
  const { setup, players, typing, callout, finish } = stage;
  const { setState, setError, setCount, setPasses, setPauseIndex } = stage;
  const game = session.current;
  if (!game) return;
  if (event.type === 'state') {
    setState(event.state);
    if (event.state === 'playing') {
      setError('');
      if (game.rawTime() <= (setup.practice?.startMs ?? 0)) troubles.current = [];
    }
    if (event.state === 'finished') {
      sfx.stopCrowd();
      if (setup.practice) {
        // Practice loops the section, with a short breath between passes.
        const done = game.scorings[0];
        const pass = {
          hits: done.hits,
          total: players[0].events.length,
          rating: done.rating,
          drops: troubles.current.filter(item => item.kind === 'drop').length,
        };
        setPasses(previous => ({
          last: pass,
          count: (previous?.count ?? 0) + 1,
          best:
            previous &&
            (previous.best.hits > pass.hits ||
              (previous.best.hits === pass.hits &&
                (previous.best.rating > pass.rating ||
                  (previous.best.rating === pass.rating && previous.best.drops <= pass.drops))))
              ? previous.best
              : pass,
        }));
        setTimeout(() => {
          if (session.current === game) void game.start(true, 2);
        }, 900);
      } else if (!matchRef.current) {
        const clean = isFullCombo(game.scorings[0].tally);
        sfx.play(clean ? 'crowd-roar' : 'crowd-cheer');
        sfx.play('crowd-clap');
        if (clean) {
          callout('Full combo!', 'mega');
          renderer.current?.highways[0]?.celebrate(1);
        }
        setTimeout(() => finish(false), clean ? 1500 : 700);
      }
    }
    if (event.state === 'failed') {
      sfx.stopCrowd();
      sfx.play('fail');
      sfx.play('crowd-boo');
      setTimeout(() => finish(true), 1500);
    }
    if (event.state === 'paused') {
      sfx.stopCrowd();
      setPauseIndex(0);
    }
    return;
  }
  if (event.type === 'error') {
    setError(event.message);
    return;
  }
  if (event.type === 'countin') {
    setCount(event.beat > 0 ? Math.min(3, event.beat) : 0);
    // A lesson that waits for the first key never reaches "go" on the clock, so a count number may not linger.
    clearTimeout(countTimer.current);
    if (event.beat > 0) countTimer.current = setTimeout(() => setCount(null), 1500);
    if (event.beat > 0 && event.beat <= 3) sfx.play('count-tick');
    if (event.beat === 0) {
      sfx.play('count-go');
      setTimeout(() => setCount(null), 600);
    }
    return;
  }
  const highway = renderer.current?.highways[event.player];
  const now = performance.now();
  if (event.type === 'press') {
    highway?.press(event.lane, now);
    if (typing) keyboard.current?.flash(typing.keys[event.lane], true);
    return;
  }
  highway?.onScore(event.event, now);
  if (
    event.player === 0 &&
    (event.event.type === 'miss' || event.event.type === 'wrong' || event.event.type === 'drop')
  ) {
    const at = event.event.type === 'wrong' ? event.event.timeMs : event.event.event.timeMs;
    troubles.current.push({
      timeMs: at,
      kind: event.event.type === 'wrong' ? 'stray' : event.event.type,
      streak: event.event.brokeCombo,
    });
  }
  announceScore(event.player, event.event, game.scorings[event.player], stage);
}

/** The sound and callout for one scoring moment. */
function announceScore(player: number, event: ScoreEvent, scoring: Scoring, stage: StageHooks) {
  const { renderer, keyboard, setup, players, layouts, typing, callout } = stage;
  const pan = players.length > 1 ? (player ? 0.5 : -0.5) : 0;
  if (event.type === 'hit') {
    sfx.play(event.judgement === 'Perfect' ? 'hit-perfect' : event.judgement === 'Great' ? 'hit-great' : 'hit-good', {
      lane: layouts[player].column(event.lanes[0]) < 0 ? 0 : layouts[player].column(event.lanes[0]),
      pan,
    });
    const combo = event.combo;
    // Practice names what just worked, so a chord and a paid-out hold each get their own word.
    if (setup.practice && event.lanes.length > 1) callout('Chord landed', 'note', player);
    if (combo === 10 || combo === 20 || combo === 30) sfx.play('mult-up', { pitch: (combo / 10) * 3, pan });
    if (combo === 25 || combo === 50 || (combo >= 100 && combo % 50 === 0)) {
      sfx.play('combo-milestone', { intensity: Math.min(1, combo / 200), pan });
      if (combo >= 50) sfx.play('crowd-cheer', { intensity: 0.6 });
      callout(`${combo} note streak!`, combo >= 100 ? 'mega' : 'streak', player);
      if (combo >= 100) renderer.current?.highways[player]?.celebrate(Math.min(1, combo / 300));
    }
    if (typing && player === 0) {
      const index = typing.events.indexOf(event.event);
      const word = typing.words.find(item => item.last === index);
      if (
        word &&
        word.text.length > 1 &&
        typing.events.slice(word.first, word.last + 1).every(item => scoring.hitOffsets.has(item.id))
      ) {
        sfx.play('word-complete');
      }
    }
  } else if (event.type === 'drop') {
    sfx.play('wrong', { pan });
  } else if (event.type === 'miss') {
    sfx.play('miss', { pan });
    if (event.brokeCombo >= 10) {
      sfx.play('combo-break', { intensity: Math.min(1, event.brokeCombo / 100), pan });
      if (event.brokeCombo >= 50) callout('Streak lost', 'lost', player);
    }
    if (typing) keyboard.current?.flash(typing.keys[event.lanes[0]], false);
  } else if (event.type === 'wrong') {
    sfx.play('wrong', { pan });
    if (typing) {
      const upcoming = typing.events.find(item => !scoring.consumed.has(item.id));
      if (upcoming && typing.keys[upcoming.lanes[0]].startsWith('Shift+'))
        callout('Hold Shift for capitals', 'lost', player);
    }
  } else if (event.type === 'sustain') {
    if (setup.practice) callout(`Hold paid +${event.points}`, 'note', player);
    sfx.play('sustain-end', { pan });
  } else if (event.type === 'charged') {
    sfx.play('boost-ready', { pan });
  } else if (event.type === 'boost') {
    sfx.play('boost-on', { pan });
    sfx.play('crowd-roar', { intensity: 0.8 });
    if (setup.party && !setup.party.coop) callout('Overdrive attack!', 'boost', player);
    if (setup.party && !setup.party.coop) sfx.play('attack', { pan: -pan });
  }
}
