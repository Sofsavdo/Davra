import { describe, expect, it } from 'vitest';
import {
  boardText,
  closedQuestionText,
  QUIZ_BOARD_SHOWN,
  questionText,
  quizPoints,
  roundId,
} from './group-quiz';

const q = { text: 'Poytaxt qaysi?', options: ['Toshkent', 'Samarqand', 'Buxoro', 'Xiva'] };

describe('group quiz helpers (Q120)', () => {
  it('gives 10 points plus a speed bonus that runs out after 30 seconds', () => {
    expect(quizPoints(0)).toBe(15);
    expect(quizPoints(5_999)).toBe(15);
    expect(quizPoints(6_000)).toBe(14);
    expect(quizPoints(29_000)).toBe(11);
    expect(quizPoints(45_000)).toBe(10);
    expect(quizPoints(-100)).toBe(15);
  });

  it('makes short ids that fit in callback data', () => {
    const id = roundId();
    expect(id).toMatch(/^[0-9a-z]{8}$/);
    expect(`gq:a:${id}:4:3`.length).toBeLessThanOrEqual(64);
  });

  it('lists the options with letters and never shows the answer while open', () => {
    const text = questionText('uz', q, 2, 5);
    expect(text).toContain('Savol 2/5');
    expect(text).toContain('A) Toshkent\nB) Samarqand');
    expect(text).not.toContain('To‘g‘ri javob');
  });

  it('shows the answer, the fastest names and the count once closed', () => {
    const text = closedQuestionText('uz', { ...q, correct: 1 }, 1, 5, ['Ali', 'Vali'], 4);
    expect(text).toContain('Poytaxt qaysi?');
    expect(text).toContain('To‘g‘ri javob: B) Samarqand');
    expect(text).toContain('Ali, Vali');
    expect(text).toContain('Javob berganlar: 4');
    expect(text).not.toContain('soniya');
    expect(closedQuestionText('ru', { ...q, correct: 0 }, 1, 5, [], 0)).toContain('никто');
  });

  it('ranks the board with medals and caps its length', () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ name: `P${i}`, points: 50 - i }));
    const text = boardText('en', rows);
    expect(text).toContain('🥇 P0 — 50');
    expect(text).toContain('4. P3 — 47');
    expect(text).not.toContain(`P${QUIZ_BOARD_SHOWN}`);
    expect(boardText('uz', [])).toContain('hech kim javob bermadi');
  });
});
