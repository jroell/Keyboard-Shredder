import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { Crown, Handshake, Swords } from 'lucide-react';
import { badgeNames, palettes, type Duel, type LaneInput, type Reply } from '../../shared/duel';
import { DIFFICULTIES, difficultyNames } from '../../shared/difficulty';
import { gradeFor } from '../../shared/rating';
import { TOUR_TRACKS, TOUR_VENUES, tourStart } from '../../shared/tour';
import type { Difficulty } from '../../shared/song';
import { useApp } from '../state/app-context';
import { call, token } from '../lib/api';
import { loadRecording, type Recording } from '../lib/recording';
import { sfx } from '../game/sfx';
import { completeRun } from '../state/progress';
import { settingsStore, useCell } from '../state/store';
import { PlayerCard } from './PlayerCard';
import GameScreen from './stage/GameScreen';
import { Screen } from './common';

export default function Online({ invite, initialCoop }: { invite: string; initialCoop: boolean }) {
  const app = useApp();
  const [nextPick, setNextPick] = useState('');
  // Each player's best combo from the round before, so the next lobby and result can show their goal.
  const goal = useRef<{ round: string; combo: number; full: boolean } | null>(null);
  const lastGoal = useRef<{ combo: number; full: boolean } | null>(null);
  const settings = useCell(settingsStore);
  const [duel, setDuel] = useState<Duel>();
  const [slot, setSlot] = useState<number>();
  const [coop, setCoop] = useState(initialCoop);
  const [songId, setSongId] = useState('');
  const [level, setLevel] = useState<Difficulty>(settings.difficulty);
  const [track, setTrack] = useState<Recording>();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [syncing, setSyncing] = useState(true);
  const socket = useRef<Socket>(null);
  const roomId = useRef(invite);
  const serverOffset = useRef(0);
  const refresh = useRef(app.refreshProfile);
  refresh.current = app.refreshProfile;
  const awarded = useRef('');
  // When the shared start time falls on this page's clock, fixed when the server first announces it.
  const scheduled = useRef<{ epoch: number; perf: number }>(null);

  useEffect(() => {
    let active = true;
    const client = io({
      reconnectionAttempts: 8,
      transports: ['websocket'],
      auth: async callback => {
        try {
          callback({ token: await token() });
        } catch {
          callback({ token: '' });
        }
      },
    });
    socket.current = client;
    client.on('connect', async () => {
      setConnected(true);
      setSyncing(true);
      setError('');
      try {
        let best = Infinity;
        for (let i = 0; i < 5; i++) {
          const before = Date.now();
          const remote = (await client.timeout(2500).emitWithAck('clock')) as number;
          const after = Date.now();
          if (after - before < best) {
            best = after - before;
            serverOffset.current = remote - (before + after) / 2;
          }
        }
        if (active && roomId.current) await request(client, 'join-duel', roomId.current);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not join the game.');
      } finally {
        if (active) setSyncing(false);
      }
    });
    client.on('connect_error', (reason: Error) => {
      setConnected(false);
      setError(reason.message);
    });
    client.on('disconnect', () => setConnected(false));
    client.on('duel', (next: Duel) => {
      if (next.startAt && scheduled.current?.epoch !== next.startAt) {
        scheduled.current = {
          epoch: next.startAt,
          perf: performance.now() + next.startAt - Date.now() - serverOffset.current,
        };
      }
      setDuel(next);
      if (next.phase === 'finished') refresh.current();
    });
    client.on('duel-expired', () => {
      setDuel(undefined);
      setError('This game was not found or has ended.');
    });
    return () => {
      active = false;
      client.disconnect();
      socket.current = null;
    };
  }, []);

  async function request(client: Socket, event: string, ...args: unknown[]) {
    const reply = (await client.timeout(5000).emitWithAck(event, ...args)) as Reply;
    if (reply.error) throw new Error(reply.error);
    if (reply.id) {
      roomId.current = reply.id;
      setSlot(reply.slot);
      history.replaceState(null, '', `?duel=${reply.id}`);
    }
  }

  const activeId = duel?.id;
  const activeSongId = duel?.song.id;
  const fetchTrack = useRef(0);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!activeId) return;
    const serial = ++fetchTrack.current;
    loadRecording(call, `/duels/${activeId}`, `/duels/${activeId}/track`)
      .then(recording => {
        if (serial === fetchTrack.current) setTrack(recording);
      })
      .catch(() => {
        if (serial === fetchTrack.current) setError('Could not load the shared track. Try again.');
      });
    return () => {
      // oxlint-disable-next-line react/exhaustive-deps -- A request counter, not a rendered node.
      fetchTrack.current++;
    };
  }, [activeId, activeSongId, reload]);

  async function send(event: string, ...args: unknown[]) {
    if (!socket.current?.connected) throw new Error('Reconnecting to the game.');
    await request(socket.current, event, ...args);
  }
  function action(event: string, ...args: unknown[]) {
    setError('');
    sfx.play('ui-select');
    void send(event, ...args).catch(reason => setError(reason.message));
  }
  async function leave() {
    try {
      if (socket.current?.connected) await send('leave-duel');
      else if (roomId.current) await call(`/duels/${roomId.current}/leave`, { method: 'POST' });
    } catch {
      /* The room times out on its own. */
    } finally {
      app.go(initialCoop ? { name: 'tour' } : { name: 'menu' });
    }
  }
  const inviteLink = duel ? `${location.origin}${location.pathname}?duel=${duel.id}` : '';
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

  const cooperative = duel ? duel.mode === 'coop' : coop;
  const mixedDuel =
    !!duel && !cooperative && duel.players.length === 2 && duel.players[0].difficulty !== duel.players[1].difficulty;
  const team = duel?.coop;
  const nextSong = TOUR_TRACKS.find(item => item.id === team?.nextSongId);
  const venue = TOUR_VENUES.find(item => item.tracks.some(song => song.id === duel?.song.id));
  const partner = cooperative ? 'Teammate' : 'Opponent';
  const me = duel?.players.find(player => player.slot === slot);
  if (duel && me && duel.phase === 'finished') {
    if (goal.current?.round !== duel.round)
      lastGoal.current = goal.current ? { combo: goal.current.combo, full: goal.current.full } : null;
    // Final scores can arrive a moment after the phase changes, so the goal follows them.
    goal.current = {
      round: duel.round,
      combo: me.bestCombo,
      full: me.hits > 0 && me.accuracy === 100 && me.bestCombo >= me.hits,
    };
  }
  const other = duel?.players.find(player => player.slot !== slot);
  // Online games earn experience like any other run.
  useEffect(() => {
    if (!duel || duel.phase !== 'finished' || !me || awarded.current === duel.round) return;
    awarded.current = duel.round;
    // A reload of the finished room must not pay out the same round twice.
    try {
      const paid: string[] = JSON.parse(localStorage.getItem('ks:rounds') || '[]');
      if (paid.includes(duel.round)) return;
      localStorage.setItem('ks:rounds', JSON.stringify([...paid, duel.round].slice(-30)));
    } catch {
      /* Storage is optional. */
    }
    const won = cooperative ? !!team?.teamPassed : duel.winner === slot;
    sfx.play(won ? 'crowd-roar' : 'crowd-clap');
    const tally = {
      perfects: 0,
      greats: me.hits,
      goods: 0,
      misses: 0,
      wrongKeys: 0,
      total: Math.max(1, me.hits),
      bestCombo: me.bestCombo,
    };
    completeRun({
      songId: duel.song.id,
      mode: cooperative ? 'coop' : 'versus',
      difficulty: duel.difficulty,
      mods: [],
      score: me.score,
      rating: me.accuracy,
      stars: 0,
      grade: gradeFor(tally),
      perfects: 0,
      greats: me.hits,
      goods: 0,
      misses: 0,
      wrongKeys: 0,
      totalNotes: me.hits,
      bestCombo: me.bestCombo,
      fullCombo: false,
      failed: cooperative ? !team?.teamPassed : false,
      boostsUsed: 0,
      durationMs: duel.song.durationMs,
      won: !cooperative && won,
      genre: duel.song.genre,
    });
  }, [duel, me, cooperative, team, slot]);

  if (!duel) {
    return (
      <Screen
        title={coop ? 'Tour together' : 'Play online'}
        eyebrow="Send a link, play in sync"
        onBack={() => void leave()}
        className="online-screen"
      >
        {!connected && (
          <p role="status" className="muted">
            Connecting…{' '}
            <button className="link" onClick={() => socket.current?.connect()}>
              Retry
            </button>
          </p>
        )}
        {error && !invite && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {!invite && (
          <>
            <div className="party-modes" role="radiogroup" aria-label="Game type">
              <button
                role="radio"
                aria-checked={!coop}
                className={!coop ? 'on' : ''}
                onClick={() => {
                  sfx.play('ui-toggle');
                  setCoop(false);
                }}
              >
                <Swords aria-hidden="true" />
                <strong>Head-to-head</strong>
                <span>Same song, same beat. Highest score wins and earns badges.</span>
              </button>
              <button
                role="radio"
                aria-checked={coop}
                className={coop ? 'on' : ''}
                onClick={() => {
                  sfx.play('ui-toggle');
                  setCoop(true);
                }}
              >
                <Handshake aria-hidden="true" />
                <strong>Co-op tour</strong>
                <span>Play the tour together. Your points count toward one team target.</span>
              </button>
            </div>
            <div className="form-row">
              {!coop && (
                <label className="field">
                  Track
                  <select value={songId} onChange={event => setSongId(event.target.value)}>
                    <option value="">Choose a track</option>
                    {app.songs.map(song => (
                      <option key={song.id} value={song.id}>
                        {song.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="field">
                {coop ? 'Co-op difficulty' : 'Duel difficulty'}
                <select value={level} onChange={event => setLevel(event.target.value as Difficulty)}>
                  {DIFFICULTIES.map(item => (
                    <option key={item} value={item}>
                      {difficultyNames[item]}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="primary big"
                disabled={(!coop && !songId) || syncing || !connected}
                onClick={() =>
                  action('create-duel', coop ? { mode: 'coop', difficulty: level } : { songId, difficulty: level })
                }
              >
                Create invite
              </button>
            </div>
            <p className="muted">
              {!coop && !songId ? 'Choose a track to create the invite. ' : ''}You get a link to share. The game starts
              when both players press Ready.
            </p>
          </>
        )}
        {invite && !error && <p role="status">Joining the game…</p>}
        {invite && error && (
          <section className="panel notice">
            <h2>{/two players/.test(error) ? 'This game is full' : 'This invite did not work'}</h2>
            <p>
              {/two players/.test(error)
                ? 'Two players are already in this game.'
                : 'The game was not found or has ended.'}{' '}
              Ask your friend for a new link, or start your own game.
            </p>
            <button className="primary" onClick={() => app.go({ name: 'online', invite: '', coop: false })}>
              Start my own game
            </button>
          </section>
        )}
      </Screen>
    );
  }

  if (duel.phase === 'finished' || duel.phase === 'canceled') {
    const title =
      duel.phase === 'canceled'
        ? 'Game ended'
        : team
          ? team.teamPassed
            ? tourStart(team.progress)
              ? 'Song cleared'
              : 'Tour complete'
            : 'Target missed'
          : duel.winner === null
            ? 'Draw'
            : duel.winner === slot
              ? 'You won'
              : 'Your opponent won';
    return (
      <Screen title={title} eyebrow={duel.song.title} onBack={() => void leave()} className="online-screen">
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <section className="panel duel-finale" aria-live="polite">
          {team && (
            <p className="team-line">
              {team.teamScore.toLocaleString()} of {team.targetScore.toLocaleString()} team points
              {team.teamPassed && nextSong && <> · Next up {nextSong.title}</>}
            </p>
          )}
          <div className="party-results">
            {duel.players.map(player => (
              <div key={player.slot} className={!team && duel.winner === player.slot ? 'winner' : ''}>
                {!team && duel.winner === player.slot && <Crown aria-hidden="true" />}
                <PlayerCard profile={player.profile} />
                <span>{player.slot === slot ? 'You' : partner}</span>
                <strong>{mixedDuel ? `${player.rating.toFixed(1)}%` : player.score.toLocaleString()}</strong>
                <p>
                  {mixedDuel ? `timing rating · ${player.score.toLocaleString()} points · ` : ''}
                  {difficultyNames[player.difficulty]} · {player.hits} {player.hits === 1 ? 'note' : 'notes'} hit · Best
                  combo {player.bestCombo}
                </p>
              </div>
            ))}
          </div>
          {duel.reason && <p role="status">{duel.reason}</p>}
          {!cooperative && !!me?.profile.badges.length && (
            <p>Earned badges: {me.profile.badges.map(badge => badgeNames[badge]).join(', ')}</p>
          )}
          {duel.phase === 'finished' && (slot === duel.host || !nextSong) && (
            <button
              className="primary big"
              ref={node => node?.focus({ preventScroll: true })}
              disabled={duel.players.length < 2 || !duel.players.every(player => player.connected) || !connected}
              onClick={() => action(nextSong ? 'advance-coop' : 'rematch')}
            >
              {nextSong ? 'Continue tour' : cooperative ? 'Replay song' : 'Rematch'}
            </button>
          )}
          {duel.phase === 'finished' && slot !== duel.host && nextSong && (
            <p>The host chooses when to continue the tour.</p>
          )}
          {duel.phase === 'finished' && !cooperative && slot === duel.host && (
            <div className="form-row next-song">
              <label className="field">
                Or play a different song
                <select value={nextPick} onChange={event => setNextPick(event.target.value)}>
                  <option value="">Choose a track</option>
                  {app.songs
                    .filter(song => song.id !== duel.song.id && song.model === 'starter-setlist')
                    .map(song => (
                      <option key={song.id} value={song.id}>
                        {song.title}
                      </option>
                    ))}
                </select>
              </label>
              <button
                disabled={!nextPick || !duel.players.every(player => player.connected) || !connected}
                onClick={() => {
                  action('change-song', nextPick);
                  setNextPick('');
                }}
              >
                Play this next
              </button>
            </div>
          )}
          {duel.phase === 'finished' &&
            !cooperative &&
            slot === duel.host &&
            duel.suggestion &&
            duel.players[duel.suggestion.by] && (
              <p role="status">
                {duel.players[duel.suggestion.by].profile.name} suggests {duel.suggestion.title}.{' '}
                <button
                  onClick={() => action('change-song', duel.suggestion!.songId)}
                  disabled={!duel.players.every(player => player.connected) || !connected}
                >
                  Play {duel.suggestion.title}
                </button>
              </p>
            )}
          {duel.phase === 'finished' && !cooperative && slot !== duel.host && (
            <div className="form-row next-song">
              <label className="field">
                Suggest a different song
                <select value={nextPick} onChange={event => setNextPick(event.target.value)}>
                  <option value="">Choose a track</option>
                  {app.songs
                    .filter(song => song.id !== duel.song.id && song.model === 'starter-setlist')
                    .map(song => (
                      <option key={song.id} value={song.id}>
                        {song.title}
                      </option>
                    ))}
                </select>
              </label>
              <button
                disabled={!nextPick || !connected}
                onClick={() => {
                  action('suggest-song', nextPick);
                  setNextPick('');
                }}
              >
                Suggest it
              </button>
              {duel.suggestion && duel.suggestion.by === slot && (
                <p className="muted" role="status">
                  You suggested {duel.suggestion.title}. The host decides.
                </p>
              )}
            </div>
          )}
          {duel.phase === 'finished' && me && lastGoal.current && (
            <p className="goal" role="status">
              {(lastGoal.current.full ? me.bestCombo >= lastGoal.current.combo : me.bestCombo > lastGoal.current.combo)
                ? `Goal met: your best combo went from ${lastGoal.current.combo} to ${me.bestCombo}.`
                : `Goal missed: best combo ${me.bestCombo}, the target was ${lastGoal.current.full ? 'a full combo' : `over ${lastGoal.current.combo}`}.`}
            </p>
          )}
          {duel.phase === 'finished' && me && (
            <p className="muted">
              Next goal:{' '}
              {me.hits > 0 && me.bestCombo >= me.hits && me.accuracy === 100
                ? 'match your full combo'
                : `beat your ${me.bestCombo} combo`}
              .
            </p>
          )}
        </section>
      </Screen>
    );
  }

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
            <div className="duel-invite">
              {venue && <p className="muted">Tour venue: {venue.name}</p>}
              {duel.phase === 'lobby' && goal.current && (
                <p className="ready-goal">
                  Your goal: {goal.current.full ? 'match your full combo' : `beat your ${goal.current.combo} combo`}.
                </p>
              )}
              {team && duel.phase === 'lobby' && (
                <p className="ready-goal">Team target: {team.targetScore.toLocaleString()} points between you.</p>
              )}
              {slot === duel.host && duel.players.length < 2 && (
                <>
                  <label className="field">
                    Invite link
                    <input readOnly value={inviteLink} onFocus={event => event.target.select()} />
                  </label>
                  <button type="button" onClick={copy}>
                    Copy invite
                  </button>
                  <p role="status">{status}</p>
                </>
              )}
              {duel.phase === 'lobby' && (
                <label className="field">
                  Your difficulty
                  <select
                    value={me?.difficulty ?? duel.difficulty}
                    disabled={!!me?.ready}
                    onChange={event => action('duel-level', event.target.value)}
                  >
                    {DIFFICULTIES.map(item => (
                      <option key={item} value={item}>
                        {difficultyNames[item]}
                      </option>
                    ))}
                  </select>
                  <small>
                    {cooperative
                      ? 'Each player picks their own.'
                      : 'Each player picks their own. With different difficulties, the better timing rating wins.'}
                  </small>
                </label>
              )}
              <p>
                {duel.players.length < 2
                  ? `Waiting for ${cooperative ? 'a teammate' : 'an opponent'}…`
                  : duel.pickedBy !== undefined && duel.pickedBy !== slot && duel.players[duel.pickedBy]
                    ? `${duel.players[duel.pickedBy].profile.name} picked a new song: ${duel.song.title}. Ready up to start.`
                    : duel.rematchBy !== undefined && duel.rematchBy !== slot && duel.players[duel.rematchBy]
                      ? `${duel.players[duel.rematchBy].profile.name} asked for ${cooperative ? 'another go' : 'a rematch'}. Ready up to start.`
                      : 'Both players are here. Ready up to start.'}
              </p>
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
            </div>
          }
          match={{
            startAt: duel.startAt ? (scheduled.current?.perf ?? null) : null,
            ready: !!me?.ready,
            ampCharge: me?.ampCharge ?? 0,
            boostEndMs: me?.boostEndMs ?? null,
            combo: me?.combo ?? 0,
            onReady: () => send('duel-ready', true),
            onBoost: timeMs => {
              if (socket.current?.connected) socket.current.emit('duel-boost', timeMs);
            },
            onInput: (input: LaneInput) => {
              if (socket.current?.connected) socket.current.emit('duel-input', input);
            },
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
              <button
                onClick={() => {
                  setError('');
                  setReload(count => count + 1);
                }}
              >
                Retry track
              </button>
            </>
          )}
          <button onClick={() => void leave()}>Leave</button>
        </main>
      )}
      <div
        className={`duel-scoreboard duel-${duel.phase}`}
        aria-label={cooperative ? 'Team scoreboard' : 'Duel scoreboard'}
      >
        {duel.players.map(player => (
          <section key={player.slot} className="duel-player" data-you={player.slot === slot ? 'true' : undefined}>
            <PlayerCard profile={player.profile} />
            <p>
              {player.slot === slot ? 'You' : partner} ·{' '}
              {!player.connected
                ? 'Disconnected'
                : duel.phase === 'lobby'
                  ? player.ready
                    ? 'Ready'
                    : 'Getting ready'
                  : `${player.combo} combo`}
            </p>
            {mixedDuel && duel.phase !== 'lobby' ? (
              <>
                <strong>{player.rating.toFixed(1)}% timing</strong>
                <p>
                  {difficultyNames[player.difficulty]} · {player.score.toLocaleString()} pts
                </p>
              </>
            ) : (
              <>
                <strong>{player.score.toLocaleString()} pts</strong>
                <p>{difficultyNames[player.difficulty]}</p>
                {duel.phase !== 'lobby' && (
                  <p>{player.hits > 0 && player.accuracy === 0 ? '<1' : player.accuracy}% accuracy</p>
                )}
              </>
            )}
            {duel.phase === 'playing' && (
              <div className="duel-frets" aria-hidden="true">
                {(palettes[player.profile.palette] ?? palettes.Classic).map((color, lane) => (
                  <i
                    key={lane}
                    style={{ color }}
                    className={
                      player.strike?.lanes.includes(lane)
                        ? player.strike.missed
                          ? 'missed'
                          : 'active'
                        : player.frets.includes(lane)
                          ? 'active'
                          : ''
                    }
                  />
                ))}
              </div>
            )}
          </section>
        ))}
        {duel.players.length < 2 && (
          <section className="duel-player waiting">Waiting for {cooperative ? 'a teammate' : 'an opponent'}</section>
        )}
        {team && (
          <div className="team-target" aria-label="Team score">
            <strong>
              {team.teamScore.toLocaleString()} / {team.targetScore.toLocaleString()} team points
            </strong>
            <progress
              aria-label="Team target"
              value={Math.min(team.teamScore, team.targetScore)}
              max={team.targetScore}
            />
          </div>
        )}
      </div>
    </div>
  );
}
