import { randomInt } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, OnModuleInit } from '@nestjs/common';
import { LOCALES } from '@davra/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { scoreBlitz, type KeyEntry } from '../blitz/blitz-scoring';
import {
  type GameDefinition,
  type ScoreInput,
  type StartContext,
} from '../game-engine/game-definition';
import { GameRegistry } from '../game-engine/game-registry';
import { buildable, letterCounts, MIN_WORD_LENGTH, scoreLetters } from './word-top-rules';

const DEFAULT_LETTERS_SEC = 90;
const DEFAULT_TRANSLATE_SEC = 60;
const SEED_MIN_LENGTH = 6;
const SEED_MAX_LENGTH = 7;
/** A round needs a few words besides the seed, otherwise it is not a game. */
const MIN_EXTRA_WORDS = 3;
const SEED_TRIES = 20;
const POOL_SIZE = 60;
const MIN_PAIRS = 10;

type Mode = 'letters' | 'translate';

function shuffle<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const isLang = (v: unknown): v is string =>
  typeof v === 'string' && (LOCALES as readonly string[]).includes(v);

/** SO'Z TOP (TZ 4.4): make words from given letters, or find the translation. */
@Injectable()
export class WordTopGame implements GameDefinition, OnModuleInit {
  readonly code = 'word_top' as const;
  readonly minDurationMs = 3_000;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: GameRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  fixedFrom(privateState: Record<string, unknown>) {
    if (privateState.mode === 'letters') return { seed: String(privateState.seed) };
    return { pairIds: (privateState.key as KeyEntry[]).map((k) => k.id) };
  }

  async start(ctx: StartContext) {
    const mode = ctx.params.mode as Mode | undefined;
    if (mode === 'letters') return this.startLetters(ctx);
    if (mode === 'translate') return this.startTranslate(ctx);
    throw new BadRequestException({ code: 'WORD_MODE', message: 'Choose a mode' });
  }

  private async startLetters(ctx: StartContext) {
    const lang = ctx.params.lang;
    if (!isLang(lang)) {
      throw new BadRequestException({ code: 'WORD_LANG', message: 'Choose a language' });
    }
    const pinnedSeed = ctx.fixed?.seed as string | undefined;
    const seeds = pinnedSeed
      ? [{ word: pinnedSeed }]
      : await this.prisma.$queryRaw<{ word: string }[]>`
      SELECT word FROM word_bank
      WHERE lang = ${lang} AND length BETWEEN ${SEED_MIN_LENGTH} AND ${SEED_MAX_LENGTH}
      ORDER BY random() LIMIT ${SEED_TRIES}`;
    for (const { word: seed } of seeds) {
      const counts = letterCounts(seed);
      const klass = [...counts.keys()].join('');
      const rows = await this.prisma.$queryRaw<{ word: string }[]>`
        SELECT word FROM word_bank
        WHERE lang = ${lang} AND length BETWEEN ${MIN_WORD_LENGTH} AND ${seed.length}
          AND word ~ ${`^[${klass}]+$`}`;
      const valid = rows.map((r) => r.word).filter((w) => buildable(w, counts));
      if (valid.length - 1 < MIN_EXTRA_WORDS) continue;
      const durationSec = ctx.config.durationSec > 0 ? ctx.config.durationSec : DEFAULT_LETTERS_SEC;
      return {
        publicState: {
          mode: 'letters',
          durationSec,
          minLength: MIN_WORD_LENGTH,
          letters: shuffle([...seed]),
          possible: valid.length,
        },
        privateState: { mode: 'letters', seed, valid, durationSec },
      };
    }
    throw new ConflictException({
      code: 'WORD_NOT_ENOUGH',
      message: 'Not enough words in this language yet',
    });
  }

  private async startTranslate(ctx: StartContext) {
    const { from, to } = ctx.params;
    if (!isLang(from) || !isLang(to) || from === to) {
      throw new BadRequestException({ code: 'WORD_LANG', message: 'Choose two languages' });
    }
    type PairRow = { id: string; word: string; translation: string };
    const pinned = ctx.fixed?.pairIds as string[] | undefined;
    const found = pinned
      ? await this.prisma.$queryRaw<PairRow[]>`
          SELECT id, word, translation FROM word_pairs WHERE id = ANY(${pinned}::uuid[])`
      : await this.prisma.$queryRaw<PairRow[]>`
          SELECT id, word, translation FROM word_pairs
          WHERE from_lang = ${from} AND to_lang = ${to}
          ORDER BY random() LIMIT ${POOL_SIZE}`;
    const order = new Map((pinned ?? []).map((id, i) => [id, i]));
    const rows = pinned ? [...found].sort((a, b) => order.get(a.id)! - order.get(b.id)!) : found;
    const pool = [...new Map(rows.map((r) => [r.translation, r])).values()];
    if (pool.length < MIN_PAIRS) {
      throw new ConflictException({
        code: 'WORD_NOT_ENOUGH',
        message: 'Not enough words in this language yet',
      });
    }
    const questions = pool.map((row) => {
      const wrong = shuffle(pool.filter((r) => r.id !== row.id))
        .slice(0, 3)
        .map((r) => r.translation);
      const options = shuffle([row.translation, ...wrong]);
      return { id: row.id, text: row.word, options, correct: options.indexOf(row.translation) };
    });
    const durationSec = ctx.config.durationSec > 0 ? ctx.config.durationSec : DEFAULT_TRANSLATE_SEC;
    return {
      publicState: {
        mode: 'translate',
        durationSec,
        questions: questions.map((q) => ({ id: q.id, text: q.text, options: q.options })),
      },
      privateState: {
        mode: 'translate',
        key: questions.map((q): KeyEntry => ({ id: q.id, correct: q.correct })),
        durationSec,
      },
    };
  }

  score(input: ScoreInput) {
    const state = input.privateState;
    const submission = (input.submission ?? {}) as { words?: unknown; answers?: unknown };
    if (state.mode === 'letters') {
      const valid = state.valid as string[];
      const out = scoreLetters(valid, String(state.seed), submission.words);
      return {
        score: out.score,
        result: {
          score: out.score,
          words: out.accepted.length,
          possible: valid.length,
          usedSeed: out.usedSeed,
        },
      };
    }
    const key = state.key as KeyEntry[];
    const out = scoreBlitz(key, submission.answers, {
      durationMs: (Number(state.durationSec) || DEFAULT_TRANSLATE_SEC) * 1000,
      elapsedMs: input.elapsedMs,
    });
    return {
      score: out.score,
      flags: out.flags,
      result: { score: out.score, correct: out.correct, answered: out.answered, total: key.length },
    };
  }
}
