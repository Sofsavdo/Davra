import { expect, type Page, test } from '@playwright/test';

const ME = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'owner@davra.test',
  displayName: 'Owner',
  roles: ['super_admin'],
  permissions: ['dashboard.read', 'analytics.read', 'users.read', 'prizes.read'],
  mustChangePassword: false,
};

const days = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.now() - (n - 1 - i) * 86_400_000);
    return d.toISOString().slice(0, 10);
  });

const LIVE = {
  online: 47,
  sampled: false,
  avgMinutes: 6.4,
  byPlace: [
    { key: 'game:blitz', count: 14 },
    { key: 'home', count: 11 },
    { key: 'quiz', count: 9 },
    { key: 'play', count: 7 },
    { key: 'letters', count: 6 },
  ],
  byPlatform: [
    { key: 'miniapp', count: 38 },
    { key: 'web', count: 9 },
  ],
  duration: [
    { key: '0-1', count: 8 },
    { key: '1-5', count: 17 },
    { key: '5-15', count: 13 },
    { key: '15-30', count: 6 },
    { key: '30+', count: 3 },
  ],
  last24h: { active: 1840, signups: 312, opens: 966 },
  people: [
    {
      userId: 'u1',
      publicId: 'k7x2m9qa',
      name: 'Dilnoza',
      verified: true,
      place: 'game:blitz',
      platform: 'miniapp',
      minutes: 24,
      idleSec: 12,
    },
    {
      userId: 'u2',
      publicId: 'p3n8v1zt',
      name: 'Sardor',
      verified: false,
      place: 'quiz',
      platform: 'web',
      minutes: 3,
      idleSec: 41,
    },
  ],
};

const SOURCES = {
  periodDays: 30,
  bySrc: [
    {
      src: 'telegram',
      signups: 820,
      referred: 610,
      verified: 790,
      returned: 402,
      active7: 515,
      returnRate: 0.49,
    },
    {
      src: 'instagram',
      signups: 310,
      referred: 120,
      verified: 160,
      returned: 96,
      active7: 130,
      returnRate: 0.31,
    },
    {
      src: 'direct',
      signups: 140,
      referred: 0,
      verified: 60,
      returned: 30,
      active7: 41,
      returnRate: 0.21,
    },
    {
      src: 'group',
      signups: 95,
      referred: 70,
      verified: 95,
      returned: 61,
      active7: 70,
      returnRate: 0.64,
    },
  ],
  platforms: [
    { platform: 'miniapp', users: 1430 },
    { platform: 'web', users: 402 },
  ],
  daily: days(30).map((day, i) => ({
    day,
    signups: 20 + ((i * 7) % 30),
    referred: 10 + ((i * 5) % 20),
    active: 120 + ((i * 13) % 80),
  })),
};

const FUNNEL = {
  periodDays: 30,
  steps: [
    { key: 'shares', count: 2400, fromPrev: 1 },
    { key: 'opens', count: 1900, fromPrev: 0.79 },
    { key: 'answers', count: 1210, fromPrev: 0.64 },
    { key: 'signups', count: 800, fromPrev: 0.66 },
    { key: 'returned', count: 380, fromPrev: 0.48 },
    { key: 'creators', count: 95, fromPrev: 0.25 },
  ],
  verified: 640,
  byObject: [
    {
      objectType: 'quiz',
      shares: 1800,
      opens: 1500,
      answers: 1000,
      created: 210,
      answerRate: 0.67,
    },
    { objectType: 'card', shares: 400, opens: 300, answers: 0, created: 120, answerRate: 0 },
  ],
  bySrc: [
    { src: 'telegram', shares: 1500, opens: 1300, answers: 900, answerRate: 0.69 },
    { src: 'instagram', shares: 600, opens: 420, answers: 210, answerRate: 0.5 },
  ],
};

const REFERRERS = {
  periodDays: 30,
  totals: { referred: 800, referrers: 214, newUsers: 1365, referredShare: 0.586 },
  rows: [
    ['Aziza', 42, 30, 120, 61],
    ['Jasur', 31, 12, 80, 44],
    ['Malika', 18, 11, 40, 22],
    ['Bekzod', 9, 2, 30, 20],
  ].map(([name, invited, returned, shares, opens], i) => ({
    id: `r${i}`,
    publicId: `ref0000${i}`,
    name,
    verified: i % 2 === 0,
    invited,
    invitedVerified: Number(invited) - 2,
    returned,
    active7: Number(returned) + 1,
    shares,
    opens,
    conversion: Math.min(1, Number(invited) / Number(opens)),
    returnRate: Number(returned) / Number(invited),
  })),
};

