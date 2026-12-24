import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ChevronRight, RotateCcw, Share2, Star, Users } from 'lucide-react';
import { difficultyNames } from '../../../shared/difficulty';
import { MODS, finalScore, isRanked } from '../../../shared/modifiers';
import { levelFor } from '../../../shared/progression';
import { STAR_RATINGS, starsFor } from '../../../shared/rating';
import { sectionNames } from '../../../shared/sections';
import { keyLabel } from '../../../shared/practice';
import { weakestKeys } from '../../../shared/typing';
import type { Recording } from '../../lib/recording';
import { songCleared, type RunResult, type RunSetup } from '../../game/run';
import { recordHeadlineSet } from '../../state/progress';
import { saveStore, settingsStore, useCell } from '../../state/store';
import { useApp } from '../../state/app-context';
import KeyboardGuide, { fingerName } from '../KeyboardGuide';
import PartyResults, { partyStanding } from './PartyResults';
import { TimedStats, WaitedStats } from './ResultStats';
import { SongBoard, VenueLeaderboard } from './ScoreBoards';
import SetSummary, { SetStatus } from './SetSummary';
import Timeline from './Timeline';
import TimingChart from './TimingChart';
import { useCountUp, useResultsSequence } from './use-results-sequence';
import { useScorePosting } from './use-score-posting';
import XpPanel from './XpPanel';

type Props = {
  recording: Recording;
  setup: RunSetup;
  result: RunResult;
  bot: boolean;
  onReplay: () => void;
  onExit: () => void;
  exitLabel: string;
  next?: { label: string; run: () => void };
  /** Opens a section of this song in practice mode. */
  onPractice?: (practice: { startMs: number; endMs: number; rate: number }) => void;
};

function challengeLink(songId: string, difficulty: string, score: number, name: string, mods: string[]) {
  const link = new URL(location.origin + location.pathname);
  link.searchParams.set('c', [songId, difficulty, score, name.slice(0, 24) || 'A friend', mods.join('+')].join('~'));
  return link.href;
}

/** The letter grade, from the average timing rating when a whole set just finished. */
function Grade({ summary, setAverage }: { summary: RunResult['summary']; setAverage?: number }) {
  const grade =
    setAverage === undefined
      ? summary.grade
      : setAverage >= 93
        ? 'S'
        : setAverage >= 85
          ? 'A'
          : setAverage >= 72
            ? 'B'
            : setAverage >= 55
              ? 'C'
              : 'D';
  return (
    <div
      className="grade"
      data-grade={grade[0]}
      aria-label={`${setAverage === undefined ? 'Grade' : 'Set grade'} ${grade}`}
    >
      {grade}
    </div>
  );
}

