'use client';

import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api';

const KNOWN = new Set([
  'NAME_REJECTED',
  'NAME_REQUIRED',
  'RATE_LIMITED',
  'RECOVERY_INVALID',
  'USE_TELEGRAM',
  'LINK_INVALID',
  'ALREADY_LINKED',
  'QUIZ_NOT_FOUND',
  'ALREADY_ANSWERED',
  'OWN_QUIZ',
  'NOT_ENOUGH_QUESTIONS',
  'NO_MORE_QUESTIONS',
  'QUIZ_INCOMPLETE',
  'COUNT_RANGE',
  'LETTER_BOX_NOT_FOUND',
  'OWN_LETTER_BOX',
  'LETTERS_RESTRICTED',
  'LETTER_NOT_ALLOWED',
  'SIGNED_ONLY',
  'TELEGRAM_REQUIRED',
  'LETTER_LIMIT',
  'LETTER_REJECTED',
  'BIRTHDAY_INVALID',
  'UNLOCK_DATE_INVALID',
  'LETTER_NOT_FOUND',
  'USER_NOT_FOUND',
  'CANNOT_BLOCK_SELF',
  'GATE_REQUIRED',
  'CLAIM_WINDOW_CLOSED',
  'VOUCHER_EXPIRED',
  'VOUCHER_NOT_FOUND',
  'GAME_DISABLED',
  'BLITZ_NOT_ENOUGH_QUESTIONS',
  'ATTEMPT_LIMIT',
  'WORD_NOT_ENOUGH',
  'DUEL_NOT_FOUND',
  'DUEL_TAKEN',
  'DUEL_NOT_READY',
  'DUEL_EXPIRED',
  'DUEL_PRIVATE',
  'ALREADY_PLAYED',
  'REMATCH_NOT_ALLOWED',
  'DUEL_GAME',
  'WORD_MODE',
  'WORD_LANG',
  'CHANNEL_INVALID',
  'CHANNEL_NOT_FOUND',
  'NOT_A_CHANNEL',
  'BOT_NOT_ADMIN',
  'NOT_CHANNEL_ADMIN',
  'CHANNEL_POST_LIMIT',
  'ALREADY_POSTED',
  'POST_FAILED',
  'POST_NOT_FOUND',
  'SEASON_NOT_FOUND',
  'MILESTONE_NOT_FOUND',
  'CHALLENGE_NOT_FOUND',
  'CHALLENGE_ENDED',
  'PREDICTION_NOT_FOUND',
  'PREDICTION_CLOSED',
  'PREDICTION_PICKED',
  'PREDICTION_OPTION',
  'ROOM_NOT_FOUND',
  'ROOM_CLOSED',
  'ROOM_STARTED',
  'ROOM_FULL',
  'ROOM_TOO_SMALL',
  'ROOM_NOT_OWNER',
  'ROOM_NOT_RUNNING',
  'ROOM_COUNTDOWN',
  'ROOM_GAME',
]);

/** Translates an API error code; unknown codes get the generic message. */
export function ErrorText({ error }: { error: unknown }) {
  const t = useTranslations('errors');
  if (!error) return null;
  const code = error instanceof ApiError && KNOWN.has(error.code) ? error.code : 'generic';
  return (
    <p role="alert" className="error">
      {t(code)}
    </p>
  );
}
