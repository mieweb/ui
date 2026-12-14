import { expect, test } from '@playwright/test';

for (const { brand, theme, direction, width } of [
  { brand: 'bluehive', theme: 'light', direction: 'ltr', width: 375 },
  { brand: 'mieweb', theme: 'dark', direction: 'rtl', width: 1280 },
]) {
  test(`translated order summary is keyboard accessible at ${width}px (${direction}, ${brand})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.goto(
      `/iframe.html?id=orders-ordersidebar--localized-summary&viewMode=story&globals=brand:${brand};theme:${theme};direction:${direction}`
    );
    const dialog = page.getByRole('dialog', { name: 'Detalles del pedido' });
    await expect(dialog).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir', direction);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(dialog.getByText(/17 jun 2026.*7:30/)).toHaveCSS(
      'direction',
      'ltr'
    );
    await expect(dialog.getByText('#1048')).toHaveCSS('direction', 'ltr');
    const close = dialog.getByRole('button', { name: 'Cerrar los detalles' });
    await expect(close).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(
      dialog.getByRole('button', { name: 'Nuevo pedido' })
    ).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    expect(
      await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)
    ).toBeLessThanOrEqual(1);
    await page.evaluate(() => document.fonts.ready);
    await expect(dialog).toHaveScreenshot(
      `order-summary-${brand}-${theme}.png`,
      {
        animations: 'disabled',
        maxDiffPixelRatio: 0.02,
      }
    );
  });
}
