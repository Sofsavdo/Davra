import { api } from './api';

export type TaskStatus = 'todo' | 'opened' | 'pending' | 'done' | 'revoked';

export interface UserTask {
  id: string;
  kind: 'telegram_channel' | 'instagram';
  /** Sponsor name, or null for Davra's own task. */
  sponsor: string | null;
  titles: Record<string, string>;
  url: string;
  xp: number;
  required: boolean;
  status: TaskStatus;
}

export interface TasksList {
  telegramVerified: boolean;
  tasks: UserTask[];
  /** XP still to earn from tasks not done yet. */
  xpLeft: number;
}

export interface CompleteResult {
  status: TaskStatus;
  xpGranted: number;
  checkFailed?: boolean;
}

export const tasksApi = {
  list: () => api<TasksList>('GET', '/sponsor-tasks'),
  open: (id: string) => api<{ status: TaskStatus }>('POST', `/sponsor-tasks/${id}/open`),
  complete: (id: string) => api<CompleteResult>('POST', `/sponsor-tasks/${id}/complete`),
};

/** The task's title in the reader's language (Uzbek when that one is missing). */
export const taskTitle = (titles: Record<string, string>, locale: string): string =>
  titles[locale] || titles.uz || Object.values(titles)[0] || '';
