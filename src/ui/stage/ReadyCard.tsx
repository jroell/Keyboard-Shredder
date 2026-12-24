import type { CSSProperties, ReactNode } from 'react';
import { canFail, difficultyNames } from '../../../shared/difficulty';
import { keyLabel } from '../../../shared/practice';
import type { Chart, Song } from '../../../shared/song';
import { pads } from '../../game/gamepad';
import type { LaneLayout } from '../../game/render/types';
import type { RunSetup } from '../../game/run';
import type { Match, PlayerSetup, SessionState } from '../../game/session';
import { settingsStore, type Settings } from '../../state/store';
import HomePosition from './HomePosition';

type Props = {
  song: Song;
  chart: Chart;
  setup: RunSetup;
  state: SessionState;
  players: PlayerSetup[];
  layouts: LaneLayout[];
  modeLine: string;
  typing: boolean;
  settings: Settings;
  bot: number | undefined;
  match?: Match;
  /** The name of the connected guitar, or empty. */
  guitar: string;
  guitarSeats: number[];
  lit: ReadonlySet<string>;
  tried: { tap: boolean; hold: boolean }[];
  practicePicker: ReactNode;
  readyExtra?: ReactNode;
  error: string;
  exitLabel: string;
  onStart: () => void;
  onExit: () => void;
};

