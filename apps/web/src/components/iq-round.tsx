'use client';

import { type IqItem } from '@davra/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { QuestionProgress } from './question-progress';
import { PlayStage } from './play-stage';
import { IqFigure } from './iq-figure';
import { haptic } from '@/lib/telegram';
import { playSfx } from '@/lib/sound';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

/** The IQ test run: one task per screen, no way back, an answer is confirmed with "Next". */
export function IqRound({
  items,
  onDone,
}: {
  items: IqItem[];
  onDone: (answers: (number | null)[]) => void;
}) {
  const t = useTranslations('iq');
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const answers = useRef<(number | null)[]>([]);
  const startedAt = useRef(0);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    startedAt.current = Date.now();
    const id = setInterval(
      () => setElapsed(Math.floor((Date.now() - startedAt.current) / 1000)),
      1000,
    );
    return () => clearInterval(id);
  }, []);

  const item = items[index];
  if (!item) return null;
  const last = index === items.length - 1;

  const next = (choice: number | null) => {
    haptic('tap');
    playSfx('next');
    answers.current[index] = choice;
    setPicked(null);
    if (last) onDone(items.map((_, i) => answers.current[i] ?? null));
    else setIndex(index + 1);
  };

  const m = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const s = String(elapsed % 60).padStart(2, '0');
  const textOptions = item.options.every((o) => o.t === 'text');

  return (
    <PlayStage testId="iq-play" className="iq-stage">
      <div className="play-head iq-head">
        <QuestionProgress
          label={`${index + 1} / ${items.length}`}
          current={index + 1}
          total={items.length}
        />
        <p className="hint" data-testid="iq-clock">
          {m}:{s}
        </p>
      </div>
      <h2 className="iq-prompt">{t(`prompts.${item.kind}`)}</h2>
      {item.stem && (
        <div className="iq-stem" key={`stem-${item.id}`}>
          <IqFigure fig={item.stem} label={t('stem')} />
        </div>
      )}
      <div
        className={`iq-options${textOptions ? ' iq-options-text' : ''}`}
        key={`opts-${item.id}`}
        role="radiogroup"
        aria-label={t('options')}
      >
        {item.options.map((option, i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={picked === i}
            data-testid={`iq-option-${i}`}
            className={`iq-option${picked === i ? ' picked' : ''}`}
            onClick={() => {
              haptic('tap');
              playSfx('tap');
              setPicked(i);
            }}
          >
            <span className="iq-letter" aria-hidden="true">
              {LETTERS[i]}
            </span>
            <IqFigure fig={option} label={`${t('option')} ${LETTERS[i]}`} />
          </button>
        ))}
      </div>
      <div className="iq-actions">
        <button
          type="button"
          className="button secondary"
          data-testid="iq-skip"
          onClick={() => next(null)}
        >
          {t('skip')}
        </button>
        <button
          type="button"
          className="button primary"
          data-testid="iq-next"
          disabled={picked === null}
          onClick={() => next(picked)}
        >
          {last ? t('finish') : t('next')}
        </button>
      </div>
    </PlayStage>
  );
}
