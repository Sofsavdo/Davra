import { expect, test } from '@playwright/test';
import { E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD } from '../playwright.config';
import { totpNow } from './helpers';

const NEW_PASSWORD = 'E2e-Permanent-Password-2027';

test.describe('admin panel (TZ 8, 13.4.1)', () => {
  test('bootstrap admin: password, 2FA enrolment, forced password change, permission-filtered nav', async ({
    page,
  }) => {
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Xodimlar kirishi' })).toBeVisible();

    await page.getByLabel('Email').fill(E2E_ADMIN_EMAIL);
    await page.getByLabel('Parol').fill(E2E_ADMIN_PASSWORD);
    await page.getByRole('button', { name: 'Davom etish' }).click();

    const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
    await page.getByLabel('6 xonali kod').fill(totpNow(secret));
    await page.getByRole('button', { name: 'Kirish' }).click();

    // First sign-in: the temporary password must be replaced before anything else.
    await expect(page.getByRole('heading', { name: 'Yangi parol o‘rnating' })).toBeVisible();
    await page.getByLabel('Joriy parol').fill(E2E_ADMIN_PASSWORD);
    await page.getByLabel('Yangi parol (kamida 12 belgi)').fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Parolni almashtirish' }).click();

    // Super admin sees every section.
    const nav = page.getByRole('navigation', { name: 'Admin bo‘limlari' });
    for (const name of [
      'Boshqaruv paneli',
      'Foydalanuvchilar',
      'Moderatsiya',
      'Kontent',
      'Sozlamalar',
      'Xodimlar',
      'Audit',
    ]) {
      await expect(nav.getByRole('button', { name })).toBeVisible();
    }

    await nav.getByRole('button', { name: 'Kontent' }).click();
    await expect(page.getByRole('tab', { name: 'O‘yinlar', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByRole('cell', { name: 'Maktublar letters' })).toBeVisible();
    // Forms stay folded until asked for; tabs switch without a reload.
    await page.getByRole('tab', { name: 'Savollar', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'Savollar', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // The BLITZ / SO'Z TOP bank and the card templates are managed from the same section.
    await page.getByRole('tab', { name: 'BLITZ va SO‘Z TOP bazasi' }).click();
    await expect(page.getByRole('heading', { name: 'BLITZ savollari' })).toBeVisible();
    await page.getByRole('tab', { name: 'Karta shablonlari' }).click();
    await expect(page.getByText('Karta shablonlarini yoqish/o‘chirish')).toBeVisible();

    // Integer settings are saved as numbers and confirmed with a toast.
    await nav.getByRole('button', { name: 'Sozlamalar' }).click();
    await page.getByRole('tab', { name: /^Maktublar/ }).click();
    const row = page.getByTestId('setting-letters.per_box_per_day');
    await row.getByRole('textbox').fill('4');
    await row.getByRole('button', { name: 'Saqlash' }).click();
    await expect(page.getByTestId('admin-toast')).toContainText('Saqlandi');

    await nav.getByRole('button', { name: 'Audit' }).click();
    await expect(page.getByRole('cell', { name: 'admin.password_changed' })).toBeVisible();

    await page.getByRole('button', { name: 'Chiqish' }).click();
    await expect(page.getByRole('heading', { name: 'Xodimlar kirishi' })).toBeVisible();
  });

  test('a wrong password shows a translated error', async ({ page }) => {
    await page.goto('/admin');
    await page.getByLabel('Email').fill(E2E_ADMIN_EMAIL);
    await page.getByLabel('Parol').fill('definitely-wrong-password');
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await expect(page.locator('p[role=alert]')).toContainText('Email yoki parol noto‘g‘ri');
  });
});
