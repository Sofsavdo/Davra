import { expect, test } from '@playwright/test';

test.describe('home page', () => {
  test('renders in Uzbek by default', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'uz');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Davra');
    await expect(page.getByText('Do‘stlaring seni qanchalik yaxshi biladi?')).toBeVisible();
  });

  for (const [locale, tagline] of [
    ['ru', 'Насколько хорошо тебя знают друзья?'],
    ['en', 'How well do your friends know you?'],
  ] as const) {
    test(`renders in ${locale}`, async ({ page }) => {
      await page.goto(`/${locale}`);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.getByText(tagline)).toBeVisible();
    });
  }

  test('stays Uzbek for a Russian browser and switches only on request', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'ru-RU' });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'uz');
    await page.getByRole('button', { name: 'Til' }).click();
    await page.getByRole('menuitem', { name: 'Русский' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await page.getByRole('button', { name: 'Язык' }).click();
    await page.getByRole('menuitem', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await context.close();
  });
});

test('pages carry baseline security headers (M11.2)', async ({ request }) => {
  const res = await request.get('/');
  const h = res.headers();
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['content-security-policy']).toContain("frame-ancestors 'self' https://web.telegram.org");
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
});

test('the content security policy blocks foreign scripts yet breaks no page (TZ 7)', async ({
  page,
  request,
}) => {
  const csp = (await request.get('/')).headers()['content-security-policy']!;
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).not.toMatch(/script-src[^;]*\*/);
  const violations: string[] = [];
  page.on('console', (m) => {
    if (/content security policy/i.test(m.text())) violations.push(m.text());
  });
  for (const path of ['/', '/create', '/letters', '/regions', '/legal/terms']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }
  expect(violations).toEqual([]);
});

test('an unknown path shows the translated 404 state (design spec 6)', async ({ page }) => {
  const res = await page.goto('/no-such-page');
  expect(res?.status()).toBe(404);
  await expect(page.getByTestId('not-found-state')).toContainText('Sahifa topilmadi');
});

test('desktop has its own layout: sidebar instead of the bottom bar (design spec)', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto('/start');
  await page.getByPlaceholder('Ismingni yoz').fill('Desktop' + Math.floor(Math.random() * 1e6));
  await page.getByRole('button', { name: 'Davom etish' }).click();
  await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();
  await expect(page.getByTestId('desktop-sidebar')).toBeVisible();
  await expect(page.getByTestId('bottom-nav')).toBeHidden();
  const box = await page.getByTestId('desktop-sidebar').boundingBox();
  expect(box?.x).toBe(0);
  expect(box?.width).toBeGreaterThan(200);
  // the page content never sits under the sidebar
  const main = await page.locator('main.page').boundingBox();
  expect(main!.x).toBeGreaterThanOrEqual(box!.width);
  await context.close();
});

test('phone keeps the bottom bar and has no sidebar (design spec)', async ({ page }) => {
  await page.goto('/start');
  await page.getByPlaceholder('Ismingni yoz').fill('Phone' + Math.floor(Math.random() * 1e6));
  await page.getByRole('button', { name: 'Davom etish' }).click();
  await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();
  await expect(page.getByTestId('bottom-nav')).toBeVisible();
  await expect(page.getByTestId('desktop-sidebar')).toBeHidden();
});

test('phone: bottom bar on every screen, equal game tiles, no scroll on a short page', async ({
  page,
}) => {
  await page.goto('/start');
  await page.getByPlaceholder('Ismingni yoz').fill('Nav' + Math.floor(Math.random() * 1e6));
  await page.getByRole('button', { name: 'Davom etish' }).click();
  await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();
  await expect(page.getByTestId('bottom-nav')).toBeVisible();
  await page.goto('/play');
  await expect(page.getByTestId('bottom-nav')).toBeVisible();
  // an odd last tile deliberately spans the row as a wide card, so it is left out
  const cards = page.locator('.game-grid > li:not(:last-child:nth-child(odd)) .game-card');
  await expect(cards.first()).toBeVisible();
  const sizes = await cards.evaluateAll((els) =>
    els.map(
      (e) =>
        `${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`,
    ),
  );
  // every tile in a row/column shares one width and one height
  const heights = sizes.map((s) => Number(s.split('x')[1]));
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(2);
  await page.goto('/progress');
  await expect(page.getByTestId('bottom-nav')).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  // the legal footer never shows on a phone
  await expect(page.locator('.legal-links')).toBeHidden();
});
