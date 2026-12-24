import { useEffect, type RefObject } from 'react';
import { finalScore } from '../../../shared/modifiers';
import { starProgress } from '../../../shared/rating';
import type { Chart } from '../../../shared/song';
import { wpm, type TypingChart } from '../../../shared/typing';
import { padFocus } from '../../game/gamepad';
import { beatPulse } from '../../game/render/beat';
import { Highway } from '../../game/render/highway';
import type { LaneLayout } from '../../game/render/types';
import { StageRenderer } from '../../game/render/stage';
import type { RunSetup } from '../../game/run';
import type { GameSession, Match, PlayerSetup } from '../../game/session';
import { sfx } from '../../game/sfx';
import type { ShredderHandle } from '../../game/test-handle';
import type { SaveData } from '../../../shared/progression';
import type { Settings } from '../../state/store';
import type { KeyboardHandle } from '../KeyboardGuide';
import type { HudHandle } from '../PlayerHud';
import { createPadPoller } from './use-pads';
import { renderRibbon } from './word-ribbon';

export const TUTORIAL_TIPS: [number, string][] = [
  [-4000, 'Gems slide down the neck. Press the matching key when a gem reaches its ring.'],
  [3500, 'Nice. Stay on the beat and the multiplier climbs: 2×, 3×, 4×.'],
  [9000, 'A long tail means hold the key until the tail ends.'],
  [15000, 'Good timing fills the amp. When it glows, press SPACE for double points.'],
  [22000, 'Watch the crowd meter. Clean playing keeps them cheering.'],
];

/** What the loop remembers from one frame to the next. A new session resets it; a rebuilt renderer does not. */
export type FrameMemory = {
  /** The score each HUD shows while it counts up to the real one. */
  shown: number[];
  /** The next typing event and the word it is in. */
  typing: { index: number; word: number };
  boostWasOn: boolean[];
};

type StageLoop = {
  canvas: RefObject<HTMLCanvasElement | null>;
  stage: RefObject<HTMLElement | null>;
  session: RefObject<GameSession | null>;
  rendererRef: RefObject<StageRenderer | null>;
  huds: RefObject<(HudHandle | null)[]>;
  starFills: RefObject<(HTMLElement | null)[]>;
  progress: RefObject<HTMLDivElement | null>;
  ribbon: RefObject<HTMLDivElement | null>;
  liveWpm: RefObject<HTMLElement | null>;
  versus: RefObject<HTMLDivElement | null>;
  keyboard: RefObject<KeyboardHandle | null>;
  matchRef: RefObject<Match | undefined>;
  opponentBoost: RefObject<number | null | undefined>;
  memory: RefObject<FrameMemory>;
  players: PlayerSetup[];
  layouts: LaneLayout[];
  chart: Chart;
  setup: RunSetup;
  typing: TypingChart | undefined;
  settings: Settings;
  equipped: SaveData['equipped'];
  callout: (text: string, kind?: string, player?: number) => void;
  setTip: (update: (previous: number) => number) => void;
};

