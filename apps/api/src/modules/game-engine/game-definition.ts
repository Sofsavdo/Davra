import { type GameCode, type GameConfig } from '../settings/settings.registry';

export interface StartContext {
  userId: string;
  config: GameConfig;
  now: Date;
  /** Client choices such as a category; each game validates its own. */
  params: Record<string, unknown>;
}

export interface StartResult {
  /** Sent to the client (questions without answers, the round length, ...). */
  publicState: Record<string, unknown>;
  /** Kept on the server only (answer key, seeds). */
  privateState: Record<string, unknown>;
}

export interface ScoreInput {
  privateState: Record<string, unknown>;
  submission: unknown;
  /** Server-measured time between session start and the result. */
  elapsedMs: number;
  config: GameConfig;
}

export interface ScoreResult {
  score: number;
  /** Anything odd (`too_fast`, ...): a flagged play gets no XP and is out of rankings (TZ 7.4). */
  flags?: string[];
  /** Overrides the configured XP reward (e.g. a bonus); ignored for flagged plays. */
  xp?: number;
  /** Returned to the client after completion. */
  result?: Record<string, unknown>;
}

/** What a game provides to the shared engine (TZ 4.8). */
export interface GameDefinition {
  code: GameCode;
  /** Plays finishing sooner than this are flagged `too_fast`. */
  minDurationMs?: number;
  start(ctx: StartContext): StartResult | Promise<StartResult>;
  score(input: ScoreInput): ScoreResult | Promise<ScoreResult>;
}
