'use client';

import { useLocale, useTranslations } from 'next-intl';

/** What the certificate scale shows: a reference mark and where the player stands. */
const SCALE_MIN = 55;
const SCALE_MAX = 165;
/** A widely repeated, unverified estimate; shown as a rumour, never as a fact. */
const EINSTEIN = 160;

export const bandOf = (iq: number): 0 | 1 | 2 | 3 | 4 =>
  iq < 70 ? 0 : iq < 85 ? 1 : iq < 115 ? 2 : iq < 130 ? 3 : 4;

const pos = (v: number) =>
  ((Math.min(SCALE_MAX, Math.max(SCALE_MIN, v)) - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100;

/** The result as a certificate: frame, name, big score, a title, the scale, a fun line, a seal. */
export function IqCertificate({
  name,
  iq,
  low,
  high,
  percentile,
  date = new Date(),
}: {
  name: string;
  iq: number;
  low: number;
  high: number;
  percentile: number;
  date?: Date;
}) {
  const t = useTranslations('iq');
  const locale = useLocale();
  const band = bandOf(iq);
  const gap = EINSTEIN - iq;
  return (
    <section className="iq-cert" data-testid="iq-certificate" aria-label={t('cert.label')}>
      <div className="iq-cert-frame">
        <p className="iq-cert-kicker">DAVRA · {t('cert.kicker')}</p>
        <p className="iq-cert-lead">{t('cert.lead')}</p>
        <p className="iq-cert-name">{name}</p>
        <div className="iq-cert-score">
          <span className="iq-number" data-testid="iq-number">
            {iq}
          </span>
          <span className="iq-cert-unit">IQ</span>
        </div>
        <p className="iq-cert-title">{t(`cert.title.${band}`)}</p>
        <div className="iq-scale" aria-hidden="true">
          <div className="iq-scale-bar" />
          <span className="iq-scale-mark avg" style={{ left: `${pos(100)}%` }}>
            <i />
            <b>{t('cert.average')} 100</b>
          </span>
          <span className="iq-scale-mark me" style={{ left: `${pos(iq)}%` }}>
            <i />
            <b>
              {t('cert.you')} {iq}
            </b>
          </span>
          <span className="iq-scale-mark ein" style={{ left: `${pos(EINSTEIN)}%` }}>
            <i />
            <b>
              {t('cert.einstein')} ~{EINSTEIN}
            </b>
          </span>
        </div>
        <p className="iq-cert-fun" data-testid="iq-fun">
          {gap > 0 ? t('cert.funBelow', { gap }) : t('cert.funAbove', { gap: -gap })}{' '}
          {t(`cert.line.${band}`)}
        </p>
        <p className="iq-cert-meta">
          {t('range', { low, high })} · {t('percentile', { percent: percentile })}
        </p>
        <p className="iq-cert-date">{date.toLocaleDateString(locale)}</p>
        <span className="iq-seal" aria-hidden="true">
          ✦
        </span>
      </div>
    </section>
  );
}
