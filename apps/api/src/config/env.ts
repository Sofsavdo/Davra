import 'reflect-metadata';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export const NODE_ENVS = ['development', 'test', 'production'] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];

/**
 * Environment variables the API needs. The app refuses to start when a required value
 * is missing or malformed, so misconfiguration fails fast instead of at first use.
 */
export const BOT_MODES = ['off', 'polling', 'webhook'] as const;

export class EnvVars {
  @IsIn(NODE_ENVS)
  NODE_ENV: NodeEnv = 'development';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 4000;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  /**
   * Postgres connections per API or worker process (node-postgres pool size). Keep
   * (processes x this) below the database limit, and at least 10: fewer than the concurrent
   * transactions made game completions time out under load (infra/load/README.md).
   */
  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(200)
  DB_POOL_MAX: number = 20;

  @IsString()
  @IsNotEmpty()
  REDIS_URL!: string;

  /** Comma-separated list of browser origins allowed by CORS (the web app). */
  @IsString()
  @IsNotEmpty()
  WEB_ORIGINS: string = 'http://localhost:3000';

  /** Public base URL of the web app, used to build share and link URLs. */
  @IsString()
  @IsNotEmpty()
  WEB_BASE_URL: string = 'http://localhost:3000';

  /** Express `trust proxy` setting: number of proxy hops in front of the API (0 = none). */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  TRUST_PROXY_HOPS: number = 0;

  /** HS256 key for access tokens. At least 32 characters of randomness. */
  @IsString()
  @MinLength(32)
  JWT_SECRET!: string;

  /** HMAC key for stored token/recovery-code hashes. Rotating it invalidates all of them. */
  @IsString()
  @MinLength(32)
  TOKEN_PEPPER!: string;

  @Type(() => Number)
  @IsInt()
  @Min(60)
  ACCESS_TOKEN_TTL_SEC: number = 3600;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  REFRESH_TOKEN_TTL_DAYS: number = 30;

  /** Telegram bot token from BotFather. Used to verify initData and Login Widget data. */
  @IsString()
  @Matches(/^\d+:[A-Za-z0-9_-]+$/)
  TELEGRAM_BOT_TOKEN!: string;

  @IsString()
  @IsNotEmpty()
  TELEGRAM_BOT_USERNAME!: string;

  /** Maximum age of initData `auth_date` (TZ 3.2: 24 hours). */
  @Type(() => Number)
  @IsInt()
  @Min(60)
  TELEGRAM_INIT_DATA_MAX_AGE_SEC: number = 86400;

  /** Send cookies with the Secure flag. Must be true in production. */
  // Boolean('false') is true and implicit conversion runs first, so read the raw value.
  @Transform(({ obj, key }) => {
    const raw: unknown = (obj as Record<string, unknown>)[key];
    return raw === true || raw === 'true' || raw === '1';
  })
  @IsBoolean()
  COOKIE_SECURE: boolean = false;

  /** Admin panel two-step sign-in (TOTP). Set to `false` to switch it off temporarily. */
  @Transform(({ obj, key }) => {
    const raw: unknown = (obj as Record<string, unknown>)[key];
    return !(raw === false || raw === 'false' || raw === '0');
  })
  @IsBoolean()
  ADMIN_REQUIRE_2FA: boolean = true;

  @IsOptional()
  @IsString()
  COOKIE_DOMAIN?: string;

  /**
   * How the bot receives updates: `webhook` (production), `polling` (local development) or `off`
   * (tests, and the API process when another instance owns the bot).
   */
  @IsIn(BOT_MODES)
  TELEGRAM_BOT_MODE: (typeof BOT_MODES)[number] = 'off';

  /** Checked against `X-Telegram-Bot-Api-Secret-Token` on every webhook call. Required for `webhook`. */
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{16,256}$/)
  TELEGRAM_WEBHOOK_SECRET?: string;

  /** Directory for uploaded files (creative images, contracts). Mount a persistent volume here. */
  @IsString()
  UPLOAD_DIR: string = './uploads';

  /** Staging only: lets k6 (header `x-load-test`) skip per-IP rate limits. Leave empty in production. */
  @IsOptional()
  @IsString()
  @MinLength(24)
  LOAD_TEST_TOKEN?: string;

  /** Set to `true` once to upload the bot's profile picture (`/bot/avatar.jpg`) at start-up; remove afterwards. */
  @IsOptional()
  @IsString()
  BOT_PROFILE_PHOTO_SYNC?: string;

  /** Sentry DSN for error monitoring. Off while empty. */
  @IsOptional()
  @IsUrl({ require_tld: false })
  SENTRY_DSN?: string;

  /** Release label shown in Sentry (a git SHA or version). */
  @IsOptional()
  @IsString()
  SENTRY_RELEASE?: string;

  /** Bearer token for GET /api/v1/metrics (Prometheus). The endpoint is off while this is empty. */
  @IsOptional()
  @IsString()
  @MinLength(16)
  METRICS_TOKEN?: string;

  /** Sellzen partner API base, e.g. https://sellzen.uz. The connector is off while this or the key is empty. */
  @IsOptional()
  @IsString()
  SELLZEN_API_URL?: string;

  /** Key sent as `x-partner-key` to Sellzen (the same value is DAVRA_PARTNER_KEY on Sellzen's side). */
  @IsOptional()
  @IsString()
  @MinLength(24)
  SELLZEN_PARTNER_KEY?: string;

  /** Public base of this API (https, reachable by Sellzen) used for the "redeemed" callback; defaults to WEB_BASE_URL/api/v1. */
  @IsOptional()
  @IsString()
  API_PUBLIC_URL?: string;

  /** New admin alerts are also POSTed here as JSON (chat or incident tool); optional. */
  @IsOptional()
  @IsUrl({ require_tld: false })
  ALERTS_WEBHOOK_URL?: string;

  /** PostHog project key; analytics events are also forwarded there when set (TZ 11). */
  @IsOptional()
  @IsString()
  POSTHOG_API_KEY?: string;

  @IsOptional()
  @IsString()
  POSTHOG_HOST?: string;

  /** Mini App short name from BotFather: https://t.me/<bot>/<app>. */
  @IsString()
  TELEGRAM_MINI_APP_NAME: string = 'app';

  /** Global send rate of the notification worker (TZ 9.2: 25 msg/s on the free tier). */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  TELEGRAM_SEND_RATE_PER_SEC: number = 25;
}

export function validateEnv(raw: Record<string, unknown>): EnvVars {
  const env = plainToInstance(EnvVars, raw, { enableImplicitConversion: true });
  const errors = validateSync(env, { skipMissingProperties: false });
  if (errors.length > 0) {
    const details = errors
      .map((e) => `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`)
      .join('; ');
    throw new Error(`Invalid environment configuration — ${details}`);
  }
  if (env.TELEGRAM_BOT_MODE === 'webhook' && !env.TELEGRAM_WEBHOOK_SECRET) {
    throw new Error(
      'Invalid environment configuration — TELEGRAM_WEBHOOK_SECRET is required in webhook mode',
    );
  }
  return env;
}
