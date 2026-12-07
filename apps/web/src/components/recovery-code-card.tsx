'use client';

import { useTranslations } from 'next-intl';

/** Shows the recovery code once after it is created or rotated (TZ 3.1). */
export function RecoveryCodeCard({ code, onDone }: { code: string; onDone: () => void }) {
  const t = useTranslations('recovery');
  return (
    <section className="card" aria-labelledby="recovery-title">
      <h2 id="recovery-title">{t('title')}</h2>
      <p>{t('explain')}</p>
      <p className="code" data-testid="recovery-code">
        {code}
      </p>
      <button type="button" className="primary" onClick={onDone}>
        {t('saved')}
      </button>
    </section>
  );
}
