import { expect, test } from '@playwright/test';

for (const width of [390, 1440]) {
  test.describe(`Employee invitations at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('an available invitation can be selected by keyboard', async ({
      page,
    }) => {
      await page.goto(
        '/iframe.html?id=employers-employeeform--default&viewMode=story'
      );
      const invite = page.getByRole('switch', { name: 'Invite Employee' });
      await expect(invite).toBeVisible();
      await invite.press('Space');
      await expect(invite).toBeChecked();
    });

    test('creating an employee stays available when invitations are disabled', async ({
      page,
    }) => {
      await page.goto(
        '/iframe.html?id=employers-employeeform--invitations-disabled&viewMode=story'
      );
      await expect(page.getByRole('button', { name: 'Save' })).toBeVisible();
      await expect(
        page.getByRole('switch', { name: 'Invite Employee' })
      ).toHaveCount(0);
      await expect(
        page.getByText('Invite Employee', { exact: true })
      ).toHaveCount(0);
    });
  });
}
