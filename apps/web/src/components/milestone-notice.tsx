'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useMilestones } from '@/lib/queries';
import { useSession } from './session-provider';

/** Home: the player who crossed a milestone sees their card (TZ 2.2). */
export function MilestoneNotice() {
  const t = useTranslations('milestone');
  const { status } = useSession();
  const awards = useMilestones().data ?? [];
  if (status !== 'signed-in' || awards.length === 0) return null;
  return (
    <section className="card stack" data-testid="milestone-notice">
      {awards.map((a) => (
        <Link key={a.publicId} className="button primary" href={`/milestone/${a.publicId}`}>
          {t('noticeLink', { number: a.playerNumber })}
        </Link>
      ))}
    </section>
  );
}
