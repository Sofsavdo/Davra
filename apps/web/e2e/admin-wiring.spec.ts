import { execFileSync } from 'node:child_process';
import { expect, type Page, test } from '@playwright/test';
import { E2E_DATABASE_URL } from '../playwright.config';

const uniqueName = (prefix: string) => `${prefix}${Math.floor(Math.random() * 1e6)}`;

async function newGuest(page: Page, name: string) {
  await page.goto('/start');
  await page.getByPlaceholder('Ismingni yoz').fill(name);
  await page.getByRole('button', { name: 'Davom etish' }).click();
  await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();
}

/** What staff change in the admin panel reaches the person using the app (TZ 8.2). */
test.describe('admin panel → user side', () => {
  test('a game switched off in the admin panel disappears from the menus', async ({ page }) => {
    // Switching a real game off would break the other specs running in parallel; the API side of
    // this (admin switch → GET /games/status) is covered in apps/api/test/admin-features.test.ts.
    await page.route('**/api/v1/games/status', (route) =>
      route.fulfill({ json: { disabled: ['memory'] } }),
    );
    await page.goto('/play');
    await expect(page.getByTestId('blitz-link')).toBeVisible();
    await expect(page.getByTestId('memory-link')).toHaveCount(0);
  });

  test('a person blocked by staff sees one plain screen, not a fresh guest start', async ({
    page,
  }) => {
    const name = uniqueName('Blok');
    await newGuest(page, name);
    await expect(page.getByTestId('nav-play')).toBeVisible();
    execFileSync('psql', [
      E2E_DATABASE_URL.replace(/\?.*$/, ''),
      '-c',
      `UPDATE users SET status = 'blocked' WHERE display_name = '${name}'`,
    ]);
    await page.reload();
    await expect(page.getByTestId('blocked-screen')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Hisob bloklangan' })).toBeVisible();
    await expect(page.getByTestId('nav-play')).toHaveCount(0);
  });
});
