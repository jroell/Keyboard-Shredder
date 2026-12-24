// What the results screen offers to do next.
import { DIFFICULTIES, difficultyNames } from '../../shared/difficulty';
import type { Song } from '../../shared/song';
import { isTourSongCleared, TOUR_TRACKS, type TourProgress } from '../../shared/tour';
import { TYPING_LESSONS, type TypingLesson } from '../../shared/typing';
import { songCleared, weakestSection, type RunResult, type RunSetup } from './run';

type NextStep = {
  label: string;
  action:
    | { type: 'play'; songId: string; setup: RunSetup }
    | { type: 'lesson'; lesson: TypingLesson }
    | { type: 'songs' };
};

export function nextStep(
  result: Pick<RunResult, 'summary' | 'outcome' | 'events' | 'scorings' | 'troubles'>,
  setup: RunSetup,
  songs: Pick<Song, 'id' | 'title'>[],
  tourProgress: TourProgress,
  durationMs: number,
): NextStep | undefined {
  const { summary } = result;
  const { songId } = summary;
  const play = (label: string, id: string, changes: Partial<RunSetup> = {}): NextStep => ({
    label,
    action: { type: 'play', songId: id, setup: { ...setup, ...changes } },
  });

  if (setup.practice) return undefined;
  if (setup.set) {
    const { set } = setup;
    const fromStart = { ...set, index: 0, score: 0, ratings: [], scores: [], weak: [] };
    if (summary.failed || !songCleared(summary)) return play('Restart the set', set.ids[0], { set: fromStart });
    if (set.index + 1 >= set.ids.length) return play('Play the set again', set.ids[0], { set: fromStart });
    const nextId = set.ids[set.index + 1];
    return play(`Next song: ${songs.find(song => song.id === nextId)?.title ?? 'next'}`, nextId, {
      set: {
        ...set,
        index: set.index + 1,
        score: set.score + summary.score,
        ratings: [...set.ratings, summary.rating],
        scores: [...(set.scores ?? []), summary.score],
        weak: [...(set.weak ?? []), weakestSection(result, durationMs)],
      },
    });
  }
  if (setup.tutorial) return { label: 'Pick a song', action: { type: 'songs' } };
  if (summary.failed && !setup.typing && !setup.party && !setup.daily && !setup.challenge) {
    const easier = DIFFICULTIES[DIFFICULTIES.indexOf(setup.difficulty) - 1];
    return easier
      ? play(`Try ${difficultyNames[easier]}`, songId, {
          difficulty: easier,
          mods: setup.mods.filter(id => id !== 'sudden'),
        })
      : undefined;
  }
  if (setup.tour) {
    const following = TOUR_TRACKS[TOUR_TRACKS.findIndex(track => track.id === songId) + 1];
    return following && isTourSongCleared(songId, tourProgress)
      ? play(`Next: ${following.title}`, following.id)
      : undefined;
  }
  if (setup.typing?.lesson) {
    const following = result.outcome.lesson?.passed
      ? TYPING_LESSONS[TYPING_LESSONS.findIndex(lesson => lesson.id === setup.typing!.lesson!.id) + 1]
      : undefined;
    return following ? { label: `Next: ${following.title}`, action: { type: 'lesson', lesson: following } } : undefined;
  }
  if (setup.mode === 'quickplay' && !summary.failed) {
    const following = songs[(songs.findIndex(song => song.id === songId) + 1) % songs.length];
    if (following && following.id !== songId) return play(`Next: ${following.title}`, following.id);
  }
  return undefined;
}
