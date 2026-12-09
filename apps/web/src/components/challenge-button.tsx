'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { challenge, duelFromSession, sendDuelInvite } from '@/lib/duel';
import { ErrorText } from './error-text';
import { useSession } from './session-provider';

/**
 * One tap after a finished round: the duel is made from that round (nobody plays twice), the share
 * sheet opens with the score in the invitation, and the page moves on to the duel.
 */
export function ChallengeButton({
  game,
  sessionId,
  params,
  score,
  label,
  hint,
  counted = true,
  primary = false,
  testId = 'challenge',
}: {
  game: 'iq' | 'blitz' | 'word_top';
  sessionId: string;
  params: Record<string, unknown>;
  score: number;
  label: string;
  hint?: string;
  /** False for a round that was not counted (flagged): a fresh duel is made and the creator plays it. */
  counted?: boolean;
  primary?: boolean;
  testId?: string;
}) {
  const t = useTranslations('duel');
  const router = useRouter();
  const { me, isMiniApp } = useSession();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const go = async () => {
    setError(null);
    setBusy(true);
    if (!counted) {
      await challenge(game, params, router.push, setError);
      setBusy(false);
      return;
    }
    try {
      const duel = await duelFromSession(sessionId, params);
      const text = t('shareScore', {
        name: me?.displayName ?? '',
        game: t(`games.${game}`),
        score,
      });
      await sendDuelInvite(duel.publicId, me?.publicId, text, isMiniApp);
      router.push(`/d/${duel.publicId}`);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={`button ${primary ? 'primary' : 'secondary'}`}
        data-testid={testId}
        disabled={busy}
        onClick={() => void go()}
      >
        {label}
      </button>
      {hint && <p className="hint">{hint}</p>}
      <ErrorText error={error} />
    </>
  );
}
