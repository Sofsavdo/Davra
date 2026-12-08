import { expect, test } from '@playwright/test';

test.describe('TAXMIN (TZ 4.7)', () => {
  test('anyone can open the predictions page without logging in', async ({ page }) => {
    await page.goto('/predictions');
    await expect(page.getByTestId('predictions')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'TAXMIN', exact: true })).toBeVisible();
  });
});
