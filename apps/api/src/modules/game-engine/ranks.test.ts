import { describe, expect, it } from 'vitest';
import { rankFor } from './ranks';

describe('rankFor', () => {
  it('follows the owner thresholds', () => {
    expect(rankFor(0).code).toBe('bronze');
    expect(rankFor(999).code).toBe('bronze');
    expect(rankFor(1000).code).toBe('silver');
    expect(rankFor(4999).code).toBe('silver');
    expect(rankFor(5000).code).toBe('gold');
    expect(rankFor(15000).code).toBe('diamond');
    expect(rankFor(40000).code).toBe('boss');
    expect(rankFor(100000).code).toBe('emperor');
  });

  it('reports the next rank and none at the top', () => {
    expect(rankFor(10)).toMatchObject({ nextXp: 1000, nextCode: 'silver', fromXp: 0 });
    expect(rankFor(250000)).toMatchObject({ nextXp: null, nextCode: null, index: 5 });
  });
});
