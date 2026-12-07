import { createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { E2E_BOT_TOKEN } from '../playwright.config';

const uniqueName = () => `Ali${Math.floor(Math.random() * 1e6)}`;

test.describe('guest onboarding (TZ 3.1)', () => {
  test('a visitor starts with only a name, sees a recovery code and stays signed in', async ({
    page,
  }) => {
    const name = uniqueName();
    await page.goto('/');
    await page.getByRole('link', { name: 'Boshlash' }).click();
    await page.getByPlaceholder('Ismingni yoz').fill(name);
    await page.getByRole('button', { name: 'Davom etish' }).click();

    await expect(page.getByTestId('recovery-code')).toHaveText(/^[A-Z2-9]{6}$/);
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();
    await expect(page.getByTestId('greeting')).toHaveText(`Salom, ${name}!`);
    await expect(page.getByRole('button', { name: 'Telegramni ulash' })).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('greeting')).toHaveText(`Salom, ${name}!`);
  });

  test('the recovery code restores the profile in a fresh browser', async ({ page, browser }) => {
    const name = uniqueName();
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(name);
    await page.getByRole('button', { name: 'Davom etish' }).click();
    const code = (await page.getByTestId('recovery-code').textContent())!;

    const fresh = await browser.newContext({ locale: 'uz-UZ' });
    const other = await fresh.newPage();
    await other.goto('/recover');
    await other.getByRole('textbox').fill(code.toLowerCase());
    await other.getByRole('button', { name: 'Profilni tiklash' }).click();
    const rotated = other.getByTestId('recovery-code');
    await expect(rotated).toHaveText(/^[A-Z2-9]{6}$/);
    expect(await rotated.textContent()).not.toBe(code);
    await other.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();
    await expect(other.getByTestId('greeting')).toHaveText(`Salom, ${name}!`);
    await fresh.close();
  });

  test('an abusive name is rejected with a translated message', async ({ page }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill('сука');
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await expect(page.locator('p[role=alert]')).toHaveText(
      'Bu ismni ishlatib bo‘lmaydi. Boshqacha yozib ko‘r.',
    );
  });
});

function signInitData(user: Record<string, unknown>): string {
  const params = new URLSearchParams({
    user: JSON.stringify(user),
    auth_date: String(Math.floor(Date.now() / 1000)),
  });
  const check = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(E2E_BOT_TOKEN).digest();
  params.set('hash', createHmac('sha256', secret).update(check).digest('hex'));
  return params.toString();
}

test('inside the Telegram Mini App the user is signed in automatically (TZ 3.2)', async ({
  page,
}) => {
  const id = Math.floor(Math.random() * 1e9);
  const initData = signInitData({ id, first_name: 'Shahzod' });
  // Stand-in for telegram-web-app.js: exposes signed initData like the real script does.
  await page.route('https://telegram.org/js/telegram-web-app.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.Telegram={WebApp:{initData:${JSON.stringify(initData)},initDataUnsafe:{},colorScheme:'light',ready(){},expand(){},openTelegramLink(){}}};`,
    }),
  );
  await page.goto('/#tgWebAppData=1');
  await expect(page.getByTestId('greeting')).toHaveText('Salom, Shahzod!');
  await expect(page.getByText('Telegram ulangan')).toBeVisible();
});
