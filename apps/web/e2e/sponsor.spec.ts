import { expect, test } from '@playwright/test';
import { E2E_SPONSOR_EMAIL, E2E_SPONSOR_PASSWORD } from '../playwright.config';
import { totpNow } from './helpers';

test.describe('sponsor cabinet (TZ 5.3, 8.3, 13.4.1)', () => {
  test('a sponsor logs in, gets an automatic price and saves an order; admin pages stay closed', async ({
    page,
  }) => {
    await page.goto('/sponsor');
    await page.getByLabel('Email').fill(E2E_SPONSOR_EMAIL);
    await page.getByLabel('Parol').fill(E2E_SPONSOR_PASSWORD);
    await page.getByRole('button', { name: 'Davom etish' }).click();
    const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
    await page.getByLabel('6 xonali kod').fill(totpNow(secret));
    await page.getByRole('button', { name: 'Kirish' }).click();

    // Only the cabinet sections are offered.
    const nav = page.getByRole('navigation', { name: 'Admin bo‘limlari' });
    await expect(nav.getByRole('button', { name: 'Yangi buyurtma' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Foydalanuvchilar' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'E2E Sellzen' })).toBeVisible();

    await nav.getByRole('button', { name: 'Yangi buyurtma' }).click();
    await page.getByLabel('Format').selectOption('ad_slot');
    await page.getByLabel('Miqdor').fill('5000');
    // 5 000 impressions at 20 000 UZS per 1 000 = 100 000 UZS, computed by the server.
    await expect(page.getByTestId('quote')).toContainText('100');
    await page.getByLabel('Nomi').fill('Bahor aksiyasi');
    await page.getByLabel('Reklama sarlavhasi').fill('Sellzen');
    await page.getByLabel('Reklama matni').fill('Mahsulotlar arzon narxlarda');
    await page.getByRole('button', { name: 'Qoralamani saqlash' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'qoralama' })).toBeVisible();

    await nav.getByRole('button', { name: 'Buyurtmalar' }).click();
    await expect(page.getByRole('cell', { name: 'Bahor aksiyasi' })).toBeVisible();
    await page.getByRole('button', { name: 'Tasdiqlashga yuborish' }).click();
    await expect(page.getByRole('cell', { name: 'Ko‘rib chiqilmoqda' })).toBeVisible();
  });
});
