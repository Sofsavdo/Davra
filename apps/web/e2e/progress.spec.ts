import { expect, test } from '@playwright/test';

const uniqueName = (prefix: string) => `${prefix}${Math.floor(Math.random() * 1e6)}`;

test.describe('streak, level and league screen (TZ 2.3)', () => {
  test('a new guest sees level 1, an empty streak and the league hint', async ({ page }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Yutuq'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    await page.getByTestId('nav-play').click();

    await page.getByTestId('progress-link').click();
    await expect(page.getByTestId('progress-level')).toContainText('1-daraja');
    await expect(page.getByTestId('streak-current')).toContainText('0 kun');
    await expect(page.getByTestId('progress-league')).toHaveAttribute('data-joined', 'false');
  });
});
