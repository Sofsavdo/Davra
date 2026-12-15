/** Platform settings the admin panel may edit (TZ 8.2.12). Unknown keys are rejected. */
export interface IntSetting {
  type: 'int';
  default: number;
  min: number;
  max: number;
  description: string;
}
export interface StringSetting {
  type: 'string';
  default: string;
  max: number;
  description: string;
}
export type SettingDef = IntSetting | StringSetting;

export const SETTING_DEFS = {
  'platform.name': { type: 'string', default: 'Davra', max: 64, description: 'Platform name' },
  'platform.logo_url': { type: 'string', default: '', max: 300, description: 'Logo URL' },
  'letters.per_box_per_day': {
    type: 'int',
    default: 3,
    min: 1,
    max: 50,
    description: 'Letters one person may send to one box per day (Q40)',
  },
  'letters.open_every_weeks': {
    type: 'int',
    default: 1,
    min: 1,
    max: 4,
    description:
      'Letter day: every letter opens together on Sunday 21:00 Tashkent every N weeks (1 = weekly, 2 = every two weeks, 4 = monthly)',
  },
  'moderation.auto_hide_reports': {
    type: 'int',
    default: 3,
    min: 1,
    max: 20,
    description: 'Distinct reports that hide a letter or quiz automatically (TZ 7.1)',
  },
  'moderation.letter_restriction_days': {
    type: 'int',
    default: 30,
    min: 1,
    max: 365,
    description: 'How long a moderator restriction on writing letters lasts (Q40)',
  },
  'broadcast.paid_mode': {
    type: 'int',
    default: 0,
    min: 0,
    max: 1,
    description:
      'Allow Telegram paid broadcast mode for urgent campaigns: 1 = allowed (0.1 Star per message above 30/s)',
  },
  'broadcast.paid_rate_per_sec': {
    type: 'int',
    default: 1000,
    min: 30,
    max: 1000,
    description: 'Messages per second used by broadcasts in paid mode (TZ 5.2)',
  },
  'prizes.max_accounts_per_device': {
    type: 'int',
    default: 3,
    min: 1,
    max: 50,
    description: 'More accounts than this on one device make them suspicious: no prizes (TZ 7.5)',
  },
  'prizes.max_accounts_per_ip': {
    type: 'int',
    default: 8,
    min: 1,
    max: 200,
    description: 'More accounts than this behind one IP make them suspicious: no prizes (TZ 7.5)',
  },
  'prizes.sponsor_period_days': {
    type: 'int',
    default: 30,
    min: 1,
    max: 365,
    description: 'Length in days of the period for the per-sponsor prize cap (TZ 7.5)',
  },
  'prizes.sponsor_period_cap': {
    type: 'int',
    default: 1,
    min: 1,
    max: 100,
    description: 'Prizes one user may get from one sponsor in the period (TZ 7.5)',
  },
  'prizes.new_account_tg_id_above': {
    type: 'int',
    default: 0,
    min: 0,
    max: 100_000_000_000,
    description:
      'Telegram IDs above this number count as new accounts and their prizes wait for staff approval; 0 = off (TZ 7.5, Q71)',
  },
  'rec.day_vip': {
    type: 'int',
    default: 0,
    min: 0,
    max: 100,
    description: 'Daily list: how many people are recommended for VIP (Q109)',
  },
  'rec.day_premium': {
    type: 'int',
    default: 1,
    min: 0,
    max: 100,
    description: 'Daily list: how many people are recommended for Premium (Q109)',
  },
  'rec.day_starter': {
    type: 'int',
    default: 3,
    min: 0,
    max: 500,
    description: 'Daily list: how many people are recommended for Starter (Q109)',
  },
  'rec.week_vip': {
    type: 'int',
    default: 1,
    min: 0,
    max: 100,
    description: 'Weekly list: how many people are recommended for VIP (Q109)',
  },
  'rec.week_premium': {
    type: 'int',
    default: 3,
    min: 0,
    max: 100,
    description: 'Weekly list: how many people are recommended for Premium (Q109)',
  },
  'rec.week_starter': {
    type: 'int',
    default: 10,
    min: 0,
    max: 500,
    description: 'Weekly list: how many people are recommended for Starter (Q109)',
  },
  'rec.min_invites': {
    type: 'int',
    default: 1,
    min: 0,
    max: 50,
    description: 'Friends a person must have brought in the period to be recommended (Q109)',
  },
  'rec.min_xp': {
    type: 'int',
    default: 1,
    min: 0,
    max: 1000000,
    description: 'Points a person must have earned in the period to be recommended (Q109)',
  },
  'rec.invite_weight': {
    type: 'int',
    default: 50,
    min: 0,
    max: 10000,
    description: 'Points one counted friend is worth when the recommendation list is ranked (Q109)',
  },
  'rec.prize_vip': {
    type: 'string',
    default: '',
    max: 36,
    description: 'Prize given to VIP recommendations (Q109)',
  },
  'rec.prize_premium': {
    type: 'string',
    default: '',
    max: 36,
    description: 'Prize given to Premium recommendations (Q109)',
  },
  'rec.prize_starter': {
    type: 'string',
    default: '',
    max: 36,
    description: 'Prize given to Starter recommendations (Q109)',
  },
  'group_add.prize': {
    type: 'string',
    default: '',
    max: 36,
    description: 'Prize (id) for a person whose added group comes alive; empty = no reward (Q121)',
  },
  'group_add.min_members': {
    type: 'int',
    default: 10,
    min: 2,
    max: 10_000,
    description: 'Members a group needs before adding the bot to it can earn the prize (Q121)',
  },
  'group_add.min_players': {
    type: 'int',
    default: 5,
    min: 1,
    max: 200,
    description:
      'Different people, not counting the adder, who must play in the group within 7 days (Q121)',
  },
  'group_add.max_per_month': {
    type: 'int',
    default: 3,
    min: 1,
    max: 50,
    description: 'Group-add prizes one person may get in 30 days (Q121)',
  },
  'referral.min_active_days': {
    type: 'int',
    default: 2,
    min: 1,
    max: 30,
    description:
      'Different days an invited user must have played before the invite counts (TZ 7.5)',
  },
  'fraud.device_answers_per_quiz': {
    type: 'int',
    default: 3,
    min: 1,
    max: 50,
    description:
      'Answers one device may give to one quiz before Telegram sign-in is required (TZ 7.5)',
  },
  'adnet.slot_url': {
    type: 'string',
    default: '',
    max: 300,
    description:
      'Web ad network: https iframe page of the network; {placement} is replaced. Empty = network off (Q13)',
  },
  'adnet.control_percent': {
    type: 'int',
    default: 10,
    min: 0,
    max: 50,
    description:
      'Share of visitors who never see the web ad network, to measure its effect (TZ 11.2)',
  },
  'regions.points_per_quiz': {
    type: 'int',
    default: 10,
    min: 0,
    max: 1000,
    description: 'Region points for each quiz a person creates (TZ 2.1)',
  },
  'rooms.max_players': {
    type: 'int',
    default: 50,
    min: 2,
    max: 200,
    description: 'Most people in one live room (TZ 4.6: 50 until the load test confirms more)',
  },
  'milestones.thresholds': {
    type: 'string',
    default: '1000000,3000000',
    max: 120,
    description:
      'Player counts that earn the player crossing them a Story card, comma separated (TZ 2.2)',
  },
  'channel_posts.max_active_per_user': {
    type: 'int',
    default: 3,
    min: 1,
    max: 20,
    description: 'Most live "post to my channel" posts one person may keep at a time (TZ 2.1)',
  },
  'regions.user_daily_cap': {
    type: 'int',
    default: 200,
    min: 1,
    max: 100000,
    description:
      'Most region points one person can add in a day (keeps one player from deciding a season)',
  },
  'xp.level_base': {
    type: 'int',
    default: 100,
    min: 10,
    max: 100000,
    description: 'XP step of the level curve: level L begins at base x L x (L - 1) / 2 XP (TZ 2.3)',
  },
} as const satisfies Record<string, SettingDef>;

export type SettingKey = keyof typeof SETTING_DEFS;
export const SETTING_KEYS = Object.keys(SETTING_DEFS) as SettingKey[];

/** Games with an admin-editable config (TZ 8.2.3, 13.2.1). `live` games exist in the code today. */
export const GAME_DEFS = {
  biz: { live: true },
  letters: { live: true },
  blitz: { live: true },
  word_top: { live: true },
  memory: { live: true },
  iq: { live: true },
  taxmin: { live: true },
  external: { live: true },
  duel: { live: true },
  group_challenge: { live: true },
  live_room: { live: true },
} as const;

export type GameCode = keyof typeof GAME_DEFS;
export const GAME_CODES = Object.keys(GAME_DEFS) as GameCode[];

export interface GameConfig {
  enabled: boolean;
  /** XP per completed play; consumed by the gamification milestone. */
  xpReward: number;
  /** Plays per user per day, 0 = unlimited. */
  attemptLimit: number;
  /** Round length in seconds, 0 = not timed. */
  durationSec: number;
}

export const DEFAULT_GAME_CONFIG: GameConfig = {
  enabled: true,
  xpReward: 10,
  attemptLimit: 0,
  durationSec: 0,
};
