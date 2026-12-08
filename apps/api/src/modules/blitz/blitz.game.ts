import { BadRequestException, ConflictException, Injectable, OnModuleInit } from '@nestjs/common';
import { LOCALES } from '@davra/shared';
import { PrismaService } from '../../prisma/prisma.service';
import {
  type GameDefinition,
  type ScoreInput,
  type StartContext,
} from '../game-engine/game-definition';
import { GameRegistry } from '../game-engine/game-registry';
import {
  BLITZ_CATEGORIES,
  CEFR_LEVELS,
  type BlitzCategory,
  type KeyEntry,
  scoreBlitz,
} from './blitz-scoring';

/** Questions dealt per round: far more than anyone answers in 60 s. */
const POOL_SIZE = 60;
const MIN_POOL = 10;
const DEFAULT_ROUND_SEC = 60;

/** BLITZ QUIZ (TZ 4.4): 60 seconds, score = correct answers + speed bonus. */
@Injectable()
export class BlitzGame implements GameDefinition, OnModuleInit {
  readonly code = 'blitz' as const;
  /** Even ten instant answers take longer than this. */
  readonly minDurationMs = 3_000;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: GameRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  fixedFrom(privateState: Record<string, unknown>) {
    return { questionIds: (privateState.key as KeyEntry[]).map((k) => k.id) };
  }

  async start(ctx: StartContext) {
    const category = ctx.params.category as BlitzCategory | undefined;
    if (!category || !(BLITZ_CATEGORIES as readonly string[]).includes(category)) {
      throw new BadRequestException({ code: 'BLITZ_CATEGORY', message: 'Choose a category' });
    }
    const lang = ctx.params.lang;
    if (typeof lang !== 'string' || !(LOCALES as readonly string[]).includes(lang)) {
      throw new BadRequestException({ code: 'BLITZ_LANG', message: 'Choose a language' });
    }
    const level = ctx.params.level;
    if (level !== undefined && !(CEFR_LEVELS as readonly string[]).includes(String(level))) {
      throw new BadRequestException({ code: 'BLITZ_LEVEL', message: 'Unknown level' });
    }
    type Row = { id: string; text: string; options: string[]; correct: number };
    const pinned = ctx.fixed?.questionIds as string[] | undefined;
    let rows: Row[];
    if (pinned) {
      // A duel's second player gets exactly the first player's questions, in the same order.
      const found = await this.prisma.$queryRaw<Row[]>`
        SELECT id, text, options, correct FROM blitz_questions WHERE id = ANY(${pinned}::uuid[])`;
      const byId = new Map(found.map((r) => [r.id, r]));
      rows = pinned.flatMap((id) => byId.get(id) ?? []);
    } else {
      // `random()` over one category and language: the pool is thousands of rows at most.
      rows = await this.prisma.$queryRaw<Row[]>`
        SELECT id, text, options, correct FROM blitz_questions
        WHERE active AND category = ${category} AND lang = ${lang}
          AND (${level ?? null}::text IS NULL OR level = ${level ?? null})
        ORDER BY random() LIMIT ${POOL_SIZE}`;
    }
    // A pinned set (duel, daily) may be short by design, but must still be complete enough to be fair.
    if (rows.length < (pinned ? Math.min(pinned.length, MIN_POOL) : MIN_POOL)) {
      throw new ConflictException({
        code: 'BLITZ_NOT_ENOUGH_QUESTIONS',
        message: 'Not enough questions in this category yet',
      });
    }
    const durationSec = ctx.config.durationSec > 0 ? ctx.config.durationSec : DEFAULT_ROUND_SEC;
    return {
      publicState: {
        category,
        durationSec,
        // No `correct` here: the key stays in the private state (TZ 7.4).
        questions: rows.map((r) => ({ id: r.id, text: r.text, options: r.options })),
      },
      privateState: {
        key: rows.map((r): KeyEntry => ({ id: r.id, correct: r.correct })),
        durationSec,
      },
    };
  }

  score(input: ScoreInput) {
    const key = input.privateState.key as KeyEntry[];
    const durationSec = Number(input.privateState.durationSec) || DEFAULT_ROUND_SEC;
    const answers = (input.submission as { answers?: unknown } | null)?.answers;
    const out = scoreBlitz(key, answers, {
      durationMs: durationSec * 1000,
      elapsedMs: input.elapsedMs,
    });
    return {
      score: out.score,
      flags: out.flags,
      result: { correct: out.correct, answered: out.answered, total: key.length, score: out.score },
    };
  }
}
