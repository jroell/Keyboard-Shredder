import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ScreenName } from '../shared/routes';
import type { Song } from '../shared/song';
import { isDifficulty } from '../shared/difficulty';
import { normalizeMods } from '../shared/modifiers';
import type { TypingLesson } from '../shared/typing';
import { call, fetchSongs } from './lib/api';
import { loadRecording } from './lib/recording';
import { stopPreview } from './lib/preview';
import { useMenuMusic } from './lib/use-menu-music';
import { sfx } from './game/sfx';
import { nextStep } from './game/next-step';
import type { RunResult, RunSetup } from './game/run';
import { startMenuPad } from './game/gamepad';
import { AppContext, type Route } from './state/app-context';
import { launchParams } from './state/launch-params';
import { saveStore, settingsStore, tourStore, useCalm, useCell } from './state/store';
import { useAccount } from './state/use-account';
import { useRoute } from './state/use-route';
import Dialog from './ui/Dialog';
import Title from './ui/Title';
import MainMenu from './ui/MainMenu';
import { Screen } from './ui/common';
import ScreenBoundary from './ui/ScreenBoundary';

const screens = {
  play: () => import('./ui/stage/GameScreen'),
  songs: () => import('./ui/SongSelect'),
  tour: () => import('./ui/TourScreen'),
  academy: () => import('./ui/Academy'),
  party: () => import('./ui/PartySetup'),
  online: () => import('./ui/online/Online'),
  locker: () => import('./ui/Locker'),
  settings: () => import('./ui/SettingsScreen'),
  create: () => import('./ui/CreateTrack'),
};
const GameScreen = lazy(screens.play);
const SongSelect = lazy(screens.songs);
const TourScreen = lazy(screens.tour);
const Academy = lazy(screens.academy);
const PartySetup = lazy(screens.party);
const Online = lazy(screens.online);
const Locker = lazy(screens.locker);
const SettingsScreen = lazy(screens.settings);
const CreateTrack = lazy(screens.create);

const SCREEN_TITLES: Record<Exclude<ScreenName, 'title'>, string> = {
  menu: 'Main menu',
  songs: 'Quick play',
  tour: 'World tour',
  academy: 'Typing academy',
  party: 'Party mode',
  online: 'Play online',
  locker: 'Locker',
  settings: 'Settings',
  create: 'Create a track',
};
const homeTitle = document.title;

