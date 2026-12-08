import { expect, type Page, test } from '@playwright/test';
const OUT = '/tmp/claude-0/s/931541257557/scratchpad/shots/dk-';
test.setTimeout(300_000);
async function answerAll(page: Page, done: ReturnType<Page['locator']>) {
  for (let i = 0; i < 31; i++) {
    if (await done.isVisible()) return;
    const text = await page.getByTestId('question-text').textContent();
    await page.locator('.option').first().click();
    await expect(page.getByTestId('question-text').or(done).first()).not.toHaveText(text ?? '', {
      timeout: 5000,
    });
  }
}
const shot = async (p: Page, n: string) => {
  await p.waitForTimeout(900);
  await p.screenshot({ path: OUT + n + '.png', fullPage: false });
};
test('desktop', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const A = await ctx.newPage();
  await A.goto('/');
  await shot(A, '01-guest');
  await A.goto('/start');
  await shot(A, '02-start');
  await A.getByPlaceholder('Ismingni yoz').fill('Aziz');
  await A.getByRole('button', { name: 'Davom etish' }).click();
  await A.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();
  await shot(A, '03-home-empty');
  await A.goto('/create');
  await A.getByRole('button', { name: '10 ta — tez, 1 daqiqa' }).click();
  await A.getByRole('button', { name: '18+' }).click();
  await expect(A.getByTestId('question-text')).toBeVisible();
  await shot(A, '04-question');
  await answerAll(A, A.getByTestId('share-view'));
  await shot(A, '05-share');
  const id = (await A.getByTestId('share-view').getAttribute('data-public-id'))!;
  for (const n of ['Dilnoza', 'Jasur']) {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const f = await c.newPage();
    await f.goto('/q/' + id);
    if (n === 'Dilnoza') await shot(f, '06-friend-intro');
    await f.getByTestId('quiz-start').click();
    await answerAll(f, f.getByPlaceholder('Ismingni yoz'));
    await f.getByPlaceholder('Ismingni yoz').fill(n);
    await f.getByRole('button', { name: 'Natijani ko‘rish' }).click();
    await expect(f.getByTestId('result')).toBeVisible();
    if (n === 'Dilnoza') await shot(f, '07-friend-result');
    await c.close();
  }
  await A.goto('/');
  await shot(A, '08-home-full');
  await A.goto('/play');
  await shot(A, '09-play');
  await A.goto('/letters');
  await shot(A, '10-letters');
  await A.goto('/blitz');
  await shot(A, '11-blitz');
  await A.goto('/regions');
  await shot(A, '12-regions');
});
