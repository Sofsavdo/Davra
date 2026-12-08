'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { type AnsweredQuiz, bizApi } from '@/lib/biz';

/** The reverse side of the game: my place in each friend's ranking (TZ 4.1). */
export function AnsweredTests() {
  const t = useTranslations('answeredTests');
  const [items, setItems] = useState<AnsweredQuiz[]>([]);
  useEffect(() => {
    bizApi.answered().then(setItems, () => undefined);
  }, []);
  if (items.length === 0) return null;
  return (
    <section className="stack" data-testid="answered-tests">
      <h2>{t('title')}</h2>
      <ul className="list">
        {items.map((q) => (
          <li key={q.publicId}>
            <Link className="answered-row" href={`/q/${q.publicId}`}>
              <span className={q.rank === 1 ? 'rank-badge top' : 'rank-badge'}>
                {q.rank === 1 ? '🏆' : `#${q.rank}`}
              </span>
              <span className="answered-name">{t('inTest', { name: q.authorName })}</span>
              <span className="answered-score">
                {q.score}/{q.questionCount} · {t('of', { total: q.total })}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
