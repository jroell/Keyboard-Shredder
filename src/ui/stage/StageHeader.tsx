import type { RefObject } from 'react';
import { Pause, Star } from 'lucide-react';
import type { Song } from '../../../shared/song';

type Props = {
  song: Song;
  modeLine: string;
  typing: boolean;
  progress: RefObject<HTMLDivElement | null>;
  starFills: RefObject<(HTMLElement | null)[]>;
  liveWpm: RefObject<HTMLElement | null>;
  canPause: boolean;
  onPause: () => void;
  /** Online games cannot pause, so they offer a way out instead. */
  onLeave?: () => void;
};

/** The song, the star meter and the pause button along the top of the stage. The frame loop fills the meters. */
export default function StageHeader({
  song,
  modeLine,
  typing,
  progress,
  starFills,
  liveWpm,
  canPause,
  onPause,
  onLeave,
}: Props) {
  return (
    <header className="stage-top">
      <div className="now-playing">
        <h1>{song.title}</h1>
        <p>
          {song.credit ? `${song.credit.artist} · ` : ''}
          {modeLine}
        </p>
      </div>
      <div className="star-meter" ref={progress} role="img" aria-label="Star progress">
        <div className="star-row">
          {Array.from({ length: 5 }, (_, index) => (
            <span
              key={index}
              className="star-slot"
              ref={node => {
                starFills.current[index] = node;
              }}
            >
              <Star aria-hidden="true" />
              <Star aria-hidden="true" className="lit" />
            </span>
          ))}
        </div>
        <div className="song-progress">
          <i />
        </div>
      </div>
      <div className="stage-actions">
        {typing && (
          <div className="live-wpm">
            <strong ref={liveWpm}>0</strong>
            <span>WPM</span>
          </div>
        )}
        {canPause && (
          <button className="icon-button" aria-label="Pause" onClick={onPause}>
            <Pause aria-hidden="true" />
          </button>
        )}
        {onLeave && <button onClick={onLeave}>Leave</button>}
      </div>
    </header>
  );
}
