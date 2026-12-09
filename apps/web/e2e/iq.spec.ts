import { expect, test } from '@playwright/test';

test.describe('IQ test', () => {
  test('a guest takes the test, the server scores it and the key never reaches the page', async ({
    page,
  }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(`Iq${Math.floor(Math.random() * 1e6)}`);
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    await page.goto('/iq');
    await expect(page.getByTestId('iq-intro')).toBeVisible();
    const started = page.waitForResponse(
      (r) => r.url().includes('/api/v1/games/iq/sessions') && r.request().method() === 'POST',
    );
    await page.getByTestId('iq-start').click();
    const body = await (await started).text();
    expect(body).not.toMatch(/"correct"|"answer"|"key"/i);
    await expect(page.getByTestId('iq-play')).toBeVisible();

    const completed = page.waitForResponse(
      (r) => /\/games\/sessions\/.+\/complete/.test(r.url()) && r.request().method() === 'POST',
    );
    for (let i = 0; i < 25; i += 1) {
      await page.getByTestId('iq-option-0').click();
      await page.getByTestId('iq-next').click();
      if (i % 5 === 4 && i < 24) await page.getByTestId('iq-continue').click();
    }
    const done = (await (await completed).json()) as {
      score: number;
      result: { iq: number; total: number; answered: number };
    };
    expect(done.result.total).toBe(25);
    expect(done.result.answered).toBe(25);
    expect(done.result.iq).toBeGreaterThanOrEqual(55);
    expect(done.result.iq).toBeLessThanOrEqual(145);
    // Twenty-five answers in a few seconds are flagged as too fast, so the page says it was not counted.
    await expect(page.getByTestId('iq-done')).toBeVisible();
    await expect(page.getByTestId('iq-certificate')).toBeVisible();
  });
});
