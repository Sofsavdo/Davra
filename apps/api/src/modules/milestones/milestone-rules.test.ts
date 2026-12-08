import { describe, expect, it } from 'vitest';
import { parseThresholds } from './milestone-rules';

describe('milestone thresholds', () => {
  it('parses, sorts and drops junk', () => {
    expect(parseThresholds('3000000, 1000000')).toEqual([1000000, 3000000]);
    expect(parseThresholds('5,5,x,-2,0,1.5')).toEqual([5]);
    expect(parseThresholds('')).toEqual([]);
  });
});
