'use client';

import { pickName } from '@/lib/names';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { HERO_ROUTES, type Season, seasonsApi } from '@/lib/seasons';

/** Loads the running season once; a failure just means "no season" (never blocks a page). */
export function useSeason(): Season | null {
  const [season, setSeason] = useState<Season | null>(null);
  useEffect(() => {
    let alive = true;
    seasonsApi.current().then(
      (r) => alive && setSeason(r.season),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);
  return season;
}

/** Home banner: the running season, its skin and its hero mechanic (TZ 2.3). */
export function SeasonBanner() {
  const t = useTranslations('season');
  const locale = useLocale();
  const season = useSeason();
  if (!season) return null;
  const name = pickName(season.names, locale);
  const skin = season.skin;
  const href = season.heroGame ? HERO_ROUTES[season.heroGame] : undefined;
  return (
    <section
      className="card stack"
      data-testid="season-banner"
      data-season={season.code}
      style={
        skin
          ? {
              background: `linear-gradient(color-mix(in srgb, var(--card) 84%, transparent), color-mix(in srgb, var(--card) 84%, transparent)), linear-gradient(135deg, ${skin.from}, ${skin.to})`,
              color: 'var(--fg)',
            }
          : undefined
      }
    >
      <h2>{t('banner', { name })}</h2>
      {skin && <p aria-hidden="true">{skin.elements.join(' ')}</p>}
      {href && (
        <Link className="button secondary" href={href} data-testid="season-hero">
          {t('hero')}
        </Link>
      )}
      <Link className="link" href={`/recap/${season.code}`} data-testid="season-recap-link">
        {t('recapLink')}
      </Link>
    </section>
  );
}
