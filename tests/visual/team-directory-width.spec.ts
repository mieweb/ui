import { expect, test } from '@playwright/test';
import {
  expectDocumentDirection,
  gotoStory,
  tabThroughControls,
} from './helpers';

for (const direction of ['ltr', 'rtl'] as const) {
  test(`find a colleague and open only allowed actions on a small phone (${direction})`, async ({
    page,
    browserName,
  }) => {
    await page.setViewportSize({ width: 375, height: 620 });
    await gotoStory(page, 'providers-provideruserstable--team-directory', {
      globals: `direction:${direction}`,
    });
    await expectDocumentDirection(page, direction);
    const directory = page.getByRole('table');
    const colleague = directory.getByRole('link', { name: 'Jane Doe' });
    await expect(colleague).toHaveAttribute('href', '#profile-user-2');
    await expect(directory.getByRole('link')).toHaveCount(2);
    await expect(directory.getByRole('button')).toHaveCount(1);
    await expect(
      directory.getByRole('columnheader', { name: 'Last Active' })
    ).toHaveCount(0);
    const menu = directory.getByRole('button', {
      name: 'Actions for Jane Doe',
    });
    await expect(menu).toBeInViewport({ ratio: 1 });
    await colleague.focus();
    await tabThroughControls(page, browserName);
    await expect(menu).toBeFocused();
    await menu.press('Enter');
    await expect(
      page.getByRole('menuitem', { name: 'Edit Role' })
    ).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('menuitem', { name: 'Remove' })).toBeInViewport(
      { ratio: 1 }
    );
    await expect(
      page.getByRole('menuitem', { name: 'Edit Role' })
    ).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem', { name: 'Remove' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(menu).toBeFocused();
    await colleague.press('Enter');
    await expect(page).toHaveURL(/#profile-user-2$/);
  });
  test(`choose a role with the keyboard before sending an invitation (${direction})`, async ({
    page,
    browserName,
  }) => {
    await page.setViewportSize({ width: 375, height: 560 });
    await gotoStory(
      page,
      'users-integrations-inviteusermodal--email-and-role',
      { globals: `direction:${direction}` }
    );
    await expectDocumentDirection(page, direction);
    const dialog = page.getByRole('dialog', { name: 'Invite User' });
    const send = dialog.getByRole('button', { name: 'Send Invitation' });
    await expect(send).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByLabel('First Name')).toHaveCount(0);
    await dialog
      .getByRole('textbox', { name: /Email Address/ })
      .fill('jordan@example.test');
    await expect(send).toBeDisabled();
    await tabThroughControls(page, browserName);
    const choice = dialog.getByRole('combobox', { name: /Role/ });
    await expect(choice).toBeFocused();
    await choice.press('ArrowDown');
    await expect(page.getByRole('option', { name: 'Viewer' })).toBeVisible();
    await choice.press('End');
    await choice.press('Enter');
    await expect(choice).toContainText('Viewer');
    await expect(send).toBeEnabled();
    await expect(send).toBeInViewport({ ratio: 1 });
  });
}

test('Tab continues after the trigger when a portalled menu closes', async ({
  page,
  browserName,
}) => {
  await gotoStory(page, 'choice-inputs-dropdown--keyboard-actions');
  const trigger = page.getByRole('button', { name: 'Team actions' });
  await trigger.press('ArrowUp');
  await expect(page.getByRole('menuitem', { name: 'Remove' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('menuitem', { name: 'Edit role' })).toBeFocused();
  await tabThroughControls(page, browserName);
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(
    page.getByRole('button', { name: 'Invite a colleague' })
  ).toBeFocused();
});

test('invitation dates do not squeeze initials or move actions beyond the directory', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 795 });
  await gotoStory(page, 'providers-provideruserstable--default');
  const avatars = page.locator(
    '[data-slot="provider-users-table"] [data-slot="avatar"]'
  );
  await expect(avatars).toHaveCount(4);
  for (const avatar of await avatars.all()) {
    const box = await avatar.boundingBox();
    expect(box?.width).toBeGreaterThan(0);
    expect(box?.width).toEqual(box?.height);
  }
  const roster = page.locator('[data-slot="provider-users-table"]');
  expect(
    await roster.evaluate((node) => node.scrollWidth - node.clientWidth)
  ).toBe(0);
});

test('an invitation can require review of additional access fields', async ({
  page,
}) => {
  await gotoStory(
    page,
    'users-integrations-inviteusermodal--with-access-confirmation'
  );
  const dialog = page.getByRole('dialog', { name: 'Invite User' });
  const send = dialog.getByRole('button', { name: 'Send Invitation' });
  await dialog
    .getByRole('textbox', { name: /Email Address/ })
    .fill('jordan@example.test');
  await expect(send).toBeDisabled();
  const confirmation = dialog.getByRole('checkbox', { name: /reviewed/ });
  await confirmation.check();
  await expect(send).toBeEnabled();
  await confirmation.uncheck();
  await expect(send).toBeDisabled();
});

test('expand the staff directory inside a wide window without resizing the viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await gotoStory(page, 'providers-provideruserstable--default');
  const directory = page.locator('[data-slot="provider-users-table"]');
  const details = directory.getByRole('columnheader', {
    name: /^(Role|Status|Last Active)$/,
  });
  await expect(details).toHaveCount(3);
  await directory.evaluate((element) => {
    element.style.width = '360px';
  });
  await expect(details).toHaveCount(0);
  await directory.evaluate((element) => {
    element.style.width = '800px';
  });
  await expect(details).toHaveCount(3);
});
