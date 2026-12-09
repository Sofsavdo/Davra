import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { E2E_DATABASE_URL } from '../playwright.config';

const SHOTS = process.env.SHOT_DIR;
const shot = async (page: import('@playwright/test').Page, name: string) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

test.describe('IQ certificate and duel invitation', () => {
  test('a counted test gives a certificate, one tap prepares the invitation, a friend sees the score', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({
      permissions: ['clipboard-read', 'clipboard-write'],
      viewport: { width: 390, height: 780 },
    });
    const page = await context.newPage();
    const name = `Aziza${Math.floor(Math.random() * 1e6)}`;
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(name);
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    await page.goto('/iq');
    await expect(page.getByTestId('iq-intro')).toBeVisible();
    await shot(page, '01-intro');
    await page.clock.install();
    await page.getByTestId('iq-start').click();
    await expect(page.getByTestId('iq-play')).toBeVisible();

    for (let i = 0; i < 25; i += 1) {
      await page.clock.fastForward(5000);
      await page.waitForTimeout(400);
      await shot(page, `q${String(i + 1).padStart(2, '0')}`);
      await page.getByTestId('iq-option-1').click();
      if (i === 24) {
        // The server wants a believable duration: backdate the start (the test's own clock is fake).
        execFileSync('psql', [
          E2E_DATABASE_URL.replace(/\?.*$/, ''),
          '-c',
          `UPDATE game_sessions SET started_at = now() - interval '10 minutes'
           WHERE game = 'iq' AND status = 'started'
             AND user_id = (SELECT id FROM users WHERE display_name = '${name}')`,
        ]);
      }
      await page.getByTestId('iq-next').click();
      if (i % 5 === 4 && i < 24) {
        await expect(page.getByTestId('iq-break')).toBeVisible();
        await shot(page, `break-${(i + 1) / 5}`);
        await page.getByTestId('iq-continue').click();
      }
    }

    await expect(page.getByTestId('iq-certificate')).toBeVisible();
    await expect(page.getByTestId('iq-unreliable')).toHaveCount(0);
    await shot(page, '90-result-top');
    await page.getByTestId('iq-challenge').scrollIntoViewIfNeeded();
    await shot(page, '91-result-actions');

    await page.getByTestId('iq-challenge').click();
    await expect(page).toHaveURL(/\/d\/[A-Za-z0-9]{10}/);
    await shot(page, '92-duel-creator');
    const message = await page.evaluate(() => navigator.clipboard.readText());
    // The invitation comes first and the link last, so the text is not hidden under the preview.
    expect(message.trim().split('\n\n')).toHaveLength(2);
    expect(message.split('\n\n')[0]).toMatch(/\d+/);
    expect(message.trim().split('\n\n')[1]).toMatch(/^https?:\/\//);

    // A friend opens the link: no login, the score to beat is shown.
    const link = message.trim().split('\n\n')[1]!;
    const friend = await browser.newContext({ viewport: { width: 390, height: 780 } });
    const fp = await friend.newPage();
    await fp.goto(
      new URL(link).pathname.startsWith('/d/') ? link : `/d/${page.url().split('/d/')[1]}`,
    );
    await expect(fp.getByTestId('duel-target')).toBeVisible();
    await shot(fp, '93-duel-friend');
  });
});
