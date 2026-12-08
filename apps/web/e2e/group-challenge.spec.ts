import { expect, test } from '@playwright/test';

test.describe('group challenge page (TZ 4.5)', () => {
  test('an unknown challenge link shows a friendly message', async ({ page }) => {
    await page.goto('/g/AAAAAAAAAA');
    await expect(page.getByText('Chellenj topilmadi.')).toBeVisible();
  });
});
