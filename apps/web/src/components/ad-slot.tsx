'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { getDeviceId } from '@/lib/storage';
import { currentTelegramWebApp } from '@/lib/telegram';

interface Ad {
  campaignId: string;
  title: string;
  text: string;
  imageUrl?: string;
  hasLink: boolean;
}

type Placement = 'home' | 'game_start' | 'game_end' | 'prizes' | 'author_return';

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
export function AdSlot({ placement }: { placement: Placement }) {
  const t = useTranslations('ads');
  const lang = useLocale();
  const [ad, setAd] = useState<Ad | null>(null);
  const [network, setNetwork] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const query = new URLSearchParams({
      placement,
      session: sessionId(),
      lang,
      visitor: getDeviceId(),
    });
    // Inside Telegram the web ad network is never shown; the server enforces this from the header.
    const headers: Record<string, string> = currentTelegramWebApp()?.initData
      ? { 'X-Davra-Surface': 'miniapp' }
      : {};
    fetch(`/api/v1/ads/slot?${query}`, { headers })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{ ad: Ad | null; network?: { url: string } | null }>)
          : { ad: null, network: null },
      )
      .then((body) => {
        if (cancelled) return;
        setAd(body.ad);
        setNetwork(body.network?.url ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [placement, lang]);

  if (!ad && network) {
    return (
      <aside className="card ad-slot" aria-label={t('label')} data-testid="ad-network">
        <span className="ad-label">{t('label')}</span>
        {/* No allow-same-origin: the network's page can neither read our storage nor our session. */}
        <iframe
          src={network}
          title={t('label')}
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          loading="lazy"
          width="100%"
          height="250"
        />
      </aside>
    );
  }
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
