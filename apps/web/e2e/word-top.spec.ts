import { expect, test } from '@playwright/test';

const uniqueName = (prefix: string) => `${prefix}${Math.floor(Math.random() * 1e6)}`;

test.describe("SO'Z TOP (TZ 4.4, 13.2.1)", () => {
  test('a guest makes words from letters and gets a server score', async ({ page }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Soz'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    await page.getByTestId('nav-play').click();

    await page.getByTestId('wordtop-link').click();
    await page.getByTestId('wordtop-letters-en').click();
    await expect(page.getByTestId('wordtop-letters')).toBeVisible();
    // Junk is fine: the server decides which words count and never punishes the rest.
    await page.getByTestId('wordtop-input').fill('qqqq');
    await page.getByTestId('wordtop-input').press('Enter');
    await page.getByRole('button', { name: 'Tugatish' }).click();
    await expect(page.getByTestId('wordtop-result')).toBeVisible();
    await expect(page.getByTestId('wordtop-result')).toContainText('Ball: 0');
  });

  test('the translation mode plays a round to the end', async ({ page }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Tarjima'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    await page.getByTestId('nav-play').click();

    await page.getByTestId('wordtop-link').click();
    await page.getByTestId('wordtop-translate').click();
    await expect(page.getByTestId('blitz-play')).toBeVisible();
    for (let i = 0; i < 60; i += 1) {
      if (await page.getByTestId('wordtop-result').isVisible()) break;
      await page
        .locator('.option')
        .first()
        .click({ timeout: 1500 })
        .catch(() => undefined);
    }
    await expect(page.getByTestId('wordtop-result')).toBeVisible();
  });
});
