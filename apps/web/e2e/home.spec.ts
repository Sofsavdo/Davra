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
    await page.getByRole('link', { name: 'Русский' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await page.getByRole('link', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await context.close();
  });
});
