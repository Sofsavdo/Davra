/**
 * The analytics event dictionary (TZ 11.3, Q27). Names are stable: dashboards and PostHog depend on them.
 * Full definitions live in docs/events.md.
 */
export const ANALYTICS_EVENTS = [
  'signup',
  'app_open',
  'share_click',
  'game_started',
  'game_completed',
] as const;
export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];

/** Events a browser may report itself; everything else is emitted by the server only. */
export const CLIENT_EVENTS = [
  'app_open',
  'share_click',
] as const satisfies readonly AnalyticsEvent[];

export const ANALYTICS_PLATFORMS = ['web', 'miniapp', 'bot', 'server'] as const;
export type AnalyticsPlatform = (typeof ANALYTICS_PLATFORMS)[number];
