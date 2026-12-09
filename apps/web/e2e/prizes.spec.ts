import { expect, test } from '@playwright/test';
import { E2E_STAFF_EMAIL, E2E_STAFF_PASSWORD } from '../playwright.config';
import { totpNow } from './helpers';

test.describe('prizes (TZ 6, 8.2.9)', () => {
  test('staff creates a prize, imports codes with a second 2FA code and sees the stock; duplicates are counted', async ({
    page,
  }) => {
    await page.goto('/admin');
    await page.getByLabel('Email').fill(E2E_STAFF_EMAIL);
    await page.getByLabel('Parol').fill(E2E_STAFF_PASSWORD);
    await page.getByRole('button', { name: 'Davom etish' }).click();
    const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
    const loginAt = Date.now();
    await page.getByLabel('6 xonali kod').fill(totpNow(secret, loginAt));
    await page.getByRole('button', { name: 'Kirish' }).click();

    const nav = page.getByRole('navigation', { name: 'Admin bo‘limlari' });
    await nav.getByRole('button', { name: 'Sovrinlar' }).click();

    const run = Date.now().toString(36);
    // The create form stays folded until it is opened.
    await page.getByRole('button', { name: 'Sovrin yaratish' }).click();
    await page.getByLabel('Homiy').selectOption({ label: 'E2E Sellzen' });
    await page.getByLabel('Kod', { exact: true }).fill(`e2e-${run}`);
    await page.getByLabel('Nomi').fill(`Starter ${run}`);
    await page.getByRole('button', { name: 'Sovrin yaratish' }).last().click();
    const row = page.getByRole('row').filter({ hasText: `Starter ${run}` });
    await expect(row).toBeVisible();
    await expect(row).toContainText('0 / 0');

    await row.getByRole('button', { name: 'Boshqarish' }).click();
    // A time step different from the login one: single-use codes (TZ 8.1).
    await page.getByLabel('Muhim amallar uchun 2FA kodi').fill(totpNow(secret, loginAt + 30_000));
    await page.getByLabel('CSV fayl').setInputFiles({
      name: 'codes.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(`code\nA-${run}-1\nA-${run}-2\nA-${run}-1\n`),
    });
    await page.getByRole('button', { name: 'Import qilish' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Qo‘shildi' })).toContainText(
      'Qo‘shildi: 2, takror: 1, yaroqsiz: 0',
    );
    await expect(row).toContainText('2 / 2');

    // The voucher list shows where each code is, never the code itself.
    await expect(page.getByRole('cell', { name: 'Omborda' })).toHaveCount(2);
    await expect(page.getByText(`A-${run}-1`)).toHaveCount(0);
    // Editing the prize is saved and the list reflects it.
    await page.getByLabel('Nomi').first().fill(`Starter ${run} Plus`);
    await page.getByRole('button', { name: 'Saqlash' }).click();
    await expect(page.getByRole('row').filter({ hasText: `Starter ${run} Plus` })).toBeVisible();
  });
});
