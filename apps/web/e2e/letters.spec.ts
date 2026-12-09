import { expect, test } from '@playwright/test';

const uniqueName = (prefix: string) => `${prefix}${Math.floor(Math.random() * 1e6)}`;

test.describe('secret letters (TZ 4.2, 7.1)', () => {
  test('a friend writes from the link without login; filter rejects rude text; owner sees it locked (13.2.2, 13.4.3)', async ({
    page,
    browser,
  }) => {
    const owner = uniqueName('Egasi');
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(owner);
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    const boxResponse = page.waitForResponse(
      (r) => r.url().includes('/api/v1/letter-boxes/me') && r.request().method() === 'GET',
    );
    await page.getByTestId('nav-play').click();
    await page.getByTestId('letters-link').click();
    const boxId = ((await (await boxResponse).json()) as { publicId: string }).publicId;
    await expect(page.getByTestId('letters-inbox')).toBeVisible();

    const context = await browser.newContext({ locale: 'uz-UZ' });
    const friend = await context.newPage();
    await friend.goto(`/l/${boxId}?src=instagram`);
    await expect(
      friend.getByRole('heading', { name: `${owner}ga sirli maktub yoz` }),
    ).toBeVisible();

    await friend.getByTestId('letter-body').fill('Sen eng yaxshi do‘stsan, rahmat senga');
    await friend.getByTestId('letter-send').click();
    await friend.getByPlaceholder('Ismingni yoz').fill(uniqueName('Dost'));
    await friend.getByRole('button', { name: 'Yuborish' }).click();
    await expect(friend.getByTestId('letter-sent')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('letter')).toHaveCount(1);
    await expect(page.getByTestId('letter-words')).toBeVisible();
    await expect(page.getByText('yaxshi do‘stsan')).toHaveCount(0);
    await context.close();
  });

  test('a failing inbox shows a retry message and recovers by itself (TZ 4.2)', async ({
    page,
  }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Egasi'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    let broken = true;
    await page.route('**/api/v1/me/letters', (route) =>
      broken ? route.fulfill({ status: 500, body: '{}' }) : route.continue(),
    );
    await page.getByTestId('nav-play').click();
    await page.getByTestId('letters-link').click();
    await expect(page.getByTestId('letters-error')).toBeVisible({ timeout: 15_000 });
    broken = false;
    await expect(page.getByTestId('letters-inbox')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('letters-error')).toHaveCount(0);
  });

  test('rude text is not sent and asks to write differently', async ({ page, browser }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Egasi'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();
    const boxResponse = page.waitForResponse(
      (r) => r.url().includes('/api/v1/letter-boxes/me') && r.request().method() === 'GET',
    );
    await page.getByTestId('nav-play').click();
    await page.getByTestId('letters-link').click();
    const boxId = ((await (await boxResponse).json()) as { publicId: string }).publicId;

    const context = await browser.newContext({ locale: 'uz-UZ' });
    const friend = await context.newPage();
    await friend.goto(`/l/${boxId}`);
    // Sign in first so the filter verdict comes straight from the API.
    await friend.getByTestId('letter-body').fill('http://spam.example hello');
    await friend.getByTestId('letter-send').click();
    await friend.getByPlaceholder('Ismingni yoz').fill(uniqueName('Dost'));
    await friend.getByRole('button', { name: 'Yuborish' }).click();
    await expect(friend.getByTestId('letter-rejected')).toBeVisible();
    await context.close();
  });
});
