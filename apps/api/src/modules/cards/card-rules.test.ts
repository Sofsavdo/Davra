import { describe, expect, it } from 'vitest';
import { evaluate, parseStyle, parseUnlock, type Facts } from './card-rules';

const facts: Facts = { level: 3, friends: 2, streakMilestones: [3], subscribedCampaigns: ['c-1'] };

describe('evaluate', () => {
  it('opens free templates and reports progress for locked ones', () => {
    expect(evaluate({ type: 'free' }, facts).unlocked).toBe(true);
    expect(evaluate({ type: 'level', level: 5 }, facts)).toEqual({
      unlocked: false,
      have: 3,
      need: 5,
    });
    expect(evaluate({ type: 'level', level: 3 }, facts).unlocked).toBe(true);
    expect(evaluate({ type: 'friends', count: 3 }, facts)).toEqual({
      unlocked: false,
      have: 2,
      need: 3,
    });
    expect(evaluate({ type: 'streak', milestone: 3 }, facts).unlocked).toBe(true);
    expect(evaluate({ type: 'streak', milestone: 7 }, facts).unlocked).toBe(false);
    expect(evaluate({ type: 'sponsor', campaignId: 'c-1' }, facts).unlocked).toBe(true);
  });
  it('never opens a visit template from facts', () => {
    expect(
      evaluate({ type: 'sponsor_visit', campaignId: 'c', url: 'https://a.example' }, facts)
        .unlocked,
    ).toBe(false);
  });
});

describe('parsing', () => {
  it('accepts valid styles and rejects bad colours', () => {
    expect(
      parseStyle({ from: '#112233', to: '#445566', accent: '#ffffff', emoji: '🎉' }),
    ).not.toBeNull();
    expect(parseStyle({ from: 'red', to: '#445566', accent: '#ffffff', emoji: '🎉' })).toBeNull();
    expect(parseStyle(null)).toBeNull();
  });
  it('accepts known unlock rules only, with no money type', () => {
    expect(parseUnlock({ type: 'level', level: 5 })).toEqual({ type: 'level', level: 5 });
    expect(parseUnlock({ type: 'level', level: 0 })).toBeNull();
    expect(parseUnlock({ type: 'price', amount: 1 })).toBeNull();
    expect(
      parseUnlock({
        type: 'sponsor_visit',
        campaignId: '3f2b0d4e-1111-4222-8333-444455556666',
        url: 'http://x',
      }),
    ).toBeNull();
  });
});
