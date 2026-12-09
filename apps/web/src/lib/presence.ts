const GAME_ROUTES = new Set(['blitz', 'memory', 'iq', 'word-top', 'daily', 'predictions']);
const SHARE_ROUTES: Record<string, string> = {
  q: 'quiz',
  d: 'duel',
  g: 'group',
  l: 'letter_box',
  c: 'card',
  milestone: 'milestone',
};
const LOCALES = new Set(['uz', 'ru', 'en']);

/** Maps a path to a short screen key for the admin live view; null for admin and sponsor pages. */
export function placeOf(pathname: string): string | null {
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] && LOCALES.has(parts[0])) parts.shift();
  const [first, second] = parts;
  if (!first) return 'home';
  if (first === 'admin' || first === 'sponsor') return null;
  if (first === 'games' && second)
    return `game:${second.toLowerCase().replace(/[^a-z0-9_-]/g, '')}`.slice(0, 40);
  if (GAME_ROUTES.has(first)) return `game:${first}`;
  if (SHARE_ROUTES[first]) return SHARE_ROUTES[first];
  return (
    first
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 40) || 'other'
  );
}
