import { test, expect } from '@playwright/test';
import { gotoStory, expectDocumentDirection } from './helpers';

// The prescription story opens with a free-text name and a sig, so the
// editor offers both label and directions suggestions without filling them.
test.describe('MedicationEditor suggestions', () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    test(`Directions suggestions - ${direction}`, async ({ page }) => {
      await gotoStory(
        page,
        'clinical-lists-medicationlist--prescribe-with-pharmacy',
        { globals: `direction:${direction}` }
      );
      await expectDocumentDirection(page, direction);
      const dialog = page.getByRole('dialog');
      const suggestions = dialog.getByRole('group', {
        name: 'Suggested from the directions:',
      });
      const route = suggestions.getByRole('button', {
        name: 'Route: oral, use suggestion',
      });
      await expect(route).toBeVisible();
      await expect(dialog.getByLabel('Route', { exact: true })).toHaveValue('');

      // Chips flow from the inline start in either direction; the first
      // (Dose) sits at the inline end of the group's label.
      const chips = suggestions.getByRole('button');
      const label = await suggestions.locator('span').first().boundingBox();
      const first = await chips.first().boundingBox();
      expect(label && first).toBeTruthy();
      if (direction === 'ltr')
        expect(first!.x).toBeGreaterThan(label!.x + label!.width - 1);
      else expect(first!.x + first!.width).toBeLessThan(label!.x + 1);

      await page.evaluate(() => document.fonts.ready);
      const section = dialog.getByRole('region', { name: 'Directions' });
      await section.scrollIntoViewIfNeeded();
      await expect(section).toHaveScreenshot(
        `medication-editor-suggestions-${direction}.png`,
        { animations: 'disabled' }
      );

      await route.click();
      await expect(dialog.getByLabel('Route', { exact: true })).toHaveValue(
        'oral'
      );
      await expect(route).toBeHidden();
    });
  }
});
