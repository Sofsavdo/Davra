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

/**
 * IQ test: 30 original figural, numeric and spatial reasoning items, scored on the server with an
 * item-response model (docs/iq-test.md). The key never leaves the server; a duel replays the seed.
 */
@Injectable()
export class IqGame implements GameDefinition, OnModuleInit {
  readonly code = 'iq' as const;
  /** Thirty items cannot be read, let alone solved, in under two minutes. */
  readonly minDurationMs = 120_000;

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
    const answers = (input.submission as { answers?: unknown } | null)?.answers;
    const est = estimateIq(key, answers);
    // Answering fewer than a third of the items is not a measurement: no score, no ranking.
    const flags = est.answered < Math.ceil(key.length / 3) ? ['too_few_answers'] : [];
    return { score: est.iq, flags, result: { ...est } };
  }
}
