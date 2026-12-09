import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type EnvVars } from '../../config/env';
import { ALLOWED_UPDATES, BotService } from './bot.service';

/** Command list shown in Telegram's menu, per language (TZ 3.3). */
export const COMMAND_DESCRIPTIONS = {
  uz: { start: 'Boshlash', lang: 'Til' },
  ru: { start: 'Начать', lang: 'Язык' },
  en: { start: 'Start', lang: 'Language' },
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
    const list = (d: { start: string; lang: string }) => [
      { command: 'start', description: d.start },
      { command: 'lang', description: d.lang },
    ];
    await api.setMyCommands(list(COMMAND_DESCRIPTIONS.uz));
    for (const [lang, d] of Object.entries(COMMAND_DESCRIPTIONS)) {
      await api.setMyCommands(list(d), {
        language_code: lang as 'uz' | 'ru' | 'en',
      });
    }
    // The chat's menu button opens the app on the current domain, so a domain change needs no BotFather step.
    const base = this.config.get('WEB_BASE_URL', { infer: true }).replace(/\/+$/, '');
    await api.setChatMenuButton({
      menu_button: { type: 'web_app', text: 'Davra', web_app: { url: `${base}/` } },
    });
    this.logger.log(`Telegram webhook registered at ${url}`);
  }
}
