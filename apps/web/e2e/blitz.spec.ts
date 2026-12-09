import { expect, test } from '@playwright/test';

const uniqueName = (prefix: string) => `${prefix}${Math.floor(Math.random() * 1e6)}`;

test.describe('BLITZ QUIZ (TZ 4.4, 13.2.1)', () => {
  test('a guest plays a round, gets a server score and never sees the answer key', async ({
    page,
  }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Blitz'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    const started = page.waitForResponse(
      (r) => r.url().includes('/api/v1/games/blitz/sessions') && r.request().method() === 'POST',
    );
    await page.getByTestId('nav-play').click();
    await page.getByTestId('blitz-link').click();
    await page.getByTestId('blitz-cat-general').click();
    const body = await (await started).text();
    expect(body).not.toMatch(/correct|"key"/i);

    await expect(page.getByTestId('blitz-play')).toBeVisible();
    // Answering every dealt question ends the round before the clock does.
    for (let i = 0; i < 60; i += 1) {
      if (await page.getByTestId('blitz-result').isVisible()) break;
      // The last click swaps the page for the result, so a missed click here is expected.
      await page
        .locator('.option')
        .first()
        .click({ timeout: 1500 })
        .catch(() => undefined);
    }
    await expect(page.getByTestId('blitz-result')).toBeVisible();
    await expect(page.getByTestId('blitz-result')).toContainText('Ball');
    // The result keeps people going: make a test for friends, or the next game.
    await expect(page.getByTestId('after-create')).toBeVisible();
    await expect(page.getByTestId('after-next')).toHaveAttribute('href', /word-top/);
  });
});
