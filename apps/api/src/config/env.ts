import 'reflect-metadata';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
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

  @IsOptional()
  @IsString()
  COOKIE_DOMAIN?: string;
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
  return env;
}
