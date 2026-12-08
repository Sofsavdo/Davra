import { randomInt } from 'node:crypto';

export const ROOM_GAMES = ['blitz', 'word_top'] as const;
export const COUNTDOWN_SEC = 5;
/** A room with no activity for this long is closed (TZ 4.6). */
export const IDLE_CLOSE_MS = 2 * 3_600_000;
/** After this long a running round is over for the room, finished or not. */
export const ROUND_GRACE_MS = 5 * 60_000;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Six characters without look-alikes (0/O, 1/I): easy to read out loud. */
export function newRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

export function normalizeCode(input: string): string {
  return input.trim().toUpperCase();
}

export const isRoomCode = (value: string): boolean => /^[A-HJ-NP-Z2-9]{6}$/.test(value);

export type RoomPhase = 'lobby' | 'countdown' | 'playing' | 'finished' | 'closed';

/** What clients see: the stored state plus the countdown that is derived from the start time. */
export function phaseOf(room: { state: string; startsAt: Date | null }, now: Date): RoomPhase {
  if (room.state === 'running') {
    return room.startsAt && now < room.startsAt ? 'countdown' : 'playing';
  }
  return room.state as RoomPhase;
}

export interface MemberFacts {
  left: boolean;
  session: { status: string; expiresAt: Date } | null;
}

/** A running round is over when everybody still in the room is done (or timed out), or the grace passed. */
export function roundOver(
  room: { startsAt: Date | null },
  members: MemberFacts[],
  now: Date,
): boolean {
  if (!room.startsAt) return false;
  if (now.getTime() > room.startsAt.getTime() + ROUND_GRACE_MS) return true;
  const present = members.filter((m) => !m.left);
  if (present.length === 0) return true;
  return present.every(
    (m) => m.session && (m.session.status !== 'started' || now > m.session.expiresAt),
  );
}
