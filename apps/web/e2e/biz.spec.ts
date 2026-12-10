import { type Page, expect, test } from '@playwright/test';
import { mockTelegramScript } from './helpers';

const uniqueName = (prefix: string) => `${prefix}${Math.floor(Math.random() * 1e6)}`;

/** Taps the first option of every question until the share screen appears. */
async function answerAll(page: Page, until: 'share' | 'name' | 'result') {
  const done = {
    share: page.getByTestId('share-view'),
    name: page.getByPlaceholder('Ismingni yoz'),
    result: page.getByTestId('result'),
  }[until];
  for (let i = 0; i < 31; i++) {
    if (await done.isVisible()) return;
    const text = await page.getByTestId('question-text').textContent();
    await page.locator('.option').first().click();
    await expect(page.getByTestId('question-text').or(done).first()).not.toHaveText(text ?? '', {
      timeout: 5000,
    });
  }
  await expect(done).toBeVisible();
}

async function createQuiz(page: Page, name: string): Promise<string> {
  await page.goto('/create');
  await page.getByPlaceholder('Ismingni yoz').fill(name);
  await page.getByRole('button', { name: 'Boshlash' }).click();
  await page.getByRole('button', { name: '10 ta — tez, 1 daqiqa' }).click();
  await page.getByRole('button', { name: '18+' }).click();
  await expect(page.getByTestId('question-text')).toBeVisible();
  await answerAll(page, 'share');
  return (await page.getByTestId('share-view').getAttribute('data-public-id'))!;
}

