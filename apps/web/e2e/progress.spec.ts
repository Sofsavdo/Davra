import { expect, test } from '@playwright/test';

const uniqueName = (prefix: string) => `${prefix}${Math.floor(Math.random() * 1e6)}`;

test.describe('streak, level and league screen (TZ 2.3)', () => {
  test('a new guest sees level 1, an empty streak and the league hint', async ({ page }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Yutuq'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    // The profile lives in the bottom bar only; the games hub has no second door to it.
    await page.getByTestId('nav-play').click();
    await expect(page.getByTestId('progress-link')).toHaveCount(0);
    await page.getByTestId('nav-profile').click();
    await expect(page.getByTestId('progress-level')).toContainText('Bronza');
    await expect(page.getByTestId('streak-current')).toContainText('0 kun');
    await expect(page.getByTestId('progress-league')).toHaveCount(0);
  });

  test('the profile hub: rank by XP, hero, invites and one ranking (all / friends)', async ({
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
    // Inviting a friend is one tap on a share link, not a detour into making a test.
    await page.getByTestId('invite-friend').click();
    await expect(page.getByTestId('invite-friend')).toContainText('Havola nusxalandi');
    await expect(page).toHaveURL(/\/progress$/);

    // One hero per rank: bronze starts out as the explorer kid.
    await expect(page.getByTestId('hero-avatar').first()).toHaveAttribute('data-rank', 'bronze');

    // The profile stays short: no rank ladder, no data box, no legal links.
    await expect(page.getByTestId('my-data')).toHaveCount(0);
    await expect(page.getByTestId('legal-inline')).toHaveCount(0);
    await expect(page.getByTestId('legal-links')).toBeHidden();

    // One ranking: everybody and friends.
    await expect(page.getByTestId('xp-ranking')).toBeVisible();
    await page.getByTestId('ranking-tab-friends').click();
    await expect(page.getByTestId('xp-ranking')).toContainText('Do‘st chaqiring');

    // Tasks live on their own screen, one tap from the profile and from the games hub.
    await page.getByRole('link', { name: 'Vazifalar' }).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(page.getByTestId('tasks-empty')).toBeVisible();
    await page.getByTestId('nav-play').click();
    await expect(page.getByTestId('tasks-link')).toBeVisible();

    if (process.env.SHOT_DIR) {
      await page.screenshot({ path: `${process.env.SHOT_DIR}/hub.png`, fullPage: true });
    }
  });
});

test.describe('a crashed screen recovers itself', () => {
  test('a render crash reloads the page once, then shows the message with technical details', async ({
    page,
  }) => {
    await page.goto('/start', { waitUntil: 'domcontentloaded' });
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Crash'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();
    await page.getByTestId('nav-play').click();

    // The server answers with a shape the screen cannot draw: the page itself throws.
    await page.route('**/api/v1/progress', (route) =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify({ xp: null }) }),
    );
    let loads = 0;
    page.on('load', () => loads++);
    await page.goto('/progress', { waitUntil: 'domcontentloaded' });

    await expect(page.getByTestId('error-state')).toBeVisible();
    await expect(page.getByTestId('error-details')).not.toBeEmpty();
    // One automatic reload, never a loop.
    await page.waitForTimeout(2500);
    expect(loads).toBeLessThanOrEqual(2);
    await expect(page.getByTestId('error-state')).toBeVisible();
  });
});
