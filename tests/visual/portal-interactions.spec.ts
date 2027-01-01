import { expect, test } from '@playwright/test';
import {
  expectDocumentDirection,
  gotoStory,
  tabThroughControls,
} from './helpers';

test('correct employee ZIP and email errors and submit once when Save and Enter overlap', async ({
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
  const email = page.getByRole('textbox', { name: /Email/i });
  await email.fill('ada@bad!.example');
  await save.click();
  await expect(page.getByText('Enter a valid email address')).toBeVisible();
  await expect(page.getByText('Saved changes: 0')).toBeVisible();
  await email.fill('ada@clínica.test');
  await postal.press('Enter');
  await expect(save).toBeDisabled();
  await postal.press('Enter');
  await expect(save).toBeEnabled();
  await expect(page.getByText('Saved changes: 1')).toBeVisible();
});

test('an employer outside the US can enter a full province and an alphanumeric postal code', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoStory(page, 'employers-employeeform--with-postal-code-validation');
  await page.getByLabel(/^Country/).fill('Canada');
  await page.getByLabel(/^City/).fill('Ottawa');
  const state = page.getByLabel(/^State/);
  await state.fill('Ontario');
  await expect(state).toHaveValue('Ontario');
  const postal = page.getByLabel(/Postal Code/i);
  await expect(postal).toHaveAttribute('inputmode', 'text');
  await postal.fill('K1A 0A6');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved changes: 1')).toBeVisible();
});

test('an invalid directory phone stays readable without opening a dialer', async ({
  page,
}) => {
  await gotoStory(page, 'components-phonenumber--invalid');
  await expect(page.getByText('call 555', { exact: true })).toBeVisible();
  await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
  await gotoStory(page, 'components-phonenumber--international');
  await expect(page.locator('a[href^="tel:"]')).toHaveAttribute(
    'href',
    'tel:+442071838750'
  );
});

test('keyboard focus is visible on the dashboard metric before activation', async ({
  page,
  browserName,
}) => {
  await gotoStory(page, 'dashboard-statcard--interactive');
  const metric = page.getByRole('button', { name: /Results Ready/ });
  await tabThroughControls(page, browserName);
  await expect(metric).toBeFocused();
  await expect(metric).toHaveClass(/focus-visible:ring-2/);
  const message = page.waitForEvent('dialog');
  const activate = page.keyboard.press('Enter');
  const dialog = await message;
  const result = dialog.message();
  await dialog.dismiss();
  await activate;
  expect(result).toBe('Navigate to results');
});

