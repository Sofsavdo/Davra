import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { E2E_DATABASE_URL } from '../playwright.config';

const uniqueName = (prefix: string) => `${prefix}${Math.floor(Math.random() * 1e6)}`;

test.describe('milestone card (TZ 2.2)', () => {
  test('an unknown milestone link shows a friendly message and no image', async ({ page }) => {
    await page.goto('/milestone/AAAAAAAAAA');
    await expect(page.getByText('Karta topilmadi.')).toBeVisible();
    const image = await page.request.get('/card/milestone/AAAAAAAAAA/preview');
    expect(image.status()).toBe(404);
  });

  test('the winner sees a notice on the home page and the card renders as PNG', async ({
    page,
  }) => {
    const name = uniqueName('Yubiley');
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(name);
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    // The worker is not running in e2e: record the award the way it would.
    const publicId = `Mile${Math.floor(Math.random() * 1e6)}`.padEnd(10, 'x').slice(0, 10);
    const milestone = Math.floor(Math.random() * 1e6) + 10;
    execFileSync('psql', [
      E2E_DATABASE_URL.replace(/\?.*$/, ''),
      '-c',
      `INSERT INTO milestone_awards (id, public_id, milestone, user_id, player_number)
       SELECT gen_random_uuid(), '${publicId}', ${milestone}, id, 1000000 FROM users WHERE display_name = '${name}'`,
    ]);

    await page.goto('/');
    const notice = page.getByTestId('milestone-notice');
    await expect(notice).toBeVisible();
    await notice.getByRole('link').click();
    await expect(page.getByTestId('milestone')).toBeVisible();
    const image = await page.request.get(`/card/milestone/${publicId}/story`);
    expect(image.status()).toBe(200);
    expect(image.headers()['content-type']).toContain('image/png');
  });
});
