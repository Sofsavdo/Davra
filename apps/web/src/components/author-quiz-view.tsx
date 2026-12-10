'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';
import { lettersApi } from '@/lib/letters';
import { type AuthorQuiz, bizApi } from '@/lib/biz';
import { AdSlot } from './ad-slot';
import { ChannelPostForm } from './channel-post-form';
import { ConnectTelegram } from './connect-telegram';
import { ErrorText } from './error-text';
import { PageSkeleton } from './page-skeleton';
import { QuestionCard } from './question-card';
import { LeaderboardList } from './result-view';
import { useSession } from './session-provider';
import { ShareView } from './share-view';

const EDIT_RETRY_MS = [700, 1500, 3000, 5000, 8000];

/** Teaser for the secret letters waiting in the author's box: the count only, never the text (TZ 4.2). */
function LettersTeaser() {
  const t = useTranslations('share');
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    lettersApi.inbox().then(
      (i) => setCount(i.letters.length),
      () => setCount(null),
    );
  }, []);
  if (count === null) return null;
  return (
    <section className="card stack" data-testid="letters-teaser">
      <h2>{count > 0 ? t('lettersWaiting', { count }) : t('lettersNone')}</h2>
      {count > 0 && <p className="hint">{t('lettersWaitingHint')}</p>}
      <Link className={count > 0 ? 'button primary' : 'button secondary'} href="/letters">
        {t('lettersOpen')}
      </Link>
    </section>
  );
}

/** The author's own test: share screen, results, change answers or delete (with a warning, TZ 4.1). */
export function AuthorQuizView({ publicId }: { publicId: string }) {
  const t = useTranslations('share');
  const router = useRouter();
  const { me, isMiniApp } = useSession();
  const [quiz, setQuiz] = useState<AuthorQuiz | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);

  // A deploy restarts the API for a few seconds: ask again quietly before showing an error.
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const load = (attempt: number) => {
      bizApi.edit(publicId).then(
        (q) => !cancelled && setQuiz(q),
        (e: unknown) => {
          if (cancelled) return;
          const transient = !(e instanceof ApiError) || e.status >= 500;
          if (transient && attempt < EDIT_RETRY_MS.length) {
            timer = window.setTimeout(() => load(attempt + 1), EDIT_RETRY_MS[attempt]);
          } else {
            setError(e);
          }
        },
      );
    };
    load(0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [publicId]);

  if (!quiz) return error ? <ErrorText error={error} /> : <PageSkeleton />;

  if (editing !== null) {
    const question = quiz.questions[editing]!;
    return (
      <div className="stack">
        <p className="hint">{`${editing + 1} / ${quiz.questions.length}`}</p>
        <QuestionCard
          key={editing}
          question={question}
          selected={question.authorChoice}
          onPick={async (choice) => {
            try {
              setQuiz(await bizApi.choose(publicId, question.position, choice));
              setEditing(editing + 1 < quiz.questions.length ? editing + 1 : null);
            } catch (e) {
              setError(e);
            }
          }}
        />
        <button type="button" className="secondary" onClick={() => setEditing(null)}>
          {t('done')}
        </button>
        <ErrorText error={error} />
      </div>
    );
  }

  return (
    <div className="stack">
      <ShareView publicId={publicId} progress={quiz.progress} />
      {!isMiniApp && me && !me.isTelegramVerified && <ConnectTelegram purpose="notifications" />}
      <ChannelPostForm publicId={publicId} />
      <p>{t('friends', { count: quiz.progress.friendsAnswered })}</p>
      <LettersTeaser />
      <LeaderboardList publicId={publicId} />
      <AdSlot placement="author_return" />
      <button
        type="button"
        className="link-button"
        onClick={() => window.confirm(t('editWarning')) && setEditing(0)}
      >
        {t('editAnswers')}
      </button>
      <button
        type="button"
        className="link-button danger"
        onClick={async () => {
          if (!window.confirm(t('deleteWarning'))) return;
          try {
            await bizApi.remove(publicId);
            router.push('/');
          } catch (e) {
            setError(e);
          }
        }}
      >
        {t('delete')}
      </button>
      <ErrorText error={error} />
    </div>
  );
}