test.describe('BIZ friendship test (TZ 4.1, 2.2)', () => {
  test('a friend answers without login and creates their own test within 30 s (13.1.1, 13.1.2)', async ({
    page,
    browser,
  }) => {
    const author = uniqueName('Muallif');
    const publicId = await createQuiz(page, author);
    await expect(page.getByText('3 do‘st o‘ynasa — Kumush daraja')).toBeVisible();
    // The author can also ask friends for secret letters with a separate link.
    await expect(page.getByTestId('share-letters')).toBeVisible();

    // The author looks at the empty mountain once (the "seen" count is kept on the device).
    await page.goto('/');
    await expect(page.getByTestId('my-test-empty')).toBeVisible();

    // Instagram in-app browser: a fresh device, no profile, arrives by the shared link.
    const context = await browser.newContext({
      locale: 'uz-UZ',
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 Instagram 350.0.0.0',
    });
    const friend = await context.newPage();
    const started = Date.now();
    await friend.goto(`/q/${publicId}?src=instagram`);
    await expect(
      friend.getByRole('heading', { name: `Sen ${author}ni qanchalik yaxshi bilasan?` }),
    ).toBeVisible();
    await friend.getByTestId('quiz-start').click();
    await answerAll(friend, 'name');
    const friendName = uniqueName('Dost');
    await friend.getByPlaceholder('Ismingni yoz').fill(friendName);
    await friend.getByRole('button', { name: 'Natijani ko‘rish' }).click();
    await expect(friend.getByTestId('result')).toContainText('/ 10');
    // A web friend can find the bot again: one tap opens it with the quiz payload.
    await expect(friend.getByTestId('open-bot')).toHaveAttribute(
      'href',
      /t\.me\/.+(start|startapp)=/,
    );
    await expect(friend.getByTestId('leaderboard')).toBeVisible();
    // After the single attempt the friend sees what the author really picked (Q105).
    await expect(friend.getByTestId('recap')).toBeVisible();
    await expect(friend.getByTestId('verdict')).toBeVisible();
    // The friend is offered a secret letter to the author right after the result (TZ 4.2).
    await expect(friend.getByTestId('write-letter')).toBeVisible();

    await friend.getByTestId('create-yours').click();
    await friend.getByRole('button', { name: '10 ta — tez, 1 daqiqa' }).click();
    await friend.getByRole('button', { name: '16–17' }).click();
    await expect(friend.getByTestId('question-text')).toBeVisible();
    await answerAll(friend, 'share');
    expect(Date.now() - started).toBeLessThan(30_000);

    // A second visit shows the stored result instead of a new attempt (one attempt per friend).
    await friend.goto(`/q/${publicId}`);
    await expect(friend.getByTestId('result')).toBeVisible();

    // The friend sees their own place in the author's ranking on the home screen.
    await friend.goto('/');
    await expect(friend.getByTestId('answered-tests')).toContainText(author);
    await expect(friend.getByTestId('answered-tests')).toContainText('1 kishidan');
    await context.close();

    // The author sees the friend on their test page.
    await page.goto(`/q/${publicId}`);
    await expect(page.getByTestId('leaderboard').locator('li')).toHaveCount(1);
    await expect(page.getByText('1 do‘st javob berdi')).toBeVisible();

    // The home screen shows the live ranking of the friends who know the author best.
    await page.goto('/');
    await expect(page.getByTestId('my-test-board')).toContainText(friendName);
    await expect(page.getByTestId('fresh-friends')).toContainText('1 yangi do‘st');
  });

  test('share cards render as PNG within 300 ms (13.1.5)', async ({ page, request }) => {
    const publicId = await createQuiz(page, uniqueName('Karta'));
    for (const [variant, width, height] of [
      ['story', 1080, 1920],
      ['preview', 1200, 630],
    ] as const) {
      await request.get(`/card/quiz/${publicId}/${variant}`); // warm-up (font load, JIT)
      const started = Date.now();
      const res = await request.get(`/card/quiz/${publicId}/${variant}`);
      const elapsed = Date.now() - started;
      expect(res.status()).toBe(200);
      expect(res.headers()['content-type']).toBe('image/png');
      const png = await res.body();
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height]);
      expect(elapsed).toBeLessThan(300);
    }
    // Telegram's inline photo needs a JPEG: the same preview, converted.
    const jpg = await request.get(`/card/quiz/${publicId}/jpg`);
    expect(jpg.status()).toBe(200);
    expect(jpg.headers()['content-type']).toBe('image/jpeg');
    const jpeg = await jpg.body();
    expect([jpeg[0], jpeg[1]]).toEqual([0xff, 0xd8]);
    // The link preview points at the card.
    await page.goto(`/q/${publicId}`);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      new RegExp(`/card/quiz/${publicId}/preview$`),
    );
  });

  test('shares go out on the bot address, not the web domain (TZ 3.2)', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => {
      // Desktop Chromium may have a share sheet; force the copy path the test can read.
      Object.defineProperty(navigator, 'share', { value: undefined });
    });
    const publicId = await createQuiz(page, uniqueName('Bot'));
    await page.getByRole('button', { name: 'Boshqa joyga yuborish' }).click();
    await expect(page.getByText('Havola nusxalandi')).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(
      new RegExp(`^https://t\\.me/\\w+\\?start(app)?=t_${publicId}_[A-Za-z0-9]{10}_o$`),
    );

    // Instagram gets a short web link (friends without Telegram play in the browser).
    await page.goto(`/s/t_${publicId}__i`);
    await expect(page).toHaveURL(new RegExp(`/q/${publicId}\\?src=instagram$`));

    // Groups: one tap adds the bot to a group (Telegram then sends `/start challenge` there).
    await page.goto('/play');
    await expect(page.getByTestId('add-to-group')).toBeVisible();
  });

  test('a Mini App startapp link opens the shared test with ref and src (TZ 3.2)', async ({
    page,
    browser,
  }) => {
    const author = uniqueName('Tg');
    const publicId = await createQuiz(page, author);
    const context = await browser.newContext({ locale: 'uz-UZ' });
    const friend = await context.newPage();
    await mockTelegramScript(friend, { first_name: 'Javohir' }, `t_${publicId}__s`);
    await friend.goto('/#tgWebAppData=1');
    await expect(friend).toHaveURL(new RegExp(`/q/${publicId}\\?src=telegram_story$`));
    await expect(
      friend.getByRole('heading', { name: `Sen ${author}ni qanchalik yaxshi bilasan?` }),
    ).toBeVisible();
    // Already signed in through Telegram: no name step, straight to the result.
    await friend.getByTestId('quiz-start').click();
    await answerAll(friend, 'result');
    await context.close();
  });

  test('the author who opens their test while the API restarts never lands on the test (TZ 4.1)', async ({
    page,
  }) => {
    const publicId = await createQuiz(page, uniqueName('Muallif'));
    // A deploy: the first answers about this test are 500, then the API is back.
    let failures = 2;
    await page.route(`**/api/v1/quizzes/${publicId}`, (route) => {
      if (route.request().method() === 'GET' && failures-- > 0) {
        return route.fulfill({ status: 500, body: '{}' });
      }
      return route.continue();
    });
    await page.goto(`/q/${publicId}`);
    await page.waitForTimeout(1200);
    await expect(page.getByTestId('quiz-start')).toHaveCount(0);
    await expect(page.getByTestId('share-view')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('quiz-start')).toHaveCount(0);
  });

  test('an unknown test shows a friendly message', async ({ page }) => {
    await page.goto('/q/AAAAAAAAAA');
    await expect(page.getByText('Test topilmadi yoki o‘chirilgan.')).toBeVisible();
  });
});

test('an unfinished draft can be resumed from the home screen', async ({ page }) => {
  await page.goto('/create');
  await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Qoralama'));
  await page.getByRole('button', { name: 'Boshlash' }).click();
  await page.getByRole('button', { name: '10 ta — tez, 1 daqiqa' }).click();
  await page.getByRole('button', { name: '18+' }).click();
  await expect(page.getByTestId('question-text')).toBeVisible();
  await page.locator('.option').first().click(); // answer one question, then leave
  await page.waitForTimeout(500);
  await page.goto('/');
  await page.getByTestId('resume-draft').click();
  await expect(page.getByTestId('question-text')).toBeVisible();
  await expect(page.getByText('2 / 10')).toBeVisible();
  await answerAll(page, 'share');
});
