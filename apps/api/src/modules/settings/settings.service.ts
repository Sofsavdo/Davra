import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  DEFAULT_GAME_CONFIG,
  GAME_CODES,
  GAME_DEFS,
  type GameCode,
  type GameConfig,
  SETTING_DEFS,
  type SettingKey,
} from './settings.registry';

const CACHE_MS = 15_000;

type Values = {
  [K in SettingKey]: (typeof SETTING_DEFS)[K]['default'] extends number ? number : string;
};

@Injectable()
export class SettingsService {
  private cache = new Map<string, { value: unknown; at: number }>();

  constructor(private readonly prisma: PrismaService) {}

  invalidate(): void {
    this.cache.clear();
  }

  private async raw(key: string): Promise<unknown> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    const row = await this.prisma.systemSetting.findUnique({ where: { key } });
    const value = row?.value ?? null;
    this.cache.set(key, { value, at: Date.now() });
    return value;
  }

  /** Reads a setting; a missing or invalid stored value falls back to the default. */
  async get<K extends SettingKey>(key: K): Promise<Values[K]> {
    const def = SETTING_DEFS[key];
    const value = await this.raw(key);
    if (def.type === 'int') {
      const ok =
        typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= def.min &&
        value <= def.max;
      return (ok ? value : def.default) as Values[K];
    }
    return (typeof value === 'string' ? value : def.default) as Values[K];
  }

  /** Validates `input` against the registry; throws a 400 with `SETTING_INVALID`. */
  parse(key: string, input: unknown): number | string {
    const def = (SETTING_DEFS as Record<string, (typeof SETTING_DEFS)[SettingKey]>)[key];
    if (!def)
      throw new BadRequestException({ code: 'SETTING_UNKNOWN', message: 'Unknown setting' });
    const bad = () =>
      new BadRequestException({
        code: 'SETTING_INVALID',
        message: 'Invalid value',
        details: { key },
      });
    if (def.type === 'int') {
      if (
        typeof input !== 'number' ||
        !Number.isInteger(input) ||
        input < def.min ||
        input > def.max
      )
        throw bad();
      return input;
    }
    if (typeof input !== 'string' || input.length > def.max) throw bad();
    return input;
  }

  async list(): Promise<
    { key: string; description: string; type: string; value: unknown; default: unknown }[]
  > {
    return Promise.all(
      (Object.keys(SETTING_DEFS) as SettingKey[]).map(async (key) => ({
        key,
        description: SETTING_DEFS[key].description,
        type: SETTING_DEFS[key].type,
        value: await this.get(key),
        default: SETTING_DEFS[key].default,
      })),
    );
  }

  async set(key: string, value: number | string, adminId?: string): Promise<void> {
    await this.prisma.systemSetting.upsert({
      where: { key },
      create: { key, value, updatedBy: adminId },
      update: { value, updatedBy: adminId },
    });
    this.invalidate();
  }

  // ------------------------------------------------------------------ games (TZ 8.2.3, 13.2.1)

  async game(code: GameCode): Promise<GameConfig> {
    const value = await this.raw(`games.${code}`);
    const stored = value && typeof value === 'object' ? (value as Partial<GameConfig>) : {};
    return { ...DEFAULT_GAME_CONFIG, ...stored };
  }

  async games(): Promise<(GameConfig & { code: GameCode; live: boolean })[]> {
    return Promise.all(
      GAME_CODES.map(async (code) => ({
        code,
        live: GAME_DEFS[code].live,
        ...(await this.game(code)),
      })),
    );
  }

  async setGame(code: GameCode, config: GameConfig, adminId?: string): Promise<void> {
    await this.prisma.systemSetting.upsert({
      where: { key: `games.${code}` },
      create: {
        key: `games.${code}`,
        value: config as unknown as Prisma.InputJsonValue,
        updatedBy: adminId,
      },
      update: { value: config as unknown as Prisma.InputJsonValue, updatedBy: adminId },
    });
    this.invalidate();
  }

  /** A disabled game refuses new plays; existing content stays readable. */
  async assertGameEnabled(code: GameCode): Promise<void> {
    if (!(await this.game(code)).enabled) {
      throw new ForbiddenException({
        code: 'GAME_DISABLED',
        message: 'This game is switched off for now',
      });
    }
  }
}
