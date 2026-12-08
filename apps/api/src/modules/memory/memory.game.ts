import { Injectable, OnModuleInit } from '@nestjs/common';
import {
  type GameDefinition,
  type ScoreInput,
  type StartContext,
} from '../game-engine/game-definition';
import { GameRegistry } from '../game-engine/game-registry';
import { dealDeck, MEMORY_PAIRS, MEMORY_ROUND_SEC, MIN_FLIP_MS, scoreMemory } from './memory-rules';

/** MEMORY (TZ 4.7): find all pairs; score = time and wrong turns, replayed on the server. */
@Injectable()
export class MemoryGame implements GameDefinition, OnModuleInit {
  readonly code = 'memory' as const;
  readonly minDurationMs = MEMORY_PAIRS * 2 * MIN_FLIP_MS;

  constructor(private readonly registry: GameRegistry) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  start(ctx: StartContext) {
    const durationSec = ctx.config.durationSec > 0 ? ctx.config.durationSec : MEMORY_ROUND_SEC;
    const deck = dealDeck();
    return {
      publicState: { durationSec, symbols: deck },
      privateState: { deck },
    };
  }

  score(input: ScoreInput) {
    const deck = input.privateState.deck as number[];
    const flips = (input.submission as { flips?: unknown } | null)?.flips;
    const out = scoreMemory(deck, flips, input.elapsedMs);
    return {
      score: out.score,
      flags: out.flags.length ? out.flags : undefined,
      result: {
        score: out.score,
        matched: out.matched,
        errors: out.errors,
        complete: out.complete,
      },
    };
  }
}
