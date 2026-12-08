import { expect, test } from '@playwright/test';

const uniqueName = (prefix: string) => `${prefix}${Math.floor(Math.random() * 1e6)}`;

test.describe.configure({ timeout: 120_000 });

test.describe('daily challenge (TZ 2.3)', () => {
  test('a guest plays the daily BLITZ once and sees the score', async ({ page }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Kunlik'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    await page.getByTestId('nav-play').click();

    await page.getByTestId('daily-link').click();
    const blitz = page.getByTestId('daily-blitz');
    await expect(blitz).toHaveAttribute('data-status', 'todo');
    await blitz.getByRole('button').click();

    await expect(page.locator('.option').first()).toBeVisible();
    for (let i = 0; i < 20; i += 1) {
      if (await page.getByTestId('daily').isVisible()) break;
      await page
        .locator('.option')
        .first()
        .click({ timeout: 1500 })
        .catch(() => undefined);
    }
    await expect(page.getByTestId('daily-blitz')).toHaveAttribute('data-status', 'done');
    await expect(page.getByTestId('daily-blitz')).toContainText('Ball');
    // Instant clicks are flagged as too fast, so this play stays out of the ranking (TZ 7.4).
    await expect(page.getByTestId('daily-me')).toHaveCount(0);
    await expect(page.getByTestId('daily-blitz').getByRole('button')).toHaveCount(0);
  });
});
