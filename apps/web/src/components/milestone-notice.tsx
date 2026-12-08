'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { useSession } from './session-provider';

type Award = { publicId: string; milestone: number; playerNumber: number };

/** Home: the player who crossed a milestone sees their card (TZ 2.2). */
export function MilestoneNotice() {
  const t = useTranslations('milestone');
  const { status } = useSession();
  const [awards, setAwards] = useState<Award[]>([]);
  useEffect(() => {
    if (status !== 'signed-in') return;
    let alive = true;
    api<Award[]>('GET', '/milestones/mine').then(
      (rows) => alive && setAwards(rows),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [status]);
  if (awards.length === 0) return null;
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
