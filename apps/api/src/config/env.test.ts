import { describe, expect, it } from 'vitest';
import { validateEnv } from './env';

const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  JWT_SECRET: 'j'.repeat(32),
  TOKEN_PEPPER: 'p'.repeat(32),
  TELEGRAM_BOT_TOKEN: '123456:ABC-def_1',
  TELEGRAM_BOT_USERNAME: 'Davra_robot',
};

describe('validateEnv', () => {
  it('accepts a minimal valid environment and applies defaults', () => {
    const env = validateEnv({ ...base, PORT: '4100' });
    expect(env.PORT).toBe(4100);
    expect(env.NODE_ENV).toBe('development');
    expect(env.WEB_ORIGINS).toBe('http://localhost:3000');
  });

  it('rejects a missing database url', () => {
    expect(() => validateEnv({ REDIS_URL: base.REDIS_URL })).toThrow(/DATABASE_URL/);
  });

  it('parses booleans explicitly', () => {
    expect(validateEnv({ ...base, COOKIE_SECURE: 'false' }).COOKIE_SECURE).toBe(false);
    expect(validateEnv({ ...base, COOKIE_SECURE: 'true' }).COOKIE_SECURE).toBe(true);
  });

  it('rejects short secrets and malformed bot tokens', () => {
    expect(() => validateEnv({ ...base, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
    expect(() => validateEnv({ ...base, TELEGRAM_BOT_TOKEN: 'nope' })).toThrow(
      /TELEGRAM_BOT_TOKEN/,
    );
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'staging-ish' })).toThrow(/NODE_ENV/);
  });
});
