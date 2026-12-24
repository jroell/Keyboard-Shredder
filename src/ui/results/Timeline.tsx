import { clock, SECTIONS, weakestSection, type RunResult } from '../../game/run';

/** The song cut into sections, colored by how many notes landed, with one click to practice a weak one. */
export default function Timeline({
  result,
  durationMs,
  names,
  onPractice,
}: {
  result: RunResult;
  durationMs: number;
  names: string[];
  onPractice: (practice: { startMs: number; endMs: number; rate: number }) => void;
}) {
  const size = durationMs / SECTIONS;
  const scoring = result.scorings[0];
  const sections = Array.from({ length: SECTIONS }, (_, index) => {
    const events = result.events.filter(event => event.timeMs >= index * size && event.timeMs < (index + 1) * size);
    const judged = events.filter(event => scoring.consumed.has(event.id));
    const hits = judged.filter(event => scoring.hitOffsets.has(event.id)).length;
    const slips = result.troubles.filter(
      item => item.kind !== 'miss' && item.timeMs >= index * size && item.timeMs < (index + 1) * size,
    ).length;
    return { total: events.length, judged: judged.length, hits, slips };
  });
  const weakest = weakestSection(result, durationMs);
  // Moments in the weakest section come first, then broken streaks, a few seconds apart.
  const inWorst = (timeMs: number) => Math.floor(timeMs / size) === weakest;
  const spots = [...result.troubles]
    .sort((a, b) => Number(inWorst(b.timeMs)) - Number(inWorst(a.timeMs)) || b.streak - a.streak || a.timeMs - b.timeMs)
    .filter((item, index, all) => all.findIndex(other => Math.abs(other.timeMs - item.timeMs) < 4000) === index)
    .slice(0, 4)
    .sort((a, b) => Number(inWorst(b.timeMs)) - Number(inWorst(a.timeMs)) || a.timeMs - b.timeMs);
  const label = { miss: 'missed note', stray: 'stray press', drop: 'hold let go early' };
  const cost = (section: (typeof sections)[number]) => section.judged - section.hits + section.slips;
  const clean = sections.every(section => section.hits === section.judged && !section.slips);
  return (
    <figure className="timeline">
      <figcaption>
        <strong>Song map</strong>{' '}
        {clean
          ? 'No section gave you trouble.'
          : `${sections.every(section => section.hits === 0) ? (sections.some(section => section.judged === 0) ? 'No notes were hit before the song ended.' : 'Every section was missed.') : sections.every(section => cost(section) === cost(sections[0])) ? 'Every section cost you about the same.' : `The ${names[weakest]} (section ${weakest + 1}) cost you the most.`} `}
        {!clean && (
          <>
            <span className="keyboard-only">Click</span>
            <span className="touch-only">Tap</span> any section to loop it slowly.
          </>
        )}
      </figcaption>
      <div className="timeline-row">
        {sections.map((section, index) => {
          const rate = section.judged ? section.hits / section.judged : null;
          return (
            <button
              key={index}
              type="button"
              data-tone={
                rate === null ? 'none' : rate >= 0.95 && !section.slips ? 'clean' : rate >= 0.75 ? 'ok' : 'rough'
              }
              title={
                section.judged
                  ? `${names[index]}: ${section.hits} of ${section.judged} notes hit`
                  : `${names[index]}: not reached`
              }
              aria-label={`Practice section ${index + 1}, ${names[index]}${section.judged ? `, ${section.hits} of ${section.judged} notes hit` : ''}`}
              onClick={() =>
                onPractice({ startMs: Math.round(index * size), endMs: Math.round((index + 1) * size), rate: 0.75 })
              }
            >
              <b>{index + 1}</b>
              <em>{names[index]}</em>
              <small>
                {section.judged ? `${section.hits}/${section.judged}${section.slips ? ` +${section.slips}` : ''}` : '·'}
              </small>
            </button>
          );
        })}
      </div>
      {spots.length > 0 && (
        <div className="trouble-spots">
          <span>Loop the exact spot:</span>
          {spots.map(spot => (
            <button
              key={spot.timeMs}
              type="button"
              title="Loops six seconds around this moment at 75% speed"
              onClick={() =>
                onPractice({
                  startMs: Math.max(0, Math.round(spot.timeMs - 3000)),
                  endMs: Math.min(durationMs, Math.round(spot.timeMs + 3000)),
                  rate: 0.75,
                })
              }
            >
              {clock(spot.timeMs)} {names[Math.min(names.length - 1, Math.floor(spot.timeMs / size))]}:{' '}
              {label[spot.kind]}
              {spot.streak >= 10 ? ` (ended a ${spot.streak} streak)` : ''}
            </button>
          ))}
        </div>
      )}
      <p className="timeline-key">
        Each box shows notes hit out of notes in that section. A plus counts stray presses and holds let go early.
      </p>
    </figure>
  );
}
