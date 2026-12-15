import { type BotLocale, botText } from '../bot/bot.messages';

/** Questions in one in-chat round (Q120). */
export const QUIZ_QUESTIONS = 5;
/** Seconds a question stays open; the card is edited once when it closes (CLAUDE.md: ≤ 1 edit / 30 s). */
export const QUIZ_SECONDS = 30;
/** Rounds a group may start per hour, so the chat is not flooded. */
export const QUIZ_ROUNDS_PER_HOUR = 6;
/** Names shown under a closed question. */
export const QUIZ_FIRST_SHOWN = 3;
/** Rows of the final leaderboard. */
export const QUIZ_BOARD_SHOWN = 10;

export const QUIZ_LETTERS = ['A', 'B', 'C', 'D'] as const;

/** 10 points for a right answer, plus up to 5 for speed (one less every 6 seconds). */
export function quizPoints(elapsedMs: number): number {
  const seconds = Math.max(0, elapsedMs) / 1000;
  return 10 + Math.max(0, 5 - Math.floor(seconds / 6));
}

export interface QuizQuestionView {
  text: string;
  options: string[];
}

function optionLines(options: string[]): string {
  return options.map((o, i) => `${QUIZ_LETTERS[i] ?? '?'}) ${o}`).join('\n');
}

export function questionText(
  locale: BotLocale,
  q: QuizQuestionView,
  n: number,
  total: number,
): string {
  return botText(locale, 'quizQuestion', {
    n,
    total,
    text: q.text,
    options: optionLines(q.options),
    seconds: QUIZ_SECONDS,
  });
}

/** The question as it stays in the chat after it closes: right answer, fastest names, answer count. */
export function closedQuestionText(
  locale: BotLocale,
  q: QuizQuestionView & { correct: number },
  n: number,
  total: number,
  firstNames: string[],
  answered: number,
): string {
  const head = botText(locale, 'quizQuestion', {
    n,
    total,
    text: q.text,
    options: optionLines(q.options),
    seconds: QUIZ_SECONDS,
  })
    .split('\n\n')
    .slice(0, 3)
    .join('\n\n');
  const answer = `${QUIZ_LETTERS[q.correct] ?? '?'}) ${q.options[q.correct] ?? ''}`;
  const lines = [
    botText(locale, 'quizReveal', { answer }),
    firstNames.length > 0
      ? botText(locale, 'quizFirst', { names: firstNames.join(', ') })
      : botText(locale, 'quizNobodyRight'),
    botText(locale, 'quizAnswered', { count: answered }),
  ];
  return `${head}\n\n${lines.join('\n')}`;
}

const MEDALS = ['🥇', '🥈', '🥉'];

export function boardText(locale: BotLocale, rows: { name: string; points: number }[]): string {
  if (rows.length === 0) return botText(locale, 'quizFinalEmpty');
  const board = rows
    .slice(0, QUIZ_BOARD_SHOWN)
    .map((r, i) => `${MEDALS[i] ?? `${i + 1}.`} ${r.name} — ${r.points}`)
    .join('\n');
  return botText(locale, 'quizFinal', { board });
}

/** Short ids keep callback data well under Telegram's 64 bytes. */
export function roundId(random: () => number = Math.random): string {
  let id = '';
  while (id.length < 8) id += Math.floor(random() * 36).toString(36);
  return id;
}
