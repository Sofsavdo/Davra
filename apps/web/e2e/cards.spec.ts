import { expect, test } from '@playwright/test';

const uniqueName = (prefix: string) => `${prefix}${Math.floor(Math.random() * 1e6)}`;

test.describe('card constructor (TZ 4.3)', () => {
  test('a guest makes a greeting from a free template, locked ones stay shut, a friend opens the link', async ({
    page,
    browser,
  }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Karta'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    await page.getByTestId('nav-play').click();

    await page.getByTestId('cards-link').click();
    // Free templates are open; a template that needs friends shows its goal and cannot be picked.
    await expect(page.getByTestId('tpl-g_blue')).toHaveAttribute('data-state', 'open');
    await expect(page.getByTestId('tpl-g_silver')).toHaveAttribute('data-state', 'locked');
    await expect(page.getByTestId('tpl-hint-g_silver')).toContainText('3');
    await expect(page.getByTestId('card-create')).toBeDisabled();

    await page.getByPlaceholder('Kimga?').fill('Dilnoza');
    await page.getByPlaceholder('Yaxshi tilak yozing').fill('Tug‘ilgan kuning bilan!');
    await page.getByTestId('card-create').click();
    const made = page.getByTestId('card-made');
    await expect(made).toBeVisible();
    const id = await made.getAttribute('data-public-id');

    // The picture is rendered by the server and has the right type.
    const image = await page.request.get(`/card/card/${id}/preview`);
    expect(image.status()).toBe(200);
    expect(image.headers()['content-type']).toContain('image/png');

    // A friend opens the link without any login.
    const context = await browser.newContext({ locale: 'uz-UZ' });
    const friend = await context.newPage();
    await friend.goto(`/c/${id}`);
    await expect(friend.getByTestId('card-public')).toBeVisible();
    await expect(friend.getByTestId('card-make-own')).toBeVisible();
    await context.close();
  });
});
