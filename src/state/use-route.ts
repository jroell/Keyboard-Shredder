import { useCallback, useEffect, useRef, useState } from 'react';
import { duelPath, SCREEN_PATHS, screenAt } from '../../shared/routes';
import type { Route } from './app-context';

function routeHere(): Route {
  const query = new URLSearchParams(location.search);
  const name = screenAt(location.pathname) ?? 'title';
  const duel = query.get('duel');
  // Invites used to point at the front page, and those links are still out there.
  if (name === 'online' || (name === 'title' && duel !== null))
    return { name: 'online', invite: duel ?? '', coop: query.get('mode') === 'coop' };
  return { name };
}

/** A song has no address of its own: going forward to it, or reloading, shows the screen it was started from. */
function addressOf(route: Route): string {
  if (route.name === 'play') return addressOf(route.back);
  if (route.name !== 'online') return SCREEN_PATHS[route.name];
  if (route.invite) return duelPath(route.invite);
  return SCREEN_PATHS.online + (route.coop ? '?mode=coop' : '');
}

/**
 * The current screen, kept in step with the address bar and the browser's Back and Forward buttons.
 * Each history entry remembers the screen before it, so an in-app Back button can go back instead of adding an entry.
 */
export function useRoute(start: Route | undefined, onMove: () => void) {
  const [route, setRoute] = useState<Route>(() => start ?? routeHere());
  const current = useRef(route);
  const goingBack = useRef(false);

  const show = useCallback(
    (next: Route) => {
      goingBack.current = false;
      current.current = next;
      onMove();
      setRoute(next);
    },
    [onMove],
  );

  useEffect(() => {
    const address = addressOf(current.current);
    if (location.pathname !== address.split('?')[0]) history.replaceState(history.state, '', address);
    const pop = () => show(routeHere());
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, [show]);

  const go = useCallback(
    (next: Route) => {
      const here = current.current.name;
      // A finished song gives its place in the history to whatever follows it.
      if (here === 'play' || here === next.name) history.replaceState(history.state, '', addressOf(next));
      else history.pushState({ from: here }, '', addressOf(next));
      show(next);
    },
    [show],
  );

  const back = useCallback(
    (to: Route) => {
      if (goingBack.current) return;
      if (history.state?.from === to.name) {
        goingBack.current = true;
        history.back();
        return;
      }
      history.replaceState(history.state, '', addressOf(to));
      show(to);
    },
    [show],
  );

  return { route, go, back };
}
