import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Song } from '../shared/song';
import { DIFFICULTIES, difficultyNames, isDifficulty } from '../shared/difficulty';
import { normalizeMods } from '../shared/modifiers';
import { isTourSongCleared, TOUR_TRACKS } from '../shared/tour';
import { TYPING_LESSONS, type TypingLesson } from '../shared/typing';
import { call, fetchSongs } from './lib/api';
import { loadRecording } from './lib/recording';
import { stopPreview } from './lib/preview';
import { useMenuMusic } from './lib/use-menu-music';
import { sfx } from './game/sfx';
import { startMenuPad } from './game/gamepad';
import { AppContext, type Route } from './state/app-context';
import { launchParams } from './state/launch-params';
import { saveStore, setStore, settingsStore, tourStore, useCell } from './state/store';
import { useAccount } from './state/use-account';
import GameScreen, { weakestSection, type RunResult, type RunSetup } from './ui/GameScreen';
import Title from './ui/Title';
import MainMenu from './ui/MainMenu';
import ScreenBoundary from './ui/ScreenBoundary';

const screens = {
  songs: () => import('./ui/SongSelect'),
  tour: () => import('./ui/TourScreen'),
  academy: () => import('./ui/Academy'),
  party: () => import('./ui/PartySetup'),
  online: () => import('./ui/Online'),
  locker: () => import('./ui/Locker'),
  settings: () => import('./ui/SettingsScreen'),
  create: () => import('./ui/CreateTrack'),
};
const SongSelect = lazy(screens.songs);
const TourScreen = lazy(screens.tour);
const Academy = lazy(screens.academy);
const PartySetup = lazy(screens.party);
const Online = lazy(screens.online);
const Locker = lazy(screens.locker);
const SettingsScreen = lazy(screens.settings);
const CreateTrack = lazy(screens.create);

/** A song counts as cleared in this run when 60% of its notes were hit, with stray presses counted against it. */
export function songCleared(summary: {
  perfects: number;
  greats: number;
  goods: number;
  totalNotes: number;
  wrongKeys: number;
}) {
  return (
    (summary.perfects + summary.greats + summary.goods) / Math.max(1, summary.totalNotes + summary.wrongKeys) >= 0.6
  );
}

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

