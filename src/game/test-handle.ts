import type { Chart } from '../../shared/song';
import type { TypingChart } from '../../shared/typing';
import type { GameSession, PlayerSetup } from './session';

/** What a running song puts on `window` so the browser tests can play it through real key events. */
export type ShredderHandle = {
  session: GameSession;
  chart: Chart;
  players: PlayerSetup[];
  typing?: TypingChart;
};

declare global {
  interface Window {
    __shredder?: ShredderHandle;
  }
}
