// Server-side only: reads API_ORIGIN, which is not exposed to the browser.
import { type PublicQuiz } from './biz';
import { type PublicCard } from './cards';

const apiOrigin = () => process.env.API_ORIGIN ?? 'http://localhost:4000';

export type Loaded<T> = { value: T | null; unavailable: boolean };

const SERVER_RETRY_MS = [400, 900];

/**
 * One public read for server rendering. "Missing" (4xx) and "the API is restarting" (5xx, no answer)
 * are different things: a deploy must not turn a real page into "not found". Two short retries
 * first; `unavailable` tells the page to show a waiting screen that asks again.
 */
async function load<T>(path: string): Promise<Loaded<T>> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(`${apiOrigin()}${path}`, { cache: 'no-store' });
      if (res.ok) return { value: (await res.json()) as T, unavailable: false };
      if (res.status < 500) return { value: null, unavailable: false };
    } catch {
      // no answer: treated like a 5xx
    }
    const wait = SERVER_RETRY_MS[attempt];
    if (wait === undefined) return { value: null, unavailable: true };
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

/** Public quiz for server rendering and cards; null when missing, deleted or not published. */
export async function loadPublicQuiz(publicId: string): Promise<Loaded<PublicQuiz>> {
  if (!/^[0-9A-Za-z]{10}$/.test(publicId)) return { value: null, unavailable: false };
  return load<PublicQuiz>(`/api/v1/quizzes/${publicId}`);
}

export async function fetchPublicQuiz(publicId: string): Promise<PublicQuiz | null> {
  return (await loadPublicQuiz(publicId)).value;
}

export function webBaseUrl(): URL {
  return new URL(process.env.WEB_BASE_URL ?? 'http://localhost:3000');
}

/** Public card for server rendering and images; null when missing. */
export async function loadPublicCard(publicId: string): Promise<Loaded<PublicCard>> {
  if (!/^[0-9A-Za-z]{10}$/.test(publicId)) return { value: null, unavailable: false };
  return load<PublicCard>(`/api/v1/cards/${publicId}`);
}

export async function fetchPublicCard(publicId: string): Promise<PublicCard | null> {
  return (await loadPublicCard(publicId)).value;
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
export async function loadMilestone(publicId: string): Promise<Loaded<PublicMilestone>> {
  if (!/^[0-9A-Za-z]{10}$/.test(publicId)) return { value: null, unavailable: false };
  return load<PublicMilestone>(`/api/v1/milestones/${publicId}`);
}

export async function fetchMilestone(publicId: string): Promise<PublicMilestone | null> {
  return (await loadMilestone(publicId)).value;
}
