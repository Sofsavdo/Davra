import { Redis } from 'ioredis';

/** Queue names (TZ 9.2). */
export const NOTIFICATIONS_QUEUE = 'notifications';
export const MAINTENANCE_QUEUE = 'maintenance';
export const BROADCAST_QUEUE = 'broadcast';
/** In-chat group games (Q120): question timers and the daily group post. */
export const GROUP_PLAY_QUEUE = 'group-play';

/** BullMQ needs its own connections with `maxRetriesPerRequest: null` (blocking commands). */
export function bullConnection(url: string): Redis {
  return new Redis(url, { maxRetriesPerRequest: null });
}
