import { expect, test } from '@playwright/test';
import { mockTelegramScript } from './helpers';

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

test('inside the Telegram Mini App the user is signed in automatically (TZ 3.2)', async ({
  page,
}) => {
  await mockTelegramScript(page, { first_name: 'Shahzod' });
  await page.goto('/#tgWebAppData=1');
  await expect(page.getByTestId('greeting')).toHaveText('Salom, Shahzod!');
  await expect(page.getByText('Telegram ulangan')).toBeVisible();
});
