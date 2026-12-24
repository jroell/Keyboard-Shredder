import { useEffect, useRef } from 'react';
import { UsersRound } from 'lucide-react';
import { useApp } from '../state/app-context';
import { currentPlayer, listPlayers, switchPlayer } from '../state/store';

/** The list of players on this device, under a button in the main menu. */
export default function PlayerSwitch({ open, onToggle }: { open: boolean; onToggle: (open: boolean) => void }) {
  const app = useApp();
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const keys = (event: KeyboardEvent) => {
      if (event.code !== 'Escape') return;
      event.preventDefault();
      onToggle(false);
      trigger.current?.focus();
    };
    const outside = (event: Event) => {
      if (event.target instanceof Node && !box.current?.contains(event.target)) onToggle(false);
    };
    window.addEventListener('keydown', keys);
    window.addEventListener('pointerdown', outside);
    window.addEventListener('focusin', outside);
    return () => {
      window.removeEventListener('keydown', keys);
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('focusin', outside);
    };
  }, [open, onToggle]);
  return (
    <div className="player-switch" ref={box}>
      <button ref={trigger} className="ghost" aria-expanded={open} onClick={() => onToggle(!open)}>
        <UsersRound aria-hidden="true" size={20} />
        <span>Switch player</span>
      </button>
      {open && (
        <ul className="player-menu" aria-label="Players on this device">
          {listPlayers().map(player => (
            <li key={player.id}>
              <button disabled={player.id === currentPlayer} onClick={() => switchPlayer(player.id)}>
                <span className="chip-level">{player.level}</span>
                <strong>{player.name}</strong>
                <em>
                  {player.id === currentPlayer ? 'Playing now' : `Level ${player.level}`}
                  {player.bestWpm ? ` · best ${player.bestWpm.toFixed(1)} WPM` : ''}
                </em>
              </button>
            </li>
          ))}
          <li>
            <button
              className="add-player"
              onClick={() => {
                try {
                  sessionStorage.setItem('ks:lockerTab', 'Profile');
                } catch {
                  /* optional */
                }
                app.go({ name: 'locker' });
              }}
            >
              Add or manage players
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
