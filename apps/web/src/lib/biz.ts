import { type ShareSource } from '@davra/shared';
import { invalidate } from './query';
import { api } from './api';
import { botLink } from './share-link';

export interface QuestionOption {
  emoji: string;
  label: string;
}

export interface PublicQuestion {
  position: number;
  text: string;
  options: QuestionOption[];
}

export interface AuthorQuestion extends PublicQuestion {
  section: string;
  authorChoice: number | null;
}

export interface TierProgress {
  tier: 'none' | 'silver' | 'gold' | 'diamond';
  friendsAnswered: number;
  nextTier: 'silver' | 'gold' | 'diamond' | null;
  remaining: number | null;
}

export interface AuthorQuiz {
  publicId: string;
  status: 'draft' | 'published';
  lang: string;
  questionCount: number;
  seasonCode: string | null;
  questions: AuthorQuestion[];
  progress: TierProgress;
  publishedAt: string | null;
}

export interface QuizSummary {
  publicId: string;
  status: 'draft' | 'published';
  questionCount: number;
  progress: TierProgress;
  createdAt: string;
}

export interface AnsweredQuiz {
  publicId: string;
  authorName: string;
  score: number;
  questionCount: number;
  total: number;
  rank: number;
}

export interface MyResult {
  score: number;
  total: number;
  rank: number;
}

export interface PublicQuiz {
  publicId: string;
  authorName: string;
  authorPublicId: string;
  /** Author's secret-letter box: the friend's next step after the result. */
  authorLetterBoxId: string | null;
  lang: string;
  questionCount: number;
  friendsAnswered: number;
  seasonCode: string | null;
  skin?: { from: string; to: string; accent: string; elements: string[] } | null;
  isAuthor: boolean;
  questions: PublicQuestion[];
  myResult: MyResult | null;
}

export interface AnswerResult extends MyResult {
  authorName: string;
  friendsAnswered: number;
}

export interface RecapItem {
  position: number;
  text: string;
  options: PublicQuestion['options'];
  authorChoice: number;
  myChoice: number;
  hit: boolean;
}

export interface Leaderboard {
  total: number;
  questionCount: number;
  entries: { rank: number; displayName: string; score: number; isMe: boolean }[];
}

const q = (publicId: string) => `/quizzes/${encodeURIComponent(publicId)}`;

export const bizApi = {
  create: (questionCount: number, lang?: string) =>
    api<AuthorQuiz>('POST', '/quizzes', { questionCount, lang }).finally(() =>
      invalidate('biz.mine'),
    ),
  edit: (publicId: string) => api<AuthorQuiz>('GET', `${q(publicId)}/edit`),
  replace: (publicId: string, position: number) =>
    api<AuthorQuiz>('POST', `${q(publicId)}/questions/${position}/replace`),
  choose: (publicId: string, position: number, choice: number) =>
    api<AuthorQuiz>('PUT', `${q(publicId)}/questions/${position}/choice`, { choice }),
  publish: (publicId: string) =>
    api<AuthorQuiz>('POST', `${q(publicId)}/publish`).finally(() => invalidate('biz.mine')),
  remove: (publicId: string) =>
    api<void>('DELETE', q(publicId)).finally(() => invalidate('biz.mine')),
  mine: () => api<QuizSummary[]>('GET', '/me/quizzes'),
  answered: () => api<AnsweredQuiz[]>('GET', '/me/quizzes/answered'),
  get: (publicId: string) => api<PublicQuiz>('GET', q(publicId)),
  answer: (
    publicId: string,
    body: { choices: number[]; deviceId?: string; ref?: string; src?: string },
  ) =>
    api<AnswerResult>('POST', `${q(publicId)}/answers`, body).finally(() =>
      invalidate('biz.answered', 'progress'),
    ),
  myRecap: (publicId: string) => api<RecapItem[]>('GET', `${q(publicId)}/my-recap`),
  leaderboard: (publicId: string) => api<Leaderboard>('GET', `${q(publicId)}/leaderboard`),
  shareEvent: (body: {
    objectType?: string;
    objectId: string;
    event: string;
    ref?: string;
    src?: string;
  }) => api<void>('POST', '/share-events', { objectType: 'quiz', ...body }).catch(() => undefined),
};

/** Bot link that carries the share payload (Q10, TZ 3.2); see `botLink`. */
export function quizTelegramLink(
  publicId: string,
  ref: string | undefined,
  src: ShareSource,
): string {
  return botLink('quiz', publicId, ref, src);
}

/** Seasonal skin (TZ 4.1): every answer adds one element. */
const SKINS: Record<string, string[]> = {
  new_year_2027: ['🎄', '⭐', '🎁', '🔔', '❄️', '🍬', '🎀', '🕯️', '🧦', '🦌'],
  navruz_2027: ['🌷', '🍲', '🥟', '🌿', '🪁', '🌸', '🍯', '🫖', '🌼', '🍞'],
};
const DEFAULT_SKIN = ['✨', '💫', '🌟', '⭐'];

export function skinElements(
  seasonCode: string | null,
  count: number,
  fromServer?: string[],
): string[] {
  const set = fromServer?.length ? fromServer : (seasonCode && SKINS[seasonCode]) || DEFAULT_SKIN;
  return Array.from({ length: count }, (_, i) => set[i % set.length]!);
}
