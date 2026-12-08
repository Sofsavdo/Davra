import { ConflictException, Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  type GameDefinition,
  type ScoreInput,
  type StartContext,
} from '../game-engine/game-definition';
import { GameRegistry } from '../game-engine/game-registry';
import { playable } from './external-game-rules';

/**
 * Engine plug-in for provider games (TZ 4.8). The score is never taken from the browser: it arrives
 * in a signed server-to-server callback and is only range-checked here.
 */
@Injectable()
export class ExternalGame implements GameDefinition, OnModuleInit {
  readonly code = 'external' as const;
  readonly trustedOnly = true;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: GameRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async start(ctx: StartContext) {
    const code = String(ctx.params.code ?? '');
    const game = await this.prisma.externalGame.findUnique({ where: { code } });
    if (!game || !playable(game, ctx.now)) {
      throw new ConflictException({
        code: 'EXTERNAL_UNAVAILABLE',
        message: 'This game is not available right now',
      });
    }
    return {
      publicState: { code: game.code, origin: game.origin, url: game.url },
      privateState: {
        code: game.code,
        maxScore: game.maxScore,
        minDurationMs: game.minDurationMs,
        xpReward: game.xpReward,
      },
    };
  }

  score(input: ScoreInput) {
    const state = input.privateState as {
      code: string;
      maxScore: number;
      minDurationMs: number;
      xpReward: number;
    };
    const raw = Number((input.submission as { score?: unknown } | null)?.score);
    const flags: string[] = [];
    let score = Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
    if (score > state.maxScore) {
      flags.push('score_out_of_range');
      score = state.maxScore;
    }
    if (input.elapsedMs < state.minDurationMs) flags.push('too_fast');
    return {
      score,
      flags: flags.length ? flags : undefined,
      xp: state.xpReward,
      result: { score, code: state.code },
    };
  }
}
