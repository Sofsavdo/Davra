import { describe, expect, it } from 'vitest';
import { csvCell, parseCsv, toCsv } from './csv';

describe('csv', () => {
  it('parses quotes, commas, newlines and BOM', () => {
    expect(parseCsv('﻿a,b\r\n"x, y","he said ""hi"""\n\n1,2')).toEqual([
      ['a', 'b'],
      ['x, y', 'he said "hi"'],
      ['1', '2'],
    ]);
  });

  it('round-trips and defuses formulas', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    const rows = [['a,b', 'c"d', 'e\nf']];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});
