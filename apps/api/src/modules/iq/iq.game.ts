import { Injectable, OnModuleInit } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import {
  type GameDefinition,
  type ScoreInput,
  type StartContext,
} from '../game-engine/game-definition';
import { GameRegistry } from '../game-engine/game-registry';
import { type IqKeyEntry, buildIqTest } from './iq-bank';
import { estimateIq } from './iq-scoring';

/** Recommended pace shown to the player; the test is not hard-timed (a power test, not a speed test). */
const SUGGESTED_MIN = 25;

/** Under this a task cannot have been read and solved. */
const RUSHED_MS = 2_500;

/** True when at least half of the answered tasks were answered faster than they can be read. */
export function isRushed(times: unknown, answered: number): boolean {
  if (!Array.isArray(times) || answered === 0) return false;
  const fast = times.filter((t) => typeof t === 'number' && t >= 0 && t < RUSHED_MS).length;
  return fast >= Math.ceil(answered / 2);
}

/**
 * IQ test: 25 original figural, numeric and spatial reasoning items, scored on the server with an
 * item-response model (docs/iq-test.md). The key never leaves the server; a duel replays the seed.
 */
@Injectable()
export class IqGame implements GameDefinition, OnModuleInit {
  readonly code = 'iq' as const;
  /** Twenty-five items cannot be read, let alone solved, in under a minute and a half. */
  readonly minDurationMs = 90_000;

  constructor(private readonly registry: GameRegistry) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  fixedFrom(privateState: Record<string, unknown>) {
    return { seed: privateState.seed };
  }

  start(ctx: StartContext) {
    const pinned = ctx.fixed?.seed;
    const seed = typeof pinned === 'number' ? pinned : randomInt(1, 2 ** 31);
    const test = buildIqTest(seed);
    return {
      publicState: { items: test.items, suggestedMin: SUGGESTED_MIN },
      privateState: { seed, key: test.key },
    };
  }

  score(input: ScoreInput) {
    const key = input.privateState.key as IqKeyEntry[];
    const sub = input.submission as { answers?: unknown; times?: unknown } | null;
    const est = estimateIq(key, sub?.answers);
    const flags: string[] = [];
    // Answering fewer than a third of the items is not a measurement: no score, no ranking.
    if (est.answered < Math.ceil(key.length / 3)) flags.push('too_few_answers');
    // Tapping through without reading (the client reports how long each task was on screen).
    if (isRushed(sub?.times, est.answered)) flags.push('rushed');
    return { score: est.iq, flags, result: { ...est, reliable: flags.length === 0 } };
  }
}
