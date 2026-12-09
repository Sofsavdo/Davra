import { type ShareSource } from '@davra/shared';
import { api } from './api';
import { botLink } from './share-link';

export interface DuelInfo {
  publicId: string;
  game: 'blitz' | 'word_top' | string;
  params: { mode?: string; category?: string; lang?: string; from?: string; to?: string };
  creatorName: string;
  creatorPublicId: string;
  state: 'waiting_for_creator' | 'open' | 'in_progress' | 'finished' | 'expired' | 'taken';
  role: 'creator' | 'opponent' | 'visitor';
  canPlay: boolean;
  result: null | {
    winner: 'me' | 'them' | 'draw' | 'void';
    me: { score: number };
    them: { name: string; score: number };
  };
  rematchOf: string | null;
}

/** Creates a duel from the settings of the round just played and opens it (TZ 2.1). */
export async function challenge(
  game: string,
  params: Record<string, unknown>,
  open: (path: string) => void,
  fail: (error: unknown) => void,
): Promise<void> {
  try {
    const duel = await api<DuelInfo>('POST', '/duels', { game, params });
    open(`/d/${duel.publicId}`);
  } catch (e) {
    fail(e);
  }
}

/** Bot link for a duel (TZ 3.2); see `botLink`. */
export function duelTelegramLink(
  id: string,
  ref: string | undefined,
  src: ShareSource = 'telegram',
): string {
  return botLink('duel', id, ref, src);
}
