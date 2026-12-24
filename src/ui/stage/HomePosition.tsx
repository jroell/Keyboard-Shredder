import type { CSSProperties } from 'react';
import { FINGER_COLORS } from '../../game/themes';

/** Where the eight fingers rest. F and J have a small bump you can feel. */
export default function HomePosition() {
  const keys: [string, string][] = [
    ['A', 'L-pinky'],
    ['S', 'L-ring'],
    ['D', 'L-middle'],
    ['F', 'L-index'],
    ['J', 'R-index'],
    ['K', 'R-middle'],
    ['L', 'R-ring'],
    [';', 'R-pinky'],
  ];
  return (
    <figure className="home-position">
      <div>
        {keys.map(([label, finger], index) => (
          <kbd
            key={label}
            className={label === 'F' || label === 'J' ? 'bump' : ''}
            style={
              { '--lane': FINGER_COLORS[finger], marginRight: index === 3 ? '2.2rem' : undefined } as CSSProperties
            }
          >
            {label}
            <small>{finger.split('-')[1]}</small>
          </kbd>
        ))}
      </div>
      <p className="home-hands" aria-hidden="true">
        <span>Left hand</span>
        <span>Right hand</span>
      </p>
      <figcaption>
        Rest your left hand on A S D F and your right hand on J K L ;. Feel for the bumps on F and J. Thumbs rest on the
        space bar.
      </figcaption>
    </figure>
  );
}
