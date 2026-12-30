import { test, expect } from '@playwright/test';
import { gotoStory, expectDocumentDirection } from './helpers';

test.describe('PrescriptionReadiness', () => {
  for (const theme of ['light', 'dark'] as const) {
    test(`Ready to print - ${theme}`, async ({ page }) => {
      await gotoStory(
        page,
        'prescribing-prescriptionreadiness--ready-to-print',
        {
          globals: theme === 'dark' ? 'theme:dark' : undefined,
        }
      );
      const summary = page.locator('[data-slot="prescription-issue-summary"]');
      await expect(summary).toContainText('Ready to print');
      await page.evaluate(() => document.fonts.ready);
      await expect(summary).toHaveScreenshot(
        `prescription-readiness-print-${theme}.png`,
        { animations: 'disabled' }
      );
    });
  }

  test('Blocked by a host finding', async ({ page }) => {
    await gotoStory(page, 'prescribing-prescriptionreadiness--blocked');
    const summary = page.locator('[data-slot="prescription-issue-summary"]');
    await expect(summary).toContainText('Prescribing blocked');
    await expect(summary).toContainText('Review the interaction');
    await page.evaluate(() => document.fonts.ready);
    await expect(summary).toHaveScreenshot(
      'prescription-readiness-blocked.png',
      {
        animations: 'disabled',
      }
    );
  });

  for (const direction of ['ltr', 'rtl'] as const) {
    test(`Floating summary - ${direction}`, async ({ page }) => {
      await gotoStory(page, 'prescribing-prescriptionreadiness--floating', {
        globals: `direction:${direction}`,
      });
      await expectDocumentDirection(page, direction);
      const panel = page.locator('[data-presentation="floating"]');
      const toggle = panel.getByRole('button', { expanded: false });
      await expect(toggle).toBeVisible();
      await toggle.click();
      await expect(panel.getByRole('region')).toBeVisible();

      // Anchored at the inline end, and capped at 20% of the viewport height.
      const box = (await panel.boundingBox())!;
      const viewport = page.viewportSize()!;
      const inlineEndGap =
        direction === 'ltr' ? viewport.width - (box.x + box.width) : box.x;
      expect(inlineEndGap).toBeGreaterThanOrEqual(15);
      expect(inlineEndGap).toBeLessThanOrEqual(17);
      expect(box.height).toBeLessThanOrEqual(viewport.height * 0.2 + 1);

      // Untranslated issue text keeps its own direction: the full stop ends
      // the English sentence on the right, even in an RTL page.
      const message = panel.locator('li bdi').first();
      await expect(message).toHaveText(/\.$/);
      expect(
        await message.evaluate((el) => getComputedStyle(el).unicodeBidi)
      ).toBe('isolate');

      await page.evaluate(() => document.fonts.ready);
      await expect(panel).toHaveScreenshot(
        `prescription-readiness-floating-${direction}.png`,
        { animations: 'disabled' }
      );
    });
  }
});
