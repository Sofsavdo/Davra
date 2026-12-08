'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';

/**
 * Optional one-time Instagram offer (TZ 5.1). A follow cannot be verified, so "Continue" appears
 * after the link is opened and nothing is rewarded. Any failure just lets the person continue.
 */
export function InstagramStep({ url, onDone }: { url: string; onDone(): void }) {
  const t = useTranslations('instagram');
  const [clicked, setClicked] = useState(false);

  function open() {
    window.open(url, '_blank', 'noopener');
    setClicked(true);
    void api('POST', '/instagram-offer/click').catch(() => undefined);
  }

  return (
    <section className="card stack" data-testid="instagram-step">
      <h2>{t('title')}</h2>
      <p>{t('hint')}</p>
      <button type="button" className="secondary" onClick={open} data-testid="instagram-open">
        {t('follow')}
      </button>
      {clicked && (
        <button type="button" className="primary" onClick={onDone} data-testid="instagram-continue">
          {t('continue')}
        </button>
      )}
    </section>
  );
}
