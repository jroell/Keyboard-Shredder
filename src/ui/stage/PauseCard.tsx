import { useEffect, useRef, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { settingsStore, type Settings } from '../../state/store';

type Props = {
  items: { label: string; icon: LucideIcon; run: () => void }[];
  /** The highlighted item, moved by the arrow keys. */
  index: number;
  onHover: (index: number) => void;
  /** A long note was being held when the game paused. */
  holding: boolean;
  settings: Settings;
  practicePicker: ReactNode;
  error: string;
};

export default function PauseCard({ items, index, onHover, holding, settings, practicePicker, error }: Props) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelectorAll('button')[index]?.focus({ preventScroll: true });
  }, [index]);
  return (
    <div className="stage-cover">
      <div className="ready-card pause-card" role="dialog" aria-modal="true" aria-label="Paused">
        <h2>Paused</h2>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {holding && <p>Hold the sustain keys again as playback resumes.</p>}
        <div className="menu-list" ref={list}>
          {items.map((item, at) => (
            <button
              key={item.label}
              className={at === index ? 'primary' : ''}
              // Only a mouse that moves picks an item. The card can open under a resting one.
              onMouseMove={() => {
                if (at !== index) onHover(at);
              }}
              onClick={item.run}
            >
              <item.icon aria-hidden="true" size={18} />
              {item.label}
            </button>
          ))}
        </div>
        <label className="pause-setting">
          Note speed
          <input
            type="range"
            min={800}
            max={2800}
            step={50}
            value={3600 - settings.speed}
            onChange={event =>
              settingsStore.set(previous => ({ ...previous, speed: 3600 - Number(event.target.value) }))
            }
          />
        </label>
        <label className="pause-setting">
          Timing offset {settings.calibration} ms
          <input
            type="range"
            min={-250}
            max={250}
            step={5}
            value={settings.calibration}
            onChange={event =>
              settingsStore.set(previous => ({ ...previous, calibration: Number(event.target.value) }))
            }
          />
        </label>
        {practicePicker && (
          <details className="pause-practice">
            <summary>Change the loop or speed</summary>
            {practicePicker}
          </details>
        )}
        <p className="hint keyboard-only">
          <kbd>Esc</kbd> resume · <kbd>R</kbd> restart
        </p>
      </div>
    </div>
  );
}
