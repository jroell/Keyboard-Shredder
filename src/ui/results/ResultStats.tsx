import type { RunResult } from '../../game/run';

/** The numbers for a run where the song waited for each key. Timing does not count there. */
export function WaitedStats({ result }: { result: RunResult }) {
  const { summary } = result;
  return (
    <dl className="results-stats">
      <div data-tone="great">
        <dt>Correct letters</dt>
        <dd>{summary.perfects + summary.greats + summary.goods}</dd>
      </div>
      <div data-tone="miss">
        <dt>Wrong keys</dt>
        <dd>{summary.wrongKeys}</dd>
      </div>
      <div>
        <dt>Accuracy</dt>
        <dd>{result.typingAccuracy}%</dd>
      </div>
      <div>
        <dt>Best streak</dt>
        <dd>{summary.bestCombo}</dd>
      </div>
    </dl>
  );
}

/** Judgements, streak, share of notes hit and timing rating. */
export function TimedStats({ result }: { result: RunResult }) {
  const { summary } = result;
  const typing = !!result.typing;
  return (
    <dl className="results-stats">
      <div data-tone="perfect">
        <dt>Perfect</dt>
        <dd>{summary.perfects}</dd>
      </div>
      <div data-tone="great">
        <dt>Great</dt>
        <dd>{summary.greats}</dd>
      </div>
      <div data-tone="good">
        <dt>Good</dt>
        <dd>{summary.goods}</dd>
      </div>
      <div data-tone="miss">
        <dt>Missed</dt>
        <dd>{summary.misses}</dd>
      </div>
      <div>
        <dt>Best streak</dt>
        <dd>{summary.bestCombo}</dd>
      </div>
      <div>
        <dt>Notes hit</dt>
        <dd>
          {summary.totalNotes
            ? Math.floor((100 * (summary.perfects + summary.greats + summary.goods)) / summary.totalNotes)
            : 0}
          %
        </dd>
      </div>
      <div title="Notes hit, weighted by timing: a Perfect counts in full, a Great 80%, a Good 55%.">
        <dt>{typing ? 'Accuracy' : 'Timing rating'}</dt>
        <dd>{typing ? result.typingAccuracy : summary.rating >= 100 ? '100' : summary.rating.toFixed(1)}%</dd>
      </div>
      <div>
        <dt>Stray presses</dt>
        <dd>{summary.wrongKeys}</dd>
      </div>
    </dl>
  );
}
