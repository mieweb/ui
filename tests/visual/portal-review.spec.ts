import { expect, test } from '@playwright/test';

const stories = [
  ['brand-button', 'actions-button--brand'],
  ['portal-shell', 'layout-portalshell--default'],
  ['hero-action', 'dashboard-heroactioncard--default'],
  ['order-tracker', 'dashboard-liveordertracker--default'],
  ['gradient-icon', 'components-data-display-iconbadge--gradient'],
] as const;

for (const viewport of [
  { name: 'desktop', width: 1440, height: 1000 },
  { name: 'mobile', width: 390, height: 844 },
]) {
  test.describe(`Portal review ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });
    for (const [name, story] of stories) {
      test(name, async ({ page }) => {
        await page.goto(`/iframe.html?id=${story}&viewMode=story`);
        await expect(page.locator('body')).toHaveClass(/sb-show-main/);
        await expect(page.locator('#storybook-root')).not.toBeEmpty();
        await page.evaluate(() => document.fonts.ready);
        if (name === 'hero-action') {
          const hero = page.getByRole('button', { name: 'New Order' });
          await expect(hero).toBeVisible();
          const icon = await hero.locator('svg').boundingBox();
          expect(icon?.width).toBe(20);
          expect(icon?.height).toBe(20);
          const label = hero.locator('[data-slot="button-label"]');
          await expect(label).toHaveText('New Order');
          expect(
            await label.evaluate((el) => el.scrollWidth <= el.clientWidth)
          ).toBe(true);
        }
        const compact = name === 'brand-button' || name === 'gradient-icon';
        if (compact) {
          const control =
            name === 'brand-button'
              ? page.getByRole('button', { name: 'Get started', exact: true })
              : page.locator('[data-slot="icon-badge"]');
          await expect(control).toBeVisible();
          await expect(control).toHaveCSS(
            'background-image',
            /linear-gradient/
          );
          await expect(control).not.toHaveCSS('box-shadow', 'none');
          await expect(control).toHaveCSS(
            'height',
            name === 'brand-button' ? '48px' : '56px'
          );
          if (name === 'gradient-icon') {
            await expect(control).toHaveCSS('width', '56px');
            await expect(control.locator('svg')).toHaveCSS('width', '28px');
          }
        }
        // These centered stories size the whole frame from the control and
        // the GitHub footer. Linux and macOS have different glyph metrics.
        // Keep the same pixel budget and compare each against its own capture.
        const platform =
          compact && process.platform === 'linux' ? '-linux' : '';
        await expect(page.locator('#storybook-root')).toHaveScreenshot(
          `${name}-${viewport.name}${platform}.png`,
          { animations: 'disabled', maxDiffPixelRatio: 0.02 }
        );
      });
    }
  });
}
