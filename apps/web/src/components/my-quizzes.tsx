'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { bizApi, type QuizSummary } from '@/lib/biz';

export function MyQuizzes() {
  const t = useTranslations('home');
  const tiers = useTranslations('tiers');
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);

  useEffect(() => {
    bizApi.mine().then(setQuizzes, () => undefined);
  }, []);

  const published = quizzes.filter((q) => q.status === 'published');
  if (published.length === 0) return null;
  return (
    <section className="stack">
      <h2>{t('myQuizzes')}</h2>
      <ul className="list" data-testid="my-quizzes">
        {published.map((q) => (
          <li key={q.publicId}>
            <Link href={`/q/${q.publicId}`}>
              {t('friendsCount', { count: q.progress.friendsAnswered })} · {tiers(q.progress.tier)}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
