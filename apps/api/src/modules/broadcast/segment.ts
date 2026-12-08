import { Prisma } from '../../generated/prisma/client';

/** Who gets a broadcast (TZ 5.2). Interest segments wait for the games that define them (Q56). */
export interface Segment {
  langs?: string[];
  regionCodes?: string[];
  ageGroups?: string[];
  /** Active in the last N days. */
  activeDays?: 7 | 30;
}

/** Weekly cap: at most one ad message per user in this window (TZ 5.2). */
export const WEEKLY_CAP_DAYS = 7;

/**
 * Users who may receive an ad right now: reachable bot chat, active account, no opt-out, no ad in
 * the last 7 days, and inside the segment. Used both to build the audience and to preview its size.
 */
export function audienceWhere(segment: Segment, excludeBroadcastId?: string): Prisma.Sql {
  const parts: Prisma.Sql[] = [
    Prisma.sql`u.status = 'active'`,
    Prisma.sql`u.merged_into_id IS NULL`,
    Prisma.sql`t.bot_blocked_at IS NULL`,
    Prisma.sql`(t.bot_started_at IS NOT NULL OR t.write_access_at IS NOT NULL)`,
    Prisma.sql`COALESCE(s.ads_opt_out, false) = false`,
    Prisma.sql`NOT EXISTS (
      SELECT 1 FROM broadcast_deliveries d
      WHERE d.user_id = u.id AND d.status = 'sent'
        AND d.sent_at > now() - make_interval(days => ${WEEKLY_CAP_DAYS})
        ${excludeBroadcastId ? Prisma.sql`AND d.broadcast_id <> ${excludeBroadcastId}::uuid` : Prisma.empty}
    )`,
  ];
  if (segment.langs?.length) parts.push(Prisma.sql`u.lang IN (${Prisma.join(segment.langs)})`);
  if (segment.regionCodes?.length) {
    parts.push(Prisma.sql`u.region_code IN (${Prisma.join(segment.regionCodes)})`);
  }
  if (segment.ageGroups?.length) {
    parts.push(Prisma.sql`u.age_group IN (${Prisma.join(segment.ageGroups)})`);
  }
  if (segment.activeDays) {
    parts.push(Prisma.sql`u.last_active_at > now() - make_interval(days => ${segment.activeDays})`);
  }
  return Prisma.join(parts, ' AND ');
}

export const AUDIENCE_FROM = Prisma.sql`
  FROM users u
  JOIN telegram_identities t ON t.user_id = u.id
  LEFT JOIN user_settings s ON s.user_id = u.id`;