type Challenge = { songId: string; setup: RunSetup };
function readChallenge(): Challenge | null {
  const raw = launchParams.challenge;
  if (!raw) return null;
  const [songId, difficulty, score, name, mods = ''] = raw.split('~');
  if (!/^[a-z0-9-]{1,80}$/i.test(songId ?? '') || !isDifficulty(difficulty) || !Number.isFinite(Number(score)))
    return null;
  return {
    songId,
    setup: {
      mode: 'challenge',
      difficulty,
      mods: normalizeMods(mods.split('+')),
      challenge: {
        name: (name || 'A friend').replace(/[^\p{L}\p{N} ._'-]/gu, '').slice(0, 24) || 'A friend',
        score: Math.max(0, Math.round(Number(score))),
      },
    },
  };
}

function LoadingVeil({ text }: { text: string }) {
  return (
    <div className="loading-veil" role="status">
      <div className="loading-amp">
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <p>{text}</p>
    </div>
  );
}

export default function App() {
  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState('');
  const [error, setError] = useState('');
  const challenge = useMemo(() => readChallenge(), []);
  const [notice, setNotice] = useState(() =>
    !challenge && launchParams.challenge !== null
      ? 'That challenge link is not valid. It may have been cut short when it was copied.'
      : '',
  );
  const { config, auth, user, ready, unreachable, retry, profile, saveProfile, refreshProfile } = useAccount();
  const [setlist, setSetlist] = useState<'loading' | 'ready' | 'failed'>('loading');
  // After switching player the game reloads. Land on the menu and say who is playing.
  const switched = useMemo(() => {
    try {
      const flag = sessionStorage.getItem('ks:switched');
      sessionStorage.removeItem('ks:switched');
      return !!flag;
    } catch {
      return false;
    }
  }, []);
  const [welcome, setWelcome] = useState(switched);
  useEffect(() => {
    if (!welcome) return;
    const timer = setTimeout(() => setWelcome(false), 4000);
    return () => clearTimeout(timer);
  }, [welcome]);
  /** The song being loaded. Moving to another screen drops it. */
  const pending = useRef<symbol>(null);
  const moved = useCallback(() => {
    pending.current = null;
    setLoading('');
    setError('');
    setWelcome(false);
  }, []);
  const { route, go, back } = useRoute(switched ? { name: 'menu' } : undefined, moved);
  const settings = useCell(settingsStore);
  const calm = useCalm();
  const save = useCell(saveStore);

  useEffect(() => {
    sfx.volume = settings.sfxVolume;
  }, [settings.sfxVolume]);
  useEffect(() => startMenuPad(() => settingsStore.get().pad), []);
  // Fetch the other screens in the background, so the menus keep working if the connection drops later.
  useEffect(() => {
    const timer = setTimeout(() => {
      for (const load of Object.values(screens)) void load().catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.calm = calm ? 'true' : 'false';
  }, [calm]);

  useEffect(() => {
    const name =
      route.name === 'play' ? route.recording.song.title : route.name === 'title' ? '' : SCREEN_TITLES[route.name];
    document.title = name ? `${name} · Keyboard Shredder` : homeTitle;
  }, [route]);

  useMenuMusic(route.name, songs, settings.musicVolume);

  const songRequest = useRef(0);
  const refreshSongs = useCallback(async () => {
    const request = ++songRequest.current;
    const latest = () => request === songRequest.current;
    try {
      const next = await fetchSongs();
      if (!latest()) return;
      setSongs(next);
      setSetlist('ready');
    } catch (reason) {
      if (latest()) setSetlist('failed');
      throw reason;
    }
  }, []);
  // The starter songs are the same for everyone, so they load before we know whether someone is signed in.
  const library = user?.uid ?? (config?.localTest ? 'test' : 'guest');
  useEffect(() => {
    refreshSongs().catch(() => {});
  }, [library, refreshSongs]);
  const lost = unreachable || (setlist === 'failed' && !songs.length);
  const reconnect = () => {
    if (unreachable) retry();
    if (setlist === 'failed') {
      setSetlist('loading');
      refreshSongs().catch(() => {});
    }
  };

  const launch = useCallback(
    async (songId: string, setup: RunSetup, from: Route) => {
      if (pending.current) return;
      const request = Symbol(songId);
      pending.current = request;
      setLoading('Tuning up…');
      setError('');
      stopPreview();
      try {
        const [recording] = await Promise.all([loadRecording(call, `/songs/${songId}`), screens.play()]);
        if (pending.current === request) go({ name: 'play', recording, setup, back: from });
      } catch (reason) {
        if (pending.current !== request) return;
        pending.current = null;
        setLoading('');
        setError(
          reason instanceof Error && !/fetch|network|load failed/i.test(reason.message)
            ? reason.message
            : 'Could not load this song. Check your connection and try again.',
        );
      }
    },
    [go],
  );

  const startLesson = useCallback(
    (lesson: TypingLesson, from: Route = { name: 'academy' }) =>
      launch(
        lesson.songId,
        {
          mode: 'typing',
          difficulty: lesson.difficulty,
          mods: [],
          typing: {
            lesson,
            options: {
              keys: lesson.keys,
              newKeys: lesson.newKeys,
              kind: lesson.kind,
              difficulty: lesson.difficulty,
              seed: Date.now() % 100_000,
              minLength: lesson.id === 'longer-words' ? 5 : undefined,
            },
          },
        },
        from,
      ),
    [launch],
  );

  // A challenge link opens straight into the song once the setlist is known.
  const challenged = useRef(false);
  useEffect(() => {
    if (!challenge || challenged.current || !ready || !songs.length) return;
    challenged.current = true;
    history.replaceState(history.state, '', location.pathname);
    if (!songs.some(song => song.id === challenge.songId)) {
      // oxlint-disable-next-line react/set-state-in-effect -- Runs once, when the setlist arrives.
      setNotice('That challenge is for a song that is not in the setlist any more.');
      return;
    }
    void launch(challenge.songId, challenge.setup, { name: 'menu' });
  }, [challenge, ready, songs, launch]);

  const closeNotice = (screen: 'songs' | 'menu') => {
    setNotice('');
    // Reloading the title should not bring the bad link back.
    history.replaceState(history.state, '', location.pathname);
    go({ name: screen });
  };

  const api = {
    config,
    auth,
    user,
    songs,
    setlist,
    profile,
    go,
    back,
    launch,
    startLesson,
    refreshSongs,
    saveProfile,
    refreshProfile,
    loading,
    error,
    setError,
  };

  const next = useCallback(
    (result: RunResult) => {
      if (route.name !== 'play') return undefined;
      const { setup, recording, back: from } = route;
      const step = nextStep(result, setup, songs, tourStore.get(), recording.chart.durationMs);
      if (!step) return undefined;
      const { action, label } = step;
      return {
        label,
        run: () => {
          if (action.type === 'songs') go({ name: 'songs' });
          else if (action.type === 'lesson') void startLesson(action.lesson, from);
          else void launch(action.songId, action.setup, from);
        },
      };
    },
    [route, songs, go, launch, startLesson],
  );

  let view: ReactNode;
  if (route.name === 'play') {
    view = (
      <Suspense fallback={<LoadingVeil text="Tuning up…" />}>
        <GameScreen
          key={`${route.recording.song.id}:${route.setup.set?.index ?? ''}:${route.setup.mode}:${route.setup.difficulty}:${route.setup.typing?.lesson?.id ?? ''}:${JSON.stringify(route.setup.practice ?? '')}`}
          retune={setup => go({ ...route, setup })}
          recording={route.recording}
          setup={route.setup}
          onExit={() => back(route.back)}
          next={next}
          exitLabel={
            route.back.name === 'tour'
              ? 'Back to tour'
              : route.back.name === 'party'
                ? 'Change song or players'
                : route.back.name === 'academy'
                  ? 'Back to academy'
                  : route.back.name === 'songs'
                    ? 'Back to songs'
                    : 'Back to menu'
          }
        />
      </Suspense>
    );
  } else if (route.name === 'title') {
    view = <Title active={!notice} onStart={() => go({ name: 'menu' })} />;
  } else if (route.name === 'menu') {
    view = <MainMenu />;
  } else {
    view = (
      <ScreenBoundary key={route.name} onMenu={() => go({ name: 'menu' })}>
        <Suspense
          fallback={
            <main className="screen">
              <p role="status" className="loading-line">
                Loading…
              </p>
            </main>
          }
        >
          {route.name === 'songs' && <SongSelect />}
          {route.name === 'tour' && <TourScreen />}
          {route.name === 'academy' && <Academy />}
          {route.name === 'party' && <PartySetup />}
          {route.name === 'online' &&
            (ready ? (
              <Online
                key={`${user?.uid ?? 'guest'}:${route.invite ? 'join' : 'host'}`}
                invite={route.invite}
                initialCoop={route.coop}
              />
            ) : (
              <Screen title="Play online" onBack={() => back({ name: 'menu' })}>
                <p role="status" className="loading-line">
                  {lost ? 'Online play needs the game server.' : 'Connecting…'}
                </p>
              </Screen>
            ))}
          {route.name === 'locker' && <Locker />}
          {route.name === 'settings' && <SettingsScreen />}
          {route.name === 'create' && <CreateTrack />}
        </Suspense>
      </ScreenBoundary>
    );
  }

  return (
    <AppContext.Provider value={api}>
      <div className="app" data-route={route.name} data-level={save.xp > 0 ? 'known' : 'new'}>
        {view}
        {loading && <LoadingVeil text={loading} />}
        {notice && (
          <Dialog titleId="notice-title" onDismiss={() => closeNotice('menu')}>
            <h2 id="notice-title">Link not found</h2>
            <p>{notice}</p>
            <div className="modal-actions">
              <button className="primary" onClick={() => closeNotice('songs')}>
                Pick a song
              </button>
              <button onClick={() => closeNotice('menu')}>Main menu</button>
            </div>
          </Dialog>
        )}
        {welcome && (
          <div className="toast" role="status">
            Now playing as {save.name || 'a new player'}.
          </div>
        )}
        {error && route.name !== 'play' && (
          <div className="toast error" role="alert">
            {error}
            <button className="link" onClick={() => setError('')}>
              Dismiss
            </button>
          </div>
        )}
        {lost && !error && route.name !== 'play' && route.name !== 'title' && (
          <div className="toast error" role="alert">
            {unreachable ? 'Could not reach the game server.' : 'The setlist did not load.'}
            <button className="link" onClick={reconnect}>
              Try again
            </button>
          </div>
        )}
      </div>
    </AppContext.Provider>
  );
}