const VOUCHERS = {
  periodDays: 30,
  sellzen: { configured: true, prizes: 2, failedBatches: 1, mismatches: 0 },
  totals: {
    available: 38,
    given: 142,
    redeemed: 61,
    expired: 9,
    givenPeriod: 58,
    redeemedPeriod: 27,
    redeemRate: 0.43,
  },
  prizes: [
    {
      id: 'p1',
      name: 'Starter 30 kun',
      code: 'starter',
      sponsor: 'Sellzen',
      connector: 'sellzen',
      tier: 'starter',
      active: true,
      minStock: 10,
      validityDays: 30,
      available: 32,
      reserved: 0,
      assigned: 4,
      delivered: 70,
      redeemed: 48,
      expired: 6,
      revoked: 0,
      failed: 0,
      given: 128,
      givenPeriod: 50,
      redeemedPeriod: 22,
      redeemRate: 0.375,
      lowStock: false,
    },
    {
      id: 'p2',
      name: 'Premium 7 kun',
      code: 'premium',
      sponsor: 'Sellzen',
      connector: 'sellzen',
      tier: 'premium',
      active: true,
      minStock: 10,
      validityDays: 7,
      available: 6,
      reserved: 1,
      assigned: 1,
      delivered: 3,
      redeemed: 13,
      expired: 3,
      revoked: 0,
      failed: 0,
      given: 14,
      givenPeriod: 8,
      redeemedPeriod: 5,
      redeemRate: 0.93,
      lowStock: true,
    },
  ],
  batches: [
    {
      id: 'b1',
      prize: 'Premium 7 kun',
      requested: 20,
      imported: 0,
      status: 'failed',
      error: 'timeout',
      reconcileState: null,
      partnerRedeemed: null,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'b2',
      prize: 'Starter 30 kun',
      requested: 50,
      imported: 50,
      status: 'imported',
      error: null,
      reconcileState: 'ok',
      partnerRedeemed: 48,
      createdAt: new Date(Date.now() - 86_400_000).toISOString(),
    },
  ],
  events: [
    {
      prize: 'Starter 30 kun',
      from: 'delivered',
      to: 'redeemed',
      actor: 'webhook',
      reason: null,
      at: new Date().toISOString(),
    },
    {
      prize: 'Premium 7 kun',
      from: 'available',
      to: 'assigned',
      actor: 'system',
      reason: 'weekly top',
      at: new Date().toISOString(),
    },
  ],
  daily: days(14).map((day, i) => ({ day, given: 2 + (i % 5), redeemed: 1 + (i % 3) })),
};

async function mockAdmin(page: Page) {
  await page.route('**/api/v1/admin/**', (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname.replace('/api/v1/admin', '');
    if (p === '/auth/me') return route.fulfill({ json: ME });
    if (p === '/insights/live') return route.fulfill({ json: LIVE });
    if (p === '/insights/sources') return route.fulfill({ json: SOURCES });
    if (p === '/insights/funnel') return route.fulfill({ json: FUNNEL });
    if (p === '/insights/referrers') return route.fulfill({ json: REFERRERS });
    if (p === '/insights/vouchers') return route.fulfill({ json: VOUCHERS });
    if (p === '/attention') return route.fulfill({ json: { items: [] } });
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'x' } } });
  });
}

test.describe('admin insights (TZ 8.2, 11)', () => {
  test.use({ viewport: { width: 1360, height: 900 } });

  test('live, growth and promo screens show their numbers and tables', async ({ page }) => {
    await mockAdmin(page);
    await page.goto('/admin');
    const nav = page.getByRole('navigation', { name: 'Admin bo‘limlari' });

    await nav.getByRole('button', { name: 'Jonli' }).click();
    await expect(page.getByTestId('live-online')).toHaveText('47');
    await expect(page.getByText('O‘yin: Blits').first()).toBeVisible();
    await expect(page.getByRole('cell', { name: /Dilnoza/ })).toBeVisible();
    await page.screenshot({ path: 'test-results/admin-live.png', fullPage: true });

    await nav.getByRole('button', { name: 'O‘sish va manbalar' }).click();
    await expect(page.getByTestId('funnel')).toContainText('Havola ochildi');
    await expect(page.getByTestId('referrers')).toContainText('Aziza');
    await expect(page.getByTestId('sources')).toContainText('Instagram');
    await page.screenshot({ path: 'test-results/admin-growth.png', fullPage: true });

    await nav.getByRole('button', { name: 'Promo-kodlar' }).click();
    await expect(page.getByTestId('promo-prizes')).toContainText('Premium 7 kun');
    await expect(page.getByTestId('promo-orders')).toContainText('timeout');
    await page.screenshot({ path: 'test-results/admin-promo.png', fullPage: true });
  });
});
