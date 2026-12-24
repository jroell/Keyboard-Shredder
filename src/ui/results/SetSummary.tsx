// The end of a headline set: one line after each song, and the record card after the last one.
import { difficultyNames } from '../../../shared/difficulty';
import { recordKey } from '../../../shared/progression';
import type { RunSummary } from '../../../shared/progression';
import type { Difficulty } from '../../../shared/song';
import { TOUR_TRACKS } from '../../../shared/tour';
import { SECTIONS, songCleared, weakestSection, type RunResult, type RunSetup } from '../../game/run';
import { useApp } from '../../state/app-context';
import { saveStore, useCell } from '../../state/store';

type HeadlineSet = NonNullable<RunSetup['set']>;

const songTitles: Record<string, string> = Object.fromEntries(TOUR_TRACKS.map(track => [track.id, track.title]));
const mean = (values: number[]) => values.reduce((total, value) => total + value, 0) / values.length;

/** Where the set stands after a song that did not finish it, or the total once it is done. */
export function SetStatus({ set, summary }: { set: HeadlineSet; summary: RunSummary }) {
  const failed = summary.failed;
  const average = mean([...set.ratings, summary.rating]);
  return (
    <p className={`challenge-result ${failed || !songCleared(summary) ? 'lost' : 'won'}`} role="status">
      {failed || !songCleared(summary)
        ? `The set ends here, ${set.index + 1} of ${set.ids.length} songs in${failed ? '' : `: you hit ${summary.totalNotes ? Math.floor((100 * (summary.perfects + summary.greats + summary.goods)) / summary.totalNotes) : 0}% of the notes and a set song needs 60%`}. Set total ${(set.score + summary.score).toLocaleString()}.`
        : set.index + 1 < set.ids.length
          ? `Set total ${(set.score + summary.score).toLocaleString()} after ${set.index + 1} of ${set.ids.length} songs.`
          : `Set complete: ${(set.score + summary.score).toLocaleString()} points, ${average.toFixed(1)}% average timing rating. ${average >= 80 ? 'Gold record earned.' : 'Average 80% for the gold record.'}`}
    </p>
  );
}

function PersonalBest({ score, best }: { score: number; best: number }) {
  if (best > score) return <small> best {best.toLocaleString()}</small>;
  return score > 0 ? <small className="pb"> your best</small> : null;
}

/** The record for a finished set, with each song's score and a way to practice the weak ones. */
export default function SetSummary({
  set,
  difficulty,
  result,
  durationMs,
}: {
  set: HeadlineSet;
  difficulty: Difficulty;
  result: RunResult;
  durationMs: number;
}) {
  const app = useApp();
  const save = useCell(saveStore);
  const { summary } = result;
  const ratings = [...set.ratings, summary.rating];
  const scores = [...(set.scores ?? []), summary.score];
  const average = ratings.reduce((total, value) => total + value, 0) / ratings.length;
  const platinum = ratings.every(value => value >= 85);
  const weak = [...(set.weak ?? []), weakestSection(result, durationMs)];
  return (
    <div
      className="set-summary"
      data-gold={average >= 80 ? 'true' : undefined}
      data-platinum={platinum ? 'true' : undefined}
    >
      <div className="record" aria-hidden="true">
        <i />
      </div>
      <div>
        <h2>
          {platinum ? 'Platinum record' : average >= 80 ? 'Gold record' : 'Set finished'}: {set.name}
        </h2>
        <ol>
          {set.ids.map((id, index) => (
            <li key={id} data-short={!platinum && (ratings[index] ?? 0) < 85 ? 'true' : undefined}>
              <span>
                {songTitles[id] ?? `Song ${index + 1}`}
                {!platinum && (ratings[index] ?? 0) < 85 && (
                  <>
                    {' '}
                    <button
                      type="button"
                      title="Loop the section of this song that cost you the most, at 75% speed. Choose All on the practice card for the whole song."
                      onClick={() => {
                        const target = app.songs.find(item => item.id === id);
                        if (!target) return;
                        const part = weak[index] ?? 0;
                        const size = target.durationMs / SECTIONS;
                        void app.launch(
                          id,
                          {
                            mode: 'quickplay',
                            difficulty,
                            mods: [],
                            practice: {
                              startMs: Math.round(part * size),
                              endMs: Math.round((part + 1) * size),
                              rate: 0.75,
                            },
                          },
                          { name: 'tour' },
                        );
                      }}
                    >
                      Practice the weak part
                    </button>
                  </>
                )}
              </span>
              <em>
                {(scores[index] ?? 0).toLocaleString()}
                <PersonalBest score={scores[index] ?? 0} best={save.records[recordKey(id, difficulty)]?.score ?? 0} />
              </em>
              <b>{(ratings[index] ?? 0).toFixed(1)}%</b>
            </li>
          ))}
        </ol>
        <p>
          Total {scores.reduce((total, value) => total + value, 0).toLocaleString()} · average timing rating{' '}
          {average.toFixed(1)}% on {difficultyNames[difficulty]}
        </p>
        {average >= 80 && !platinum && (
          <p className="set-goal">
            Extra goal: 85% or better on every song for a platinum record. Lowest song here:{' '}
            {Math.min(...ratings).toFixed(1)}%. Songs under 85% have a button to practice their weak part.
          </p>
        )}
        {average < 80 && (
          <p className="set-goal">
            A gold record needs an 80% average timing rating. You were {(80 - average).toFixed(1)} points short.
          </p>
        )}
      </div>
    </div>
  );
}
