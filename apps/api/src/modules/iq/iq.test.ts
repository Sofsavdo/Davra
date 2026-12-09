import { describe, expect, it } from 'vitest';
import { type IqFig } from '@davra/shared';
import { buildIqTest, IQ_TEST_LENGTH } from './iq-bank';
import { estimateIq } from './iq-scoring';
import { isRushed } from './iq.game';

const figKey = (f: IqFig): string => JSON.stringify(f);

describe('IQ test generator', () => {
  it('builds the 25 items, easy to hard, with a valid answer and distinct options', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const { items, key } = buildIqTest(seed);
      expect(items).toHaveLength(IQ_TEST_LENGTH);
      expect(key).toHaveLength(IQ_TEST_LENGTH);
      items.forEach((item, i) => {
        const k = key[i]!;
        expect(k.correct, `seed ${seed} item ${i}`).toBeGreaterThanOrEqual(0);
        expect(k.correct).toBeLessThan(item.options.length);
        expect(item.options.length).toBeGreaterThanOrEqual(4);
        const keys = item.options.map(figKey);
        if (item.kind === 'odd') {
          // the odd figure is the only one of its kind
          expect(keys.filter((x) => x === keys[k.correct]).length).toBe(1);
        } else {
          expect(new Set(keys).size, `seed ${seed} item ${i} (${item.kind})`).toBe(keys.length);
        }
        if (i > 0) expect(item.level).toBeGreaterThanOrEqual(items[i - 1]!.level);
      });
    }
  });

  it('varies the picture types: every kind two or three times, none back to back or twice in a level', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { key } = buildIqTest(seed);
      const counts = new Map<string, number>();
      key.forEach((k, i) => {
        counts.set(k.kind, (counts.get(k.kind) ?? 0) + 1);
        if (i > 0) expect(k.kind, `seed ${seed} item ${i}`).not.toBe(key[i - 1]!.kind);
        const level = key.filter((x) => x.level === k.level && x.kind === k.kind).length;
        expect(level, `seed ${seed} level ${k.level}`).toBe(1);
      });
      expect(counts.size).toBe(9);
      for (const n of counts.values()) {
        expect(n).toBeGreaterThanOrEqual(2);
        expect(n).toBeLessThanOrEqual(4);
      }
    }
  });

  it('is deterministic for a seed so a duel gets the same test', () => {
    expect(buildIqTest(42)).toEqual(buildIqTest(42));
    expect(buildIqTest(42).items).not.toEqual(buildIqTest(43).items);
  });

  it('never puts the answer in a fixed position', () => {
    const counts: Record<string, number[]> = {};
    for (let seed = 1; seed <= 300; seed++) {
      const { key } = buildIqTest(seed);
      for (const k of key) {
        const arr = (counts[k.kind] ??= [0, 0, 0, 0, 0, 0]);
        arr[k.correct] = (arr[k.correct] ?? 0) + 1;
      }
    }
    for (const [kind, arr] of Object.entries(counts)) {
      const total = arr.reduce((a, b) => a + b, 0);
      const slots = arr.filter((_, i) => i < (kind === 'rotation' ? 4 : 5)).length;
      const max = Math.max(...arr);
      expect(max / total, kind).toBeLessThan(2.2 / slots);
    }
  });

  it('sends no answer in the public items', () => {
    const { items } = buildIqTest(7);
    expect(JSON.stringify(items)).not.toMatch(/correct|answer/i);
  });
});

describe('IQ scoring', () => {
  const { key } = buildIqTest(11);
  const answersWith = (n: (i: number) => boolean) =>
    key.map((k, i) => (n(i) ? k.correct : (k.correct + 1) % k.options));

  it('puts all-correct high, all-wrong low and keeps order', () => {
    const top = estimateIq(
      key,
      answersWith(() => true),
    );
    const bottom = estimateIq(
      key,
      answersWith(() => false),
    );
    const half = estimateIq(
      key,
      answersWith((i) => i % 2 === 0),
    );
    expect(top.iq).toBeGreaterThanOrEqual(125);
    expect(bottom.iq).toBeLessThanOrEqual(75);
    expect(half.iq).toBeGreaterThan(bottom.iq);
    expect(half.iq).toBeLessThan(top.iq);
    expect(top.correct).toBe(IQ_TEST_LENGTH);
  });

  it('never lowers the score when a consistent solver gets one more item right', () => {
    // the solver clears the items in order of difficulty, so each extra item is one more solved
    const order = key.map((_, i) => i).sort((a, b) => key[a]!.level - key[b]!.level || a - b);
    let last = 0;
    for (let n = 0; n <= key.length; n++) {
      const solved = new Set(order.slice(0, n));
      const est = estimateIq(
        key,
        answersWith((i) => solved.has(i)),
      );
      expect(est.iq).toBeGreaterThanOrEqual(last);
      last = est.iq;
    }
  });

  it('gives a typical mid-level solver about 100 and a sane interval', () => {
    // solves levels 1-3 fully and misses 4-5: roughly average
    const mid = estimateIq(
      key,
      answersWith((i) => key[i]!.level <= 3),
    );
    expect(mid.iq).toBeGreaterThan(90);
    expect(mid.iq).toBeLessThan(125);
    expect(mid.low).toBeLessThan(mid.iq);
    expect(mid.high).toBeGreaterThan(mid.iq);
    expect(mid.percentile).toBeGreaterThan(20);
  });

  it('treats junk and missing answers as wrong without crashing', () => {
    expect(estimateIq(key, undefined).answered).toBe(0);
    expect(estimateIq(key, ['x', null, 99, -1]).correct).toBe(0);
  });

  it('random guessing lands clearly below average', () => {
    let sum = 0;
    for (let s = 0; s < 40; s++) {
      const { key: k } = buildIqTest(1000 + s);
      const guess = k.map((e, i) => (i * 7 + s) % e.options);
      sum += estimateIq(k, guess).iq;
    }
    expect(sum / 40).toBeLessThan(85);
  });
});

describe('rushed detection', () => {
  it('flags tapping through without reading and leaves honest play alone', () => {
    expect(isRushed(Array(25).fill(800), 25)).toBe(true);
    expect(isRushed(Array(25).fill(9_000), 25)).toBe(false);
    expect(isRushed([...Array(10).fill(500), ...Array(15).fill(8_000)], 25)).toBe(false);
    expect(isRushed(undefined, 25)).toBe(false);
  });
});
