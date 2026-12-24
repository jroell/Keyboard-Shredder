// The address of every screen. The server uses the same list to tell a screen from a missing page.
export const SCREEN_PATHS = {
  title: '/',
  menu: '/menu',
  songs: '/songs',
  tour: '/tour',
  academy: '/academy',
  party: '/party',
  online: '/online',
  locker: '/locker',
  settings: '/settings',
  create: '/create',
} as const;

export type ScreenName = keyof typeof SCREEN_PATHS;

export function screenAt(path: string) {
  const clean = path.length > 1 ? path.replace(/\/$/, '') : path;
  return (Object.keys(SCREEN_PATHS) as ScreenName[]).find(name => SCREEN_PATHS[name] === clean);
}

export const duelPath = (id: string) => `${SCREEN_PATHS.online}?duel=${encodeURIComponent(id)}`;
