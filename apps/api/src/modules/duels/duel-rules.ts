/** Pure duel rules (TZ 2.1, 4.4): who can play, what state a duel is in, who won. */

export type PlayState = 'none' | 'playing' | 'done' | 'abandoned';
export type DuelState =
  'waiting_for_creator' | 'open' | 'in_progress' | 'finished' | 'expired' | 'taken';
export type Winner = 'creator' | 'opponent' | 'draw' | 'void';

export interface PlayView {
  userId: string;
  state: PlayState;
  score: number;
  suspicious: boolean;
}

export interface DuelFacts {
  creatorId: string;
  inviteeId: string | null;
  expiresAt: Date;
  plays: PlayView[];
}

/** A started session past its deadline never completes: that play is forfeited. */
export function playState(
  session: { status: string; expiresAt: Date } | null | undefined,
  now: Date,
): PlayState {
  if (!session) return 'playing'; // row exists but the session is still being opened
  if (session.status === 'completed') return 'done';
  if (session.status === 'expired' || now > session.expiresAt) return 'abandoned';
  return 'playing';
}

const byUser = (d: DuelFacts, id: string) => d.plays.find((p) => p.userId === id);

export function duelState(d: DuelFacts, viewerId: string | undefined, now: Date): DuelState {
  const creator = byUser(d, d.creatorId);
  const opponent = d.plays.find((p) => p.userId !== d.creatorId);
  if (!opponent && (now > d.expiresAt || creator?.state === 'abandoned')) return 'expired';
  if (!creator || creator.state === 'playing' || creator.state === 'none') {
    return 'waiting_for_creator';
  }
  if (!opponent) return 'open';
  if (viewerId && viewerId !== d.creatorId && viewerId !== opponent.userId) return 'taken';
  return opponent.state === 'playing' ? 'in_progress' : 'finished';
}

export function canPlay(d: DuelFacts, viewerId: string | undefined, now: Date): boolean {
  if (!viewerId || byUser(d, viewerId)) return false;
  if (viewerId === d.creatorId) return now <= d.expiresAt;
  const state = duelState(d, undefined, now);
  if (state !== 'open') return false;
  return d.inviteeId === null || d.inviteeId === viewerId;
}

export function winnerOf(d: DuelFacts): Winner | null {
  const creator = byUser(d, d.creatorId);
  const opponent = d.plays.find((p) => p.userId !== d.creatorId);
  if (!creator || !opponent) return null;
  const finished = (p: PlayView) => p.state === 'done' || p.state === 'abandoned';
  if (!finished(creator) || !finished(opponent)) return null;
  if (creator.state === 'abandoned' && opponent.state === 'abandoned') return 'void';
  // A flagged play (too fast, odd timing) is not a fair result for either side.
  if (creator.suspicious || opponent.suspicious) return 'void';
  if (creator.state === 'abandoned') return 'opponent';
  if (opponent.state === 'abandoned') return 'creator';
  if (creator.score === opponent.score) return 'draw';
  return creator.score > opponent.score ? 'creator' : 'opponent';
}
