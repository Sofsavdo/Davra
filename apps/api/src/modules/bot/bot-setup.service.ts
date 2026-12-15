import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InputFile } from 'grammy';
import { type EnvVars } from '../../config/env';
import { BOT_LOCALES, botText } from './bot.messages';
import { ALLOWED_UPDATES, BotService } from './bot.service';

/** Command list shown in Telegram's menu, per language (TZ 3.3). */
export const COMMAND_DESCRIPTIONS = {
  uz: { start: 'Boshlash', viktorina: 'Guruh viktorinasi', bashorat: '2027 bashorat', lang: 'Til' },
  ru: {
    start: 'Начать',
    viktorina: 'Викторина в группе',
    bashorat: 'Предсказание на 2027',
    lang: 'Язык',
  },
  en: { start: 'Start', viktorina: 'Group quiz', bashorat: '2027 prediction', lang: 'Language' },
} as const;

/**
 * Registers the webhook and the command menu with Telegram on start-up (webhook mode only), so
 * a deploy needs nothing but the environment variables. Failures are logged and never stop the API.
 */
@Injectable()
export class BotSetupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(BotSetupService.name);

  constructor(
    private readonly bots: BotService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  /** The public webhook URL: the web app proxies /api to this service. */
  webhookUrl(): string {
    const base = this.config.get('WEB_BASE_URL', { infer: true }).replace(/\/+$/, '');
    return `${base}/api/v1/webhooks/telegram`;
  }

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.get('TELEGRAM_BOT_MODE', { infer: true }) !== 'webhook') return;
    // Integration tests run in webhook mode with a fake token: never call Telegram from them.
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    try {
      await this.register();
    } catch (error) {
      this.logger.error(`Telegram setup failed: ${String(error)}`);
    }
  }

  async register(): Promise<void> {
    const { api } = this.bots.bot;
    const url = this.webhookUrl();
    if (!url.startsWith('https://')) {
      this.logger.warn(`webhook not registered: ${url} is not https`);
      return;
    }
    await api.setWebhook(url, {
      secret_token: this.config.get('TELEGRAM_WEBHOOK_SECRET', { infer: true }),
      allowed_updates: [...ALLOWED_UPDATES],
    });
    const list = (d: { start: string; viktorina: string; bashorat: string; lang: string }) => [
      { command: 'start', description: d.start },
      { command: 'viktorina', description: d.viktorina },
      { command: 'bashorat', description: d.bashorat },
      { command: 'lang', description: d.lang },
    ];
    await api.setMyCommands(list(COMMAND_DESCRIPTIONS.uz));
    for (const [lang, d] of Object.entries(COMMAND_DESCRIPTIONS)) {
      await api.setMyCommands(list(d), {
        language_code: lang as 'uz' | 'ru' | 'en',
      });
    }
    this.logger.log(`Telegram webhook registered at ${url}`);
    // The look of the bot is cosmetic: a failure here must not hide that the webhook is set.
    try {
      await this.registerProfile();
    } catch (error) {
      this.logger.warn(`Telegram profile setup failed: ${String(error)}`);
    }
  }

  /** Bot description (empty chat), short description (profile / share), menu button and optional picture. */
  async registerProfile(): Promise<void> {
    const { api } = this.bots.bot;
    const base = this.config.get('WEB_BASE_URL', { infer: true }).replace(/\/+$/, '');
    // `language_code` omitted = the default shown to everyone without a specific translation.
    await api.setMyDescription(botText('uz', 'welcomeAbout'));
    await api.setMyShortDescription(botText('uz', 'welcomeShort'));
    for (const lang of BOT_LOCALES) {
      await api.setMyDescription(botText(lang, 'welcomeAbout'), { language_code: lang });
      await api.setMyShortDescription(botText(lang, 'welcomeShort'), { language_code: lang });
    }
    await api.setChatMenuButton({
      menu_button: { type: 'web_app', text: botText('uz', 'menuButton'), web_app: { url: base } },
    });
    if (this.config.get('BOT_PROFILE_PHOTO_SYNC', { infer: true }) === 'true') {
      const res = await fetch(`${base}/bot/avatar.jpg`);
      if (!res.ok) throw new Error(`avatar download ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      await api.setMyProfilePhoto({
        type: 'static',
        photo: new InputFile(bytes, 'avatar.jpg'),
      });
      this.logger.log('Telegram profile picture updated; remove BOT_PROFILE_PHOTO_SYNC now');
    }
  }
}
