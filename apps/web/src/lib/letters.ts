import { api } from './api';

export type UnlockRule = 'date' | 'weekly' | 'friends' | 'birthday';
export type ReportReason = 'abuse' | 'threat' | 'sexual' | 'self_harm' | 'spam' | 'other';
export const REPORT_REASONS: ReportReason[] = [
  'abuse',
  'threat',
  'sexual',
  'self_harm',
  'spam',
  'other',
];

export interface LetterBox {
  publicId: string;
  unlockRule: UnlockRule;
  unlockAt: string | null;
  birthdayMonth: number | null;
  birthdayDay: number | null;
  signedOnly: boolean;
  telegramOnly: boolean;
  filteredMode: boolean;
  letterCount: number;
}

export interface PublicLetterBox {
  publicId: string;
  ownerName: string;
  ownerPublicId: string;
  signedOnly: boolean;
  telegramOnly: boolean;
  isOwner: boolean;
}

export interface InboxLetter {
  id: string;
  state: 'open' | 'locked';
  anonymous: boolean;
  createdAt: string;
  body: string | null;
  authorName: string | null;
  opensAt: string | null;
  words: (string | null)[] | null;
}

export interface Inbox {
  unlockRule: UnlockRule;
  /** Next letter day: every waiting letter opens at this moment (app-wide). */
  nextOpenAt: string;
  friendsPlayed: number;
  friendsNeeded: number;
  letters: InboxLetter[];
}

export interface UpdateBox {
  signedOnly: boolean;
  telegramOnly: boolean;
}

const box = (publicId: string) => `/letter-boxes/${encodeURIComponent(publicId)}`;

export const lettersApi = {
  mine: () => api<LetterBox>('GET', '/letter-boxes/me'),
  update: (body: UpdateBox) => api<LetterBox>('PUT', '/letter-boxes/me', body),
  publicBox: (publicId: string) => api<PublicLetterBox>('GET', box(publicId)),
  write: (
    publicId: string,
    body: { body: string; anonymous: boolean; ref?: string; src?: string },
  ) => api<{ sent: boolean }>('POST', `${box(publicId)}/letters`, body),
  inbox: () => api<Inbox>('GET', '/me/letters'),
  remove: (id: string) => api<void>('DELETE', `/me/letters/${id}`),
  report: (id: string, reason: ReportReason) =>
    api<void>('POST', `/me/letters/${id}/report`, { reason }),
  blockAuthor: (id: string) => api<void>('POST', `/me/letters/${id}/block-author`),
  block: (publicId: string) => api<void>('POST', '/blocks', { publicId }),
  reportQuiz: (quizPublicId: string, reason: ReportReason) =>
    api<void>('POST', `/quizzes/${encodeURIComponent(quizPublicId)}/report`, { reason }),
  shareEvent: (body: { objectId: string; event: string; ref?: string; src?: string }) =>
    api<void>('POST', '/share-events', { objectType: 'letter_box', ...body }).catch(
      () => undefined,
    ),
};
