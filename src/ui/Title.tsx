import { useEffect, useMemo, useRef, useState } from 'react';
import { Guitar } from 'lucide-react';
import { sfx } from '../game/sfx';
import { laneColors, saveStore, settingsStore, useCalm, useCell } from '../state/store';
import DemoHighway from './DemoHighway';
import cover from '../assets/arcade-cover.webp';

type Props = {
  /** False while a dialog is open in front of the title. */
  active: boolean;
  onStart: () => void;
};

export default function Title({ active, onStart }: Props) {
  const save = useCell(saveStore);
  const settings = useCell(settingsStore);
  const calm = useCalm();
  const [leaving, setLeaving] = useState(false);
  const leave = useRef<ReturnType<typeof setTimeout>>(undefined);
  const colors = useMemo(() => laneColors(settings), [settings]);
  const look = useMemo(
    () => ({
      theme: save.equipped.highway,
      gem: save.equipped.gem,
      fx: save.equipped.fx,
      hidden: false,
      calm,
    }),
    [save.equipped, calm],
  );

  const begin = () => {
    if (!active || leaving) return;
    setLeaving(true);
    sfx.play('riff');
    leave.current = setTimeout(onStart, 420);
  };
  // A screen change during the riff must not be undone by the pending start.
  useEffect(() => () => clearTimeout(leave.current), []);
  useEffect(() => {
    if (!active || leaving) return;
    const start = (event: Event) => {
      if (event instanceof KeyboardEvent && (event.metaKey || event.ctrlKey || event.altKey || event.code === 'Tab'))
        return;
      begin();
    };
    window.addEventListener('keydown', start);
    window.addEventListener('pointerdown', start);
    return () => {
      window.removeEventListener('keydown', start);
      window.removeEventListener('pointerdown', start);
    };
    // oxlint-disable-next-line react/exhaustive-deps -- begin reads only what is listed.
  }, [active, leaving, onStart]);

  return (
    <main
      className="title-screen"
      data-leaving={leaving ? 'true' : undefined}
      style={{ '--cover': `url("${cover}")` } as React.CSSProperties}
    >
      <div className="title-art" aria-hidden="true" />
      <DemoHighway look={look} colors={colors} crowd />
      <div className="title-beams" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div className="title-content">
        <p className="title-kicker">
          <Guitar aria-hidden="true" size={18} /> The rhythm game you play on your keyboard
        </p>
        <h1 className="logo" aria-label="Keyboard Shredder">
          <span>Keyboard</span>
          <span>Shredder</span>
        </h1>
        <p className="title-tag">Shred 43 songs. Battle your friends. Type faster without noticing.</p>
      </div>
      <button className="press-start" disabled={!active} onClick={begin}>
        Press any key
      </button>
      <footer className="title-foot">
        <span>1 or 2 players</span>
        <span>Keyboard or touch</span>
        <span>Free to play</span>
      </footer>
    </main>
  );
}
