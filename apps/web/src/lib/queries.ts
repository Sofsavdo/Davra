'use client';

import { useSession } from '@/components/session-provider';
import { api } from './api';
import { type AnsweredQuiz, bizApi, type QuizSummary } from './biz';
import type { Progress } from './progress';
import { useQuery } from './query';
import { type Season, seasonsApi } from './seasons';
import { type TasksList, tasksApi } from './tasks';

/** Shared cache keys: a screen waits for its keys at once, widgets read the same keys. */
export const KEYS = {
  season: 'season.current',
  stats: 'stats.public',
  progress: 'progress',
  mine: 'biz.mine',
  answered: 'biz.answered',
  milestones: 'milestones.mine',
  regions: 'regions.board',
  prizes: 'prizes.mine',
  predictions: 'predictions.list',
  games: 'games.status',
  tasks: 'tasks.list',
} as const;

/** A test's live ranking (home "my test" card). */
export const boardQueryKey = (publicId: string) => `biz.board.${publicId}`;

export interface PublicStats {
  players: number;
  fromInstagram: number;
  recent: { name: string; at: string }[];
}

export type Award = { publicId: string; milestone: number; playerNumber: number };

/** Signed-in requests run once the server has confirmed the session. */
function useAuthed() {
  const { status, authReady } = useSession();
  return status === 'signed-in' && authReady;
}

/** Ready to ask for viewer-dependent data: a guest, or a signed-in person the server confirmed. */
export function useViewerReady() {
  const { status, authReady } = useSession();
  return status === 'anonymous' || (status === 'signed-in' && authReady);
}

export function useSeasonQuery() {
  return useQuery<Season | null>(KEYS.season, () => seasonsApi.current().then((r) => r.season));
}

export function usePublicStats() {
  return useQuery<PublicStats | null>(KEYS.stats, () =>
    fetch('/api/v1/stats/public').then((r) => (r.ok ? (r.json() as Promise<PublicStats>) : null)),
  );
}

export function useProgressQuery() {
  const { status } = useSession();
  const q = useQuery<Progress>(KEYS.progress, () => api<Progress>('GET', '/progress'), {
    enabled: useAuthed(),
  });
  return status === 'signed-in' ? q : { data: null, settled: true };
}

export function useMyQuizzes() {
  return useQuery<QuizSummary[]>(KEYS.mine, () => bizApi.mine(), { enabled: useAuthed() });
}

export function useAnsweredQuizzes() {
  return useQuery<AnsweredQuiz[]>(KEYS.answered, () => bizApi.answered(), {
    enabled: useAuthed(),
  });
}

export function useMilestones() {
  return useQuery<Award[]>(KEYS.milestones, () => api<Award[]>('GET', '/milestones/mine'), {
    enabled: useAuthed(),
  });
}

/** Menu tile → the game code staff switch on and off in the admin panel (Content → Games). */
const GAME_CODE_OF: Record<string, string> = {
  blitz: 'blitz',
  wordTop: 'word_top',
  memory: 'memory',
  iq: 'iq',
  predictions: 'taxmin',
  rooms: 'live_room',
  letters: 'letters',
  externalGames: 'external',
};

/**
 * Hides tiles of games staff switched off. Until the answer is known (and if it fails) every tile
 * shows: the game itself still refuses a switched-off play with a translated message.
 */
export function useGameEnabled(): (tile: string) => boolean {
  const q = useQuery<{ disabled: string[] }>(KEYS.games, () =>
    fetch('/api/v1/games/status').then((r) =>
      r.ok ? (r.json() as Promise<{ disabled: string[] }>) : { disabled: [] },
    ),
  );
  const off = new Set(q.data?.disabled ?? []);
  return (tile) => {
    const code = GAME_CODE_OF[tile];
    return !code || !off.has(code);
  };
}

/** Channel and Instagram tasks for XP (TZ 3 "homiy vazifalari"). */
export function useTasksQuery() {
  const { status } = useSession();
  const q = useQuery<TasksList>(KEYS.tasks, () => tasksApi.list(), { enabled: useAuthed() });
  return status === 'signed-in' ? q : { data: null, settled: true };
}
