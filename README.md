# Keyboard Shredder

A rhythm game you play in the browser on your computer keyboard. It has 43 songs, online duels and lessons that teach touch typing.

Play it at https://shredder.jasonroell.com. There is nothing to install, and you can start without an account.

![A song in play: colored gems slide down a guitar neck toward five rings while a band plays behind it](docs/screenshot.webp)

## What you can do

- **Play songs.** Press A S D F G as the gems reach their rings. There are five difficulties. Beginner uses three keys and you cannot fail. Expert has every note of the solo.
- **Tour.** Eleven venues unlock one after another as you clear songs.
- **Learn to type.** In 32 lessons the gems carry letters and an on-screen keyboard shows which finger to use. The song waits for you unless you ask it to keep the beat.
- **Play someone.** Send an invite link for a duel or a co-op tour, share one keyboard, or play against the computer.
- **Chase a score.** Songs have leaderboards, and everyone gets the same daily challenge.
- **Make a track.** Describe a style of music and get a 30 or 90 second song with its own chart. This part needs a sign-in and a paid music key on the server, so it can be offline. The rest of the game does not depend on it.

[docs/playing.md](docs/playing.md) has the scoring rules, practice tools and guitar controller setup.

## How it works

**The song is the clock.** Timers and frame counts drift away from the music, so `src/lib/transport.ts` asks the audio output which moment of the recording is leaving the speakers. The game judges each key press by the time the browser stamped on it, not the time the next frame got around to it. A slow frame does not cost you a hit.

**One set of scoring rules runs in two places.** `shared/scoring.ts` scores a run in the browser as you play. When you post a score, the browser sends its key presses, and the server plays them back through the same class. The leaderboard keeps the server's number.

**The server scores online games live.** Both players' key presses go to `backend/duels.ts` over Socket.IO, and it holds the score for each of them. It gives both browsers one start time, and each lines its audio up with it.

**React stays out of the frame loop.** A canvas draws the neck, gems and particles (`src/game/render/`). The loop writes the score and meters straight to the page and sets no React state while a song plays.

**The sound effects are code.** `src/game/sfx/` builds every strum, click and cheer with Web Audio, so there are no effect files to download.

**A prompt becomes a chart in four steps.** ElevenLabs composes the recording and splits the guitar from the rest of the band. A Python worker in `analysis/` then finds the beats with Beat This! and the guitar notes with Basic Pitch. `backend/charts.ts` turns those notes into a chart, and `shared/difficulty.ts` thins it out for the easier levels. If the analysis fails, you can run it again on the saved recording.

## Run it locally

You need the Node version in `.nvmrc` (26).

```sh
npm ci
npm run dev:fixture
```

Open http://localhost:3000. Every song works, and you are signed in as a test player.

To try making tracks without a music key, also install FFmpeg and [uv](https://docs.astral.sh/uv/), then run `npm run setup:analysis`. It downloads the beat model and the Python packages, about 1.2 GB in all. The server then makes a synthetic test recording and runs the real charting worker on it. The worker is set up for Macs with Apple silicon and Linux on x86-64.

For real sign-in and music, copy `.env.example` to `.env`, fill it in and run `npm run dev`.

Add `?bot=0.9` to the address and the computer plays for you, hitting about nine notes in ten. Those runs are not saved.

## Checks

```sh
npm run check                             # lint, formatting, types, unused code, unit tests, build
npx playwright install chromium firefox   # once
npm run test:smoke                        # 19 short browser tests, under 2 minutes
npm run test:e2e -- --project=chromium    # all 46 browser tests, about 20 minutes
npm run test:analysis                     # the Python worker, after setup:analysis
```

The browser tests use the build that `npm run check` leaves in `dist/`, and they play songs with real key events. GitHub runs the check and the short browser tests on every push.

## Deploy

```sh
docker build --platform linux/amd64 -t keyboard-shredder .
docker run --rm --env-file .env -e SONG_DATA_DIR=/app/data -p 127.0.0.1:3000:3000 \
  --mount source=keyboard-shredder-data,target=/app/data keyboard-shredder
```

The live site runs this image on Railway, set up by `.railway/railway.ts`. Any host needs HTTPS, WebSocket upgrades on `/socket.io/` and a volume at `/app/data`. That volume holds the SQLite files and every generated track, so back it up.

`MAX_TRACKS_PER_USER` and `MAX_TRACKS_PER_DAY` limit how many tracks people can make in 24 hours. The defaults are 3 for each account and 20 in total.

## Limits

- It runs as one instance. Online games live in memory, so a restart ends them.
- Guitar controllers have only been tested with a simulated one, never a real guitar.
- Typing lessons and party mode need a physical keyboard. Songs, the tour and online games also work on a phone, with five touch pads.

## Music credits

[catalog/CREDITS.md](catalog/CREDITS.md) lists the recordings by other artists. Two are under Creative Commons licenses that ask for attribution (CC BY 4.0 and CC BY-SA 3.0), so keep that file and the credit shown with each song if you copy them.
