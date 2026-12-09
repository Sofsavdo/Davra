import { expect, test, type Page } from '@playwright/test';

const ID = '11111111-1111-4111-8111-111111111111';
const inbox = (letter: Record<string, unknown>) => ({
  unlockRule: { kind: 'letter_day' },
  nextOpenAt: new Date(Date.now() + 86_400_000).toISOString(),
  friendsPlayed: 1,
  friendsNeeded: 3,
  letters: [
    {
      id: ID,
      anonymous: false,
      createdAt: new Date().toISOString(),
      body: null,
      authorName: null,
      opensAt: null,
      words: null,
      ...letter,
    },
  ],
});

async function openInbox(page: Page, seen: unknown, body: unknown) {
  await page.goto('/start');
  await page.getByPlaceholder('Ismingni yoz').fill(`Egasi${Math.floor(Math.random() * 1e6)}`);
  await page.getByRole('button', { name: 'Davom etish' }).click();
  await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();
  await page.evaluate(
    (s) => window.localStorage.setItem('davra.letters.seen', JSON.stringify(s)),
    seen,
  );
  await page.route('**/api/v1/me/letters', (route) => route.fulfill({ json: body }));
  await page.goto('/letters');
}

test.describe('letter reveal (TZ 4.2)', () => {
  test('a word that opened since the last visit is celebrated once', async ({ page }) => {
    await openInbox(
      page,
      { [ID]: [0] },
      inbox({ state: 'locked', words: ['salom', 'dost', null] }),
    );
    await expect(page.locator('.sealed-words .revealed.fresh')).toHaveCount(1);
    await expect(page.getByTestId('letter-new-word')).toBeVisible();
    // The positions are remembered: a reload shows no celebration.
    await page.reload();
    await expect(page.locator('.sealed-words .revealed')).toHaveCount(2);
    await expect(page.locator('.sealed-words .revealed.fresh')).toHaveCount(0);
  });

  test('a letter that just opened completely shows the open celebration', async ({ page }) => {
    await openInbox(
      page,
      { [ID]: [0] },
      inbox({ state: 'open', body: 'Sen eng yaxshi do‘stsan', authorName: 'Dost' }),
    );
    await expect(page.getByTestId('letter-just-opened')).toBeVisible();
    await expect(page.getByTestId('letter-text')).toContainText('yaxshi do‘stsan');
  });

  test('the first visit celebrates nothing', async ({ page }) => {
    await openInbox(page, null, inbox({ state: 'locked', words: ['salom', null] }));
    await expect(page.getByTestId('letter-words')).toBeVisible();
    await expect(page.locator('.sealed-words .revealed.fresh')).toHaveCount(0);
  });
});
