import { decodeStartParam } from '@davra/shared';

/**
 * Where a Mini App `startapp` value leads (TZ 3.2). Mirrors the bot's `/start` routing so a person
 * lands on the same screen whether they came through the bot or opened the Mini App directly.
 * Returns null for anything unknown: the home screen stays as it is.
 */
export function startParamRoute(raw: string | null | undefined): string | null {
  const payload = decodeStartParam(raw);
  if (!payload) return null;
  const base =
    payload.kind === 'quiz'
      ? '/q'
      : payload.kind === 'letter_box'
        ? '/l'
        : payload.kind === 'duel'
          ? '/d'
          : payload.kind === 'group_challenge'
            ? '/g'
            : null;
  if (!base) return null;
  const query = new URLSearchParams();
  if (payload.refUserId) query.set('ref', payload.refUserId);
  query.set('src', payload.src ?? 'telegram');
  return `${base}/${payload.objectId}?${query.toString()}`;
}
