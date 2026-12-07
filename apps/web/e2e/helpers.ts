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

/** RFC 6238 TOTP (SHA-1, 30 s, 6 digits) from a base32 secret, for the admin 2FA e2e flow. */
export function totpNow(secretBase32: string, at = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of secretBase32.replace(/=+$/, '').toUpperCase()) {
    bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  }
  const bytes = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac('sha1', bytes).update(counter).digest();
  const offset = mac[mac.length - 1]! & 0xf;
  const code = (mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(code).padStart(6, '0');
}
