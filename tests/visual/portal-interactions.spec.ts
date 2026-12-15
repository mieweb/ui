import { expect, test } from '@playwright/test';
import { expectDocumentDirection, gotoStory } from './helpers';

test('correct an employee ZIP and submit only once when Save and Enter overlap', async ({
  page,
}) => {
  await gotoStory(page, 'employers-employeeform--with-postal-code-validation');
  const postal = page.getByLabel(/Postal Code/i);
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await save.click();
  await expect(
    page.getByText('We do not recognise that ZIP code.')
  ).toBeVisible();
  await expect(page.getByText('Saved changes: 0')).toBeVisible();
  await postal.fill('46514');
  await postal.press('Enter');
  await expect(save).toBeDisabled();
  await postal.press('Enter');
  await expect(save).toBeEnabled();
  await expect(page.getByText('Saved changes: 1')).toBeVisible();
});

test('a clinic logo falling back to initials preserves the name and keyboard focus', async ({
  page,
}) => {
  await page.route('**/missing-clinic-logo.svg', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
    })
  );
  await gotoStory(page, 'providers-nearbyprovidercard--broken-logo');
  const links = page.getByRole('link', {
    name: 'Midwest Occupational Health',
    exact: true,
  });
  await expect(links).toHaveCount(2);
  await links.first().focus();
  await links.first().locator('img').dispatchEvent('error');
  await expect(links.first().locator('img')).toHaveCount(0);
  await expect(links.first()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(links.nth(1)).toBeFocused();
});

for (const direction of ['ltr', 'rtl'] as const) {
  test(
    'read a localized avatar preview without a profile link and close it by keyboard (' +
      direction +
      ')',
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoStory(page, 'components-userbadge--keyboard-preview', {
        globals: 'direction:' + direction,
      });
      await expectDocumentDirection(page, direction);
      const button = page.getByRole('button', { name: 'Ada Example En línea' });
      await button.focus();
      const preview = page.getByRole('dialog', {
        name: 'Perfil de Ada Example',
      });
      await expect(preview.getByText('Última actividad')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(preview).toBeHidden();
      await expect(button).toBeFocused();
    }
  );
}
