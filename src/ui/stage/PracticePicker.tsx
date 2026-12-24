import { useMemo } from 'react';
import { keyLabel } from '../../../shared/practice';
import type { Chart } from '../../../shared/song';
import type { LaneLayout } from '../../game/render/types';
import { SECTIONS, type RunSetup } from '../../game/run';
import type { PlayerSetup } from '../../game/session';
import { fineClock } from './labels';

type Props = {
  chart: Chart;
  names: string[];
  setup: RunSetup & { practice: NonNullable<RunSetup['practice']> };
  retune: (setup: RunSetup) => void;
  players: PlayerSetup[];
  layouts: LaneLayout[];
};

/** Choose which part of the song to loop, and how fast. */
export default function PracticePicker({ chart, names, setup, retune, players, layouts }: Props) {
  // Practice spells out the first two-key move in the loop, so a player new to chords knows what to try.
  const firstMove = useMemo(() => {
    if (!setup.practice) return '';
    const events = players[0].events;
    const chord = events.find(event => event.lanes.length > 1);
    if (!chord) return '';
    const label = (lane: number) => layouts[0].targets[lane]?.label ?? keyLabel(players[0].keys[lane]);
    const keys = chord.lanes.map(label).join(' and ');
    const over =
      chord.durationMs > 0
        ? events.find(event => event.timeMs > chord.timeMs && event.timeMs < chord.timeMs + chord.durationMs)
        : undefined;
    return `First chord: land ${keys} together${over ? `, then keep them held while you hit ${over.lanes.map(label).join(' and ')}` : ''}.`;
  }, [setup.practice, players, layouts]);
  // A short loop around that first chord, for repeating the one move before the whole section.
  const firstMoveRange = useMemo(() => {
    if (!setup.practice) return null;
    const chord = players[0].events.find(event => event.lanes.length > 1);
    if (!chord) return null;
    const beat = 60000 / chart.bpm;
    const startMs = Math.max(0, Math.round(chord.timeMs - beat));
    const endMs = Math.min(
      chart.durationMs,
      Math.round(Math.max(startMs + 4 * beat, chord.timeMs + chord.durationMs + beat)),
    );
    return endMs - startMs < setup.practice.endMs - setup.practice.startMs - 1 ? { startMs, endMs } : null;
  }, [setup.practice, players, chart]);
  return (
    <div className="practice-pick">
      <div className="segments" role="group" aria-label="Section">
        {Array.from({ length: SECTIONS }, (_, index) => {
          const size = chart.durationMs / SECTIONS;
          const on = setup.practice!.startMs < (index + 1) * size - 1 && setup.practice!.endMs > index * size + 1;
          return (
            <button
              key={index}
              type="button"
              className={on ? 'on' : ''}
              aria-pressed={on}
              onClick={event => {
                event.currentTarget.blur();
                retune({
                  ...setup,
                  practice: {
                    ...setup.practice!,
                    startMs: Math.round(index * size),
                    endMs: Math.round((index + 1) * size),
                  },
                });
              }}
            >
              <span className="visually-hidden">Section </span>
              {index + 1}
              <span className="visually-hidden">, </span>
              <small>{names[index]}</small>
            </button>
          );
        })}
        <button
          type="button"
          className={setup.practice.startMs === 0 && setup.practice.endMs >= chart.durationMs ? 'on' : ''}
          onClick={event => {
            event.currentTarget.blur();
            retune({ ...setup, practice: { ...setup.practice!, startMs: 0, endMs: chart.durationMs } });
          }}
        >
          All
        </button>
      </div>
      {(() => {
        const beat = 60000 / chart.bpm;
        const { startMs, endMs } = setup.practice;
        const move = (from: number, to: number) => {
          const start = Math.max(0, Math.min(Math.round(from), chart.durationMs - 4 * beat));
          const end = Math.max(start + 4 * beat, Math.min(Math.round(to), chart.durationMs));
          retune({ ...setup, practice: { ...setup.practice!, startMs: Math.round(start), endMs: Math.round(end) } });
        };
        const step = (label: string, title: string, run: () => void) => (
          <button
            type="button"
            aria-label={title}
            title={title}
            onClick={event => {
              event.currentTarget.blur();
              run();
            }}
          >
            {label}
          </button>
        );
        return (
          <div className="range-pick" role="group" aria-label="Loop range">
            <div>
              <span>Start</span>
              {step('−', 'Start one beat earlier', () => move(startMs - beat, endMs))}
              <b>{fineClock(startMs)}</b>
              {step('+', 'Start one beat later', () => move(Math.min(startMs + beat, endMs - 4 * beat), endMs))}
            </div>
            <div>
              <span>End</span>
              {step('−', 'End one beat earlier', () => move(startMs, Math.max(endMs - beat, startMs + 4 * beat)))}
              <b>{fineClock(endMs)}</b>
              {step('+', 'End one beat later', () => move(startMs, endMs + beat))}
            </div>
          </div>
        );
      })()}
      <div className="segments" role="group" aria-label="Speed">
        {[0.5, 0.75, 1].map(rate => (
          <button
            key={rate}
            type="button"
            className={setup.practice!.rate === rate ? 'on' : ''}
            aria-pressed={setup.practice!.rate === rate}
            onClick={event => {
              event.currentTarget.blur();
              retune({ ...setup, practice: { ...setup.practice!, rate } });
            }}
          >
            {rate * 100}% speed
          </button>
        ))}
      </div>
      <p className="muted">
        The section loops until you stop. Practice scores are not saved or ranked. A hold let go early keeps the combo
        but loses its bonus.
      </p>
      {firstMove && (
        <p className="ready-goal">
          {firstMove}{' '}
          {firstMoveRange && (
            <button
              type="button"
              className="link"
              onClick={() => retune({ ...setup, practice: { ...setup.practice!, ...firstMoveRange } })}
            >
              Loop just this move
            </button>
          )}
        </p>
      )}
    </div>
  );
}
