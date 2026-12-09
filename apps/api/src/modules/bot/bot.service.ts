import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Bot } from 'grammy';
import type { BotFullInfo } from 'grammy/types';
import { type EnvVars } from '../../config/env';
import { type BotLinkConfig } from './bot-links';

/** Updates the bot asks for; `message` in groups only reaches us for commands (privacy mode, TZ 3.3). */
export const ALLOWED_UPDATES = [
  'message',
  'inline_query',
  'my_chat_member',
  'chat_join_request',
  'callback_query',
] as const;

/**
 * Owns the grammY `Bot` (TZ 3.3). Used by the API (webhook or polling) and by the worker (sending only).
 * `botInfo` is built from configuration so no `getMe` call is needed at start-up.
 */
@Injectable()
export class BotService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(BotService.name);
  readonly bot: Bot;
  readonly links: BotLinkConfig;
  private polling = false;
  private refresh?: NodeJS.Timeout;

  constructor(private readonly config: ConfigService<EnvVars, true>) {
    const token = config.get('TELEGRAM_BOT_TOKEN', { infer: true });
    const username = config.get('TELEGRAM_BOT_USERNAME', { infer: true });
    const botInfo = {
      id: Number(token.split(':')[0]),
      is_bot: true,
      first_name: 'Davra',
      username,
      can_join_groups: true,
      can_read_all_group_messages: false,
      supports_inline_queries: true,
    } as BotFullInfo;
    this.bot = new Bot(token, { botInfo });
    this.bot.catch((err) =>
      this.logger.error(`update ${err.ctx.update.update_id} failed: ${String(err.error)}`),
    );
    this.links = {
      botUsername: username,
      miniAppName: config.get('TELEGRAM_MINI_APP_NAME', { infer: true }),
      webBaseUrl: config.get('WEB_BASE_URL', { infer: true }),
      mainApp: false,
    };
  }

  /**
   * Reads `has_main_web_app` so share links can open the app in one tap (`?startapp=`). Checked
   * again every 10 minutes: switching the Main Mini App on in BotFather needs no deploy.
   */
  onApplicationBootstrap(): void {
    // Tests run with a fake token: never call Telegram from them.
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    void this.detectMainApp();
    this.refresh = setInterval(() => void this.detectMainApp(), 10 * 60_000);
    this.refresh.unref();
  }

  async detectMainApp(): Promise<boolean> {
    try {
      const me = (await this.bot.api.getMe()) as { has_main_web_app?: boolean };
      const mainApp = me.has_main_web_app === true;
      if (mainApp !== this.links.mainApp)
        this.logger.log(`Main Mini App: ${mainApp ? 'on' : 'off'}`);
      this.links.mainApp = mainApp;
    } catch (error) {
      this.logger.warn(
        `getMe failed, share links keep ?${this.links.mainApp ? 'startapp' : 'start'}=: ${String(error)}`,
      );
    }
    return this.links.mainApp;
  }

  /** Long polling for local development (TELEGRAM_BOT_MODE=polling). */
  startPolling(): void {
    this.polling = true;
    void this.bot
      .start({
        allowed_updates: [...ALLOWED_UPDATES],
        onStart: () => this.logger.log('bot polling started'),
      })
      .catch((error: unknown) => this.logger.error(`polling stopped: ${String(error)}`));
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.refresh) clearInterval(this.refresh);
    if (this.polling) await this.bot.stop();
  }
}
