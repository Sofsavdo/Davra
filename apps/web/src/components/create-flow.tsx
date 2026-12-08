'use client';

import { QUIZ_MAX_QUESTIONS, QUIZ_MIN_QUESTIONS, QUIZ_QUESTION_COUNTS } from '@davra/shared';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { type AuthorQuiz, bizApi } from '@/lib/biz';
import { type GateChannel, gateApi } from '@/lib/gate';
import { AgeStep, ConsentStep } from './age-consent-step';
import { ConnectTelegram } from './connect-telegram';
import { ErrorText } from './error-text';
import { GateStep } from './gate-step';
import { InstagramStep } from './instagram-step';
import { MountainScene } from './mountain-scene';
import { NameStep } from './name-step';
import { QuestionCard } from './question-card';
import { QuestionProgress } from './question-progress';
import { RefreshCw } from 'lucide-react';
import { RecoveryCodeCard } from './recovery-code-card';
import { useSession } from './session-provider';
import { ShareView } from './share-view';
import { PlayStage } from './play-stage';

type Step =
  'instagram' | 'count' | 'age' | 'consent' | 'gate' | 'questions' | 'publishing' | 'share';

/**
 * Create flow (TZ 4.1): name → number of questions → one tap per question → share. The age group
 * and consent are asked here, before own content, never before answering a friend's test.
 */
