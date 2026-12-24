# Repository Guidelines

## Project Structure

Keyboard Shredder is a React 19 + TypeScript rhythm game built with Vite. `src/main.tsx` mounts the app, and `src/App.tsx` picks the screen and holds the shared app context. Every screen except the stage has an address: `/`, `/menu`, `/songs`, `/tour`, `/academy`, `/party`, `/online`, `/locker`, `/settings`, `/create`. `shared/routes.ts` lists them for both the browser and the server, which answers 404 for anything else, so add a new screen there first. `src/state/use-route.ts` keeps the address and the Back button in step. The old links `/?c=...` and `/?duel=...` must keep working. `src/state/use-account.ts` owns sign-in and profile sync.

`src/ui/` has one file per screen plus the parts they share, such as `common.tsx`, `Dialog.tsx` and `PlayerHud.tsx`. Three screens have their own folder: `stage/` (the song in play; `GameScreen.tsx` holds the session and layout, `use-stage-loop.ts` the frame loop, which writes to the DOM and sets no React state while playing), `results/` and `online/`. `src/game/` is the engine: `session.ts` (playback, input, fail rules, input log), `render/` (canvas neck, gems, particles, crowd), `sfx/` (synthesized sound effects), `run.ts`, `summary.ts` and `next-step.ts` (run rules with no React), `themes.ts` and `layouts.ts`. `src/state/` holds browser storage: `store.ts` (settings, save data, tour and lesson progress in localStorage keys starting with `ks:`) and `progress.ts` (records a finished run). `src/lib/` holds `api.ts` (guest token, fetch helpers, leaderboards), `transport.ts` (audio clock), `preview.ts` (song previews and menu music) and `recording.ts`. `src/styles/` holds one stylesheet per screen (`tokens.css` and `base.css` first, then `title` through `results`); `src/main.tsx` imports them in cascade order, so a later file wins a tie. Keep media queries next to the rule they change, and keep `!important` inside the reduced-motion block. Plain CSS, no Tailwind.

`shared/` holds rules used by both browser and server: `scoring.ts`, `difficulty.ts`, `modifiers.ts`, `rating.ts`, `typing.ts`, `progression.ts`, `daily.ts`, `tour.ts`, `duel.ts` and `song.ts`. `server.ts` runs Express and Socket.IO. `backend/` holds `duels.ts` (online rooms in memory), `leaderboard.ts` (replays a run's key presses to verify the score), `profiles.ts`, `jobs.ts` (the queue for new tracks and their daily limits), `music.ts` (track generation), `charts.ts` (notes to charts) and `catalog.ts` (the 43 starter songs under `catalog/`).

## Build and Development

Run `npm ci` to install dependencies. Run `npm run dev:fixture` for the local server on http://localhost:3000 with test sign-in and fake music. Run `npm run build` for the production build.

`npm run dev` and `npm start` read `.env` if there is one; variables already set in the shell win. `.env.example` lists the settings. `MAX_TRACKS_PER_USER` and `MAX_TRACKS_PER_DAY` limit new tracks per 24 hours (3 and 20 unless set). Without `ELEVENLABS_API_KEY`, or when ElevenLabs rejects it, the server logs why and the Create a track screen says it is offline. Keep that path working, because the rest of the game must not depend on the key.

## Coding Style

Use two-space indent and single quotes. Use PascalCase component files and camelCase functions. Socket.IO event names are kebab-case; change client (`src/ui/online/use-duel.ts`) and server (`backend/duels.ts`) together. A change to scoring must keep browser and server in agreement, because the server re-scores runs for leaderboards and duels with the same `shared/scoring.ts`.

## Testing

Run `npm run check` before a commit. It runs oxlint (`lint`), oxfmt (`format:check`), tsc (`typecheck`), knip for unused code, the unit tests and the production build. `npm run format` fixes formatting. `npm test` runs the unit tests in `tests/*.test.ts` with node:test through tsx.

The Playwright tests live in `tests/e2e/`, one file per area, and use the build in `dist/`. `tests/e2e/fixtures.ts` starts a server with its own data folder for each test, and `tests/helpers/player.ts` plays a song with real key events. `npm run test:smoke` runs the short tests tagged `@smoke`, which CI also runs on every push. `npm run test:e2e -- --project=chromium` runs all of them in about 20 minutes. Tag a new test `@smoke` when it takes a few seconds. For gameplay changes, play a song and check input, scoring and the results screen. For online changes, open the invite in a second browser context.

## Commits

Commit subjects use `type(scope): short description`, lowercase, at most 72 characters.
