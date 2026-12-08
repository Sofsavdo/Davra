import { describe, expect, it } from 'vitest';
import { dealDelays, MAX_DELAY_MS, MIN_DELAY_MS, scoreReaction } from './reaction-rules';

const delays = [1500, 2000, 1800, 2500, 3000];
const wait = delays.reduce((a, b) => a + b, 0);

describe('reaction rules (TZ 4.7)', () => {
  it('deals five delays in range', () => {
    const d = dealDelays();
    expect(d).toHaveLength(5);
    for (const x of d) expect(x >= MIN_DELAY_MS && x <= MAX_DELAY_MS).toBe(true);
  });
  it('scores 1000 minus the average and keeps a clean play unflagged', () => {
    const out = scoreReaction(delays, [300, 250, 280, 320, 250], wait + 1400 + 500);
    expect(out.avgMs).toBe(280);
    expect(out.score).toBe(720);
    expect(out.bestMs).toBe(250);
    expect(out.flags).toEqual([]);
  });
  it('flags a result faster than 80 ms', () => {
    expect(scoreReaction(delays, [60, 250, 280, 320, 250], wait + 1500).flags).toContain(
      'too_fast',
    );
  });
  it('charges false starts and flags an impossible clock', () => {
    const out = scoreReaction(delays, [null, 250, 280, 320, 250], wait + 1500);
    expect(out.falseStarts).toBe(1);
    expect(out.avgMs).toBe(420);
    expect(scoreReaction(delays, [250, 250, 250, 250, 250], 2000).flags).toContain('timing');
  });
  it('rejects malformed submissions', () => {
    expect(scoreReaction(delays, [1, 2], wait).score).toBe(0);
    expect(scoreReaction(delays, 'x', wait).flags).toContain('bad_submission');
    expect(scoreReaction(delays, [250, 250, 250, 250, -5], wait + 3000).flags).toContain(
      'bad_submission',
    );
  });
});
