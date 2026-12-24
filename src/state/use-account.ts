import { useCallback, useEffect, useRef, useState } from 'react';
import type { Auth, User } from 'firebase/auth';
import type { Profile } from '../../shared/duel';
import { call, guestToken, setTokenSource } from '../lib/api';
import type { Config } from './app-context';
import { launchParams } from './launch-params';
import { saveStore, settingsStore, useCell } from './store';

function localPlayer() {
  const key = launchParams.player;
  const requested = key && /^test-[a-z0-9]{1,40}$/.test(key) ? key : null;
  try {
    if (requested) sessionStorage.setItem('shredder-local-player', requested);
    return sessionStorage.getItem('shredder-local-player') || 'test-player';
  } catch {
    return requested ?? 'test-player';
  }
}

/** The server settings, who is signed in, and that player's online profile. */
export function useAccount() {
  const [config, setConfig] = useState<Config>();
  const [unreachable, setUnreachable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [auth, setAuth] = useState<Auth>();
  const [user, setUser] = useState<User | null>();
  const [profile, setProfile] = useState<Profile>();
  const settings = useCell(settingsStore);
  const save = useCell(saveStore);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let active = true;
    fetch('/api/config')
      .then(async response => {
        if (!response.ok) throw new Error('config');
        const next = (await response.json()) as Config;
        if (!active) return;
        if (next.localTest) setTokenSource(async () => localPlayer());
        setUnreachable(false);
        setConfig(next);
        if (!next.firebase || next.localTest) {
          setUser(null);
          return;
        }
        const [{ initializeApp }, { connectAuthEmulator, getAuth, onAuthStateChanged }] = await Promise.all([
          import('firebase/app'),
          import('firebase/auth'),
        ]);
        if (!active) return;
        const client = getAuth(initializeApp(next.firebase));
        if (next.authEmulator) connectAuthEmulator(client, next.authEmulator, { disableWarnings: true });
        setAuth(client);
        unsubscribe = onAuthStateChanged(client, current => {
          setTokenSource(async () => (current ? current.getIdToken() : guestToken()));
          setUser(current);
        });
      })
      .catch(() => {
        if (active) setUnreachable(true);
      });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [attempt]);
  /** Asks the server for its settings again. */
  const retry = useCallback(() => setAttempt(count => count + 1), []);

  /** True once the server has answered and we know whether someone is signed in. */
  const ready = !!config && user !== undefined;
  const refreshProfile = useCallback(() => {
    void call('/profile')
      .then(response => response.json())
      .then(setProfile)
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (ready) refreshProfile();
  }, [ready, user, refreshProfile]);

  // The stage name and lane colors chosen on this device follow the player online.
  const synced = useRef('');
  useEffect(() => {
    if (!profile || !save.name) return;
    const wanted = `${save.name}|${settings.palette}`;
    if (synced.current === wanted || (profile.name === save.name && profile.palette === settings.palette)) return;
    synced.current = wanted;
    void call('/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...profile, name: save.name, palette: settings.palette }),
    })
      .then(response => response.json())
      .then(setProfile)
      .catch(() => {});
  }, [profile, save.name, settings.palette]);

  const saveProfile = useCallback(async (value: Profile) => {
    const response = await call('/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    });
    const saved: Profile = await response.json();
    setProfile(saved);
    return saved;
  }, []);

  return { config, auth, user, ready, unreachable, retry, profile, saveProfile, refreshProfile };
}
