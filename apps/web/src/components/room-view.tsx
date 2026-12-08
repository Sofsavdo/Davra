'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { api, currentAccessToken } from '@/lib/api';
import { ErrorText } from './error-text';
import { LettersRound } from './letters-round';
import { NameStep } from './name-step';
import { QuizRound, type RoundAnswer, type RoundQuestion } from './quiz-round';
import { useSession } from './session-provider';
import { PageSkeleton } from './page-skeleton';

type Room = {
  code: string;
  game: 'blitz' | 'word_top' | string;
  phase: 'lobby' | 'countdown' | 'playing' | 'finished' | 'closed';
  startsAt: string | null;
  maxPlayers: number;
  members: {
    publicId: string;
    name: string;
    state: 'waiting' | 'playing' | 'done';
    score: number | null;
  }[];
  leaderboard: { rank: number; publicId: string; name: string; score: number }[];
  me: { isMember: boolean; isOwner: boolean; hasPlayed: boolean };
  canStart: boolean;
};

type Started = {
  sessionId: string;
  token: string;
  state: {
    durationSec: number;
    questions?: RoundQuestion[];
    letters?: string[];
    possible?: number;
  };
};

const POLL_MS = 4000;

/**
 * One live room (TZ 4.6). Actions go through REST; Socket.IO pushes the shared snapshot. The
 * snapshot carries no `me`, so the personal part is re-read from REST after every push.
 * While the socket is down the page polls, so a dropped connection never strands a player.
 */
