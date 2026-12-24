import type { Duel } from '../../../shared/duel';

/** What to call the other player. */
export const partnerName = (duel: Duel) => (duel.mode === 'coop' ? 'Teammate' : 'Opponent');

/** A battle between two difficulties is decided on timing rating, so both screens show it. */
export const isMixed = (duel: Duel) =>
  duel.mode !== 'coop' && duel.players.length === 2 && duel.players[0].difficulty !== duel.players[1].difficulty;
