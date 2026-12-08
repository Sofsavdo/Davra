import { expect, test, type Page } from '@playwright/test';

const uniqueName = (prefix: string) => `${prefix}${Math.floor(Math.random() * 1e6)}`;

/** Clicks the first option until the round ends and the duel page shows its next state. */
async function playRound(page: Page, doneSelector: string) {
  await expect(page.locator('.option').first()).toBeVisible();
  for (let i = 0; i < 60; i += 1) {
    if (await page.getByTestId(doneSelector).isVisible()) break;
    await page
      .locator('.option')
      .first()
      .click({ timeout: 1500 })
      .catch(() => undefined);
  }
}

test.describe.configure({ timeout: 120_000 });

test.describe('async duel and rematch (TZ 2.1, 4.4)', () => {
  test('a challenger plays, a friend opens the link without login, both see a result', async ({
    page,
    browser,
  }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Chorlovchi'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    // A round of BLITZ, then "challenge a friend" with the same settings.
    await page.getByTestId('nav-play').click();
    await page.getByTestId('blitz-link').click();
    await page.getByTestId('blitz-cat-general').click();
    await playRound(page, 'blitz-result');
    await page.getByTestId('challenge').click();
    await expect(page.getByTestId('duel')).toHaveAttribute('data-state', 'waiting_for_creator');

    await page.getByTestId('duel-play').click();
    await playRound(page, 'duel');
    await expect(page.getByTestId('duel')).toHaveAttribute('data-state', 'open');
    const link = page.url();

    // The friend: no login before looking; the name is asked only to play.
    const context = await browser.newContext({ locale: 'uz-UZ' });
    const friend = await context.newPage();
    await friend.goto(link);
    await expect(friend.getByTestId('duel')).toHaveAttribute('data-state', 'open');
    await friend.getByPlaceholder('Ismingni yoz').fill(uniqueName('Dost'));
    await friend.getByRole('button', { name: 'Davom etish' }).click();
    await friend.getByTestId('duel-play').click();
    await playRound(friend, 'duel');
    await expect(friend.getByTestId('duel-result')).toBeVisible();
    await expect(friend.getByTestId('duel-rematch')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('duel-result')).toBeVisible();
    await context.close();
  });
});
