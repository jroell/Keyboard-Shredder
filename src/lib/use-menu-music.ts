import { useEffect, useRef } from 'react';
import type { Song } from '../../shared/song';
import { previewSong, stopPreview } from './preview';

const MENU_SCREENS = ['menu', 'tour', 'academy', 'party', 'locker', 'settings', 'create'];

/** Quiet music behind the menus, once the player has pressed a key on the title screen. */
export function useMenuMusic(screen: string, songs: Song[], volume: number) {
  const menuSong = useRef('');
  useEffect(() => {
    if (!MENU_SCREENS.includes(screen) || !songs.length) {
      // The song list runs its own previews.
      if (screen !== 'songs') stopPreview();
      return;
    }
    const starters = songs.filter(song => song.model === 'starter-setlist' && song.durationMs < 60_000);
    if (!starters.length) return;
    menuSong.current ||= starters[Math.floor(Math.random() * starters.length)].id;
    previewSong(menuSong.current, volume * 0.45);
  }, [screen, songs, volume]);
}
