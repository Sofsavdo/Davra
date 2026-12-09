/** Every permission the admin panel knows (TZ 8.1). Roles are sets of these codes. */
export const PERMISSIONS = {
  'dashboard.read': 'See the dashboard',
  'analytics.read': 'See analytics without personal data',
  'analytics.export': 'Export aggregated analytics',
  'users.read': 'Search users and open profile cards',
  'users.write': 'Change user status, restrict and block users',
  'users.data_requests': 'Handle export and deletion requests',
  'content.read': 'See games, question banks and seasons',
  'content.write': 'Edit question banks, seasons and game settings',
  'moderation.read': 'See reports and the moderation queue',
  'moderation.write': 'Decide on reports, edit word filters',
  'sponsors.read': 'See sponsors',
  'sponsors.write': 'Edit sponsors',
  'campaigns.read': 'See campaigns',
  'campaigns.write': 'Approve, pause and edit campaigns',
  'channels.read': 'See channel gates',
  'channels.write': 'Edit channel gates',
  'broadcast.read': 'See broadcasts',
  'broadcast.write': 'Create and send broadcasts',
  'creatives.moderate': 'Moderate sponsor creatives',
  'notifications.read': 'See service message templates',
  'notifications.write': 'Edit service message templates and triggers',
  'prizes.read': 'See prizes and vouchers',
  'prizes.write': 'Edit prizes, revoke and reissue',
  'prizes.review': 'Approve or refuse winners held for review',
  'vouchers.import': 'Import vouchers',
  'recommendations.read': 'See prize recommendations and winners',
  'recommendations.award': 'Approve prize recommendations and give prizes',
  'finance.read': 'See finance',
  'finance.write': 'Edit finance',
  'settings.read': 'See platform settings',
  'settings.write': 'Edit platform settings',
  'translations.write': 'Edit translations',
  'admins.read': 'See staff and roles',
  'admins.write': 'Create staff and assign roles',
  'roles.write': 'Create roles and change their permissions',
  'audit.read': 'See the audit log and login history',
  'cabinet.read': 'Sponsor cabinet: see own campaigns and aggregates',
  'cabinet.orders': 'Sponsor cabinet: create and submit campaign orders',
} as const;

export type PermissionCode = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as PermissionCode[];

const group = (prefix: string): PermissionCode[] =>
  ALL_PERMISSIONS.filter((p) => p.startsWith(`${prefix}.`));

/** The built-in roles of TZ 8.1: five staff roles plus two sponsor cabinet roles (TZ 5.3). */
export const SYSTEM_ROLES: Record<string, { name: string; permissions: PermissionCode[] }> = {
  super_admin: { name: 'Super Admin', permissions: ALL_PERMISSIONS },
  campaign_manager: {
    name: 'Campaign Manager',
    permissions: [
      'dashboard.read',
      'analytics.read',
      'content.read',
      ...group('sponsors'),
      ...group('campaigns'),
      ...group('channels'),
      ...group('broadcast'),
      ...group('notifications'),
      'creatives.moderate',
    ],
  },
  prize_manager: {
    name: 'Prize Manager',
    permissions: [
      'dashboard.read',
      'analytics.read',
      ...group('prizes'),
      'vouchers.import',
      ...group('recommendations'),
    ],
  },
  moderator: {
    name: 'Moderator',
    permissions: [
      'dashboard.read',
      'users.read',
      'users.write',
      'content.read',
      'content.write',
      ...group('moderation'),
    ],
  },
  analyst: {
    name: 'Analyst',
    permissions: ['dashboard.read', 'analytics.read', 'analytics.export'],
  },
  sponsor_manager: {
    name: 'Sponsor Manager',
    permissions: ['cabinet.read', 'cabinet.orders'],
  },
  sponsor_viewer: {
    name: 'Sponsor Viewer',
    permissions: ['cabinet.read'],
  },
};

/** Roles a sponsor cabinet user may hold. */
export const SPONSOR_ROLE_CODES = ['sponsor_manager', 'sponsor_viewer'] as const;

export const ADMIN_COOKIE = 'davra_admin';
export const ADMIN_CSRF_HEADER = 'x-davra-admin';
export const ADMIN_TOTP_HEADER = 'x-admin-totp';
/** Absolute session lifetime and idle timeout. */
export const ADMIN_SESSION_TTL_MS = 8 * 3600_000;
export const ADMIN_IDLE_TIMEOUT_MS = 30 * 60_000;
export const ADMIN_MAX_FAILED_LOGINS = 5;
export const ADMIN_LOCK_MS = 15 * 60_000;