export default function Results({
  recording,
  setup,
  result,
  bot,
  onReplay,
  onExit,
  exitLabel,
  next,
  onPractice,
}: Props) {
  const { song } = recording;
  const { summary, outcome, scorings } = result;
  const app = useApp();
  const save = useCell(saveStore);
  const settings = useCell(settingsStore);
  const [shareStatus, setShareStatus] = useState('');
  const [offsetApplied, setOffsetApplied] = useState(false);
  const primary = useRef<HTMLButtonElement>(null);
  const party = setup.party;
  const typing = !!result.typing;
  const failed = summary.failed;
  // The last song of a finished headline set shows the whole set: its total, and stars and grade from the average rating.
  const setDone = !!setup.set && !failed && songCleared(summary) && setup.set.index + 1 === setup.set.ids.length;
  // A finished headline set keeps its best total and rating.
  useEffect(() => {
    if (!setup.set || !setDone) return;
    const ratings = [...setup.set.ratings, summary.rating];
    recordHeadlineSet(`${setup.set.name}:${setup.difficulty}`, setup.set.score + summary.score, ratings);
    // oxlint-disable-next-line react/exhaustive-deps -- Recorded once per result.
  }, [result]);
  const setAverage = setup.set
    ? [...setup.set.ratings, summary.rating].reduce((total, value) => total + value, 0) / (setup.set.ratings.length + 1)
    : 0;
  // A lesson is graded on its own three-star scale.
  const drillStars =
    (result.typingAccuracy ?? 0) >= 97
      ? 3
      : (result.typingAccuracy ?? 0) >= 92
        ? 2
        : (result.typingAccuracy ?? 0) >= 80
          ? 1
          : 0;
  const starSlots = typing ? 3 : 5;
  const stars = outcome.lesson
    ? outcome.lesson.stars
    : typing
      ? failed
        ? 0
        : drillStars
      : party?.coop
        ? Math.min(5, Math.round((starsFor(scorings[0].tally) + starsFor(scorings[1].tally)) / 2))
        : setDone
          ? STAR_RATINGS.filter(threshold => setAverage >= threshold).length
          : summary.stars;
  const shownScore = useCountUp(
    party?.coop
      ? finalScore(scorings[0].score + scorings[1].score, setup.mods)
      : setDone
        ? setup.set!.score + summary.score
        : summary.score,
    900,
  );
  const before = useMemo(() => levelFor(outcome.save.xp - outcome.xp.total), [outcome]);
  const after = useMemo(() => levelFor(outcome.save.xp), [outcome]);
  const leveled = after.level > before.level;
  const rankable =
    !bot &&
    !failed &&
    !typing &&
    !party &&
    isRanked(setup.mods) &&
    song.model === 'starter-setlist' &&
    scorings[0].hits > 0 &&
    ['quickplay', 'tour', 'daily', 'challenge'].includes(setup.mode);
  const ranked = rankable && !result.paused;

  const xpShown = useResultsSequence({
    result,
    primary,
    stars,
    starSlots,
    before: before.progress,
    after: after.progress,
    leveled,
    calm: settings.calm,
  });

  const { board, submitted, venueBoard, postError, retryPost } = useScorePosting({
    ranked,
    result,
    songId: song.id,
    setup,
  });

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.repeat || event.target instanceof HTMLInputElement) return;
      if (event.code === 'KeyR') {
        event.preventDefault();
        if (setup.set && (failed || !songCleared(summary) || setDone)) next?.run();
        else onReplay();
      } else if (event.code === 'Escape') {
        event.preventDefault();
        onExit();
      } else if (event.code === 'KeyN' && next) {
        event.preventDefault();
        next.run();
      } else if (event.code === 'Enter' && !(event.target instanceof HTMLElement)) {
        event.preventDefault();
        primary.current?.click();
      }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [onReplay, onExit, next, failed, setDone, setup.set, summary]);

  const share = () => {
    const link = challengeLink(song.id, setup.difficulty, summary.score, save.name, setup.mods);
    const text = `I scored ${summary.score.toLocaleString()} on ${song.title} (${difficultyNames[setup.difficulty]}) in Keyboard Shredder. Beat it:`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      void navigator.share({ title: 'Keyboard Shredder', text, url: link }).catch(() => {});
      return;
    }
    if (!navigator.clipboard) {
      setShareStatus(link);
      return;
    }
    void navigator.clipboard
      .writeText(`${text} ${link}`)
      .then(() => setShareStatus('Challenge link copied. Send it to a friend.'))
      .catch(() => setShareStatus(link));
  };

  const { value: partyValue } = partyStanding(party, scorings);
  const title = failed
    ? setup.mods.includes('sudden')
      ? 'Sudden death'
      : 'Booed off stage'
    : party
      ? party.coop
        ? 'Set complete'
        : partyValue(0) === partyValue(1)
          ? 'Dead heat'
          : `${party.names[partyValue(0) > partyValue(1) ? 0 : 1]} wins!`
      : outcome.lesson
        ? outcome.lesson.passed
          ? 'Lesson passed'
          : 'Keep practicing'
        : typing
          ? drillStars > 0
            ? 'Drill complete'
            : 'Keep practicing'
          : setup.set && !failed && !songCleared(summary)
            ? 'Set over'
            : setup.set && !failed
              ? setup.set.index + 1 < setup.set.ids.length
                ? `Song ${setup.set.index + 1} of ${setup.set.ids.length} cleared`
                : 'Headline set complete'
              : summary.fullCombo
                ? 'Full combo!'
                : summary.stars >= 5
                  ? 'Standing ovation'
                  : summary.stars >= 3
                    ? 'Song cleared'
                    : 'Rough night';
  const challenge = setup.challenge;
  const beat = challenge && !failed && summary.score > challenge.score;
  const weak = result.keyStats
    ? weakestKeys(result.keyStats, 3, 3).filter(code => {
        const stat = result.keyStats![code];
        return stat.hits / stat.attempts < 0.9;
      })
    : [];
  const offset = result.hitOffsetMs;
  const suggestOffset = offset !== null && Math.abs(offset) >= 22 && !typing && !bot && !party;

  return (
    <div className="results-layer" data-failed={failed ? 'true' : undefined}>
      <section className="results" aria-labelledby="results-title">
        <header>
          <p className="eyebrow">
            {song.title} ·{' '}
            {typing
              ? (setup.typing?.lesson?.title ?? 'Free typing')
              : party?.difficulties && party.difficulties[0] !== party.difficulties[1]
                ? `${difficultyNames[party.difficulties[0]]} vs ${difficultyNames[party.difficulties[1]]}`
                : difficultyNames[setup.difficulty]}
            {setup.mods.map(id => ` · ${MODS[id].name}`)}
          </p>
          <h1 id="results-title">{title}</h1>
        </header>

        {party ? (
          <PartyResults
            party={party}
            scorings={scorings}
            mods={setup.mods}
            bot={bot}
            goals={result.goals}
            teamScore={shownScore}
          />
        ) : (
          <div className="results-hero">
            <div
              className="results-stars"
              role="img"
              aria-label={`${Math.min(starSlots, stars)} out of ${starSlots} stars${stars === 6 ? ', gold' : ''}`}
              data-gold={stars === 6 ? 'true' : undefined}
            >
              {Array.from({ length: starSlots }, (_, index) => (
                <Star
                  key={index}
                  aria-hidden="true"
                  className={index < stars ? 'earned' : ''}
                  style={{ '--delay': `${350 + index * 190}ms` } as CSSProperties}
                />
              ))}
            </div>
            <div className="results-score">
              <span>{typing ? 'Words per minute' : setDone ? 'Set total' : 'Score'}</span>
              <strong data-testid="final-score">
                {typing ? (summary.wpm ?? 0).toFixed(1) : shownScore.toLocaleString()}
              </strong>
              {setDone && (
                <p className="best">
                  Last song {summary.score.toLocaleString()} · average timing rating {setAverage.toFixed(1)}%
                </p>
              )}
              {!typing && !setDone && !(setup.set && !songCleared(summary)) && (
                <p className={outcome.newBest && !failed ? 'best new' : 'best'}>
                  {failed
                    ? `Made it ${Math.round((100 * summary.durationMs) / recording.chart.durationMs)}% of the way`
                    : outcome.newBest
                      ? outcome.firstClear
                        ? summary.stars > 0
                          ? 'First clear!'
                          : 'First time through'
                        : `New personal best! +${(summary.score - outcome.previousBest).toLocaleString()}`
                      : outcome.previousBest > 0
                        ? `Personal best ${outcome.previousBest.toLocaleString()}`
                        : ''}
                </p>
              )}
              {typing && (
                <p className="best">
                  {result.typingAccuracy}% accuracy · score {summary.score.toLocaleString()}
                </p>
              )}
            </div>
            {!typing && <Grade summary={summary} setAverage={setDone ? setAverage : undefined} />}
          </div>
        )}

        {setup.set && !(!failed && songCleared(summary) && setup.set.index + 1 === setup.set.ids.length) && (
          <SetStatus set={setup.set} summary={summary} />
        )}
        {setup.tutorial && (
          <p className="offset-hint">
            Here to learn typing? The Typing academy on the main menu starts with two keys and waits for you.
          </p>
        )}
        <div className="results-actions">
          {next && (
            <button ref={primary} className="primary big" onClick={next.run}>
              {next.label}
              <ChevronRight aria-hidden="true" />
            </button>
          )}
          {!(setup.set && (failed || !songCleared(summary) || setDone)) && (
            <button ref={next ? undefined : primary} className={next ? '' : 'primary big'} onClick={onReplay}>
              <RotateCcw aria-hidden="true" size={18} />
              Play again
            </button>
          )}
          {setup.tutorial && (
            <button
              onClick={() => {
                try {
                  sessionStorage.setItem('ks:partyLevel', 'beginner');
                } catch {
                  /* optional */
                }
                app.go({ name: 'party' });
              }}
            >
              <Users aria-hidden="true" size={18} />
              Play with a friend
            </button>
          )}
          {ranked && (
            <button onClick={share}>
              <Share2 aria-hidden="true" size={18} />
              Challenge a friend
            </button>
          )}
          <button className="ghost" onClick={onExit}>
            {exitLabel}
          </button>
          <p className="hint keyboard-only">
            {setup.set && (failed || !songCleared(summary)) ? (
              <>
                <kbd>R</kbd> restart the set
              </>
            ) : setDone ? (
              <>
                <kbd>R</kbd> play the set again
              </>
            ) : (
              <>
                <kbd>R</kbd> play again
                {next ? (
                  <>
                    {' '}
                    · <kbd>N</kbd> next
                  </>
                ) : null}
              </>
            )}{' '}
            · <kbd>Esc</kbd> back
          </p>
        </div>

        {setup.set && !failed && songCleared(summary) && setup.set.index + 1 === setup.set.ids.length && (
          <SetSummary
            set={setup.set}
            difficulty={setup.difficulty}
            result={result}
            durationMs={recording.chart.durationMs}
          />
        )}
        {challenge && (
          <p className={`challenge-result ${beat ? 'won' : 'lost'}`} role="status">
            {beat
              ? `You beat ${challenge.name} by ${(summary.score - challenge.score).toLocaleString()}. Send the challenge back!`
              : `${challenge.name} still leads by ${(challenge.score - summary.score).toLocaleString()}. One more try?`}
          </p>
        )}
        {outcome.tour && !setup.set && (
          <p className="challenge-result won" role="status">
            {outcome.tour.firstClear
              ? 'Song cleared. The next show is unlocked.'
              : outcome.tour.cleared
                ? 'Song cleared.'
                : 'Hit 60% of the notes to clear this song.'}
          </p>
        )}
        {outcome.lesson && (
          <p className={`challenge-result ${outcome.lesson.passed ? 'won' : 'lost'}`} role="status">
            {outcome.lesson.passed
              ? `${outcome.lesson.stars === 3 ? ((summary.wpm ?? 0) >= setup.typing!.lesson!.goal.wpm ? 'Three stars, and up to speed.' : `Three stars for accuracy. Next goal: ${setup.typing!.lesson!.goal.wpm} words per minute.`) : 'Reach 97% accuracy for three stars.'}${outcome.lesson.firstPass && outcome.lesson.next ? ` Unlocked: ${outcome.lesson.next.title}.` : ''}`
              : `Reach ${setup.typing!.lesson!.goal.accuracy}% accuracy to pass. You hit ${result.typingAccuracy}%.`}
          </p>
        )}

        {setDone && <h2 className="set-last">Last song: {song.title}</h2>}
        {!party && result.waited && <WaitedStats result={result} />}
        {typing && !result.waited && summary.misses >= 6 && (
          <p className="offset-hint">
            Letters arriving too fast?{' '}
            <button
              onClick={() => {
                settingsStore.set(previous => ({ ...previous, typingWait: true }));
                onReplay();
              }}
            >
              Try again with the song waiting for you
            </button>
          </p>
        )}
        {!party && !result.waited && <TimedStats result={result} />}

        {!party && !typing && onPractice && (
          <Timeline
            result={result}
            durationMs={recording.chart.durationMs}
            names={sectionNames(recording.chart.events.normal, recording.chart.durationMs)}
            onPractice={onPractice}
          />
        )}
        {!party && !result.waited && result.offsets.length >= 8 && (
          <TimingChart offsets={result.offsets} windowMs={result.windowMs} />
        )}

        {result.keyStats && (
          <div className="results-typing">
            <KeyboardGuide stats={result.keyStats} compact />
            {weak.length > 0 ? (
              <p>
                Work on{' '}
                {weak.map(code => `${code === 'Space' ? 'Space' : keyLabel(code)} (${fingerName(code)})`).join(', ')}.
              </p>
            ) : (
              <p>
                {summary.misses + summary.wrongKeys === 0
                  ? 'Every key landed. Clean hands.'
                  : 'No single key stands out. Keep your eyes on the next letter.'}
              </p>
            )}
            <p className="heat-legend">
              <i data-tone="rough" /> missed most <i data-tone="ok" /> shaky <i data-tone="clean" /> clean
            </p>
          </div>
        )}

        {suggestOffset && (
          <p className="offset-hint" role="status">
            {offsetApplied ? (
              'Timing offset updated.'
            ) : (
              <>
                Your hits land about {Math.abs(Math.round(offset!))} ms {offset! < 0 ? 'early' : 'late'}.{' '}
                <button
                  className="link"
                  onClick={() => {
                    settingsStore.set(previous => ({
                      ...previous,
                      calibration: Math.max(-250, Math.min(250, Math.round(previous.calibration + offset!))),
                    }));
                    setOffsetApplied(true);
                  }}
                >
                  Adjust timing to match
                </button>
              </>
            )}
          </p>
        )}

        <XpPanel
          result={result}
          party={party}
          bot={bot}
          playerName={save.name}
          level={after}
          leveled={leveled}
          fill={xpShown}
        />

        {ranked && (
          <SongBoard
            board={board}
            submitted={submitted}
            error={postError}
            onRetry={retryPost}
            title={setDone ? song.title : undefined}
          />
        )}
        {setDone && venueBoard && venueBoard.entries.length > 0 && (
          <VenueLeaderboard name={setup.set!.name} difficulty={setup.difficulty} board={venueBoard} />
        )}
        {rankable && result.paused && (
          <p className="offset-hint">
            Paused runs stay off the leaderboard. Play it through without pausing to post a score.
          </p>
        )}

        {shareStatus && (
          <p role="status" className="share-status">
            {shareStatus}
          </p>
        )}
      </section>
    </div>
  );
}
