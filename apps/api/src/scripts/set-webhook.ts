// Registers the production webhook (TZ 3.3): `node dist/scripts/set-webhook.js https://api.example.uz`.
// Uses TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET from the environment; prints nothing secret.
import 'reflect-metadata';
import { Bot } from 'grammy';
import { validateEnv } from '../config/env';
import { ALLOWED_UPDATES } from '../modules/bot/bot.service';

async function main(): Promise<void> {
  const base = process.argv[2];
  if (!base?.startsWith('https://'))
    throw new Error('Usage: set-webhook.js https://<public API origin>');
  const env = validateEnv(process.env);
  if (!env.TELEGRAM_WEBHOOK_SECRET) throw new Error('TELEGRAM_WEBHOOK_SECRET is required');
  const url = new URL('/api/v1/webhooks/telegram', base).toString();
  const bot = new Bot(env.TELEGRAM_BOT_TOKEN);
  await bot.api.setWebhook(url, {
    secret_token: env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: [...ALLOWED_UPDATES],
    max_connections: 40,
  });
  const info = await bot.api.getWebhookInfo();
  console.warn(`webhook set: ${info.url} (pending ${info.pending_update_count})`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
