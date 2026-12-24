import { Check, Disc3, LockKeyhole, Play } from 'lucide-react';
import { difficultyNames } from '../../shared/difficulty';
import { recordKey } from '../../shared/progression';
import { isTourSongCleared, isTourSongUnlocked, TOUR_VENUES, type TourVenue } from '../../shared/tour';
import { useApp } from '../state/app-context';
import { stageArt } from '../lib/stage-art';
import { sfx } from '../game/sfx';
import { saveStore, setStore, settingsStore, tourStore, useCell } from '../state/store';
import { Stars } from './common';

/** One venue you can play: its songs, and the headline set once every song is cleared. */
export default function VenueCard({ venue, nextId }: { venue: TourVenue; nextId?: string }) {
  const app = useApp();
  const progress = useCell(tourStore);
  const save = useCell(saveStore);
  const { difficulty } = useCell(settingsStore);
  const best = useCell(setStore)[`${venue.name}:${difficulty}`];
  const done = venue.tracks.every(track => isTourSongCleared(track.id, progress));
  const art = stageArt(venue.tracks[0].id);
  const play = (id: string) => {
    sfx.play('ui-select');
    void app.launch(id, { mode: 'tour', difficulty, mods: [], tour: true }, { name: 'tour' });
  };
  const headline = () => {
    sfx.play('ui-select');
    const ids = venue.tracks.map(track => track.id);
    void app.launch(
      ids[0],
      {
        mode: 'tour',
        difficulty,
        mods: [],
        tour: true,
        set: { name: venue.name, ids, index: 0, score: 0, ratings: [] },
      },
      { name: 'tour' },
    );
  };
  return (
    <li className={`venue${done ? ' done' : ''}`}>
      <div className="venue-art" style={art ? { backgroundImage: `url("${art}")` } : undefined}>
        <span className="venue-stop">{TOUR_VENUES.indexOf(venue) + 1}</span>
        <h3>{venue.name}</h3>
        {best && (best.platinum || best.rating >= 80) && (
          <span
            className={`record-badge${best.platinum ? ' platinum' : ''}`}
            title={`${best.platinum ? 'Platinum' : 'Gold'} record on ${difficultyNames[difficulty]}`}
          >
            {best.platinum ? 'Platinum' : 'Gold'}
          </span>
        )}
      </div>
      <p className="venue-scene">{done ? venue.sendoff : venue.scene}</p>
      <ul className="venue-tracks">
        {venue.tracks.map(track => {
          const unlocked = isTourSongUnlocked(track.id, progress);
          const passed = isTourSongCleared(track.id, progress);
          const record = save.records[recordKey(track.id, difficulty)];
          return (
            <li key={track.id}>
              <button
                disabled={!unlocked}
                className={track.id === nextId ? 'current' : ''}
                onClick={() => play(track.id)}
              >
                {!unlocked ? (
                  <LockKeyhole size={14} aria-hidden="true" />
                ) : passed ? (
                  <Check size={14} aria-hidden="true" />
                ) : (
                  <Play size={14} aria-hidden="true" />
                )}
                <span>
                  <span className="visually-hidden">{unlocked ? 'Play ' : 'Locked: '}</span>
                  {track.title}
                </span>
                {record ? (
                  <Stars count={record.stars} size={11} />
                ) : passed ? (
                  <small>{progress[track.id]}%</small>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
      {venue.tracks.length > 1 && (
        <div className="venue-set">
          <button
            disabled={!done}
            onClick={headline}
            title={
              done
                ? 'Play every song here back to back for one score'
                : 'Clear every song here to unlock the headline set'
            }
          >
            <Disc3 size={15} aria-hidden="true" />
            Headline set
          </button>
          {best ? (
            <span className={best.platinum ? 'gold platinum' : best.rating >= 80 ? 'gold' : ''}>
              {best.platinum ? 'Platinum record · ' : best.rating >= 80 ? 'Gold record · ' : ''}
              {best.score.toLocaleString()} on {difficultyNames[difficulty]}
            </span>
          ) : (
            <span>
              {done
                ? `${venue.tracks.length} songs, one score. A record for each difficulty.`
                : 'Clear the venue to unlock'}
            </span>
          )}
          {best && (
            <small className="venue-set-note">
              {best.rating.toFixed(1)}% average timing
              {best.platinum
                ? ''
                : best.rating >= 80
                  ? ' · platinum needs 85% on every song'
                  : ` · ${(80 - best.rating).toFixed(1)} short of gold`}
            </small>
          )}
        </div>
      )}
    </li>
  );
}
