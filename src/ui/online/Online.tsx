import { useState } from 'react';
import { duelPath } from '../../../shared/routes';
import type { Difficulty } from '../../../shared/song';
import { useApp } from '../../state/app-context';
import { settingsStore, useCell } from '../../state/store';
import GameScreen from '../stage/GameScreen';
import DuelFinale from './DuelFinale';
import DuelScoreboard from './DuelScoreboard';
import OnlineLobby from './OnlineLobby';
import OnlineSetup from './OnlineSetup';
import { useDuel } from './use-duel';

export default function Online({ invite, initialCoop }: { invite: string; initialCoop: boolean }) {
  const { songs } = useApp();
  const [nextPick, setNextPick] = useState('');
  const settings = useCell(settingsStore);
  const [coop, setCoop] = useState(initialCoop);
  const [songId, setSongId] = useState('');
  const [level, setLevel] = useState<Difficulty>(settings.difficulty);
  const [status, setStatus] = useState('');
  const {
    duel,
    slot,
    me,
    other,
    track,
    error,
    connected,
    lost,
    syncing,
    goal,
    lastGoal,
    send,
    action,
    leave,
    reconnect,
    reloadTrack,
    boost,
    input,
    startPerf,
  } = useDuel(invite, initialCoop);
  const inviteLink = duel ? location.origin + duelPath(duel.id) : '';
  function copy() {
    if (!navigator.clipboard) {
      setStatus('Select and copy the invite link.');
      return;
    }
    void navigator.clipboard
      .writeText(inviteLink)
      .then(() => setStatus('Invite copied. Send it to your friend.'))
      .catch(() => setStatus('Select and copy the invite link.'));
  }

  if (!duel) {
    return (
      <OnlineSetup
        invite={invite}
        coop={coop}
        setCoop={setCoop}
        songId={songId || songs[0]?.id || ''}
        setSongId={setSongId}
        level={level}
        setLevel={setLevel}
        connected={connected}
        syncing={syncing}
        error={error}
        onBack={() => void leave()}
        onRetry={reconnect}
        onCreate={request => action('create-duel', request)}
      />
    );
  }

  const connection = !connected && (
    <div className="toast error" role={lost ? 'alert' : 'status'}>
      {lost ? (
        <>
          Connection to the game lost.
          <button className="link" onClick={reconnect}>
            Reconnect
          </button>
        </>
      ) : (
        'Reconnecting to the game…'
      )}
    </div>
  );

  if (duel.phase === 'finished' || duel.phase === 'canceled') {
    return (
      <>
        <DuelFinale
          duel={duel}
          slot={slot}
          connected={connected}
          error={error}
          lastGoal={lastGoal.current}
          nextPick={nextPick}
          setNextPick={setNextPick}
          action={action}
          onBack={() => void leave()}
        />
        {connection}
      </>
    );
  }

  const cooperative = duel.mode === 'coop';
  return (
    <div className="online-stage" data-phase={duel.phase}>
      {track?.song.id === duel.song.id ? (
        <GameScreen
          key={`${duel.round ?? duel.id}:${me?.difficulty ?? ''}`}
          recording={track}
          setup={{ mode: cooperative ? 'coop' : 'versus', difficulty: me?.difficulty ?? duel.difficulty, mods: [] }}
          onExit={() => void leave()}
          opponentBoostUntil={cooperative ? null : (other?.boostEndMs ?? null)}
          readyExtra={
            <OnlineLobby
              duel={duel}
              slot={slot}
              goal={goal.current}
              inviteLink={inviteLink}
              status={status}
              error={error}
              onCopy={copy}
              onLevel={value => action('duel-level', value)}
            />
          }
          match={{
            startAt: startPerf,
            ready: !!me?.ready,
            ampCharge: me?.ampCharge ?? 0,
            boostEndMs: me?.boostEndMs ?? null,
            combo: me?.combo ?? 0,
            onReady: () => send('duel-ready', true),
            onBoost: boost,
            onInput: input,
          }}
        />
      ) : (
        <main className="screen">
          <p role="status" className="loading-line">
            Loading the shared track…
          </p>
          {error && (
            <>
              <p role="alert" className="error">
                {error}
              </p>
              <button onClick={reloadTrack}>Retry track</button>
            </>
          )}
          <button onClick={() => void leave()}>Leave</button>
        </main>
      )}
      <DuelScoreboard duel={duel} slot={slot} />
      {connection}
    </div>
  );
}
