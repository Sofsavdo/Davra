// Server-side only: reads API_ORIGIN, which is not exposed to the browser.
import { type PublicQuiz } from './biz';
import { type PublicCard } from './cards';

const apiOrigin = () => process.env.API_ORIGIN ?? 'http://localhost:4000';

/** Public quiz for server rendering and cards; null when missing, deleted or not published. */
export async function fetchPublicQuiz(publicId: string): Promise<PublicQuiz | null> {
  if (!/^[0-9A-Za-z]{10}$/.test(publicId)) return null;
  try {
    const res = await fetch(`${apiOrigin()}/api/v1/quizzes/${publicId}`, { cache: 'no-store' });
    return res.ok ? ((await res.json()) as PublicQuiz) : null;
  } catch {
    return null;
  }
}

export function webBaseUrl(): URL {
  return new URL(process.env.WEB_BASE_URL ?? 'http://localhost:3000');
}

/** Public card for server rendering and images; null when missing. */
export async function fetchPublicCard(publicId: string): Promise<PublicCard | null> {
  if (!/^[0-9A-Za-z]{10}$/.test(publicId)) return null;
  try {
    const res = await fetch(`${apiOrigin()}/api/v1/cards/${publicId}`, { cache: 'no-store' });
    return res.ok ? ((await res.json()) as PublicCard) : null;
  } catch {
    return null;
  }
}

export interface PublicMilestone {
  publicId: string;
  milestone: number;
  playerNumber: number;
  displayName: string;
  lang: string;
  awardedAt: string;
}

/** Public milestone card data for server rendering and images; null when missing. */
export async function fetchMilestone(publicId: string): Promise<PublicMilestone | null> {
  if (!/^[0-9A-Za-z]{10}$/.test(publicId)) return null;
  try {
    const res = await fetch(`${apiOrigin()}/api/v1/milestones/${publicId}`, { cache: 'no-store' });
    return res.ok ? ((await res.json()) as PublicMilestone) : null;
  } catch {
    return null;
  }
}
