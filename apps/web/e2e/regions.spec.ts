import { expect, test } from '@playwright/test';

const uniqueName = (prefix: string) => `${prefix}${Math.floor(Math.random() * 1e6)}`;

test.describe('regions contest (TZ 2.1)', () => {
  test('a guest picks a region and sees it on the board', async ({ page }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Hudud'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    await page.getByTestId('nav-play').click();

    await page.getByTestId('regions-link').click();
    await expect(page.getByTestId('regions-board').locator('li')).toHaveCount(15);
    await page.getByTestId('region-select').selectOption('SA');
    await expect(page.getByTestId('regions-mine')).toContainText('o‘rinda');
    await expect(page.getByTestId('region-select')).toHaveValue('SA');
  });
});
