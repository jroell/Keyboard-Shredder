import type { CSSProperties, RefObject } from 'react';
import { Zap } from 'lucide-react';
import { keyLabel } from '../../../shared/practice';
import type { LaneLayout } from '../../game/render/types';

type Props = {
  keys: string[];
  layout: LaneLayout;
  /** Which lane each finger is on. It outlives the pads, so the stage owns it. */
  touch: RefObject<Map<number, number>>;
  onLane: (lane: number, down: boolean, timestamp: number) => void;
  onBoost: (timestamp: number) => void;
};

/** On-screen frets and the overdrive button for one player on a touch screen. */
export default function TouchPads({ keys, layout, touch, onLane, onBoost }: Props) {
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
