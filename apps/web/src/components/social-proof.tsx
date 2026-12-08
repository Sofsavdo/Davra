'use client';

import { useTranslations } from 'next-intl';
import { usePublicStats } from '@/lib/queries';

/** Home-page social proof (TZ 2.2). Best effort: renders nothing while loading or on any error (shared cache). */
export function SocialProof() {
  const t = useTranslations('home');
  const stats = usePublicStats().data;

  if (!stats || stats.players === 0) return null;
  return (
    <section className="proof" data-testid="social-proof">
      <ul className="proof-chips">
        <li className="chip">{t('proofPlayers', { count: stats.players })}</li>
        {stats.fromInstagram > 0 && (
          <li className="chip warning">{t('proofInstagram', { count: stats.fromInstagram })}</li>
        )}
      </ul>
      {stats.recent.length > 0 && (
        <>
          <h2>{t('proofRecent')}</h2>
          <ul className="proof-chips">
            {stats.recent.map((r) => (
              <li key={`${r.name}-${r.at}`} className="chip muted">
                {r.name}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
