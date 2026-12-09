'use client';

import { type IqItem } from '@davra/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { PlayStage } from './play-stage';
import { IqFigure } from './iq-figure';
import { haptic } from '@/lib/telegram';
import { playSfx } from '@/lib/sound';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export interface IqSubmission {
  answers: (number | null)[];
  /** Milliseconds each task was on screen; the server uses it to spot tapping without reading. */
  times: number[];
}

/**
 * The IQ test run: one task per screen, no way back. Between levels a short card shows progress, so
 * the test has a rhythm and the player sees how far along they are.
 */
export function IqRound({
  items,
  onDone,
}: {
  items: IqItem[];
  onDone: (submission: IqSubmission) => void;
}) {
  const t = useTranslations('iq');
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [pause, setPause] = useState<number | null>(null);
  const answers = useRef<(number | null)[]>([]);
  const times = useRef<number[]>([]);
  const shownAt = useRef(0);

  useEffect(() => {
    shownAt.current = Date.now();
  }, [index, pause]);

  const item = items[index];
  if (!item) return null;
  const last = index === items.length - 1;

  const next = (choice: number | null) => {
    haptic('tap');
    answers.current[index] = choice;
    times.current[index] = Date.now() - shownAt.current;
    setPicked(null);
    if (last) {
      playSfx('finish');
      onDone({
        answers: items.map((_, i) => answers.current[i] ?? null),
        times: items.map((_, i) => times.current[i] ?? 0),
      });
      return;
    }
    const upcoming = items[index + 1]!;
    if (upcoming.level !== item.level) {
      playSfx('finish');
      setPause(upcoming.level);
    } else {
      playSfx('next');
    }
    setIndex(index + 1);
  };

  if (pause !== null) {
    return (
      <PlayStage testId="iq-break" className="iq-stage">
        <div className="iq-break stack">
          <p className="iq-break-level">{t('levelOf', { level: pause })}</p>
          <h2>{t(`levelTitle.${pause}`)}</h2>
          <progress value={index} max={items.length} aria-hidden="true" />
          <p className="hint">{t('done', { done: index, total: items.length })}</p>
          <button
            type="button"
            className="button primary"
            data-testid="iq-continue"
            onClick={() => setPause(null)}
          >
            {t('continue')}
          </button>
        </div>
      </PlayStage>
    );
  }

  const textOptions = item.options.every((o) => o.t === 'text');
  return (
    <PlayStage testId="iq-play" className="iq-stage">
      <div className="play-head iq-head">
        <div className="iq-pips" aria-hidden="true">
          {items.map((it, i) => (
            <span
              key={it.id}
              className={`iq-pip${i < index ? ' done' : i === index ? ' now' : ''}${i > 0 && items[i - 1]!.level !== it.level ? ' gap' : ''}`}
            />
          ))}
        </div>
        <p className="hint" data-testid="q-progress">
          {index + 1} / {items.length}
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
          className="link-button"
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
