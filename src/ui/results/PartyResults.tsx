import { Crown } from 'lucide-react';
import { difficultyNames } from '../../../shared/difficulty';
import { finalScore, type ModId } from '../../../shared/modifiers';
import type { Scoring } from '../../../shared/scoring';
import type { RunSetup } from '../../game/run';

type Props = {
  party: NonNullable<RunSetup['party']>;
  scorings: Scoring[];
  mods: ModId[];
  bot: boolean;
  /** Each seat's best streak from the round before a rematch. */
  goals?: number[];
  /** The two scores added up, counting up on screen. Shown in co-op. */
  teamScore: number;
};

/** With different difficulties a battle is decided on timing rating, so both players have a fair shot. */
export function partyStanding(party: RunSetup['party'], scorings: Scoring[]) {
  const fair = !!party?.difficulties && party.difficulties[0] !== party.difficulties[1] && !party.coop;
  const value = (index: number) => (fair ? scorings[index].rating : scorings[index].score);
  return { fair, value };
}

/** The two players side by side, with the winner crowned and a goal for the next round. */
export default function PartyResults({ party, scorings, mods, bot, goals, teamScore }: Props) {
  const { fair: fairParty, value: partyValue } = partyStanding(party, scorings);
  return (
    <div className="party-results">
      {scorings.map((scoring, index) => {
        const winner =
          !party.coop &&
          partyValue(0) !== partyValue(1) &&
          partyValue(index) === Math.max(partyValue(0), partyValue(1));
        return (
          <div key={index} className={winner ? 'winner' : ''}>
            {!party.coop &&
              (winner ? <Crown aria-hidden="true" /> : <span className="crown-space" aria-hidden="true" />)}
            <h2>{party.names[index]}</h2>
            <strong>
              {fairParty ? `${scoring.rating.toFixed(1)}%` : finalScore(scoring.score, mods).toLocaleString()}
            </strong>
            <p>
              {fairParty
                ? `timing rating · ${finalScore(scoring.score, mods).toLocaleString()} points`
                : `${Math.round(scoring.rating)}%`}
              {party.difficulties ? ` · ${difficultyNames[party.difficulties[index]]}` : ''} · best streak{' '}
              {scoring.bestCombo}
            </p>
            <p>
              {scoring.perfects} perfect · {scoring.misses} missed
            </p>
            {!bot && goals && !(index === 1 && party.cpu !== undefined) && (
              <p className="goal">
                {scoring.bestCombo > goals[index] || (scoring.misses === 0 && scoring.bestCombo >= goals[index])
                  ? `Goal met: best streak ${goals[index]} to ${scoring.bestCombo}`
                  : `Goal missed: best streak ${scoring.bestCombo}, the target was over ${goals[index]}`}
              </p>
            )}
            {!bot && !(index === 1 && party.cpu !== undefined) && (
              <p className="goal">
                Next round:{' '}
                {scoring.bestCombo > 0 && scoring.misses === 0 && scoring.bestCombo >= scoring.hits
                  ? 'match your full combo'
                  : scoring.bestCombo > 0
                    ? `beat your streak of ${scoring.bestCombo}`
                    : 'land your first streak'}
              </p>
            )}
          </div>
        );
      })}
      {party.coop && (
        <div className="team-total">
          <span>Team score</span>
          <strong>{teamScore.toLocaleString()}</strong>
        </div>
      )}
    </div>
  );
}
