import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { LogOut, Play, RotateCcw } from 'lucide-react';
import { canFail } from '../../../shared/difficulty';
import { playbackRate } from '../../../shared/modifiers';
import { sectionNames } from '../../../shared/sections';
import { ALL_TYPING_KEYS, baseKey, buildTypingChart } from '../../../shared/typing';
import type { StageRenderer } from '../../game/render/stage';
import type { RunResult, RunSetup } from '../../game/run';
import { GameSession, type Match, type SessionEvent, type SessionState } from '../../game/session';
import { sfx } from '../../game/sfx';
import type { Recording } from '../../lib/recording';
import { stageArt } from '../../lib/stage-art';
import { launchParams } from '../../state/launch-params';
import { currentPlayer, saveStore, settingsStore, useCalm, useCell } from '../../state/store';
import KeyboardGuide, { type KeyboardHandle } from '../KeyboardGuide';
import PlayerHud, { type HudHandle } from '../PlayerHud';
import Results from '../results/Results';
import { describeRun } from './labels';
import PauseCard from './PauseCard';
import PracticePicker from './PracticePicker';
import ReadyCard from './ReadyCard';
import { handleSessionEvent, type PracticePasses } from './session-events';
import StageHeader from './StageHeader';
import TouchPads from './TouchPads';
import { useGuitar } from './use-pads';
import { useLaneLayouts, usePlayers } from './use-players';
import { useReadyKeys } from './use-ready-keys';
import { useRunResult } from './use-run-result';
import { useStageKeys } from './use-stage-keys';
import { TUTORIAL_TIPS, useStageLoop, type FrameMemory } from './use-stage-loop';

type Props = {
  recording: Recording;
  setup: RunSetup;
  match?: Match;
  opponentBoostUntil?: number | null;
  onExit: () => void;
  /** Offered on the results screen, for example the next tour song or lesson. */
  next?: (result: RunResult) => { label: string; run: () => void } | undefined;
  exitLabel?: string;
  /** Lets the ready card change the run, for the practice section and speed pickers. */
  retune?: (setup: RunSetup) => void;
  /** Extra content on the ready card, such as an invite link. */
  readyExtra?: ReactNode;
};

const botSkill = () => {
  const value = Number(launchParams.bot);
  return Number.isFinite(value) && value > 0 ? Math.min(1, value) : undefined;
};

