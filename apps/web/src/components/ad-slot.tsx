'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

interface Ad {
  campaignId: string;
  title: string;
  text: string;
  imageUrl?: string;
  hasLink: boolean;
}

const SESSION_KEY = 'davra.adSession';

/** A random id for this visit only; the server uses it to cap ads at two per session (TZ 5). */
function sessionId(): string {
  try {
    let id = window.sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = crypto.randomUUID();
      window.sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

/**
 * Sponsor ad slot (TZ 5). Always labelled as an advertisement; any failure renders nothing, so an ad
 * can never block the page.
 */
export function AdSlot({
  placement,
}: {
  placement: 'home' | 'game_start' | 'game_end' | 'prizes';
}) {
  const t = useTranslations('ads');
  const lang = useLocale();
  const [ad, setAd] = useState<Ad | null>(null);

  useEffect(() => {
    let cancelled = false;
    const query = new URLSearchParams({ placement, session: sessionId(), lang });
    fetch(`/api/v1/ads/slot?${query}`)
      .then((res) => (res.ok ? (res.json() as Promise<{ ad: Ad | null }>) : { ad: null }))
      .then((body) => !cancelled && setAd(body.ad))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [placement, lang]);

  if (!ad) return null;
  return (
    <aside className="card ad-slot" aria-label={t('label')} data-testid="ad-slot">
      <span className="ad-label">{t('label')}</span>
      <strong>{ad.title}</strong>
      <p>{ad.text}</p>
      {ad.hasLink && (
        <a
          href={`/api/v1/ads/c/${ad.campaignId}`}
          target="_blank"
          rel="sponsored noopener noreferrer"
        >
          {t('open')}
        </a>
      )}
    </aside>
  );
}
