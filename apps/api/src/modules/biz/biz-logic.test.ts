import { describe, expect, it } from 'vitest';
import { evaluateQuestion } from './question-quality';
import {
  type CandidateQuestion,
  NotEnoughQuestionsError,
  pickReplacement,
  selectQuestions,
} from './question-selector';

function seededRng(seed = 42) {
  let s = seed;
  return () => {
    s = (s * 1_103_515_245 + 12_345) % 2_147_483_648;
    return s / 2_147_483_648;
  };
}

const sections = ['character', 'food', 'habits', 'what_if', 'friends', 'school_work'];
const bank: CandidateQuestion[] = [
  ...Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, section: 'seasonal' })),
  ...sections.flatMap((section) =>
    Array.from({ length: 6 }, (_, i) => ({ id: `${section}${i}`, section })),
  ),
];

describe('selectQuestions (TZ 4.1, Q1)', () => {
  it.each([10, 15, 20, 30])('picks %i distinct questions with ~20%% seasonal', (count) => {
    const picked = selectQuestions(count, bank, seededRng(count));
    expect(picked).toHaveLength(count);
    expect(new Set(picked.map((q) => q.id)).size).toBe(count);
    const seasonal = picked.filter((q) => q.section === 'seasonal').length;
    expect(seasonal).toBe(Math.max(2, Math.round(count * 0.2)));
  });

  it('spreads daily questions across all 6 sections', () => {
    const picked = selectQuestions(10, bank, seededRng(7));
    const daily = new Set(picked.filter((q) => q.section !== 'seasonal').map((q) => q.section));
    expect(daily.size).toBe(6);
  });

  it('works without an active season', () => {
    const picked = selectQuestions(
      10,
      bank.filter((q) => q.section !== 'seasonal'),
      seededRng(),
    );
    expect(picked).toHaveLength(10);
  });

  it('produces different quizzes for different random streams', () => {
    const a = selectQuestions(10, bank, seededRng(1))
      .map((q) => q.id)
      .sort();
    const b = selectQuestions(10, bank, seededRng(2))
      .map((q) => q.id)
      .sort();
    expect(a).not.toEqual(b);
  });

  it('fails clearly when the bank is too small', () => {
    expect(() => selectQuestions(30, bank.slice(0, 12), seededRng())).toThrow(
      NotEnoughQuestionsError,
    );
  });
});

describe('pickReplacement', () => {
  it('prefers the same section and never repeats a used question', () => {
    const used = new Set(['food0', 'food1']);
    const next = pickReplacement({ id: 'food0', section: 'food' }, used, bank, seededRng());
    expect(next?.section).toBe('food');
    expect(used.has(next!.id)).toBe(false);
  });

  it('falls back to another section and returns null when nothing is left', () => {
    const onlyOne = [
      { id: 'a', section: 'food' },
      { id: 'b', section: 'habits' },
    ];
    expect(pickReplacement(onlyOne[0]!, new Set(['a']), onlyOne, seededRng())?.id).toBe('b');
    expect(pickReplacement(onlyOne[0]!, new Set(['a', 'b']), onlyOne, seededRng())).toBeNull();
  });
});

describe('evaluateQuestion (TZ 4.1 quality)', () => {
  it('needs enough data before judging', () => {
    expect(
      evaluateQuestion({ authorPicks: [5, 5, 5, 5], friendAnswers: 10, friendCorrect: 5 }).verdict,
    ).toBe('insufficient_data');
  });

  it('retires questions where one option takes more than 70%', () => {
    expect(
      evaluateQuestion({ authorPicks: [80, 10, 5, 5], friendAnswers: 0, friendCorrect: 0 }).verdict,
    ).toBe('retire_predictable');
  });

  it('retires questions friends do not guess better than the baseline', () => {
    const report = evaluateQuestion({
      authorPicks: [40, 30, 20, 10],
      friendAnswers: 300,
      friendCorrect: 110,
    });
    expect(report.baseline).toBeCloseTo(0.4);
    expect(report.hitRate).toBeCloseTo(0.367);
    expect(report.verdict).toBe('retire_not_better_than_baseline');
  });

  it('keeps good questions and flags the 33–60% band', () => {
    const good = evaluateQuestion({
      authorPicks: [30, 25, 25, 20],
      friendAnswers: 300,
      friendCorrect: 150,
    });
    expect(good).toMatchObject({ verdict: 'ok', outOfRange: false });
    const easy = evaluateQuestion({
      authorPicks: [30, 25, 25, 20],
      friendAnswers: 300,
      friendCorrect: 210,
    });
    expect(easy).toMatchObject({ verdict: 'ok', outOfRange: true });
  });
});
