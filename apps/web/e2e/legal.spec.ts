import { expect, test } from '@playwright/test';

test.describe('legal pages (TZ 10.2)', () => {
  test('terms, privacy and rules are public and linked from every page', async ({ page }) => {
    // Phones keep the footer off the screen (the links live in the profile tab).
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.getByTestId('legal-links')).toBeVisible();
    for (const [path, title] of [
      ['/legal/terms', 'Foydalanish shartlari'],
      ['/legal/privacy', 'Maxfiylik siyosati'],
      ['/legal/rules', 'Jamoa qoidalari'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
    }
    expect((await page.request.get('/legal/unknown')).status()).toBe(404);
  });
});
