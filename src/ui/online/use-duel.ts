// The connection to one online game: the room's state, the shared track, the actions and the reward.
import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Duel, LaneInput, Reply } from '../../../shared/duel';
import { duelPath } from '../../../shared/routes';
import { gradeFor } from '../../../shared/rating';
import { call, token } from '../../lib/api';
import { loadRecording, type Recording } from '../../lib/recording';
import { sfx } from '../../game/sfx';
import { completeRun } from '../../state/progress';
import { useApp } from '../../state/app-context';

export function useDuel(invite: string, initialCoop: boolean) {
  const app = useApp();
  // Each player's best combo from the round before, so the next lobby and result can show their goal.
  const goal = useRef<{ round: string; combo: number; full: boolean } | null>(null);
  const lastGoal = useRef<{ combo: number; full: boolean } | null>(null);
  const [duel, setDuel] = useState<Duel>();
  const [slot, setSlot] = useState<number>();
  const [track, setTrack] = useState<Recording>();
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  /** True once nothing will connect again unless the player asks. */
  const [lost, setLost] = useState(false);
  const [syncing, setSyncing] = useState(true);
  const socket = useRef<Socket>(null);
  const roomId = useRef(invite);
  const inRoom = useRef(false);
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
    client.io.on('reconnect_failed', () => setLost(true));
    client.on('connect', async () => {
      setLost(false);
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
        if (active) {
          setSyncing(false);
          // Only now, back in the room, will the server accept this player's actions.
          setConnected(client.connected);
        }
      }
    });
    // A client is inactive after the server itself closes or refuses the connection. It does not try again then.
    client.on('connect_error', (reason: Error) => {
      setConnected(false);
      if (!client.active) setLost(true);
      // In a game, a network failure has its own notice, and the transport's words mean nothing to a player.
      if (!client.active || !inRoom.current) setError(reason.message);
    });
    client.on('disconnect', () => {
      setConnected(false);
      if (!client.active) setLost(true);
    });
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
      client.off();
      client.io.off('reconnect_failed');
      // The browser's Back button leaves the game too. A reload does not run this, so it can rejoin.
      // The server drops a message that arrives together with the disconnect, so wait for its answer.
      if (inRoom.current && client.connected) client.timeout(2000).emit('leave-duel', () => client.disconnect());
      else client.disconnect();
      socket.current = null;
    };
  }, []);

  async function request(client: Socket, event: string, ...args: unknown[]) {
    const reply = (await client.timeout(5000).emitWithAck(event, ...args)) as Reply;
    if (reply.error) throw new Error(reply.error);
    if (reply.id) {
      roomId.current = reply.id;
      inRoom.current = true;
      setSlot(reply.slot);
      history.replaceState(history.state, '', duelPath(reply.id));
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
    if (!socket.current?.connected)
      throw new Error(lost ? 'Press Reconnect to get back into the game.' : 'Reconnecting to the game.');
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
      app.back(initialCoop ? { name: 'tour' } : { name: 'menu' });
    }
  }
  const cooperative = duel?.mode === 'coop';
  const team = duel?.coop;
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

  return {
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
    reconnect: () => {
      setLost(false);
      socket.current?.connect();
    },
    reloadTrack: () => {
      setError('');
      setReload(count => count + 1);
    },
    boost: (timeMs: number) => {
      if (socket.current?.connected) socket.current.emit('duel-boost', timeMs);
    },
    input: (input: LaneInput) => {
      if (socket.current?.connected) socket.current.emit('duel-input', input);
    },
    /** The server's shared start time on this page's clock, or null before it is set. */
    startPerf: duel?.startAt ? (scheduled.current?.perf ?? null) : null,
  };
}
