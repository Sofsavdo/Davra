import { IQ_KINDS, type IqItem, type IqKind, type IqLevel } from '@davra/shared';
import { buildAnalogy, buildOdd } from './iq-figural';
import { type BuiltItem, buildMatrix } from './iq-matrix';
import { Rng } from './iq-rng';
import { buildLetter, buildNumber } from './iq-series';
import { buildRotation } from './iq-spatial';

const BUILDERS: Record<IqKind, (rng: Rng, level: number) => BuiltItem> = {
  matrix: buildMatrix,
  number: buildNumber,
  letter: buildLetter,
  analogy: buildAnalogy,
  rotation: buildRotation,
  odd: buildOdd,
};

export interface IqKeyEntry {
  kind: IqKind;
  level: IqLevel;
  correct: number;
  /** Number of options, for the chance level in scoring. */
  options: number;
}

export interface IqTest {
  items: IqItem[];
  key: IqKeyEntry[];
}

/** Items per kind and level: 6 kinds x 5 levels = 30 items. */
export const IQ_TEST_LENGTH = IQ_KINDS.length * 5;

/** Builds the whole test from a seed: five levels, each with one item of every kind, easy to hard. */
export function buildIqTest(seed: number): IqTest {
  const rng = new Rng(seed);
  const items: IqItem[] = [];
  const key: IqKeyEntry[] = [];
  for (const level of [1, 2, 3, 4, 5] as const) {
    for (const kind of rng.shuffle(IQ_KINDS)) {
      const built = BUILDERS[kind](rng, level);
      items.push({
        id: `i${items.length + 1}`,
        kind,
        level,
        stem: built.stem,
        options: built.options,
      });
      key.push({ kind, level, correct: built.correct, options: built.options.length });
    }
  }
  return { items, key };
}
