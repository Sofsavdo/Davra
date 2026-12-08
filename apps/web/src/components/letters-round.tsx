'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PlayStage } from './play-stage';
import { haptic } from '@/lib/telegram';

/** Letters round: tiles, a word box and the list of words typed so far. */
export function LettersRound({
  started,
  onDone,
}: {
  started: { state: { durationSec: number; letters: string[]; possible: number } };
  onDone: (words: string[]) => void;
}) {
  const t = useTranslations('wordTop');
  const { letters, durationSec, possible } = started.state;
  const [words, setWords] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [left, setLeft] = useState(durationSec);
  const finished = useRef(false);
  const latest = useRef(words);
  useEffect(() => {
    latest.current = words;
  });

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    onDone(latest.current);
  };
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

  const add = (e: FormEvent) => {
    e.preventDefault();
    const word = draft.trim().toLowerCase();
    setDraft('');
    if (word.length >= 3 && !words.includes(word)) {
      haptic('tap');
      setWords([...words, word]);
    } else if (word) haptic('warning');
  };

  return (
    <PlayStage testId="wordtop-letters" exitHref="/word-top">
      <div className="play-head stack-tight">
        <p aria-live="polite">
          <b>{t('timeLeft', { seconds: left })}</b>
        </p>
        <p className="hint">{t('possible', { count: possible })}</p>
      </div>
      <ul className="tiles" aria-label={t('lettersLabel')}>
        {letters.map((ch, i) => (
          <li key={`${ch}-${i}`}>{ch}</li>
        ))}
      </ul>
      <form onSubmit={add} className="stack">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          autoCapitalize="none"
          autoComplete="off"
          aria-label={t('wordBox')}
          data-testid="wordtop-input"
        />
        <button type="submit" className="button secondary">
          {t('add')}
        </button>
      </form>
      <ul className="found-words">
        {words.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
      <button type="button" className="button primary" onClick={finish}>
        {t('finish')}
      </button>
    </PlayStage>
  );
}
