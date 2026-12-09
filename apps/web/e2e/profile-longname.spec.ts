import { expect, test } from '@playwright/test';

test.describe('profile with a very long name', () => {
  test('never makes the page wider than the screen (360 px)', async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width: 360, height: 640 },
      locale: 'uz-UZ',
    });
    const page = await ctx.newPage();
    await page.goto('/start');
    await page
      .getByPlaceholder('Ismingni yoz')
      .fill('Sellzen AI | Tillar va chet tillarni o‘rganish markazi');
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();
    await page.goto('/progress');
    await expect(page.getByTestId('profile-head')).toBeVisible();
    const m = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
      card: document.querySelector('[data-testid="progress-level"]')!.getBoundingClientRect().right,
    }));
    expect(m.sw).toBeLessThanOrEqual(m.cw);
    expect(m.card).toBeLessThanOrEqual(m.cw);
    await ctx.close();
  });
});
