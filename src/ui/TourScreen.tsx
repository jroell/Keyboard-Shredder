import { LockKeyhole, Play, Users } from 'lucide-react';
import { DIFFICULTIES, difficultyNames } from '../../shared/difficulty';
import { isTourSongCleared, TOUR_PASS_ACCURACY, TOUR_TRACKS, TOUR_VENUES, tourStart } from '../../shared/tour';
import type { Difficulty } from '../../shared/song';
import { useApp } from '../state/app-context';
import { stageArt } from '../lib/stage-art';
import { sfx } from '../game/sfx';
import { settingsStore, tourStore, useCell } from '../state/store';
import { Screen } from './common';
import VenueCard from './VenueCard';

export default function TourScreen() {
  const app = useApp();
  const progress = useCell(tourStore);
  const settings = useCell(settingsStore);
  const nextId = tourStart(progress);
  const next = TOUR_TRACKS.find(track => track.id === nextId);
  const cleared = TOUR_TRACKS.filter(track => isTourSongCleared(track.id, progress)).length;
  // Venues open in order, so everything before the next song's venue is cleared and everything after it is locked.
  const stop = next ? TOUR_VENUES.findIndex(venue => venue.tracks.includes(next)) : TOUR_VENUES.length;
  const playing = TOUR_VENUES[stop];
  const finished = TOUR_VENUES.slice(0, stop);
  const ahead = TOUR_VENUES.slice(stop + 1);
  const open = (id: string) => {
    sfx.play('ui-select');
    void app.launch(id, { mode: 'tour', difficulty: settings.difficulty, mods: [], tour: true }, { name: 'tour' });
  };
  return (
    <Screen
      title="World tour"
      eyebrow={`${cleared} of ${TOUR_TRACKS.length} songs cleared`}
      onBack={() => app.back({ name: 'menu' })}
      className="tour-screen"
      actions={
        <>
          <label className="inline-field">
            Difficulty
            <select
              value={settings.difficulty}
              onChange={event =>
                settingsStore.set(previous => ({ ...previous, difficulty: event.target.value as Difficulty }))
              }
            >
              {DIFFICULTIES.map(level => (
                <option key={level} value={level}>
                  {difficultyNames[level]}
                </option>
              ))}
            </select>
          </label>
          <button onClick={() => app.go({ name: 'online', invite: '', coop: true })}>
            <Users aria-hidden="true" size={16} />
            Tour with a friend
          </button>
        </>
      }
    >
      <div className="tour-progress">
        <i style={{ width: `${(100 * cleared) / TOUR_TRACKS.length}%` }} />
      </div>
      {next ? (
        <div className="tour-next">
          <div>
            <p className="eyebrow">{cleared ? 'Next show' : 'First show'}</p>
            <h2>{next.title}</h2>
            <p>Hit {TOUR_PASS_ACCURACY}% of the notes to clear a song. Clear every song to move to the next venue.</p>
          </div>
          <button className="primary big" autoFocus onClick={() => open(next.id)}>
            <Play aria-hidden="true" />
            Play {next.title}
          </button>
        </div>
      ) : (
        <div className="tour-next done">
          <div>
            <p className="eyebrow">Tour complete</p>
            <h2>The whole city is listening</h2>
            <p>You made it from the workshop to the sunrise encore. Replay any show to chase more stars.</p>
          </div>
        </div>
      )}
      <div className="tour-groups">
        {playing && (
          <section>
            <h2>Now playing</h2>
            <ol className="venues">
              <VenueCard venue={playing} nextId={next?.id} />
            </ol>
          </section>
        )}
        {ahead.length > 0 && (
          <section>
            <h2>Coming up</h2>
            <ol className="venues-ahead">
              {ahead.map((venue, index) => {
                const art = stageArt(venue.tracks[0].id);
                return (
                  <li key={venue.id}>
                    <span className="thumb" style={art ? { backgroundImage: `url("${art}")` } : undefined} />
                    <strong>
                      {stop + index + 2}. {venue.name}
                    </strong>
                    <small>
                      {venue.tracks.length} {venue.tracks.length === 1 ? 'song' : 'songs'}
                    </small>
                    <LockKeyhole size={18} role="img" aria-label="Locked" />
                  </li>
                );
              })}
            </ol>
          </section>
        )}
        {finished.length > 0 && (
          <section className="tour-cleared">
            <h2>Cleared</h2>
            <ol className="venues">
              {finished.map(venue => (
                <VenueCard key={venue.id} venue={venue} />
              ))}
            </ol>
          </section>
        )}
      </div>
    </Screen>
  );
}
