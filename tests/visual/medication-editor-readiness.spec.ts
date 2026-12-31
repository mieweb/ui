import { test, expect } from '@playwright/test';
import { gotoStory, expectDocumentDirection } from './helpers';

const STORY = 'clinical-lists-medicationlist--prescribe-with-readiness';

test.describe('MedicationEditor readiness', () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    test(`Issues beside fields - ${direction}`, async ({ page }) => {
      await gotoStory(page, STORY, { globals: `direction:${direction}` });
      await expectDocumentDirection(page, direction);
      const dialog = page.getByRole('dialog');
      const summary = dialog.locator('[data-presentation="floating"]');
      await expect(summary).toContainText('Needs prescription details');

      // Pinned between the header and the scrolling body.
      const header = await dialog
        .locator('[data-slot="modal-header"]')
        .boundingBox();
      const body = await dialog
        .locator('[data-slot="modal-body"]')
        .boundingBox();
      const pinned = await summary.boundingBox();
      expect(header && body && pinned).toBeTruthy();
      expect(pinned!.y).toBeGreaterThanOrEqual(header!.y + header!.height - 1);
      expect(pinned!.y + pinned!.height).toBeLessThanOrEqual(body!.y + 1);

      // The directions issue sits under its field and describes it.
      const directions = dialog.getByLabel('Sig (patient directions)');
      await expect(directions).toHaveAttribute('aria-invalid', 'true');
      await expect(directions).toHaveAccessibleDescription(
        'Directions is required to complete the prescription.'
      );
      const field = dialog.locator('[data-prescription-field="patientSig"]');
      await field.scrollIntoViewIfNeeded();
      await page.evaluate(() => document.fonts.ready);
      await expect(field).toHaveScreenshot(
        `medication-editor-field-issue-${direction}.png`,
        { animations: 'disabled' }
      );

      // Save is never blocked by readiness.
      await expect(dialog.getByRole('button', { name: 'Save' })).toBeEnabled();
    });
  }

  test('Route, frequency and PRN stack on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoStory(page, STORY);
    const dialog = page.getByRole('dialog');
    const route = await dialog
      .getByLabel('Route', { exact: true })
      .boundingBox();
    const frequency = await dialog
      .getByLabel('Frequency', { exact: true })
      .boundingBox();
    expect(route && frequency).toBeTruthy();
    expect(frequency!.y).toBeGreaterThan(route!.y + route!.height - 1);
  });
});
