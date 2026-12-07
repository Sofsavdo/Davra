import { createHmac } from 'node:crypto';
import { type Page } from '@playwright/test';
import { E2E_BOT_TOKEN } from '../playwright.config';

/** Signs Mini App initData the way Telegram does, with the bot token the e2e API trusts. */
export function signInitData(
  user: Record<string, unknown>,
  extra: Record<string, string> = {},
): string {
  const params = new URLSearchParams({
    user: JSON.stringify(user),
    auth_date: String(Math.floor(Date.now() / 1000)),
    ...extra,
  });
  const check = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(E2E_BOT_TOKEN).digest();
  params.set('hash', createHmac('sha256', secret).update(check).digest('hex'));
  return params.toString();
}

/** Stand-in for telegram-web-app.js: exposes signed initData like the real script does. */
export async function mockTelegramScript(
  page: Page,
  user: Record<string, unknown>,
  startParam?: string,
): Promise<void> {
  const fullUser = { id: Math.floor(Math.random() * 1e9), ...user };
  const initData = signInitData(fullUser, startParam ? { start_param: startParam } : {});
  const unsafe = JSON.stringify({
    user: fullUser,
    ...(startParam ? { start_param: startParam } : {}),
  });
  await page.route('https://telegram.org/js/telegram-web-app.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.Telegram={WebApp:{initData:${JSON.stringify(initData)},initDataUnsafe:${unsafe},colorScheme:'light',ready(){},expand(){},openTelegramLink(){}}};`,
    }),
  );
}
