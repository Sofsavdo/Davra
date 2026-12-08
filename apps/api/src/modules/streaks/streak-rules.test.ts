import { describe, expect, it } from 'vitest';
import {
  advance,
  EMPTY_STREAK,
  freezeAvailable,
  isoWeek,
  liveStreak,
  nextMilestone,
  type StreakState,
} from './streak-rules';

const run = (days: string[]) => {
  let state: StreakState = EMPTY_STREAK;
  const log: ReturnType<typeof advance>[] = [];
  for (const d of days) {
    const step = advance(state, d);
    state = step.state;
    log.push(step);
  }
  return { state, log };
};

describe('isoWeek', () => {
  it('starts weeks on Monday and handles year edges', () => {
    expect(isoWeek('2026-12-07')).toBe('2026-W50'); // Monday
    expect(isoWeek('2026-12-13')).toBe('2026-W50'); // Sunday
    expect(isoWeek('2026-12-14')).toBe('2026-W51');
    expect(isoWeek('2027-01-01')).toBe('2026-W53');
    expect(isoWeek('2024-12-30')).toBe('2025-W01');
  });
});

describe('advance', () => {
  it('counts consecutive days once per day and reports milestones', () => {
    const { state, log } = run(['2026-12-01', '2026-12-01', '2026-12-02', '2026-12-03']);
    expect(state.current).toBe(3);
    expect(log[1]!.unchanged).toBe(true);
    expect(log[3]!.milestones).toEqual([3]);
  });

  it('breaks the run after a gap and starts a new one', () => {
    const { state, log } = run(['2026-12-01', '2026-12-02', '2026-12-05']);
    expect(state).toMatchObject({ current: 1, best: 2, startDay: '2026-12-05' });
    expect(log[2]!.brokeFrom).toBe(2);
  });

  it('covers exactly one missed day with the weekly freeze, once per week', () => {
    // Mon, (Tue missed), Wed: freeze used. Thu OK. Fri: nothing. Sat OK. Then (Sun missed) Mon: the
    // freeze of the week that contains the missed day is already spent only if same week.
    const first = run(['2026-12-07', '2026-12-09']);
    expect(first.log[1]!.freezeUsed).toBe(true);
    expect(first.state.current).toBe(2);
    // A second missed day in the same ISO week cannot be frozen again.
    const second = run(['2026-12-07', '2026-12-09', '2026-12-10', '2026-12-12']);
    expect(second.state.current).toBe(1);
    expect(second.log[3]!.brokeFrom).toBe(3);
  });

  it('a freeze is available again the next week', () => {
    const { state } = run([
      '2026-12-07',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-15',
    ]);
    expect(state.current).toBe(7);
    // The run survived two separate gaps: one freeze in week 50 and one in week 51.
    expect(state.freezeWeek).toBe('2026-W51');
    expect(freezeAvailable(state, '2026-12-16')).toBe(false);
    expect(freezeAvailable(state, '2026-12-22')).toBe(true);
  });

  it('a run that earned a reward can earn it again after a break (new startDay)', () => {
    const a = run(['2026-12-01', '2026-12-02', '2026-12-03']);
    const b = run([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
    ]);
    expect(a.state.startDay).toBe('2026-12-01');
    expect(b.state.startDay).toBe('2026-12-10');
    expect(b.log[5]!.milestones).toEqual([3]);
  });
});

describe('liveStreak and nextMilestone', () => {
  const state: StreakState = {
    current: 5,
    best: 5,
    lastDay: '2026-12-07',
    startDay: '2026-12-03',
    freezeWeek: null,
  };
  it('stays alive today and yesterday, survives one missed day while a freeze is left', () => {
    expect(liveStreak(state, '2026-12-07')).toBe(5);
    expect(liveStreak(state, '2026-12-08')).toBe(5);
    expect(liveStreak(state, '2026-12-09')).toBe(5);
    expect(liveStreak(state, '2026-12-10')).toBe(0);
    expect(liveStreak({ ...state, freezeWeek: '2026-W50' }, '2026-12-09')).toBe(0);
  });
  it('finds the next milestone', () => {
    expect(nextMilestone(0)).toBe(3);
    expect(nextMilestone(3)).toBe(7);
    expect(nextMilestone(7)).toBe(30);
    expect(nextMilestone(30)).toBeNull();
  });
});
