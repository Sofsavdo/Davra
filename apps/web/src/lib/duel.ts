import { type ShareSource } from '@davra/shared';
import { api } from './api';
import { botLink, shareMessage, telegramShareUrl } from './share-link';
import { currentTelegramWebApp } from './telegram';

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
  /** What the creator scored: the number a friend is asked to beat. */
  creatorScore: number | null;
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

/** Makes a duel out of a test just finished, so the person does not sit it twice. */
export function duelFromSession(
  sessionId: string,
  params: Record<string, unknown> = {},
): Promise<DuelInfo> {
  return api<DuelInfo>('POST', '/duels/from-session', { sessionId, params });
}

/**
 * Sends a duel invitation straight away: Telegram's share sheet inside the Mini App, the system
 * share sheet elsewhere, a copied message as the last resort. The invitation comes first and the
 * link below it. Resolves to what happened, so the page can say "copied".
 */
export async function sendDuelInvite(
  publicId: string,
  ref: string | undefined,
  text: string,
  isMiniApp: boolean,
): Promise<'shared' | 'copied' | 'failed'> {
  const webApp = currentTelegramWebApp();
  if (isMiniApp && webApp) {
    webApp.openTelegramLink(telegramShareUrl(duelTelegramLink(publicId, ref), text));
    return 'shared';
  }
  const message = shareMessage(duelTelegramLink(publicId, ref, 'other'), text);
  if (navigator.share) {
    try {
      await navigator.share({ text: message });
      return 'shared';
    } catch {
      // cancelled or unsupported: copy instead
    }
  }
  try {
    await navigator.clipboard.writeText(message);
    return 'copied';
  } catch {
    return 'failed';
  }
}