export function CreateFlow() {
  const t = useTranslations('create');
  const locale = useLocale();
  const { status, me, isMiniApp } = useSession();
  const [step, setStep] = useState<Step>('count');
  const [count, setCount] = useState(QUIZ_QUESTION_COUNTS[0] as number);
  const [custom, setCustom] = useState('');
  const [quiz, setQuiz] = useState<AuthorQuiz | null>(null);
  const [current, setCurrent] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [gateChannels, setGateChannels] = useState<GateChannel[]>([]);
  const [instagramUrl, setInstagramUrl] = useState<string | null>(null);

  // Web only (the Mini App has the channel gate instead): one optional Instagram offer before
  // the author's own content. Any failure skips it.
  useEffect(() => {
    if (status !== 'signed-in' || isMiniApp) return;
    let alive = true;
    api<{ url: string | null; done: boolean }>('GET', '/instagram-offer').then(
      (offer) => {
        if (!alive || !offer.url || offer.done) return;
        setInstagramUrl(offer.url);
        setStep((now) => (now === 'count' ? 'instagram' : now));
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [status, isMiniApp]);

  // Resume an unfinished draft from the home screen (/create?resume=<publicId>).
  useEffect(() => {
    if (status !== 'signed-in') return;
    const id = new URLSearchParams(window.location.search).get('resume');
    if (!id) return;
    let alive = true;
    bizApi.edit(id).then(
      (draft) => {
        if (!alive || draft.status !== 'draft') return;
        setQuiz(draft);
        setCurrent(
          Math.max(
            0,
            draft.questions.findIndex((q) => q.authorChoice === null),
          ),
        );
        setStep('questions');
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [status]);

  async function create(questionCount = count) {
    setPending(true);
    setError(null);
    try {
      setQuiz(await bizApi.create(questionCount, locale));
      setCurrent(0);
      setStep('questions');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'AGE_GROUP_REQUIRED') setStep('age');
      else if (e instanceof ApiError && e.code === 'CONSENT_REQUIRED') setStep('consent');
      else if (e instanceof ApiError && e.code === 'GATE_REQUIRED') await showGate(e);
      else setError(e);
    } finally {
      setPending(false);
    }
  }

  async function showGate(cause: ApiError) {
    try {
      const status = await gateApi.status();
      const open = status.channels.filter((c) => !c.passed);
      if (!status.required || open.length === 0) throw cause;
      setGateChannels(open);
      setStep('gate');
    } catch {
      setError(cause);
    }
  }

  function submitCustom(event: FormEvent) {
    event.preventDefault();
    const n = Number(custom);
    if (!Number.isInteger(n) || n < QUIZ_MIN_QUESTIONS || n > QUIZ_MAX_QUESTIONS) {
      setError(new ApiError(400, 'COUNT_RANGE'));
      return;
    }
    setCount(n);
    void create(n);
  }

  async function pick(choice: number) {
    if (!quiz) return;
    const question = quiz.questions[current]!;
    setPending(true);
    setError(null);
    try {
      const updated = await bizApi.choose(quiz.publicId, question.position, choice);
      setQuiz(updated);
      if (current + 1 < updated.questions.length) {
        setCurrent(current + 1);
      } else {
        setStep('publishing');
        setQuiz(await bizApi.publish(updated.publicId));
        setStep('share');
      }
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  }

  async function another() {
    if (!quiz) return;
    setPending(true);
    setError(null);
    try {
      setQuiz(await bizApi.replace(quiz.publicId, quiz.questions[current]!.position));
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  }

  if (status === 'loading') return null;
  if (status === 'anonymous') {
    return (
      <NameStep
        title={t('nameTitle')}
        submitLabel={t('countSubmit')}
        onDone={(result) => setRecoveryCode(result.recoveryCode ?? null)}
      />
    );
  }

  if (step === 'instagram' && instagramUrl) {
    return <InstagramStep url={instagramUrl} onDone={() => setStep('count')} />;
  }
  if (step === 'age') return <AgeStep onDone={() => void create()} />;
  if (step === 'consent') return <ConsentStep onDone={() => void create()} />;
  if (step === 'gate') return <GateStep channels={gateChannels} onDone={() => void create()} />;

  if (step === 'share' && quiz) {
    return (
      <div className="stack">
        <ShareView publicId={quiz.publicId} progress={quiz.progress} />
        {!isMiniApp && me && !me.isTelegramVerified && <ConnectTelegram purpose="notifications" />}
        {recoveryCode && (
          <RecoveryCodeCard code={recoveryCode} onDone={() => setRecoveryCode(null)} />
        )}
      </div>
    );
  }

  if ((step === 'questions' || step === 'publishing') && quiz) {
    const question = quiz.questions[current]!;
    return (
      <PlayStage exitHref="/">
        <div className="play-head">
          <QuestionProgress
            label={t('progress', { current: current + 1, total: quiz.questions.length })}
            current={current + 1}
            total={quiz.questions.length}
          />
        </div>
        <MountainScene
          owner={me?.displayName ?? ''}
          placed={quiz.questions.filter((q) => q.authorChoice !== null).length}
          total={quiz.questions.length}
        />
        <QuestionCard
          question={question}
          heading={t('aboutYou')}
          selected={question.authorChoice}
          disabled={pending || step === 'publishing'}
          onPick={pick}
        />
        {step === 'publishing' ? (
          <p aria-busy="true">{t('publishing')}</p>
        ) : (
          <button type="button" className="link-button" disabled={pending} onClick={another}>
            <RefreshCw size={16} aria-hidden="true" /> {t('another')}
          </button>
        )}
        <ErrorText error={error} />
      </PlayStage>
    );
  }

  return (
    <section className="card stack">
      <h2>{t('countTitle')}</h2>
      {QUIZ_QUESTION_COUNTS.map((n, i) => (
        <button
          key={n}
          type="button"
          className={i === 0 ? 'primary' : 'secondary'}
          disabled={pending}
          onClick={() => {
            setCount(n);
            void create(n);
          }}
        >
          {i === 0 ? t('countFast') : t('countN', { count: n })}
        </button>
      ))}
      <form className="stack" onSubmit={submitCustom}>
        <input
          type="number"
          inputMode="numeric"
          min={QUIZ_MIN_QUESTIONS}
          max={QUIZ_MAX_QUESTIONS}
          aria-label={t('countCustom')}
          placeholder={t('countCustom')}
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
        />
        <button type="submit" className="secondary" disabled={pending || custom === ''}>
          {t('countSubmit')}
        </button>
      </form>
      <ErrorText error={error} />
    </section>
  );
}
