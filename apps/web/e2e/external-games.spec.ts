import { expect, test } from '@playwright/test';

test.describe('partner games (TZ 4.8)', () => {
  test('the catalogue is public and empty until a licensed game is switched on', async ({
    page,
  }) => {
    await page.goto('/games');
    await expect(page.getByTestId('external-games')).toBeVisible();
    await expect(page.getByText('Hozircha hamkor o‘yinlar yo‘q.')).toBeVisible();
  });
});
