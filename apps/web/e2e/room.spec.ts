import { expect, test } from '@playwright/test';

const uniqueName = (prefix: string) => `${prefix}${Math.floor(Math.random() * 1e6)}`;

test.describe('DAVRA live room (TZ 4.6)', () => {
  test('an owner opens a room and sees the lobby with a locked start button', async ({ page }) => {
    await page.goto('/start');
    await page.getByPlaceholder('Ismingni yoz').fill(uniqueName('Room'));
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await page.getByRole('button', { name: 'Saqlab qo‘ydim' }).click();

    await page.getByTestId('nav-play').click();

    await page.getByTestId('room-link').click();
    // The live feed must reach the API through the web app's /api proxy (it once got a redirect).
    const socket = page.waitForEvent('websocket', (ws) => ws.url().includes('/api/socket.io'));
    await page.getByTestId('room-create-blitz').click();
    await expect(page.getByTestId('room')).toHaveAttribute('data-phase', 'lobby');
    const ws = await socket;
    await ws.waitForEvent('framereceived');
    expect(ws.isClosed()).toBe(false);
    await expect(page.getByTestId('room-members').locator('li')).toHaveCount(1);
    await expect(page.getByTestId('room-start')).toBeDisabled();
  });

  test('an unknown room code shows a friendly message', async ({ page }) => {
    await page.goto('/room/ZZZZZZ');
    await expect(page.getByText('Xona topilmadi.')).toBeVisible();
  });
});
