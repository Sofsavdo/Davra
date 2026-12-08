import { expect, test } from '@playwright/test';

test.describe('home page', () => {
  test('renders in Uzbek by default', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'uz');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Davra');
    await expect(page.getByText('Do‘stlaring seni qanchalik yaxshi biladi?')).toBeVisible();
  });

  for (const [locale, tagline] of [
    ['ru', 'Насколько хорошо тебя знают друзья?'],
    ['en', 'How well do your friends know you?'],
  ] as const) {
    test(`renders in ${locale}`, async ({ page }) => {
      await page.goto(`/${locale}`);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.getByText(tagline)).toBeVisible();
    });
  }

  test('stays Uzbek for a Russian browser and switches only on request', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'ru-RU' });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'uz');
    await page.getByRole('button', { name: 'Til' }).click();
    await page.getByRole('menuitem', { name: 'Русский' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await page.getByRole('button', { name: 'Язык' }).click();
    await page.getByRole('menuitem', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await context.close();
  });
});

test('pages carry baseline security headers (M11.2)', async ({ request }) => {
  const res = await request.get('/');
  const h = res.headers();
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['content-security-policy']).toContain("frame-ancestors 'self' https://web.telegram.org");
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
});

test('an unknown path shows the translated 404 state (design spec 6)', async ({ page }) => {
  const res = await page.goto('/no-such-page');
  expect(res?.status()).toBe(404);
  await expect(page.getByTestId('not-found-state')).toContainText('Sahifa topilmadi');
});

test('desktop has its own layout: sidebar instead of the bottom bar (design spec)', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto('/start');
  await page.getByPlaceholder('Ismingni yoz').fill('Desktop' + Math.floor(Math.random() * 1e6));
  await page.getByRole('button', { name: 'Davom etish' }).click();
  await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();
  await expect(page.getByTestId('desktop-sidebar')).toBeVisible();
  await expect(page.getByTestId('bottom-nav')).toBeHidden();
  const box = await page.getByTestId('desktop-sidebar').boundingBox();
  expect(box?.x).toBe(0);
  expect(box?.width).toBeGreaterThan(200);
  // the page content never sits under the sidebar
  const main = await page.locator('main.page').boundingBox();
  expect(main!.x).toBeGreaterThanOrEqual(box!.width);
  await context.close();
});

test('phone keeps the bottom bar and has no sidebar (design spec)', async ({ page }) => {
  await page.goto('/start');
  await page.getByPlaceholder('Ismingni yoz').fill('Phone' + Math.floor(Math.random() * 1e6));
  await page.getByRole('button', { name: 'Davom etish' }).click();
  await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();
  await expect(page.getByTestId('bottom-nav')).toBeVisible();
  await expect(page.getByTestId('desktop-sidebar')).toBeHidden();
});
