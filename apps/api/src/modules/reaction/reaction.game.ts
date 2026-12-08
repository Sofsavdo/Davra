import { Injectable, OnModuleInit } from '@nestjs/common';
import {
  type GameDefinition,
  type ScoreInput,
  type StartContext,
} from '../game-engine/game-definition';
import { GameRegistry } from '../game-engine/game-registry';
import { dealDelays, scoreReaction } from './reaction-rules';

/** REAKSIYA (TZ 4.7): five signals, the average reaction time in milliseconds is the result. */
@Injectable()
export class ReactionGame implements GameDefinition, OnModuleInit {
  readonly code = 'reaction' as const;
  /** Five signals need at least the shortest delays even with instant presses. */
  readonly minDurationMs = 5 * 1_200 - 400;

  constructor(private readonly registry: GameRegistry) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  start(_ctx: StartContext) {
    const delays = dealDelays();
    return {
      publicState: { durationSec: 60, delays },
      privateState: { delays },
    };
  }

  score(input: ScoreInput) {
    const delays = input.privateState.delays as number[];
    const times = (input.submission as { times?: unknown } | null)?.times;
    const out = scoreReaction(delays, times, input.elapsedMs);
    return {
      score: out.score,
      flags: out.flags.length ? out.flags : undefined,
      result: {
        score: out.score,
        avgMs: out.avgMs,
        bestMs: out.bestMs,
        falseStarts: out.falseStarts,
      },
    };
  }
}