/** Draws the stage and updates the HUD every frame. Refs in, DOM writes out: it sets no React state while playing. */
export function useStageLoop({
  canvas,
  stage,
  session,
  rendererRef,
  huds,
  starFills,
  progress,
  ribbon,
  liveWpm,
  versus,
  keyboard,
  matchRef,
  opponentBoost,
  memory,
  players,
  layouts,
  chart,
  setup,
  typing,
  settings,
  equipped,
  callout,
  setTip,
}: StageLoop) {
  useEffect(() => {
    if (!canvas.current || !session.current) return;
    const stageRenderer = new StageRenderer(canvas.current);
    stageRenderer.calm = settings.calm;
    const plainHits = !!typing && settings.typingWait;
    rendererRef.current = stageRenderer;
    const speed = settings.speed * (setup.mods.includes('hyperspeed') ? 0.58 : 1) * (typing ? 1.15 : 1);
    const game = session.current;
    stageRenderer.setHighways(
      players.map(
        (player, index) =>
          new Highway(game.scorings[index], player.events, layouts[index], {
            theme: equipped.highway,
            gem: equipped.gem,
            fx: equipped.fx,
            lookahead: speed,
            hidden: setup.mods.includes('hidden'),
            calm: settings.calm,
            plainHits,
          }),
      ),
    );
    const place = () => {
      stageRenderer.resize();
      stageRenderer.highways.forEach((highway, index) => huds.current[index]?.place(highway.x, highway.w));
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(canvas.current);
    let frame = 0;
    let lastStars = -1;
    const readPads = createPadPoller({ players, typing, stageRenderer, matchRef });
    const loop = () => {
      const current = session.current;
      if (!current) return;
      readPads(current);
      current.frame();
      const time = current.time();
      stageRenderer.highways.forEach((highway, index) => {
        if (highway.scoring !== current.scorings[index]) highway.reset(current.scorings[index], players[index].events);
        const scoring = current.scorings[index];
        const target = finalScore(scoring.score, setup.mods);
        memory.current.shown[index] += (target - memory.current.shown[index]) * 0.22;
        if (Math.abs(target - memory.current.shown[index]) < 1) memory.current.shown[index] = target;
        huds.current[index]?.update(scoring, time, memory.current.shown[index]);
        const boosting = scoring.boosting(time);
        if (memory.current.boostWasOn[index] && !boosting && current.state === 'playing') sfx.play('boost-off');
        memory.current.boostWasOn[index] = boosting;
        // In a duel, the other player's boost shakes your neck.
        const attacked =
          setup.party && !setup.party.coop
            ? current.scorings[1 - index]?.boosting(time)
            : !!opponentBoost.current && time < opponentBoost.current && time > 0;
        highway.wobble += ((attacked ? 1 : 0) - highway.wobble) * 0.12;
      });
      stageRenderer.mood += (current.scorings[0].crowd / 100 - stageRenderer.mood) * 0.05;
      stageRenderer.draw(chart, time);
      const lead = current.scorings[0];
      if (stage.current) {
        const boosting = lead.boosting(time);
        if ((stage.current.dataset.boost === 'on') !== boosting) stage.current.dataset.boost = boosting ? 'on' : 'off';
        const heat = lead.combo >= 30 ? 'max' : lead.combo >= 10 ? 'warm' : 'cool';
        if (stage.current.dataset.heat !== heat) stage.current.dataset.heat = heat;
      }
      const stars = starProgress(
        players.length > 1 && setup.party?.coop
          ? (current.scorings[0].rating + current.scorings[1].rating) / 2
          : lead.rating,
      );
      if (Math.abs(stars - lastStars) > 0.004) {
        if (
          Math.floor(stars) > Math.floor(lastStars) &&
          lastStars >= 0 &&
          current.state === 'playing' &&
          !setup.practice
        ) {
          sfx.play('star', { pitch: Math.floor(stars) * 2 });
          callout(`${Math.floor(stars)} ${Math.floor(stars) === 1 ? 'star' : 'stars'}`, 'star');
        }
        lastStars = stars;
        starFills.current.forEach((fill, index) =>
          fill?.style.setProperty('--fill', String(Math.max(0, Math.min(1, stars - index)))),
        );
      }
      if (stage.current && !settings.calm) stage.current.style.setProperty('--beat', beatPulse(chart, time).toFixed(2));
      if (progress.current)
        progress.current.style.setProperty(
          '--progress',
          String(Math.max(0, Math.min(1, current.rawTime() / chart.durationMs))),
        );
      if (versus.current && current.scorings[1]) {
        const byRating = !!setup.party?.difficulties && setup.party.difficulties[0] !== setup.party.difficulties[1];
        const a = byRating ? current.scorings[0].liveRating : current.scorings[0].score;
        const b = byRating ? current.scorings[1].liveRating : current.scorings[1].score;
        versus.current.style.setProperty('--lead', String(a + b ? a / (a + b) : 0.5));
      }
      if (typing) {
        const tracker = memory.current.typing;
        while (tracker.index < typing.events.length && lead.consumed.has(typing.events[tracker.index].id))
          tracker.index++;
        const upcoming = typing.events[tracker.index];
        keyboard.current?.setNext(upcoming && upcoming.timeMs - time < 2500 ? typing.keys[upcoming.lanes[0]] : null);
        const word = typing.words.findIndex(item => tracker.index <= item.last);
        if (ribbon.current && (word !== tracker.word || ribbon.current.dataset.at !== String(tracker.index))) {
          tracker.word = word;
          ribbon.current.dataset.at = String(tracker.index);
          renderRibbon(ribbon.current, typing, lead, tracker.index, word);
        }
        if (liveWpm.current && typing.events.length && current.state === 'playing') {
          const elapsed = current.wait ? current.lastKeyAt - current.firstKeyAt : time - typing.events[0].timeMs;
          liveWpm.current.textContent = String(Math.round(wpm(lead.hits, Math.max(1000, elapsed))));
        }
      }
      if (setup.tutorial && current.state === 'playing') {
        let index = -1;
        TUTORIAL_TIPS.forEach(([at], i) => {
          if (current.rawTime() >= at) index = i;
        });
        setTip(previous => (previous === index ? previous : index));
      }
      if (current.state === 'playing') sfx.crowd(Math.max(0, (lead.crowd - 55) / 45) * 0.5);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    const handle: ShredderHandle = { session: game, chart, players, typing };
    window.__shredder = handle;
    return () => {
      if (window.__shredder === handle) delete window.__shredder;
      cancelAnimationFrame(frame);
      observer.disconnect();
      rendererRef.current = null;
      padFocus.playing = false;
    };
    // oxlint-disable-next-line react/exhaustive-deps -- Only these rebuild the renderer.
  }, [
    players,
    layouts,
    chart,
    equipped.highway,
    equipped.gem,
    equipped.fx,
    settings.speed,
    settings.calm,
    setup,
    typing,
  ]);
}
