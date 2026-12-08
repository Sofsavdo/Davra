'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { getDeviceId } from '@/lib/storage';
import { bizApi, type MyResult, type PublicQuiz } from '@/lib/biz';
import { lettersApi } from '@/lib/letters';
import { ReportMenu } from './report-menu';
import { AuthorQuizView } from './author-quiz-view';
import { ErrorText } from './error-text';
import { NameStep } from './name-step';
import { QuestionCard } from './question-card';
import { QuestionProgress } from './question-progress';
import { ResultView } from './result-view';
import { useSession } from './session-provider';

type Phase = 'intro' | 'questions' | 'name' | 'sending' | 'result';

function linkParams(): { ref?: string; src?: string } {
  const params = new URLSearchParams(window.location.search);
  const ref = params.get('ref');
  const src = params.get('src');
  return {
    ref: ref && /^[0-9A-Za-z]{10}$/.test(ref) ? ref : undefined,
    src: src && /^[a-z_]{1,32}$/.test(src) ? src : undefined,
  };
}

/**
 * Friend flow (TZ 4.1, 2.2): no login and no gate before the first answer. The name is asked
 * only after the last question, to put the friend on the leaderboard.
 */
export function AnswerFlow({ initial }: { initial: PublicQuiz }) {
  const t = useTranslations('quiz');
  const { status } = useSession();
  const [quiz, setQuiz] = useState(initial);
  const [phase, setPhase] = useState<Phase>('intro');
  const [choices, setChoices] = useState<number[]>([]);
  const [result, setResult] = useState<MyResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  const opened = useRef(false);

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    void bizApi.shareEvent({ objectId: initial.publicId, event: 'open', ...linkParams() });
  }, [initial.publicId]);

  // Once the session is known, reload with it to learn "already answered" / "this is mine".
  useEffect(() => {
    if (status !== 'signed-in') return;
    let cancelled = false;
    bizApi
      .get(initial.publicId)
      .then((q) => {
        if (cancelled) return;
        setQuiz(q);
        if (q.myResult) {
          setResult(q.myResult);
          setPhase('result');
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [status, initial.publicId]);

  async function submit(all: number[]) {
    setPhase('sending');
    setError(null);
    try {
      const res = await bizApi.answer(quiz.publicId, {
        choices: all,
        deviceId: getDeviceId(),
        ...linkParams(),
      });
      setResult(res);
      setPhase('result');
    } catch (e) {
      setError(e);
      setPhase('questions');
    }
  }

  function pick(choice: number) {
    const next = [...choices, choice];
    setChoices(next);
    if (next.length < quiz.questions.length) return;
    if (status === 'signed-in') void submit(next);
    else setPhase('name');
  }

  if (quiz.isAuthor) return <AuthorQuizView publicId={quiz.publicId} />;
  if (phase === 'result' && result) return <ResultView publicId={quiz.publicId} result={result} />;

  if (phase === 'name') {
    const { ref, src } = linkParams();
    return (
      <NameStep
        title={t('nameTitle')}
        submitLabel={t('nameSubmit')}
        refId={ref}
        src={src}
        onDone={() => void submit(choices)}
      />
    );
  }

  if (phase === 'questions' || phase === 'sending') {
    const index = Math.min(choices.length, quiz.questions.length - 1);
    return (
      <div className="stack">
        {quiz.skin && quiz.skin.elements.length > 0 && (
          <p aria-hidden="true" data-testid="skin-strip">
            {quiz.skin.elements.join(' ')}
          </p>
        )}
        <QuestionProgress
          label={`${index + 1} / ${quiz.questions.length}`}
          current={index + 1}
          total={quiz.questions.length}
        />
        <QuestionCard
          key={index}
          question={quiz.questions[index]!}
          heading={t('question', { name: quiz.authorName })}
          disabled={phase === 'sending'}
          onPick={pick}
        />
        {phase === 'sending' && <p aria-busy="true">{t('sending')}</p>}
        <ErrorText error={error} />
      </div>
    );
  }

  return (
    <section className="card stack">
      <h1>{t('intro', { name: quiz.authorName })}</h1>
      <p className="hint">{t('introHint', { count: quiz.questionCount })}</p>
      <button
        type="button"
        className="primary"
        onClick={() => setPhase('questions')}
        data-testid="quiz-start"
      >
        {t('start')}
      </button>
      {status === 'signed-in' && (
        <ReportMenu
          onReport={(reason) => lettersApi.reportQuiz(quiz.publicId, reason)}
          onBlock={() => lettersApi.block(quiz.authorPublicId)}
        />
      )}
    </section>
  );
}
