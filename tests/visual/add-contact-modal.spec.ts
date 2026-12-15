import { expect, test } from '@playwright/test';
import { expectDocumentDirection, gotoStory } from './helpers';

for (const direction of ['ltr', 'rtl'] as const) {
  test(`edit a contact with the keyboard on a narrow screen (${direction})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStory(page, 'users-integrations-addcontactmodal--edit-mode', {
      globals: `direction:${direction}`,
    });
    await expectDocumentDirection(page, direction);
    const dialog = page.getByRole('dialog', { name: 'Edit Contact' });
    await expect(dialog.getByLabel('County')).toHaveValue('Allen');
    const save = dialog.getByRole('button', { name: 'Save Contact' });
    const email = dialog.getByRole('textbox', { name: 'Email' });
    await email.fill('ada@bad!.example');
    await save.click();
    await expect(email).toBeFocused();
    await expect(email).toHaveAccessibleDescription(
      'Please enter a valid email address'
    );
    await email.fill('ada@clínica.test');
    await dialog.getByRole('button', { name: 'Add Field' }).click();
    await save.click();
    const name = dialog.getByRole('textbox', { name: 'Field name' }).last();
    await expect(name).toBeFocused();
    await expect(name).toHaveAccessibleDescription('Field name is required');
    await expect(dialog.getByText('Field name is required')).toBeInViewport({
      ratio: 1,
    });
    await expect(dialog.getByText('Field value is required')).toBeInViewport({
      ratio: 1,
    });
    await page.keyboard.type('Desk');
    await page.keyboard.press('Tab');
    await page.keyboard.type('West');
    await save.click();
    await expect(dialog).toBeHidden();
  });
}
