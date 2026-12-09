'use client';

import { Crown, Mail, Plus, Trophy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { meApi } from '@/lib/api';
import { botLink } from '@/lib/share-link';
import { currentTelegramWebApp } from '@/lib/telegram';
import { useSession } from './session-provider';
import { AdSlot } from './ad-slot';
import { type Climber, MountainScene } from './mountain-scene';
import { bizApi, type Leaderboard, type MyResult, type RecapItem } from '@/lib/biz';

/** Leaderboard with the top 3 as a podium (TZ 4.1). */
export function LeaderboardList({
  publicId,
  refreshKey,
}: {
  publicId: string;
  refreshKey?: unknown;
}) {
  const t = useTranslations('quiz');
  const [board, setBoard] = useState<Leaderboard | null>(null);

  useEffect(() => {
    let cancelled = false;
    bizApi
      .leaderboard(publicId)
      .then((b) => !cancelled && setBoard(b))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [publicId, refreshKey]);

  if (!board || board.entries.length === 0) return null;
  return (
    <section className="stack" aria-label={t('leaderboard')}>
      <h2>{t('leaderboard')}</h2>
      <div className="podium-visual" aria-hidden="true">
        {[2, 1, 3].map((rank) => {
          const e = board.entries.find((x) => x.rank === rank);
          if (!e) return <span key={rank} />;
          return (
            <div key={rank} className={`step p${rank}`}>
              {rank === 1 && <Crown size={22} className="crown" />}
              <span className="avatar">{e.displayName.trim().charAt(0).toUpperCase()}</span>
              <span className="pname">{e.displayName}</span>
              <span className="block">{rank}</span>
            </div>
          );
        })}
      </div>
      <ol className="leaderboard" data-testid="leaderboard">
        {board.entries.map((e) => (
          <li
            key={`${e.rank}-${e.displayName}`}
            className={`${e.rank <= 3 ? `podium p${e.rank}` : ''}${e.isMe ? ' me' : ''}`}
          >
            <span className="rank">{e.rank}</span>
            <span className="name">
              {e.displayName}
              {e.isMe && ` (${t('you')})`}
            </span>
            <span className="score">
              {t('score', { score: e.score, total: board.questionCount })}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** "What the author really picked": shown only after the friend's single attempt is stored. */
function Recap({ publicId, authorName }: { publicId: string; authorName: string }) {
  const t = useTranslations('quiz');
  const [items, setItems] = useState<RecapItem[]>([]);
  useEffect(() => {
    let alive = true;
    bizApi.myRecap(publicId).then(
      (r) => alive && setItems(r),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [publicId]);
  if (items.length === 0) return null;
  return (
    <section className="card stack" data-testid="recap">
      <h2>{t('recapTitle', { name: authorName })}</h2>
      <ol className="recap-list">
        {items.map((it) => {
          const real = it.options[it.authorChoice];
          const mine = it.options[it.myChoice];
          return (
            <li key={it.position} className={it.hit ? 'hit' : 'miss'}>
              <p className="recap-q">{it.text}</p>
              <p>
                <span aria-hidden="true">{real?.emoji}</span> {real?.label}
              </p>
              <p className="hint">
                {it.hit
                  ? t('recapHit')
                  : `${t('recapYou')}: ${mine?.emoji ?? ''} ${mine?.label ?? ''}`}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * Web visitors have no Telegram chat with the bot, so they cannot find their way back: one tap opens
 * the bot (its Start button follows). In the Mini App the bot is already there, so the person is
 * asked once to let it write to them instead.
 */
function OpenBotCard({ publicId }: { publicId: string }) {
  const t = useTranslations('quiz');
  const { isMiniApp, me } = useSession();
  useEffect(() => {
    if (!isMiniApp || sessionStorage.getItem('davra.writeAccessAsked')) return;
    sessionStorage.setItem('davra.writeAccessAsked', '1');
    currentTelegramWebApp()?.requestWriteAccess?.((granted) => {
      if (granted) void meApi.writeAccess().catch(() => undefined);
    });
  }, [isMiniApp]);
  if (isMiniApp) return null;
  return (
    <section className="card stack" data-testid="open-bot-card">
      <h2>{t('botTitle')}</h2>
      <p className="hint">{t('botText')}</p>
      <a
        className="button secondary"
        href={botLink('quiz', publicId, me?.publicId, 'other')}
        target="_blank"
        rel="noopener noreferrer"
        data-testid="open-bot"
      >
        {t('botButton')}
      </a>
    </section>
  );
}

/**
 * A friend's result: the step ladder rises one step per correct answer, 10/10 at the top (TZ 4.1),
 * then "test your friends" as the single main button right under the score (TZ 2.2), then the
 * secret letter, the recap and the full ranking.
 */
export function ResultView({
  publicId,
  result,
  authorName,
  letterBoxId,
}: {
  publicId: string;
  result: MyResult;
  authorName: string;
  letterBoxId?: string | null;
}) {
  const t = useTranslations('quiz');
  const [climbers, setClimbers] = useState<Climber[]>([]);
  useEffect(() => {
    let alive = true;
    bizApi.leaderboard(publicId).then(
      (b) => {
        if (!alive) return;
        setClimbers(
          b.entries.map((e) => ({
            name: e.displayName,
            ratio: b.questionCount > 0 ? e.score / b.questionCount : 0,
            isMe: e.isMe,
          })),
        );
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [publicId]);
  return (
    <div className="stack">
      <section className="card stack" data-testid="result">
        <Trophy className="result-trophy" size={56} aria-hidden="true" />
        <p className="score-big">{t('score', { score: result.score, total: result.total })}</p>
        <p>{t('rank', { rank: result.rank })}</p>
        <p className="verdict" data-testid="verdict">
          {result.score / Math.max(1, result.total) >= 0.8
            ? t('verdictHigh')
            : result.score / Math.max(1, result.total) >= 0.5
              ? t('verdictMid')
              : t('verdictLow')}
        </p>
        <MountainScene
          owner={authorName}
          placed={result.total}
          total={result.total}
          climbers={climbers}
        />
      </section>
      <section className="challenge-card" data-testid="challenge-card">
        <h2>{t('challengeTitle')}</h2>
        <Link className="button" href="/create" data-testid="create-yours">
          <Plus size={18} aria-hidden="true" /> {t('createYours')}
        </Link>
      </section>
      {letterBoxId && (
        <section className="card stack" data-testid="write-letter-card">
          <h2>{t('writeLetterTitle', { name: authorName })}</h2>
          <p className="hint">{t('writeLetterHint', { name: authorName })}</p>
          <Link
            className="button secondary"
            href={`/l/${letterBoxId}?src=quiz_result`}
            data-testid="write-letter"
          >
            <Mail size={18} aria-hidden="true" /> {t('writeLetterButton')}
          </Link>
        </section>
      )}
      <OpenBotCard publicId={publicId} />
      <Recap publicId={publicId} authorName={authorName} />
      <LeaderboardList publicId={publicId} />
      <AdSlot placement="game_end" />
    </div>
  );
}
