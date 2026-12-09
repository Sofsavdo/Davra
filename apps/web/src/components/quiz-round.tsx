'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { QuestionProgress } from './question-progress';
import { PlayStage } from './play-stage';
import { haptic } from '@/lib/telegram';
import {
  englishToSpeak,
  isAutoRead,
  isMuted,
  playSfx,
  setAutoRead,
  setMuted,
  speakEnglish,
  speechSupported,
  stopSpeaking,
} from '@/lib/sound';

const LETTERS = ['A', 'B', 'C', 'D'];
/** How long the tapped option stays highlighted before the next question appears. */
const FLASH_MS = 170;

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
  readAloud = false,
}: {
  questions: RoundQuestion[];
  durationSec: number;
  onDone: (answers: RoundAnswer[]) => void;
  /** Offers a speaker button that reads the English part of the question aloud. */
  readAloud?: boolean;
}) {
  const t = useTranslations('blitz');
  const [index, setIndex] = useState(0);
  const [left, setLeft] = useState(durationSec);
  const answers = useRef<RoundAnswer[]>([]);
  const shownAt = useRef(clock());
  const finished = useRef(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [muted, setMutedState] = useState(isMuted);
  const [auto, setAuto] = useState(isAutoRead);
  const canSpeak = readAloud && speechSupported();

  useEffect(() => () => stopSpeaking(), []);

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    playSfx('finish');
    stopSpeaking();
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
      setLeft((prev) => {
        if (remaining < prev && remaining > 0 && remaining <= 5) playSfx('tick');
        return remaining;
      });
      if (remaining === 0) {
        clearInterval(id);
        finishRef.current();
      }
    }, 250);
    return () => clearInterval(id);
  }, [durationSec]);

  const choose = (choice: number) => {
    const question = questions[index];
    if (!question || picked !== null || finished.current) return;
    haptic('tap');
    playSfx('tap');
    answers.current.push({
      q: question.id,
      choice,
      ms: Math.round(clock() - shownAt.current),
    });
    // The tapped option stays lit for a moment so the choice is seen; correctness is never shown.
    setPicked(choice);
    setTimeout(() => {
      setPicked(null);
      shownAt.current = clock();
      if (index + 1 >= questions.length) finish();
      else {
        playSfx('next');
        setIndex(index + 1);
      }
    }, FLASH_MS);
  };

  const question = questions[index];
  const spoken = canSpeak && question ? englishToSpeak(question.text) : null;
  const questionId = question?.id;
  useEffect(() => {
    if (auto && spoken) speakEnglish(spoken);
    // read the new question once; `spoken` changes with the question
  }, [auto, spoken, questionId]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  };
  const toggleAuto = () => {
    const next = !auto;
    setAutoRead(next);
    setAuto(next);
    if (!next) stopSpeaking();
  };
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
      <div className="sound-bar">
        {canSpeak && (
          <button
            type="button"
            className={`sound-btn${auto ? ' on' : ''}`}
            aria-pressed={auto}
            aria-label={t('autoRead')}
            data-testid="blitz-autoread"
            onClick={toggleAuto}
          >
            🗣️ <span>{t('autoRead')}</span>
          </button>
        )}
        <button
          type="button"
          className="sound-btn"
          aria-pressed={!muted}
          aria-label={muted ? t('soundOff') : t('soundOn')}
          data-testid="blitz-mute"
          onClick={toggleMute}
        >
          {muted ? '🔇' : '🔊'}
        </button>
      </div>
      {question && (
        <>
          <div className="question-card" key={`q-${question.id}`}>
            <h2 className="play-question">{question.text}</h2>
            {spoken && (
              <button
                type="button"
                className="speak-btn"
                aria-label={t('listen')}
                data-testid="blitz-listen"
                onClick={() => speakEnglish(spoken)}
              >
                🔊 {t('listen')}
              </button>
            )}
          </div>
          <div className="answers">
            {question.options.map((option, i) => (
              <button
                key={`${question.id}-${i}`}
                type="button"
                className={`option answer a${i % 4}${picked === i ? ' picked' : ''}`}
                disabled={picked !== null}
                onClick={() => choose(i)}
              >
                <span className="answer-letter" aria-hidden="true">
                  {LETTERS[i]}
                </span>
                <span className="answer-text">{option}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </PlayStage>
  );
}
