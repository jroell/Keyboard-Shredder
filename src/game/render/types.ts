// How a neck is laid out and dressed.
export type LaneLayout = {
  columns: number;
  /** Visual column for a lane. -1 draws a bar across the whole neck (the space bar). */
  column: (lane: number) => number;
  color: (lane: number) => string;
  /** Text printed on the gem. Empty for plain gems. */
  gemLabel: (lane: number) => string;
  /** `unused` marks a ring no note in this chart uses. It is drawn faint and without its label. `hidden` leaves it out. */
  targets: { label: string; color: string; unused?: boolean; hidden?: boolean }[];
};

export type HighwayLook = {
  theme: string;
  gem: string;
  fx: string;
  lookahead: number;
  hidden: boolean;
  calm: boolean;
  /** Show a plain tick for hits, for modes that do not judge timing. */
  plainHits?: boolean;
  /** False leaves out the word over the neck, such as PERFECT. */
  showJudgement?: boolean;
};
