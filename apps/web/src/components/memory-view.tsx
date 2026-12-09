'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { AfterGame } from './after-game';
import { ErrorText } from './error-text';
import { useSession } from './session-provider';
import { PlayStage } from './play-stage';
import { haptic } from '@/lib/telegram';
import { PageSkeleton } from './page-skeleton';

/** Plain glyphs; the design pass (M12) replaces them with illustrated cards. */
const GLYPHS = ['★', '♥', '♦', '♣', '●', '▲', '■', '☀'];

interface Started {
  sessionId: string;
  token: string;
  state: { symbols: number[] };
}
interface Done {
  sessionId: string;
  score: number;
  suspicious: boolean;
  xpGranted: number;
  result: { matched: number; errors: number; complete: boolean };
}

/** MEMORY (TZ 4.7): find all pairs. The server replays every flip and computes the score. */
export function MemoryView() {
  const t = useTranslations('memory');
  const { status } = useSession();
  const [session, setSession] = useState<Started | null>(null);
  const [open, setOpen] = useState<number[]>([]);
  const [matched, setMatched] = useState<number[]>([]);
  const [outcome, setOutcome] = useState<Done | null>(null);
  const [error, setError] = useState<unknown>(null);
  const flips = useRef<number[]>([]);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const begin = async () => {
    setError(null);
    setOutcome(null);
    try {
      const s = await api<Started>('POST', '/games/memory/sessions', { params: {} });
      flips.current = [];
      setOpen([]);
      setMatched([]);
      setSession(s);
    } catch (e) {
      setError(e);
    }
  };

  const finish = async (s: Started) => {
    try {
      setOutcome(
        await api<Done>('POST', `/games/sessions/${s.sessionId}/complete`, {
          token: s.token,
          submission: { flips: flips.current },
        }),
      );
      setSession(null);
    } catch (e) {
      setError(e);
      setSession(null);
    }
  };

  const flip = (index: number) => {
    if (!session || busy.current || open.includes(index) || matched.includes(index)) return;
    const now = [...open, index];
    setOpen(now);
    haptic('select');
    if (now.length < 2) return;
    flips.current.push(now[0]!, now[1]!);
    const [a, b] = now as [number, number];
    if (session.state.symbols[a] === session.state.symbols[b]) {
      const all = [...matched, a, b];
      haptic('success');
      setMatched(all);
      setOpen([]);
      if (all.length === session.state.symbols.length) void finish(session);
      return;
    }
    busy.current = true;
    haptic('error');
    timer.current = setTimeout(() => {
      setOpen([]);
      busy.current = false;
    }, 700);
  };

  if (status === 'loading') return <PageSkeleton />;
  if (status === 'anonymous') {
    return (
      <div className="stack">
        <h1>{t('title')}</h1>
        <p>{t('needName')}</p>
        <Link className="button primary" href="/start">
          {t('signIn')}
        </Link>
      </div>
    );
  }

  if (session) {
    return (
      <PlayStage testId="memory-board">
        <p className="play-head">
          {t('progress', { done: matched.length / 2, total: session.state.symbols.length / 2 })}
        </p>
        <div className="memory-grid">
          {session.state.symbols.map((sym, i) => {
            const shown = open.includes(i) || matched.includes(i);
            return (
              <button
                key={i}
                type="button"
                className={`memory-card${shown ? ' open' : ''}${matched.includes(i) ? ' matched' : ''}`}
                aria-label={shown ? GLYPHS[sym] : t('hidden')}
                data-testid={`memory-card-${i}`}
                onClick={() => flip(i)}
              >
                {shown ? GLYPHS[sym] : '?'}
              </button>
            );
          })}
        </div>
      </PlayStage>
    );
  }

  if (outcome) {
    return (
      <div className="stack" data-testid="memory-result">
        <h1>{t('resultTitle')}</h1>
        <p>{t('score', { score: outcome.score })}</p>
        <p>{t('errors', { count: outcome.result.errors })}</p>
        {outcome.suspicious ? (
          <p className="hint">{t('notCounted')}</p>
        ) : (
          <p className="hint">{t('xp', { xp: outcome.xpGranted })}</p>
        )}
        <button type="button" className="button primary" onClick={() => setOutcome(null)}>
          {t('again')}
        </button>
        {!outcome.suspicious && (
          <Link
            className="button secondary"
            href={`/cards?kind=result&session=${outcome.sessionId}`}
          >
            {t('makeCard')}
          </Link>
        )}
        <AfterGame current="memory" />
      </div>
    );
  }

  return (
    <div className="stack">
      <h1>{t('title')}</h1>
      <p>{t('intro')}</p>
      <ErrorText error={error} />
      <button
        type="button"
        className="button primary"
        data-testid="memory-start"
        onClick={() => void begin()}
      >
        {t('start')}
      </button>
    </div>
  );
}