export function RoomView({ code }: { code: string }) {
  const t = useTranslations('room');
  const { status, me } = useSession();
  const [room, setRoom] = useState<Room | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [round, setRound] = useState<Started | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const socket = useRef<Socket | null>(null);
  const connected = useRef(false);
  const playing = useRef(false);

  const load = useCallback(async () => {
    try {
      setRoom(await api<Room>('GET', `/rooms/${code}`));
    } catch {
      setMissing(true);
    }
  }, [code]);

  useEffect(() => {
    if (status === 'loading') return;
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [status, load]);

  // Live feed: join the room's channel on every (re)connect; fall back to polling meanwhile.
  useEffect(() => {
    if (status !== 'signed-in' || !room?.me.isMember) return;
    // WebSocket only: API replicas share rooms through the Redis adapter but not polling sessions
    // (no sticky routing). No trailing slash: Next.js would redirect `/api/socket.io/`.
    const s = io('/rooms', {
      path: '/api/socket.io',
      addTrailingSlash: false,
      transports: ['websocket'],
    });
    socket.current = s;
    const join = () => {
      connected.current = true;
      void s.emitWithAck('room:join', { code, token: currentAccessToken() });
    };
    s.on('connect', join);
    s.on('disconnect', () => {
      connected.current = false;
    });
    s.on('room:state', () => void load());
    const poll = setInterval(() => {
      if (!connected.current) void load();
    }, POLL_MS);
    return () => {
      clearInterval(poll);
      s.close();
    };
  }, [status, room?.me.isMember, code, load]);

  // Countdown clock.
  useEffect(() => {
    if (room?.phase !== 'countdown') return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [room?.phase]);

  const secondsLeft = room?.startsAt
    ? Math.max(0, Math.ceil((new Date(room.startsAt).getTime() - now) / 1000))
    : 0;

  const act = async (path: string) => {
    setError(null);
    try {
      setRoom(await api<Room>('POST', `/rooms/${code}/${path}`));
    } catch (e) {
      setError(e);
      void load();
    }
  };

  const play = useCallback(async () => {
    if (playing.current) return;
    playing.current = true;
    setError(null);
    try {
      const res = await api<{ session: Started; room: Room }>('POST', `/rooms/${code}/play`);
      setRound(res.session);
      setRoom(res.room);
    } catch (e) {
      setError(e);
    } finally {
      playing.current = false;
    }
  }, [code]);

  // Everybody starts at the same moment: when the countdown ends, play starts by itself.
  useEffect(() => {
    if (!room?.me.isMember || room.me.hasPlayed || round) return;
    const due = room.phase === 'playing' || (room.phase === 'countdown' && secondsLeft === 0);
    if (!due) return;
    const id = setTimeout(() => void play(), 0);
    return () => clearTimeout(id);
  }, [room, secondsLeft, round, play]);

  const complete = async (submission: unknown) => {
    if (!round) return;
    try {
      await api('POST', `/games/sessions/${round.sessionId}/complete`, {
        token: round.token,
        submission,
      });
    } catch (e) {
      setError(e);
    }
    setRound(null);
    await load();
  };

  if (missing) return <p className="card">{t('notFound')}</p>;
  if (!room) return <PageSkeleton />;

  if (round?.state.questions) {
    return (
      <QuizRound
        key={round.sessionId}
        questions={round.state.questions}
        durationSec={round.state.durationSec}
        onDone={(answers: RoundAnswer[]) => void complete({ answers })}
      />
    );
  }
  if (round?.state.letters) {
    return (
      <LettersRound
        key={round.sessionId}
        started={{
          state: {
            durationSec: round.state.durationSec,
            letters: round.state.letters,
            possible: round.state.possible ?? 0,
          },
        }}
        onDone={(words) => void complete({ words })}
      />
    );
  }

  return (
    <section className="card stack" data-testid="room" data-phase={room.phase}>
      <h1>{t('roomTitle', { code: room.code })}</h1>
      <p className="hint">{t(`games.${room.game}`)}</p>
      <ErrorText error={error} />

      {status === 'anonymous' && room.phase === 'lobby' && (
        <NameStep title={t('nameTitle')} submitLabel={t('nameSubmit')} onDone={() => void load()} />
      )}
      {status === 'signed-in' && !room.me.isMember && room.phase === 'lobby' && (
        <button
          type="button"
          className="primary"
          onClick={() => void act('join')}
          data-testid="room-join"
        >
          {t('join')}
        </button>
      )}
      {status === 'signed-in' &&
        !room.me.isMember &&
        room.phase !== 'lobby' &&
        room.phase !== 'closed' && (
          <button type="button" className="secondary" onClick={() => void act('join')}>
            {t('rejoin')}
          </button>
        )}

      <p>{t('members', { count: room.members.length, max: room.maxPlayers })}</p>
      <ul className="member-row" data-testid="room-members">
        {room.members.map((m) => (
          <li key={m.publicId} data-state={m.state}>
            <span className="avatar" aria-hidden="true">
              {m.name.trim().charAt(0).toUpperCase()}
            </span>
            <span className="member-name">
              {m.publicId === me?.publicId ? <strong>{m.name}</strong> : m.name}
            </span>
            <span className="chip muted">
              {t(`state.${m.state}`)}
              {m.score !== null && ` · ${m.score}`}
            </span>
          </li>
        ))}
      </ul>

      {room.phase === 'lobby' && room.me.isOwner && (
        <button
          type="button"
          className="primary"
          disabled={!room.canStart}
          onClick={() => void act('start')}
          data-testid="room-start"
        >
          {room.canStart ? t('start') : t('needTwo')}
        </button>
      )}
      {room.phase === 'lobby' && !room.me.isOwner && room.me.isMember && <p>{t('waitingOwner')}</p>}
      {room.phase === 'countdown' && (
        <p className="countdown" data-testid="room-countdown" aria-live="polite">
          {t('countdown', { seconds: secondsLeft })}
        </p>
      )}
      {room.phase === 'playing' && room.me.hasPlayed && <p>{t('waitingOthers')}</p>}
      {room.phase === 'closed' && <p>{t('closed')}</p>}

      {room.leaderboard.length > 0 && (
        <ol className="leaderboard" data-testid="room-board">
          {room.leaderboard.map((r, i) => (
            <li
              key={r.publicId}
              className={`${i < 3 ? `podium p${i + 1}` : ''}${r.publicId === me?.publicId ? ' me' : ''}`}
              aria-current={r.publicId === me?.publicId ? 'true' : undefined}
            >
              <span className="rank">{i + 1}</span>
              <span className="name">
                {r.publicId === me?.publicId ? <strong>{r.name}</strong> : r.name}
              </span>
              <span className="score">{r.score}</span>
            </li>
          ))}
        </ol>
      )}
      {room.phase === 'finished' && <p data-testid="room-finished">{t('finished')}</p>}

      {room.me.isMember && room.phase !== 'closed' && (
        <button type="button" className="link" onClick={() => void act('leave')}>
          {t('leave')}
        </button>
      )}
    </section>
  );
}
