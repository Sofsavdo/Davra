'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

interface PublicStats {
  players: number;
  fromInstagram: number;
  recent: { name: string; at: string }[];
}

/** Home-page social proof (TZ 2.2). Best effort: renders nothing while loading or on any error. */
export function SocialProof() {
  const t = useTranslations('home');
  const [stats, setStats] = useState<PublicStats | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/v1/stats/public')
      .then((r) => (r.ok ? (r.json() as Promise<PublicStats>) : null))
      .then((s) => alive && setStats(s))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (!stats || stats.players === 0) return null;
  return (
    <section className="stack" data-testid="social-proof">
      <p>{t('proofPlayers', { count: stats.players })}</p>
      {stats.fromInstagram > 0 && <p>{t('proofInstagram', { count: stats.fromInstagram })}</p>}
      {stats.recent.length > 0 && (
        <>
          <h2>{t('proofRecent')}</h2>
          <ul className="list">
            {stats.recent.map((r) => (
              <li key={`${r.name}-${r.at}`}>{r.name}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