/** Before the song: what it asks of you, which keys to use, and the start button. */
export default function ReadyCard({
  song,
  chart,
  setup,
  state,
  players,
  layouts,
  modeLine,
  typing,
  settings,
  bot,
  match,
  guitar,
  guitarSeats,
  lit,
  tried,
  practicePicker,
  readyExtra,
  error,
  exitLabel,
  onStart,
  onExit,
}: Props) {
  const usedLanes = new Set(players[0].events.flatMap(event => event.lanes));
  const waitingForMatch = !!match && match.ready && match.startAt === null;
  const startLabel =
    state === 'starting'
      ? 'Loading audio…'
      : match
        ? match.startAt
          ? 'Join playback'
          : match.ready
            ? 'Ready'
            : 'Ready up'
        : 'Start';
  return (
    <div className="stage-cover">
      <div className="ready-card">
        <p className="eyebrow">
          {setup.set
            ? `${setup.set.name} · song ${setup.set.index + 1} of ${setup.set.ids.length}`
            : setup.practice
              ? 'Section practice'
              : setup.challenge
                ? 'Challenge'
                : setup.tutorial
                  ? 'Warm-up'
                  : setup.daily
                    ? 'Daily challenge'
                    : setup.party
                      ? setup.party.coop
                        ? 'Party co-op'
                        : 'Party battle'
                      : typing
                        ? 'Typing academy'
                        : setup.tour
                          ? 'Tour'
                          : match
                            ? 'Online'
                            : 'Quick play'}
        </p>
        <h2>{song.title}</h2>
        {setup.set && setup.set.index > 0 && (
          <p className="ready-challenge">
            Set total so far: <strong>{setup.set.score.toLocaleString()}</strong>
          </p>
        )}
        {setup.set && setup.set.index === 0 && (
          <p className="ready-goal">
            A headline set: {setup.set.ids.length} songs back to back, one running score. Average an 80% timing rating
            for a gold record. Extra goal: 85% or better on every song for a platinum record. Hit at least 60% of the
            notes in each song, or the set ends there.
          </p>
        )}
        {setup.challenge && (
          <p className="ready-challenge">
            Beat {setup.challenge.name}: <strong>{setup.challenge.score.toLocaleString()}</strong>
          </p>
        )}
        <p className="ready-mode">
          {modeLine} · {chart.bpm} BPM
        </p>
        <p className="ready-counts">
          {players.map((player, index) => {
            const chords = player.events.filter(event => event.lanes.length > 1).length;
            const holds = player.events.filter(event => event.durationMs > 0).length;
            return (
              <span key={index}>
                {players.length > 1 ? `${setup.party!.names[index]}: ` : ''}
                {player.events.length} {player.events.length === 1 ? 'note' : 'notes'}
                {chords ? ` · ${chords} ${chords === 1 ? 'chord' : 'chords'}` : ''}
                {holds ? ` · ${holds} ${holds === 1 ? 'hold' : 'holds'}` : ''}
              </span>
            );
          })}
        </p>
        {practicePicker}
        {typing ? (
          <>
            <p className="touch-only error">Typing lessons need a physical keyboard. Connect one to type along.</p>
            <p>
              Type each letter as its gem reaches the ring. Keep your fingers on the home row and use the finger with
              the matching color.
            </p>
            {setup.typing?.lesson && setup.typing.lesson.unit === 1 && <HomePosition />}
            {setup.typing?.lesson?.id === 'vim-moves' && (
              <p className="ready-goal">
                In Vim: H left, J down, K up, L right. W next word, B back a word, E end of word, G G top of file.
              </p>
            )}
            {bot === undefined && (
              <div className="segments" role="group" aria-label="Pace">
                <button
                  type="button"
                  className={settings.typingWait ? 'on' : ''}
                  aria-pressed={settings.typingWait}
                  onClick={event => {
                    event.currentTarget.blur();
                    settingsStore.set(previous => ({ ...previous, typingWait: true }));
                  }}
                >
                  The song waits for me
                </button>
                <button
                  type="button"
                  className={settings.typingWait ? '' : 'on'}
                  aria-pressed={!settings.typingWait}
                  onClick={event => {
                    event.currentTarget.blur();
                    settingsStore.set(previous => ({ ...previous, typingWait: false }));
                  }}
                >
                  Keep the beat
                </button>
              </div>
            )}
            <p className="muted">
              {settings.typingWait
                ? 'Each letter waits at the ring until you type it. Take your time: only wrong keys count against you.'
                : 'Letters do not wait. Type each one as it reaches the ring.'}
            </p>
            {setup.typing?.lesson && (
              <p className="ready-goal">
                {setup.typing.lesson.blurb} Pass with {setup.typing.lesson.goal.accuracy}% accuracy.
              </p>
            )}
          </>
        ) : setup.party ? (
          <>
            <div className="ready-party">
              {players.map((player, index) => (
                <div key={index}>
                  <strong>{setup.party!.names[index]}</strong>
                  <div className="ready-keys">
                    {player.keys.map((key, lane) => (
                      <kbd
                        key={key}
                        className={`${lit.has(key) ? 'lit' : ''}${player.events.some(event => event.lanes.includes(lane)) ? '' : ' unused'}`}
                        style={{ '--lane': layouts[index].color(lane) } as CSSProperties}
                      >
                        {guitarSeats.includes(index) ? layouts[index].targets[lane].label : keyLabel(key)}
                      </kbd>
                    ))}
                  </div>
                  {index === 1 && setup.party!.cpu !== undefined && (
                    <div className="try-row">
                      <span>The computer plays this side</span>
                    </div>
                  )}
                  {!(index === 1 && setup.party!.cpu !== undefined) && !guitarSeats.includes(index) && (
                    <div className="try-row" aria-live="polite">
                      <span data-done={tried[index].tap ? 'true' : undefined}>
                        {tried[index].tap ? 'Tap ✓' : 'Try a tap'}
                      </span>
                      <span data-done={tried[index].hold ? 'true' : undefined}>
                        {tried[index].hold ? 'Hold ✓' : 'Try holding a key'}
                      </span>
                    </div>
                  )}
                  <small>
                    {setup.party!.difficulties ? `${difficultyNames[setup.party!.difficulties[index]]} · ` : ''}
                    {guitarSeats.includes(index)
                      ? 'Guitar: hold a fret and strum · Overdrive: Select or tilt'
                      : `Overdrive: ${player.boostKey === 'Enter' ? 'Enter' : 'Space'}`}
                  </small>
                </div>
              ))}
            </div>
            <p>
              Press your key when a gem reaches its ring, and hold long notes to the end of the tail. Try your keys now:
              tap one, then hold one down for a moment. They light up above.
            </p>
            {setup.party.difficulties &&
              setup.party.difficulties[0] !== setup.party.difficulties[1] &&
              !setup.party.coop && (
                <p className="ready-goal">
                  Different difficulties: the winner is whoever plays their own chart more accurately.
                </p>
              )}
          </>
        ) : (
          <>
            <div className="ready-keys" aria-label="Lane keys">
              {players[0].keys.map((key, lane) => (
                <kbd
                  key={key}
                  className={`${lit.has(key) ? 'lit' : ''}${usedLanes.has(lane) ? '' : ' unused'}`}
                  style={{ '--lane': layouts[0].color(lane) } as CSSProperties}
                >
                  {guitarSeats.includes(0) ? layouts[0].targets[lane].label : keyLabel(key)}
                </kbd>
              ))}
            </div>
            {guitarSeats.includes(0) ? (
              <p>
                {settings.pad.mode === 'strum'
                  ? 'Hold the fret and strum when a gem hits its ring.'
                  : 'Press the fret when a gem hits its ring.'}
                {usedLanes.size < players[0].keys.length
                  ? ` This chart only uses ${[...usedLanes]
                      .sort()
                      .map(lane => layouts[0].targets[lane].label)
                      .join(', ')}.`
                  : ''}{' '}
                Keep the fret down for long notes. Fill the amp, then tilt the guitar or press <kbd>Select</kbd> for
                double points.
              </p>
            ) : (
              <p>
                <span className="keyboard-only">Press the key when a gem hits its ring. </span>
                <span className="touch-only">Tap the pads as gems reach the rings. </span>
                {usedLanes.size < players[0].keys.length
                  ? `This chart only uses ${[...usedLanes]
                      .sort()
                      .map(lane => keyLabel(players[0].keys[lane]))
                      .join(', ')}. `
                  : ''}
                Hold long notes. Fill the amp, then{' '}
                <span className="keyboard-only">
                  press <kbd>Space</kbd>
                </span>
                <span className="touch-only">tap the lightning button</span> for double points.
              </p>
            )}
            {canFail[setup.difficulty] && !setup.tutorial && !setup.practice && (
              <p className="ready-goal">Keep the crowd happy. An empty crowd meter ends the set.</p>
            )}
            {setup.mods.includes('sudden') && <p className="ready-goal">Sudden death: one missed note ends the set.</p>}
          </>
        )}
        {guitar && !typing && (
          <p className="ready-goal">
            {guitar} connected
            {setup.party
              ? ` and plays for ${setup.party.names[pads().length > 1 ? 0 : 1]}${pads().length > 1 ? ' and ' + setup.party.names[1] : ''}, in place of the keys shown`
              : ''}
            . {settings.pad.mode === 'strum' ? 'Hold the frets and strum on each note.' : 'Press a fret on each note.'}{' '}
            Tilt or press Select for overdrive.
          </p>
        )}
        {readyExtra}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button
          className="primary big"
          ref={node => {
            if (
              node &&
              !setup.party &&
              document.activeElement?.tagName !== 'SELECT' &&
              document.activeElement?.tagName !== 'INPUT' &&
              !node.dataset.focused
            ) {
              node.dataset.focused = 'true';
              node.focus({ preventScroll: true });
            }
          }}
          disabled={state === 'starting' || waitingForMatch}
          onClick={onStart}
        >
          {startLabel}
        </button>
        {!match && (
          <p className="hint keyboard-only">
            {setup.party ? (
              setup.party.cpu !== undefined ? (
                'Click Start when you are ready'
              ) : (
                'Click Start when you are both ready'
              )
            ) : (
              <>
                <kbd>Enter</kbd> start
              </>
            )}{' '}
            · <kbd>Esc</kbd> back
          </p>
        )}
        {!match && (
          <button className="ghost" onClick={onExit}>
            {exitLabel}
          </button>
        )}
      </div>
    </div>
  );
}
