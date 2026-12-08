'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { QuestionProgress } from './question-progress';
import { PlayStage } from './play-stage';
import { haptic } from '@/lib/telegram';

const RING = 2 * Math.PI * 19;

export interface RoundQuestion {
  id: string;
  text: string;
  options: string[];
}
export interface RoundAnswer {
  q: string;
  choice: number;
  ms: number;
}

/** Monotonic clock for answer times; called only from event handlers. */
const clock = (): number => performance.now();

/**
 * A timed multiple-choice round shared by BLITZ and SO'Z TOP (TZ 4.4). The client only collects
 * choices and how long each question was on screen; the server decides the score.
 */
export function QuizRound({
  questions,
  durationSec,
  onDone,
}: {
  questions: RoundQuestion[];
  durationSec: number;
  onDone: (answers: RoundAnswer[]) => void;
}) {
  const t = useTranslations('blitz');
  const [index, setIndex] = useState(0);
  const [left, setLeft] = useState(durationSec);
  const answers = useRef<RoundAnswer[]>([]);
  const shownAt = useRef(clock());
  const finished = useRef(false);

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    onDone(answers.current);
  };
  // Always call the latest `finish` from the timer without restarting it.
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  useEffect(() => {
    const endsAt = Date.now() + durationSec * 1000;
    const id = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0) {
        clearInterval(id);
        finishRef.current();
      }
    }, 250);
    return () => clearInterval(id);
  }, [durationSec]);

  const choose = (choice: number) => {
    const question = questions[index];
    if (!question) return;
    haptic('tap');
    answers.current.push({
      q: question.id,
      choice,
      ms: Math.round(clock() - shownAt.current),
    });
    shownAt.current = clock();
    if (index + 1 >= questions.length) finish();
    else setIndex(index + 1);
  };

  const question = questions[index];
  return (
    <PlayStage testId="blitz-play">
      <div className="timer play-head">
        <svg viewBox="0 0 44 44" width="64" height="64" aria-hidden="true">
          <circle cx="22" cy="22" r="19" className="timer-track" />
          <circle
            cx="22"
            cy="22"
            r="19"
            className="timer-arc"
            strokeDasharray={RING}
            strokeDashoffset={RING * (1 - left / durationSec)}
          />
        </svg>
        <p aria-live="off" data-testid="blitz-time">
          {t('timeLeft', { seconds: left })}
        </p>
        <QuestionProgress
          label={`${Math.min(index + 1, questions.length)} / ${questions.length}`}
          current={index + 1}
          total={questions.length}
        />
      </div>
      {question && (
        <>
          <h2 className="play-question">{question.text}</h2>
          <div className="answers">
            {question.options.map((option, i) => (
              <button
                key={`${question.id}-${i}`}
                type="button"
                className={`option answer a${i % 4}`}
                onClick={() => choose(i)}
              >
                {option}
              </button>
            ))}
          </div>
        </>
      )}
    </PlayStage>
  );
}
