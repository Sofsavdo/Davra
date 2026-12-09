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
    await expect(page.getByTestId('progress-level')).toContainText('Bronza');
    await expect(page.getByTestId('streak-current')).toContainText('0 kun');
    await expect(page.getByTestId('progress-league')).toHaveAttribute('data-joined', 'false');
  });

  test('the profile hub: rank by XP, hero choice, invites and one ranking with tabs', async ({
    page,
  }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Hub'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();
    await page.goto('/progress');

    await expect(page.getByTestId('hub-rank')).toHaveText('Bronza');
    await expect(page.getByTestId('hub-xp')).toContainText('0 XP');
    await expect(page.getByTestId('hub-next')).toContainText('Kumushgacha 1000 XP');
    await expect(page.getByTestId('invited-count')).toContainText('0 ta do‘st');

    // The hero follows the chosen gender.
    await expect(page.getByTestId('hero-avatar').first()).toHaveAttribute('data-gender', 'male');
    await page.getByTestId('hero-female').click();
    await expect(page.getByTestId('hero-avatar').first()).toHaveAttribute('data-gender', 'female');
    await page.reload();
    await expect(page.getByTestId('hero-avatar').first()).toHaveAttribute('data-gender', 'female');

    // One ranking: everybody, region (asks for a region first), friends.
    await expect(page.getByTestId('xp-ranking')).toBeVisible();
    await page.getByTestId('ranking-tab-region').click();
    await page.getByTestId('ranking-region-select').selectOption('TK');
    await expect(page.getByTestId('regions-link')).toBeVisible();
    await page.getByTestId('ranking-tab-friends').click();
    await expect(page.getByTestId('xp-ranking')).toContainText('Do‘st chaqiring');

    if (process.env.SHOT_DIR) {
      await page.screenshot({ path: `${process.env.SHOT_DIR}/hub.png`, fullPage: true });
    }
  });
});
