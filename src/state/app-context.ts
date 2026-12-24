import { createContext, useContext } from 'react';
import type { FirebaseOptions } from 'firebase/app';
import type { Auth, User } from 'firebase/auth';
import type { Profile } from '../../shared/duel';
import type { ScreenName } from '../../shared/routes';
import type { Song } from '../../shared/song';
import type { TypingLesson } from '../../shared/typing';
import type { Recording } from '../lib/recording';
import type { RunSetup } from '../game/run';

/** The reply from /api/config. */
export type Config = {
  authEmulator?: string;
  firebase: FirebaseOptions | null;
  localTest: boolean;
  musicEnabled: boolean;
  /** How many tracks one account can make in 24 hours. */
  tracksPerDay: number;
  guest?: boolean;
};

export type Route =
  | { name: Exclude<ScreenName, 'online'> }
  | { name: 'online'; invite: string; coop: boolean }
  | { name: 'play'; recording: Recording; setup: RunSetup; back: Route };

type AppApi = {
  config?: Config;
  auth?: Auth;
  user: User | null | undefined;
  songs: Song[];
  setlist: 'loading' | 'ready' | 'failed';
  profile?: Profile;
  go: (route: Route) => void;
  /** Leaves this screen for the one it was opened from. */
  back: (route: Route) => void;
  launch: (songId: string, setup: RunSetup, back: Route) => Promise<void>;
  startLesson: (lesson: TypingLesson, back?: Route) => Promise<void>;
  refreshSongs: () => Promise<void>;
  saveProfile: (value: Profile) => Promise<Profile>;
  refreshProfile: () => void;
  loading: string;
  error: string;
  setError: (message: string) => void;
};

export const AppContext = createContext<AppApi | null>(null);

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error('App context is missing.');
  return value;
}