test('a clinic logo falling back to initials preserves the name and keyboard focus', async ({
  page,
  browserName,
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
  await tabThroughControls(page, browserName);
  await expect(links.nth(1)).toBeFocused();
});

test('keep the profile link focused when the pointer leaves its preview', async ({
  page,
  browserName,
}) => {
  await page.clock.install();
  await gotoStory(page, 'components-userbadge--default');
  const trigger = page.getByRole('link').first();
  await trigger.focus();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
  await tabThroughControls(page, browserName);
  const profile = page.getByRole('link', { name: 'View full profile' });
  await expect(profile).toBeFocused();
  await profile.hover();
  await page.mouse.move(1, 1);
  await page.clock.fastForward(500);
  await expect(profile).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(page.getByRole('dialog')).toBeHidden();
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

test('fill a sign-in code from the keyboard or a single autofill event', async ({
  page,
}) => {
  await gotoStory(page, 'components-forms-inputs-otpinput--default');
  const digit = (position: number) =>
    page.getByRole('textbox', { name: 'Digit ' + position + ' of 6' });
  await digit(5).click();
  await expect(digit(1)).toBeFocused();
  await page.keyboard.type('01');
  await expect(digit(3)).toBeFocused();
  await digit(1).fill('056712');
  await expect(digit(6)).toBeFocused();
  for (const [index, char] of [...'056712'].entries())
    await expect(digit(index + 1)).toHaveValue(char);
  await digit(1).click();
  await page.keyboard.press('Home');
  await page.keyboard.type('9');
  await expect(digit(2)).toBeFocused();
  for (const [index, char] of [...'956712'].entries())
    await expect(digit(index + 1)).toHaveValue(char);
  await digit(6).click();
  await page.keyboard.press('Tab');
  await expect(digit(6)).not.toBeFocused();
});
test('choose a later appointment day and return focus to the Spanish date picker', async ({
  page,
}) => {
  await gotoStory(page, 'date-time-schedulepicker--spanish-calendar');
  const trigger = page.getByRole('button', { name: 'Más fechas' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const calendar = page.getByRole('dialog', { name: 'Elige la fecha' });
  await expect(
    calendar.getByRole('button', { name: /\b1 de \S+ de \d{4}/i })
  ).toBeFocused();
  await calendar.getByRole('button', { name: 'Mes siguiente' }).click();
  await calendar
    .getByRole('button', { name: /\b14 de \S+ de \d{4}/i })
    .press('Enter');
  await expect(calendar).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(calendar.getByRole('button', { pressed: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(calendar).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('a warning confirmation explains missing and too-short reasons in the selected language', async ({
  page,
}) => {
  await gotoStory(page, 'components-confirmdialog--warning-with-reason');
  await page.getByRole('button', { name: 'Open dialog' }).click();
  const confirm = page.getByRole('button', { name: 'Cambiar', exact: true });
  const note = page.getByRole('textbox', { name: /Motivo/ });
  await confirm.click();
  await expect(note).toHaveAccessibleDescription(/Escribe un motivo/);
  await note.fill('xy');
  await confirm.click();
  await expect(note).toHaveAccessibleDescription(/al menos 3/);
  await note.fill('Cambio de horario');
  await confirm.click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByText(/Cambio de horario/)).toBeVisible();
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`switch workspace with a Spanish keyboard menu (motion ${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStory(page, 'layout-workspaceswitcher--spanish');
    const trigger = page.getByRole('button', {
      name: 'Cambiar de espacio, Acme Logistics',
    });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const active = page.getByRole('menuitem', { name: /Acme Logistics/ });
    await expect(active).toHaveAttribute('aria-current', 'true');
    await expect(active).toBeFocused();
    await page.keyboard.press('ArrowDown');
    const next = page.getByRole('menuitem', { name: /Northwind Trucking/ });
    await expect(next).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeHidden();
    await expect(
      page.getByRole('button', {
        name: 'Cambiar de espacio, Northwind Trucking',
      })
    ).toBeFocused();
  });
}

test('only acknowledge an incoming message once after receipts are enabled', async ({
  page,
}) => {
  await gotoStory(page, 'chat-messaging--visible-receipts');
  const count = page
    .getByRole('status')
    .filter({ hasText: 'Receipts recorded' });
  const enable = page.getByRole('button', { name: 'Enable receipts' });
  await expect(count).toHaveText('Receipts recorded 0');
  await enable.click();
  await expect(count).toHaveText('Receipts recorded 1');
  await page.getByRole('button', { name: 'Pause receipts' }).click();
  await enable.click();
  await expect(
    page.getByRole('button', { name: 'Pause receipts' })
  ).toBeVisible();
  await expect(count).toHaveText('Receipts recorded 1');
});

test('cancel a form with an autofocused field and continue from the opening button', async ({
  page,
}) => {
  await gotoStory(page, 'overlays-modal--form-modal');
  const open = page.getByRole('button', { name: 'Add New User' });
  await open.focus();
  await open.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Full Name' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
});

test('remove result files by keyboard and return to Browse', async ({
  page,
}) => {
  await gotoStory(page, 'operations-resultsentryform--with-file-upload');
  await page
    .locator('input[type=file]')
    .setInputFiles(
      ['one.txt', 'two.txt', 'three.txt'].map((name) => ({
        name,
        mimeType: 'text/plain',
        buffer: Buffer.from('example'),
      }))
    );
  const remove = (name: string) =>
    page.getByRole('button', { name: 'Remove file ' + name + '.txt' });
  await remove('two').focus();
  await page.keyboard.press('Enter');
  await expect(remove('three')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(remove('one')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Browse' })).toBeFocused();
});
