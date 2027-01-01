import { expect, test } from '@playwright/test';
import { expectDocumentDirection, gotoStory } from './helpers';

for (const direction of ['ltr', 'rtl'] as const) {
  test(`required rejection details are accessible and clear on cancel (${direction})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoStory(page, 'users-integrations-rejectionmodal--default', {
      globals: `direction:${direction}`,
    });
    await expectDocumentDirection(page, direction);
    const dialog = page.getByRole('dialog');
    const group = dialog.getByRole('radiogroup', {
      name: 'Reason for rejection',
    });
    const other = group.getByRole('radio', { name: /^Other/ });
    const details = dialog.getByRole('textbox', {
      name: 'Additional Details',
      exact: true,
    });
    const submit = dialog.getByRole('button', { name: 'Reject', exact: true });
    await other.focus();
    await page.keyboard.press('Space');
    await expect(other).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(details).toBeFocused();
    await expect(details).toHaveAccessibleDescription(
      /provide additional details/i
    );
    await details.fill('  ');
    await expect(submit).toBeDisabled();
    await details.fill('Missing a signature.');
    await expect(submit).toBeEnabled();
    await expect(details).not.toHaveAttribute('aria-describedby');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: 'Reject Item' }).click();
    await expect(details).toHaveValue('');
    await expect(other).not.toBeChecked();
    await expect(submit).toBeDisabled();
  });
}
