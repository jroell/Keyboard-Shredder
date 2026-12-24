// Read once, when the page loads. The address bar is rewritten later, so these cannot be read on demand.
const query = new URLSearchParams(location.search);

export const launchParams = {
  /** A challenge link. */
  challenge: query.get('c'),
  /** An online invite. */
  duel: query.get('duel'),
  /** Lets a computer play, from 0 to 1 of the notes. */
  bot: query.get('bot'),
  /** The test player to sign in as when the server runs with test sign-in. */
  player: query.get('player'),
};
