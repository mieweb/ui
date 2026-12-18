import { expect, test } from '@playwright/test';
import { gotoStory } from './helpers';

const story = 'users-integrations-checkrintegration--';

for (const layout of [
  { name: 'desktop', width: 1280, globals: 'theme:light;direction:ltr' },
  { name: 'phone', width: 375, globals: 'theme:dark;direction:rtl' },
]) {
  test(`a rejected invitation keeps only the email until cancelled on a ${layout.name}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: layout.width, height: 800 });
    await gotoStory(page, story + 'invitation-error', {
      globals: layout.globals,
    });
    const invite = page.getByRole('button', { name: 'Invite Candidate' });
    await invite.press('Enter');
    const dialog = page.getByRole('dialog');
    const email = dialog.getByLabel(/Email/);
    await expect(dialog.getByLabel(/Full Name|Phone/)).toHaveCount(0);
    await email.fill('recipient@example.test');
    await email.press('Enter');
    await expect(dialog.getByRole('alert')).toContainText('could not be sent');
    await expect(dialog).not.toContainText('Simulated rejection');
    await expect(email).toHaveValue('recipient@example.test');
    expect(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
    ).toBe(true);
    const box = await dialog.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(layout.width);
    await testInfo.attach('Checkr invitation retry', {
      body: await dialog.screenshot({ animations: 'disabled', caret: 'hide' }),
      contentType: 'image/png',
    });
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(invite).toBeFocused();
    await invite.press('Enter');
    await expect(email).toHaveValue('');
  });
}

test('a manager can refresh an empty package list without sending an invitation', async ({
  page,
}) => {
  await gotoStory(page, story + 'no-packages');
  await expect(
    page.getByRole('button', { name: 'Invite Candidate' })
  ).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Refresh' })).toBeEnabled();
  await expect(page.getByText(/No screening packages/)).toBeVisible();
});

test('an accepted invitation closes and never preloads the last address', async ({
  page,
}) => {
  await gotoStory(page, story + 'invitations-only');
  const invite = page.getByRole('button', { name: 'Invite Candidate' });
  await invite.click();
  const dialog = page.getByRole('dialog');
  const email = dialog.getByLabel(/Email/);
  await email.fill('recipient@example.test');
  await dialog.getByRole('button', { name: 'Send Invitation' }).click();
  await expect(dialog).toHaveCount(0);
  await invite.click();
  await expect(email).toHaveValue('');
});

test('the removal confirmation names the action while it is in progress', async ({
  page,
}) => {
  await gotoStory(page, 'components-confirmdialog--default');
  await page.getByRole('button', { name: 'Open dialog' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await expect(
    dialog.getByRole('button', { name: 'Removing…' })
  ).toBeDisabled();
  await expect(dialog).toHaveCount(0);
});
