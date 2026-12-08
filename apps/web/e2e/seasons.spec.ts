import { expect, test } from '@playwright/test';

const uniqueName = (prefix: string) => `${prefix}${Math.floor(Math.random() * 1e6)}`;

test.describe('season recap (TZ 2.3)', () => {
  test('a guest sees the recap numbers from the server and makes a recap card', async ({
    page,
  }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Mavsum'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    await page.goto('/recap/new_year_2027');
    await expect(page.getByTestId('recap')).toBeVisible();
    await expect(page.getByTestId('recap-friends')).toContainText('0');
    await expect(page.getByTestId('recap-xp')).toContainText('0');

    await page.getByTestId('recap-make-card').click();
    const link = page.getByTestId('recap-card-link');
    await expect(link).toBeVisible();
    const href = await link.getAttribute('href');
    const id = href?.split('/').pop();
    const image = await page.request.get(`/card/card/${id}/preview`);
    expect(image.status()).toBe(200);
    expect(image.headers()['content-type']).toContain('image/png');
  });
});
