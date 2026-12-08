import { encodeStartParam } from '@davra/shared';
import { api } from './api';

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

export function duelWebLink(origin: string, id: string, ref: string | undefined, src: string) {
  const url = new URL(`/d/${id}`, origin);
  if (ref) url.searchParams.set('ref', ref);
  url.searchParams.set('src', src);
  return url.toString();
}

/** `t.me/<bot>?start=...`: works without a Mini App short name, see `quizTelegramLink`. */
export function duelTelegramLink(id: string, ref: string | undefined): string {
  const bot = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? 'davra_bot';
  const payload = encodeStartParam({ kind: 'duel', objectId: id, refUserId: ref, src: 'telegram' });
  return `https://t.me/${bot}?start=${payload}`;
}
