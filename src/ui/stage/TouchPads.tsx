import { useRef, type CSSProperties } from 'react';
import { Zap } from 'lucide-react';
import { keyLabel } from '../../../shared/practice';
import type { LaneLayout } from '../../game/render/types';

type Props = {
  keys: string[];
  layout: LaneLayout;
  onLane: (lane: number, down: boolean, timestamp: number) => void;
  onBoost: (timestamp: number) => void;
};

/** On-screen frets and the overdrive button for one player on a touch screen. */
export default function TouchPads({ keys, layout, onLane, onBoost }: Props) {
  // Which lane each finger is on. A pad removed under a finger gets no release event, so this must end with the pads.
  const touch = useRef(new Map<number, number>());
  return (
    <>
      <div className="touch-pads" aria-label="Touch fret pads">
        {keys.map((key, lane) => (
          <button
            type="button"
            key={key}
            aria-label={`Play lane ${lane + 1}`}
            style={{ '--lane': layout.color(lane) } as CSSProperties}
            onPointerDown={event => {
              if ([...touch.current.values()].includes(lane)) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              touch.current.set(event.pointerId, lane);
              onLane(lane, true, event.timeStamp);
            }}
            onLostPointerCapture={event => {
              if (!touch.current.delete(event.pointerId)) return;
              onLane(lane, false, event.timeStamp);
            }}
          >
            <span>{keyLabel(key)}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className="touch-boost"
        aria-label="Overdrive"
        onPointerDown={event => onBoost(event.timeStamp)}
      >
        <Zap aria-hidden="true" size={30} fill="currentColor" />
      </button>
    </>
  );
}
