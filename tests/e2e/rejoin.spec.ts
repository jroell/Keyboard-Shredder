import { expect } from '@playwright/test';
import { waitForState } from '../helpers/player';
import { button, test, withOnlineGuest } from './fixtures';

// A trace snapshot runs a script in the page, which the browser counts as a gesture and which unlocks audio.
test.use({ trace: 'off' });

test(
  'A guest who reloads during a duel can press Join playback within 2 seconds and is back in the song.',
  { tag: '@smoke' },
  async ({ browser, page, game }) => {
    await withOnlineGuest(browser, page, game.url, false, async guest => {
      await Promise.all([waitForState(page, 'playing'), waitForState(guest, 'playing')]);
      const track = guest.waitForResponse(response => /\/api\/duels\/[^/]+\/track$/.test(response.url()));
      await guest.reload();
      await track;
      // Looking at the page also counts as a gesture, so give it time to rejoin first.
      await new Promise(resolve => setTimeout(resolve, 1000));
      await expect(button(guest, 'Join playback')).toBeEnabled({ timeout: 2000 });
      await button(guest, 'Join playback').click();
      await waitForState(guest, 'playing', 5000);
    });
  },
);
