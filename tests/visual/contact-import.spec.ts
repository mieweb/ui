import { expect, test, type Page } from '@playwright/test';
import { checkA11y, injectAxe } from 'axe-playwright';
import { waitForStoryPlay } from './helpers';

async function openStory(page: Page, id: string, globals?: string) {
  const query = new URLSearchParams({
    id,
    viewMode: 'story',
    mobilePreview: 'fullscreen',
  });
  if (globals) query.set('globals', globals);
  await page.goto('/iframe.html?' + query, { waitUntil: 'domcontentloaded' });
  await waitForStoryPlay(page, id);
}

const add = (page: Page) =>
  page.getByRole('button', { name: 'Add local contact', exact: true });
const chooser = (page: Page) =>
  page.getByRole('dialog', { name: 'Add local contact', exact: true });
const review = (page: Page) =>
  page.getByRole('dialog', { name: 'Review scan' });

for (const size of [
  { width: 320, height: 568 },
  { width: 390, height: 760 },
]) {
  test(
    'all four Add methods are reachable from an empty chart at ' +
      size.width +
      'px',
    async ({ page }) => {
      await page.setViewportSize(size);
      await openStory(page, 'records-entity-search--playground');
      await add(page).click();
      for (const name of [
        'Enter manually',
        'Scan a business card',
        'Scan a QR code',
        'Scan a driver’s license',
        'Cancel',
      ]) {
        const method = chooser(page).getByRole('button', { name, exact: true });
        await expect(method).toBeInViewport({ ratio: 1 });
        const box = (await method.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.y).toBeGreaterThanOrEqual(size.height / 2 - 1);
      }
      await injectAxe(page);
      await checkA11y(page, '[role="dialog"]');
      await page.keyboard.press('Escape');
      await expect(add(page)).toBeFocused();
    }
  );
}

test('review a license and confirm a local chart without submitting its encounter', async ({
  page,
}) => {
  await openStory(page, 'records-entity-search--chart-field-in-a-form');
  const form = page.getByRole('form', { name: 'Encounter details' });
  const reason = form.getByRole('textbox', { name: 'Encounter reason' });
  await reason.fill('Annual visit');
  await add(page).click();
  await chooser(page)
    .getByRole('button', { name: 'Scan a driver’s license' })
    .click();
  const scanned = review(page);
  await expect(scanned).toContainText('Casey Sample');
  await expect(scanned).toContainText('100 Example Street');
  await expect(scanned.getByRole('checkbox')).not.toBeChecked();
  await scanned.getByRole('button', { name: 'View full scan details' }).click();
  await expect(scanned.locator('pre')).toContainText('DAQDEMO-ONLY');
  await scanned.getByRole('button', { name: 'Continue to editor' }).click();
  const editor = chooser(page);
  await expect(
    editor.getByRole('textbox', { name: 'First name', exact: true })
  ).toHaveValue('Casey');
  await expect(
    editor.getByRole('textbox', { name: 'Last name', exact: true })
  ).toHaveValue('Sample');
  await expect(editor).not.toContainText('DEMO-ONLY');
  const chart = form.getByRole('combobox', { name: 'Chart', exact: true });
  await expect(chart).toHaveValue('');
  await editor.getByRole('button', { name: 'Save contact' }).click();
  await expect(chart).toHaveValue('Casey Sample');
  await expect(reason).toHaveValue('Annual visit');
  await expect(form.getByText('Encounter saved.', { exact: true })).toHaveCount(
    0
  );
  expect(
    await form.evaluate((el) =>
      new FormData(el as HTMLFormElement).get('chart.source')
    )
  ).toBe('local');
});

test('on-device QR review offers opening the existing authorized contact or editing a new one', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await openStory(page, 'records-entity-search-device--connected-device');
  await add(page).click();
  await chooser(page).getByRole('button', { name: 'Scan a QR code' }).click();
  await expect(review(page)).toContainText('Possible duplicate');
  await review(page)
    .getByRole('button', { name: 'View existing contact Monica Geller' })
    .click();
  const existing = page.getByRole('dialog', { name: 'Monica Geller' });
  await expect(existing).toContainText('monica.geller@example.com');
  await existing.getByRole('button', { name: 'Back to results' }).click();
  await add(page).click();
  await chooser(page).getByRole('button', { name: 'Scan a QR code' }).click();
  await review(page).getByRole('checkbox').check();
  await review(page).getByRole('button', { name: 'Add anyway' }).click();
  const editor = chooser(page);
  await expect(
    editor.getByRole('textbox', { name: 'Notes', exact: true })
  ).toHaveValue(/X-DEMO:Storybook contact QR/);
  await editor
    .getByRole('textbox', { name: 'Last name', exact: true })
    .fill('Geller Test');
  await editor.getByRole('button', { name: 'Save contact' }).click();
  const created = page.getByRole('dialog', { name: 'Monica Geller Test' });
  await expect(created).toContainText('monica.geller@example.com');
  await expect(created).toContainText('X-DEMO:Storybook contact QR');
});

test('denied camera permission can be corrected and retried without losing the query', async ({
  page,
}) => {
  await openStory(page, 'records-contact-import--camera-denied');
  const dialog = chooser(page);
  await dialog.getByRole('button', { name: 'Open settings' }).click();
  await dialog.getByRole('button', { name: 'Scan a business card' }).click();
  await expect(review(page)).toContainText('Jordan Ellis');
  await expect(review(page)).toContainText('jordan.ellis@example.com');
  await review(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(add(page)).toBeFocused();
});

test('Arabic review and editor keep the primary action reachable after scrolling enlarged text', async ({
  page,
}) => {
  const size = { width: 320, height: 600 };
  await page.setViewportSize(size);
  await openStory(
    page,
    'records-entity-search--add-chart-contact',
    'locale:ar;direction:rtl'
  );
  await page.addStyleTag({ content: 'html { font-size: 20px }' });
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'مسح بطاقة عمل' }).click();
  await expect(dialog).toHaveAccessibleName('مراجعة المسح');
  await expect(dialog).toContainText('Jordan Ellis');
  const proceed = dialog.getByRole('button', { name: 'متابعة إلى المحرر' });
  for (const afterScroll of [false, true]) {
    if (afterScroll) {
      await dialog
        .getByRole('button', { name: 'عرض تفاصيل المسح كاملة' })
        .click();
      await dialog.locator('pre').scrollIntoViewIfNeeded();
    }
    const box = (await proceed.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(size.height / 2 - 1);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height + 1);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await injectAxe(page);
  await checkA11y(page, '[role="dialog"]');
  await proceed.click();
  const save = dialog.getByRole('button', { name: 'حفظ جهة الاتصال' });
  await expect(save).toBeVisible();
  expect(await dialog.evaluate((el) => getComputedStyle(el).direction)).toBe(
    'rtl'
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(size.width);
  await checkA11y(page, '[role="dialog"]');
  await save.click();
  await expect(page.getByRole('combobox').first()).toHaveValue('Jordan Ellis');
});

test('a short desktop canvas lets the keyboard scroll the Add instructions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 860, height: 400 });
  await openStory(page, 'records-contact-import--add-contact');
  const body = chooser(page).getByRole('region', { name: 'Contact details' });
  await body.focus();
  await expect(body).toBeFocused();
  await body.press('End');
  await expect
    .poll(() => body.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(0);
  await injectAxe(page);
  await checkA11y(page, '[role="dialog"]');
});