export default function GameScreen({
  recording,
  setup: latestSetup,
  match,
  opponentBoostUntil,
  onExit,
  next,
  exitLabel = 'Back to songs',
  readyExtra,
  retune,
}: Props) {
  const { song, chart } = recording;
  // A parent may pass an equal setup in a new object on every render. The session must not restart for that.
  const setupKey = JSON.stringify(latestSetup);
  // oxlint-disable-next-line react/exhaustive-deps -- The key is the setup by value.
  const setup = useMemo(() => latestSetup, [setupKey]);
  const settings = useCell(settingsStore);
  const calm = useCalm();
  const save = useCell(saveStore);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<SessionState>('ready');
  const [error, setError] = useState('');
  const [count, setCount] = useState<number | null>(null);
  const [tip, setTip] = useState(-1);
  const [pauseIndex, setPauseIndex] = useState(0);
  /** Each seat's best streak from the round before a party rematch. The result says whether the player beat it. */
  const partyGoals = useRef<number[] | null>(null);
  const countTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [passes, setPasses] = useState<PracticePasses>();
  const names = useMemo(() => sectionNames(chart.events.normal, chart.durationMs), [chart]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLElement>(null);
  const huds = useRef<(HudHandle | null)[]>([]);
  const starFills = useRef<(HTMLElement | null)[]>([]);
  const progress = useRef<HTMLDivElement>(null);
  const ribbon = useRef<HTMLDivElement>(null);
  const liveWpm = useRef<HTMLElement>(null);
  const versus = useRef<HTMLDivElement>(null);
  const keyboard = useRef<KeyboardHandle>(null);
  const matchRef = useRef(match);
  matchRef.current = match;
  const opponentBoost = useRef(opponentBoostUntil);
  opponentBoost.current = opponentBoostUntil;
  const touch = useRef(new Map<number, number>());
  const bot = useMemo(() => botSkill(), []);
  const artwork = stageArt(song.id);

  const typing = useMemo(
    () =>
      setup.typing
        ? buildTypingChart(chart, { ...setup.typing.options, seed: setup.typing.options.seed + attempt * 7919 })
        : undefined,
    [chart, setup.typing, attempt],
  );

  const players = usePlayers({ chart, setup, typing, settings, bot });

  const { guitarName, guitarSeats } = useGuitar(setup.party);
  const layouts = useLaneLayouts({ players, typing, settings, setup, guitarSeats });

  const session = useRef<GameSession>(null);
  const renderer = useRef<StageRenderer>(null);
  const handler = useRef<(event: SessionEvent) => void>(() => {});
  const memory = useRef<FrameMemory>({ shown: [], typing: { index: 0, word: -1 }, boostWasOn: [] });
  const troubles = useRef<RunResult['troubles']>([]);

  const callout = useCallback((text: string, kind = '', player = -1) => {
    huds.current.forEach((hud, index) => {
      if (player < 0 || player === index) hud?.callout(text, kind);
    });
  }, []);
  const { result, setResult, finish } = useRunResult({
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
  });

  // Session lifecycle.
  useEffect(() => {
    const current = new GameSession({
      chart,
      audio: recording.audio,
      leadAudio: recording.leadAudio,
      players,
      calibration: settings.calibration,
      canFail: canFail[setup.difficulty] && !setup.typing && !setup.tutorial,
      sudden: setup.mods.includes('sudden'),
      musicVolume: settings.musicVolume,
      openLead: !!typing || !!setup.party,
      rate: setup.practice?.rate ?? playbackRate(setup.mods),
      range: setup.practice,
      match: () => matchRef.current,
      strayCodes: typing
        ? new Set(ALL_TYPING_KEYS.filter(code => !typing.keys.some(key => baseKey(key) === code)))
        : undefined,
      onEvent: event => handler.current(event),
    });
    session.current = current;
    memory.current = {
      shown: players.map(() => 0),
      typing: { index: 0, word: -1 },
      boostWasOn: players.map(() => false),
    };
    // oxlint-disable-next-line react/set-state-in-effect -- A new session starts the screen over.
    setState('ready');
    setResult(undefined);
    setCount(null);
    setTip(-1);
    return () => {
      current.dispose();
      sfx.stopCrowd();
    };
    // Settings that change mid-run are applied without rebuilding the session.
    // oxlint-disable-next-line react/exhaustive-deps -- Settings changed mid-run apply without a rebuild.
  }, [chart, recording, players, setup]);

  useEffect(() => {
    session.current?.setMusicVolume(settings.musicVolume);
  }, [settings.musicVolume]);
  const waiting = !!typing && settings.typingWait && bot === undefined;
  useEffect(() => {
    if (session.current && session.current.state !== 'playing') session.current.wait = waiting;
  }, [waiting, state]);
  // A new timing offset applies from the next resume or replay, never in the middle of playing.
  useEffect(() => {
    if (session.current && session.current.state !== 'playing') session.current.calibration = settings.calibration;
  }, [settings.calibration, state]);
  useEffect(() => {
    sfx.volume = settings.sfxVolume;
    sfx.hitSounds =
      settings.hitSounds === 'on' || (settings.hitSounds === 'auto' && (!recording.leadAudio || !!typing));
  }, [settings.sfxVolume, settings.hitSounds, recording.leadAudio, typing]);

  useStageLoop({
    canvas,
    stage,
    session,
    rendererRef: renderer,
    huds,
    starFills,
    progress,
    ribbon,
    liveWpm,
    versus,
    keyboard,
    matchRef,
    opponentBoost,
    memory,
    players,
    layouts,
    chart,
    setup,
    typing,
    settings,
    calm,
    equipped: save.equipped,
    callout,
    setTip,
  });

  // Session events: sound, callouts and state.
  handler.current = event =>
    handleSessionEvent(event, {
      session,
      renderer,
      keyboard,
      troubles,
      countTimer,
      matchRef,
      setup,
      players,
      layouts,
      typing,
      callout,
      finish,
      setState,
      setError,
      setCount,
      setPasses,
      setPauseIndex,
    });

  const start = useCallback(
    (replay = false) => {
      sfx.play('ui-select');
      if (replay) {
        if (typing) {
          setAttempt(value => value + 1);
          return;
        }
        // A party rematch gives each player their own last streak to beat.
        const previous =
          setup.party && bot === undefined ? session.current?.scorings.map(scoring => scoring.bestCombo) : undefined;
        partyGoals.current = previous ?? null;
        if (previous)
          setTimeout(
            () =>
              previous.forEach((streak, index) => {
                if (index === 1 && setup.party!.cpu !== undefined) return;
                callout(
                  streak >= players[index].events.length && streak > 0
                    ? 'Match your full combo'
                    : streak > 0
                      ? `Beat your streak of ${streak}`
                      : 'Land your first streak',
                  'note',
                  index,
                );
              }),
            400,
          );
        setResult(undefined);
      }
      // A song counts as recently played once it starts, not when its ready card opens.
      if (!replay && setup.mode === 'quickplay' && !setup.practice && bot === undefined) {
        try {
          const key = `ks:recent:${currentPlayer}`;
          const recent: string[] = JSON.parse(localStorage.getItem(key) || '[]');
          localStorage.setItem(key, JSON.stringify([song.id, ...recent.filter(id => id !== song.id)].slice(0, 6)));
        } catch {
          /* optional */
        }
      }
      void session.current?.start(replay);
    },
    [typing, setup.party, setup.mode, setup.practice, bot, callout, players, song.id, setResult],
  );

  // A fresh typing chart after "Play again" starts on its own.
  const autostart = useRef(false);
  useEffect(() => {
    if (attempt > 0) autostart.current = true;
  }, [attempt]);
  useEffect(() => {
    if (autostart.current && state === 'ready' && session.current) {
      autostart.current = false;
      void session.current.start();
    }
  }, [state, players]);

  // An online match starts when the server schedules it.
  const joined = useRef<number | null>(null);
  useEffect(() => {
    // One automatic try per scheduled start. If the browser blocks audio, the Join button takes over.
    if (!match?.startAt || state !== 'ready' || joined.current === match.startAt) return;
    joined.current = match.startAt;
    // After a reload there has been no gesture yet, so the try would hang with the Join button disabled.
    if (navigator.userActivation?.hasBeenActive === false) return;
    void session.current?.start();
  }, [match?.startAt, state]);

  const pauseItems = useMemo(
    () => [
      { label: 'Resume', icon: Play, run: () => void session.current?.start() },
      { label: 'Restart', icon: RotateCcw, run: () => start(true) },
      // A learner who finds the beat too fast can switch pace without leaving the lesson.
      ...(typing && bot === undefined
        ? [
            {
              label: settings.typingWait ? 'Switch to keep the beat' : 'Make the song wait for me',
              icon: RotateCcw,
              run: () => {
                settingsStore.set(previous => ({ ...previous, typingWait: !previous.typingWait }));
                start(true);
              },
            },
          ]
        : []),
      { label: 'Quit', icon: LogOut, run: onExit },
    ],
    [start, onExit, typing, bot, settings.typingWait],
  );

  useStageKeys({
    session,
    matchRef,
    result,
    start,
    onExit,
    pauseItems,
    pauseIndex,
    setPauseIndex,
    party: setup.party,
  });

  const { lit, tried } = useReadyKeys(state, setup.party, players);
  const modeLine = describeRun(setup, chart, names, !!typing);
  const single = players.length === 1;
  const practicePicker =
    setup.practice && retune ? (
      <PracticePicker
        chart={chart}
        names={names}
        setup={{ ...setup, practice: setup.practice }}
        retune={retune}
        players={players}
        layouts={layouts}
      />
    ) : null;

  // The stage never scrolls. Focus moving to an off-screen control can still scroll a hidden-overflow box, which would push the results heading out of view.
  return (
    <main
      className="stage"
      ref={stage}
      onScroll={event => {
        if (event.target === event.currentTarget) event.currentTarget.scrollTo(0, 0);
      }}
      data-state={state}
      data-boost="off"
      data-heat="cool"
      data-players={players.length}
      data-typing={typing ? 'true' : undefined}
      data-practice={setup.practice ? 'true' : undefined}
      data-calm={calm ? 'true' : undefined}
      data-duel={match ? 'true' : undefined}
      style={artwork ? ({ '--art': `url("${artwork}")` } as CSSProperties) : undefined}
    >
      <div className="stage-art" aria-hidden="true" />
      <div className="stage-lights" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <canvas ref={canvas} className="stage-canvas" aria-hidden="true" />
      <StageHeader
        song={song}
        modeLine={modeLine}
        typing={!!typing}
        progress={progress}
        starFills={starFills}
        liveWpm={liveWpm}
        canPause={state === 'playing' && !match}
        onPause={() => session.current?.pause()}
        onLeave={match ? onExit : undefined}
      />
      {setup.challenge && (
        <div className="challenge-banner">
          Beat {setup.challenge.name}: <strong>{setup.challenge.score.toLocaleString()}</strong>
        </div>
      )}
      {players.map((player, index) => (
        <PlayerHud
          key={index}
          ref={node => {
            huds.current[index] = node;
          }}
          label={setup.party ? setup.party.names[index] : undefined}
          showScore={!match}
          byRating={
            !!setup.party &&
            !setup.party.coop &&
            !!setup.party.difficulties &&
            setup.party.difficulties[0] !== setup.party.difficulties[1]
          }
          boostKey={
            guitarName && !typing && (players.length === 1 || index === 1)
              ? 'Select'
              : player.boostKey === 'Enter'
                ? 'Enter'
                : 'Space'
          }
        />
      ))}
      {setup.party && !setup.party.coop && (
        <div className="versus-bar" ref={versus} aria-hidden="true">
          <i />
        </div>
      )}
      {typing && <div className="word-ribbon" ref={ribbon} aria-hidden="true" />}
      {typing && settings.showKeyboard && (
        <KeyboardGuide
          ref={keyboard}
          active={typing.keys}
          compact
          shift={typing.keys.some(code => code.startsWith('Shift+'))}
        />
      )}
      {setup.tutorial && tip >= 0 && state === 'playing' && (
        <div className="coach" key={`tip-${tip}`} role="status">
          {TUTORIAL_TIPS[tip][1]}
        </div>
      )}
      {count !== null && state === 'playing' && (
        <div className="count-in" key={`count-${count}`} data-go={count === 0 ? 'true' : undefined}>
          <strong>{count === 0 ? 'Go' : count}</strong>
        </div>
      )}

      {(state === 'ready' || state === 'starting') && !result && (
        <ReadyCard
          song={song}
          chart={chart}
          setup={setup}
          state={state}
          players={players}
          layouts={layouts}
          modeLine={modeLine}
          typing={!!typing}
          settings={settings}
          bot={bot}
          match={match}
          guitar={guitarName}
          guitarSeats={guitarSeats}
          lit={lit}
          tried={tried}
          practicePicker={practicePicker}
          readyExtra={readyExtra}
          error={error}
          exitLabel={exitLabel}
          onStart={() => start()}
          onExit={onExit}
        />
      )}

      {state === 'paused' && (
        <PauseCard
          items={pauseItems}
          index={pauseIndex}
          onHover={setPauseIndex}
          holding={(session.current?.scorings[0].sustaining.size ?? 0) > 0}
          settings={settings}
          practicePicker={practicePicker}
          error={error}
        />
      )}

      {setup.practice && passes && state !== 'ready' && (
        <div className="pass-panel" role="status">
          <span>
            Pass {passes.count}:{' '}
            <b>
              {passes.last.hits} of {passes.last.total}
            </b>{' '}
            hit · timing {passes.last.rating.toFixed(1)}% · holds dropped {passes.last.drops}
          </span>
          {passes.count > 1 && (
            <span>
              Best:{' '}
              <b>
                {passes.best.hits} of {passes.best.total}
              </b>{' '}
              · timing {passes.best.rating.toFixed(1)}% · holds dropped {passes.best.drops}
            </span>
          )}
        </div>
      )}
      {state === 'failed' && <div className="fail-flash" aria-hidden="true" />}
      {state === 'finished' && match && (
        <div className="stage-cover">
          <p role="status">Waiting for final scores…</p>
        </div>
      )}

      {state === 'playing' && single && !typing && (
        <TouchPads
          keys={players[0].keys}
          layout={layouts[0]}
          touch={touch}
          onLane={(lane, down, timestamp) => session.current?.laneInput(0, lane, down, timestamp)}
          onBoost={timestamp => session.current?.boost(0, timestamp)}
        />
      )}
      {result && !match && (
        <Results
          recording={recording}
          setup={setup}
          result={result}
          bot={bot !== undefined}
          onReplay={() => start(true)}
          onExit={onExit}
          exitLabel={exitLabel}
          next={next?.(result)}
          onPractice={
            retune
              ? practice =>
                  retune({
                    mode: 'quickplay',
                    difficulty: setup.difficulty,
                    mods: setup.mods.filter(id => id !== 'sudden' && id !== 'slow'),
                    practice,
                  })
              : undefined
          }
        />
      )}
    </main>
  );
}
