/** How early or late each hit landed, so a player can see whether to press sooner or later. */
export default function TimingChart({ offsets, windowMs }: { offsets: number[]; windowMs: number }) {
  const bins = 21;
  const counts = Array.from({ length: bins }, () => 0);
  for (const offset of offsets) {
    const index = Math.round(((Math.max(-windowMs, Math.min(windowMs, offset)) / windowMs + 1) / 2) * (bins - 1));
    counts[index]++;
  }
  const top = Math.max(...counts, 1);
  const mean = offsets.reduce((total, value) => total + value, 0) / offsets.length;
  const spread = Math.sqrt(offsets.reduce((total, value) => total + (value - mean) ** 2, 0) / offsets.length);
  const summary =
    Math.abs(mean) < 8
      ? 'right on the beat'
      : `${Math.abs(Math.round(mean))} ms ${mean < 0 ? 'early' : 'late'} on average`;
  return (
    <figure className="timing-chart">
      <figcaption>
        <strong>Timing</strong> You were {summary}, give or take {Math.round(spread)} ms.
      </figcaption>
      <div className="timing-bars" role="img" aria-label={`Hit timing spread. ${summary}.`}>
        {counts.map((count, index) => {
          const centre = (Math.abs(index - (bins - 1) / 2) / ((bins - 1) / 2)) * windowMs;
          return (
            <i
              key={index}
              data-tone={centre <= 45 ? 'perfect' : centre <= 80 ? 'great' : 'good'}
              style={{ height: `${Math.max(3, (100 * count) / top)}%` }}
            />
          );
        })}
      </div>
      <div className="timing-axis" aria-hidden="true">
        <span>Early</span>
        <span>On the beat</span>
        <span>Late</span>
      </div>
    </figure>
  );
}
