import { expect, test } from '@playwright/test';

const uniqueName = (prefix: string) => `${prefix}${Math.floor(Math.random() * 1e6)}`;

test.describe('REAKSIYA and MEMORY (TZ 4.7)', () => {
  test('a guest plays five reaction trials and gets a server score', async ({ page }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('React'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    await page.getByTestId('nav-play').click();

    await page.getByTestId('reaction-link').click();
    await page.getByTestId('reaction-start').click();
    for (let i = 0; i < 5; i += 1) {
      const pad = page.getByTestId('reaction-pad');
      await expect(pad).toHaveAttribute('data-phase', 'go', { timeout: 6_000 });
      await page.waitForTimeout(150);
      await pad.dispatchEvent('pointerdown');
    }
    await expect(page.getByTestId('reaction-result')).toBeVisible();
  });

  test('a guest finds every pair and the server returns the score', async ({ page }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Mem'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    const started = page.waitForResponse(
      (r) => r.url().includes('/games/memory/sessions') && r.request().method() === 'POST',
    );
    await page.getByTestId('nav-play').click();
    await page.getByTestId('memory-link').click();
    await page.getByTestId('memory-start').click();
    const { state } = (await (await started).json()) as { state: { symbols: number[] } };
    await expect(page.getByTestId('memory-board')).toBeVisible();
    const seen = new Set<number>();
    for (const [i, sym] of state.symbols.entries()) {
      if (seen.has(sym)) continue;
      seen.add(sym);
      await page.getByTestId(`memory-card-${i}`).click();
      await page.getByTestId(`memory-card-${state.symbols.indexOf(sym, i + 1)}`).click();
    }
    await expect(page.getByTestId('memory-result')).toBeVisible();
  });
});
