/**
 * Share-link payloads (TZ 2.2, 3.2). Telegram's `startapp` parameter allows at most 64 characters
 * from [A-Za-z0-9_-], so objects and users are referenced by short public ids.
 *
 * Format: `<kind>_<objectId>[_<refUserId>[_<src>]]`, e.g. `t_Ab3dE5fG7h_Zx9yW8vU7t_i`.
 */

export const PUBLIC_ID_LENGTH = 10;
const PUBLIC_ID_RE = /^[A-Za-z0-9]{10}$/;
const BASE62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** Kinds of shareable objects (TZ 3.2): test, letter box, duel, group challenge, prize page, card. */
export const SHARE_KINDS = {
  t: 'quiz',
  l: 'letter_box',
  d: 'duel',
  g: 'group_challenge',
  p: 'prize',
  c: 'card',
} as const;
export type ShareKindCode = keyof typeof SHARE_KINDS;
export type ShareKind = (typeof SHARE_KINDS)[ShareKindCode];

/** Traffic sources recorded with every share (TZ 2.2 `src`). One character each in `startapp`. */
export const SHARE_SOURCES = {
  t: 'telegram',
  i: 'instagram',
  s: 'telegram_story',
  g: 'group',
  c: 'channel',
  w: 'web',
  o: 'other',
} as const;
export type ShareSourceCode = keyof typeof SHARE_SOURCES;
export type ShareSource = (typeof SHARE_SOURCES)[ShareSourceCode];

export interface SharePayload {
  kind: ShareKind;
  objectId: string;
  refUserId?: string;
  src?: ShareSource;
}

/** Random 10-character base62 id (~59 bits). `randomBytes` is injected so this works in Node and browsers. */
export function generatePublicId(randomBytes: (n: number) => Uint8Array): string {
  let id = '';
  while (id.length < PUBLIC_ID_LENGTH) {
    for (const byte of randomBytes(PUBLIC_ID_LENGTH * 2)) {
      // 248 = 62 * 4: rejection sampling keeps the distribution uniform.
      if (byte < 248 && id.length < PUBLIC_ID_LENGTH) id += BASE62[byte % 62];
    }
  }
  return id;
}

export function isPublicId(value: unknown): value is string {
  return typeof value === 'string' && PUBLIC_ID_RE.test(value);
}

function codeOf<T extends Record<string, string>>(map: T, value: string): keyof T | undefined {
  return (Object.keys(map) as (keyof T)[]).find((k) => map[k] === value);
}

export function encodeStartParam(payload: SharePayload): string {
  const kind = codeOf(SHARE_KINDS, payload.kind);
  if (!kind || !isPublicId(payload.objectId)) throw new Error('Invalid share payload');
  const parts = [String(kind), payload.objectId];
  const src = payload.src ? codeOf(SHARE_SOURCES, payload.src) : undefined;
  if (payload.refUserId || src) {
    if (payload.refUserId && !isPublicId(payload.refUserId)) throw new Error('Invalid ref');
    parts.push(payload.refUserId ?? '');
  }
  if (src) parts.push(String(src));
  return parts.join('_');
}

/** Returns null for anything that is not a valid payload; never throws on user input. */
export function decodeStartParam(value: string | null | undefined): SharePayload | null {
  if (!value || value.length > 64 || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const [kindCode, objectId, ref, srcCode] = value.split('_');
  const kind = SHARE_KINDS[kindCode as ShareKindCode];
  if (!kind || !isPublicId(objectId)) return null;
  const payload: SharePayload = { kind, objectId };
  if (ref) {
    if (!isPublicId(ref)) return null;
    payload.refUserId = ref;
  }
  if (srcCode) {
    const src = SHARE_SOURCES[srcCode as ShareSourceCode];
    if (!src) return null;
    payload.src = src;
  }
  return payload;
}

export function isShareSource(value: unknown): value is ShareSource {
  return typeof value === 'string' && (Object.values(SHARE_SOURCES) as string[]).includes(value);
}

/**
 * The bot address that carries a share payload (TZ 3.2). With the bot's Main Mini App switched on
 * in BotFather, `?startapp=` opens the app straight on the shared object (one tap); otherwise
 * `?start=` opens the bot chat, which answers with a button into the app. Both keep `ref` and `src`.
 */
export function botShareLink(bot: string, payload: SharePayload, mainApp: boolean): string {
  return `https://t.me/${bot}?${mainApp ? 'startapp' : 'start'}=${encodeStartParam(payload)}`;
}

/** Path in the app that a share payload opens; shared by the bot and the Mini App start route. */
export function sharePath(payload: SharePayload): string {
  const base: Record<ShareKind, string> = {
    quiz: '/q',
    letter_box: '/l',
    duel: '/d',
    group_challenge: '/g',
    card: '/c',
    prize: '/prizes',
  };
  return payload.kind === 'prize' ? base.prize : `${base[payload.kind]}/${payload.objectId}`;
}
