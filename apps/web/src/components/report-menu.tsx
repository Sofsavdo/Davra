'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { REPORT_REASONS, type ReportReason } from '@/lib/letters';
import { ErrorText } from './error-text';

/** Reason picker for "Report" (TZ 7.1); the caller performs the actual API call. */
export function ReportMenu({
  onReport,
  onBlock,
}: {
  onReport(reason: ReportReason): Promise<void>;
  onBlock?: () => Promise<void>;
}) {
  const t = useTranslations('moderation');
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<'report' | 'block' | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function run(kind: 'report' | 'block', action: () => Promise<void>) {
    setError(null);
    try {
      await action();
      setDone(kind);
      setOpen(false);
    } catch (e) {
      setError(e);
    }
  }

  if (done) return <p className="hint">{t(done === 'report' ? 'reported' : 'blocked')}</p>;
  if (!open) {
    return (
      <button
        type="button"
        className="link"
        onClick={() => setOpen(true)}
        data-testid="report-open"
      >
        {t('open')}
      </button>
    );
  }
  return (
    <div className="stack" data-testid="report-menu">
      <p className="hint">{t('reason')}</p>
      {REPORT_REASONS.map((reason) => (
        <button
          key={reason}
          type="button"
          className="secondary"
          onClick={() => void run('report', () => onReport(reason))}
        >
          {t(`reasons.${reason}`)}
        </button>
      ))}
      {onBlock && (
        <button type="button" className="secondary" onClick={() => void run('block', onBlock)}>
          {t('block')}
        </button>
      )}
      <ErrorText error={error} />
    </div>
  );
}