export default function App() {
  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState('');
  const [error, setError] = useState('');
  const invite = launchParams.duel;
  const challenge = useMemo(() => readChallenge(), []);
  const [notice, setNotice] = useState(() =>
    !challenge && launchParams.challenge !== null
      ? 'That challenge link is not valid. It may have been cut short when it was copied.'
      : '',
  );
  const { config, auth, user, ready, profile, saveProfile, refreshProfile } = useAccount(setError);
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
  const [route, setRoute] = useState<Route>(
    invite !== null ? { name: 'online', invite, coop: false } : switched ? { name: 'menu' } : { name: 'title' },
  );
  const busy = useRef(false);
  const settings = useCell(settingsStore);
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
    document.documentElement.dataset.calm = settings.calm ? 'true' : 'false';
  }, [settings.calm]);

  useMenuMusic(route.name, songs, settings.musicVolume);

  const refreshSongs = useCallback(() => fetchSongs().then(setSongs), []);
  useEffect(() => {
    if (!ready) return;
    refreshSongs().catch(reason => setError(reason instanceof Error ? reason.message : 'Could not load the setlist.'));
  }, [ready, user, refreshSongs]);

  const go = useCallback((next: Route) => {
    setError('');
    setWelcome(false);
    if (next.name !== 'online' && new URLSearchParams(location.search).has('duel'))
      history.replaceState(null, '', location.pathname);
    setRoute(next);
  }, []);

  const launch = useCallback(async (songId: string, setup: RunSetup, back: Route) => {
    if (busy.current) return;
    busy.current = true;
    setLoading('Tuning up…');
    setError('');
    stopPreview();
    try {
      const recording = await loadRecording(call, `/songs/${songId}`);
      setRoute({ name: 'play', recording, setup, back });
    } catch (reason) {
      setError(
        reason instanceof Error && !/fetch|network|load failed/i.test(reason.message)
          ? reason.message
          : 'Could not load this song. Check your connection and try again.',
      );
    } finally {
      setLoading('');
      busy.current = false;
    }
  }, []);

  const startLesson = useCallback(
    (lesson: TypingLesson, back: Route = { name: 'academy' }) =>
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
        back,
      ),
    [launch],
  );

  // A challenge link opens straight into the song once the setlist is known.
  const challenged = useRef(false);
  useEffect(() => {
    if (!challenge || challenged.current || !ready || !songs.length) return;
    challenged.current = true;
    history.replaceState(null, '', location.pathname);
    if (!songs.some(song => song.id === challenge.songId)) {
      // oxlint-disable-next-line react/set-state-in-effect -- Runs once, when the setlist arrives.
      setNotice('That challenge is for a song that is not in the setlist any more.');
      return;
    }
    void launch(challenge.songId, challenge.setup, { name: 'menu' });
  }, [challenge, ready, songs, launch]);

  const api = {
    config,
    auth,
    user,
    songs,
    profile,
    go,
    launch,
    startLesson,
    refreshSongs,
    saveProfile,
    refreshProfile,
    loading,
    error,
    setError,
  };

  const recorded = useRef<RunResult>(null);
  const next = useCallback(
    (result: RunResult) => {
      if (route.name !== 'play') return undefined;
      const { setup, recording, back } = route;
      if (setup.practice) return undefined;
      if (setup.set) {
        const { set } = setup;
        const score = set.score + result.summary.score;
        const ratings = [...set.ratings, result.summary.rating];
        const last = set.index + 1 >= set.ids.length || result.summary.failed;
        if (result.summary.failed || !songCleared(result.summary))
          return {
            label: 'Restart the set',
            run: () =>
              void launch(
                set.ids[0],
                { ...setup, set: { ...set, index: 0, score: 0, ratings: [], scores: [], weak: [] } },
                back,
              ),
          };
        if (!last)
          return {
            label: `Next song: ${songs.find(song => song.id === set.ids[set.index + 1])?.title ?? 'next'}`,
            run: () =>
              void launch(
                set.ids[set.index + 1],
                {
                  ...setup,
                  set: {
                    ...set,
                    index: set.index + 1,
                    score,
                    ratings,
                    scores: [...(set.scores ?? []), result.summary.score],
                    weak: [...(set.weak ?? []), weakestSection(result, recording.chart.durationMs)],
                  },
                },
                back,
              ),
          };
        if (!result.summary.failed && recorded.current !== result) {
          recorded.current = result;
          const rating = ratings.reduce((total, value) => total + value, 0) / ratings.length;
          const key = `${set.name}:${setup.difficulty}`;
          const previous = setStore.get()[key];
          const platinum = ratings.every(value => value >= 85) || !!previous?.platinum;
          if (!previous || score > previous.score || rating > previous.rating || platinum !== !!previous.platinum) {
            setStore.set(all => ({
              ...all,
              [key]: {
                score: Math.max(score, previous?.score ?? 0),
                rating: Math.max(rating, previous?.rating ?? 0),
                ...(platinum ? { platinum } : {}),
              },
            }));
          }
        }
        return {
          label: 'Play the set again',
          run: () =>
            void launch(
              set.ids[0],
              { ...setup, set: { ...set, index: 0, score: 0, ratings: [], scores: [], weak: [] } },
              back,
            ),
        };
      }
      if (setup.tutorial) return { label: 'Pick a song', run: () => go({ name: 'songs' }) };
      if (result.summary.failed && !setup.typing && !setup.party && !setup.daily && !setup.challenge) {
        const easier = DIFFICULTIES[DIFFICULTIES.indexOf(setup.difficulty) - 1];
        return easier
          ? {
              label: `Try ${difficultyNames[easier]}`,
              run: () =>
                void launch(
                  recording.song.id,
                  { ...setup, difficulty: easier, mods: setup.mods.filter(id => id !== 'sudden') },
                  back,
                ),
            }
          : undefined;
      }
      if (setup.tour) {
        const progress = tourStore.get();
        const index = TOUR_TRACKS.findIndex(track => track.id === recording.song.id);
        const following = TOUR_TRACKS[index + 1];
        if (following && isTourSongCleared(recording.song.id, progress)) {
          return { label: `Next: ${following.title}`, run: () => void launch(following.id, setup, back) };
        }
        return undefined;
      }
      if (setup.typing?.lesson) {
        const following = result.outcome.lesson?.passed
          ? TYPING_LESSONS[TYPING_LESSONS.findIndex(lesson => lesson.id === setup.typing!.lesson!.id) + 1]
          : undefined;
        return following
          ? { label: `Next: ${following.title}`, run: () => void startLesson(following, back) }
          : undefined;
      }
      if (setup.mode === 'quickplay' && !result.summary.failed) {
        const index = songs.findIndex(song => song.id === recording.song.id);
        const following = songs[(index + 1) % songs.length];
        if (following && following.id !== recording.song.id)
          return { label: `Next: ${following.title}`, run: () => void launch(following.id, setup, back) };
      }
      return undefined;
    },
    [route, songs, go, launch, startLesson],
  );

  let view: ReactNode;
  if (route.name === 'play') {
    view = (
      <GameScreen
        key={`${route.recording.song.id}:${route.setup.set?.index ?? ''}:${route.setup.mode}:${route.setup.difficulty}:${route.setup.typing?.lesson?.id ?? ''}:${JSON.stringify(route.setup.practice ?? '')}`}
        retune={setup => setRoute({ ...route, setup })}
        recording={route.recording}
        setup={route.setup}
        onExit={() => go(route.back)}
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
    );
  } else if (route.name === 'title') {
    view = <Title ready={ready && !notice} onStart={() => go({ name: 'menu' })} />;
  } else if (route.name === 'menu') {
    view = <MainMenu />;
  } else {
    view = (
      <ScreenBoundary onMenu={() => go({ name: 'menu' })}>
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
              <main className="screen">
                <p role="status" className="loading-line">
                  Connecting…
                </p>
              </main>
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
        {loading && (
          <div className="loading-veil" role="status">
            <div className="loading-amp">
              <i />
              <i />
              <i />
              <i />
              <i />
            </div>
            <p>{loading}</p>
          </div>
        )}
        {notice && (
          <div className="modal-veil">
            <section className="modal" role="alertdialog" aria-labelledby="notice-title">
              <h2 id="notice-title">Link not found</h2>
              <p>{notice}</p>
              <div className="modal-actions">
                <button
                  className="primary"
                  autoFocus
                  onClick={() => {
                    setNotice('');
                    history.replaceState(null, '', location.pathname);
                    go({ name: 'songs' });
                  }}
                >
                  Pick a song
                </button>
                <button
                  onClick={() => {
                    setNotice('');
                    history.replaceState(null, '', location.pathname);
                    go({ name: 'menu' });
                  }}
                >
                  Main menu
                </button>
              </div>
            </section>
          </div>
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
      </div>
    </AppContext.Provider>
  );
}
