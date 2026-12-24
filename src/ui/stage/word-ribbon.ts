import type { Scoring } from '../../../shared/scoring';
import { charFor, type TypingChart } from '../../../shared/typing';

/** Rewrites the ribbon with the current word and the three after it. The frame loop owns this element. */
export function renderRibbon(host: HTMLElement, typing: TypingChart, scoring: Scoring, index: number, word: number) {
  host.textContent = '';
  if (word < 0) return;
  for (let offset = 0; offset < 4; offset++) {
    const item = typing.words[word + offset];
    if (!item) break;
    const span = document.createElement('span');
    span.className = offset === 0 ? 'word current' : 'word';
    for (let i = item.first; i <= item.last; i++) {
      const letter = document.createElement('b');
      const event = typing.events[i];
      letter.textContent = charFor(typing.keys[event.lanes[0]]);
      if (scoring.hitOffsets.has(event.id)) letter.className = 'ok';
      else if (scoring.consumed.has(event.id)) letter.className = 'no';
      else if (i === index) letter.className = 'at';
      span.append(letter);
    }
    host.append(span);
  }
}
