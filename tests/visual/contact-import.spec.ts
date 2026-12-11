import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkA11y, injectAxe } from 'axe-playwright';
import { contactImportLabels } from '../../src/components/ContactImport/contactImportLabels';
import { waitForStoryPlay } from './helpers';

async function openStory(
  page: Page,
  id: string,
  { globals, sample = false }: { globals?: string; sample?: boolean } = {}
) {
  const query = new URLSearchParams({
    id,
    viewMode: 'story',
    mobilePreview: 'fullscreen',
  });
  if (globals) query.set('globals', globals);
  if (sample) query.set('args', 'scenario:sample');
  await page.goto('/iframe.html?' + query, { waitUntil: 'domcontentloaded' });
  await waitForStoryPlay(page, id);
}

const add = (page: Page) =>
  page.getByRole('button', { name: 'Add local contact', exact: true });
const chooser = (page: Page) =>
  page.getByRole('dialog', { name: 'Add local contact', exact: true });
const review = (page: Page) =>
  page.getByRole('dialog', { name: 'Review scan' });

async function expectReadableMethodTitles(
  dialog: Locator,
  locale = 'en',
  { allowWrapping = false } = {}
) {
  const { manual, businessCard, qr, driversLicense } =
    contactImportLabels(locale);
  await dialog.page().evaluate(() => document.fonts.ready);
  for (const title of [manual, businessCard, qr, driversLicense]) {
    const button = dialog.getByRole('button', { name: title, exact: true });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport({ ratio: 1 });
    const label = button.getByText(title, { exact: true });
    const { singleLine, fits } = await label.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      // Bidirectional text can have several glyph runs on the same physical line.
      const runs = [...range.getClientRects()];
      const singleLine =
        Math.max(...runs.map((run) => run.top)) <
        Math.min(...runs.map((run) => run.bottom));
      const bounds = element.closest('button')!.getBoundingClientRect();
      const fits =
        runs.length > 0 &&
        runs.every(
          (run) =>
            run.width > 0 &&
            run.left >= bounds.left - 1 &&
            run.right <= bounds.right + 1 &&
            run.top >= bounds.top - 1 &&
            run.bottom <= bounds.bottom + 1
        );
      return { singleLine, fits };
    });
    if (!allowWrapping) expect(singleLine, title).toBe(true);
    expect(fits, title).toBe(true);
  }
}

for (const story of [
  'records-entity-search--add-chart-contact',
  'records-entity-search-device--add-device-contact',
  'records-contact-import--add-contact',
  'records-contact-import--duplicate-review',
  'records-contact-import--camera-denied',
]) {
  test(`${story} keeps Add closed until the visitor opens it`, async ({
    page,
  }) => {
    await openStory(page, story);
    const search =
      story === 'records-entity-search--add-chart-contact'
        ? page.getByRole('combobox', { name: 'Chart' })
        : page.getByRole('searchbox', { name: 'Search contacts' });
    await expect(search).toBeEditable();
    await expect(search).toHaveValue('');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await search.fill('Geller');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await add(page).click();
    await chooser(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(search).toHaveValue('Geller');
    await expect(add(page)).toBeFocused();
  });
}

test('ordinary Add offers manual entry alone when the browser has no camera API', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: undefined,
    });
  });
  await openStory(page, 'records-entity-search--playground');
  await add(page).click();
  const dialog = chooser(page);
  await expect(
    dialog.getByRole('button', { name: /scan|camera/i })
  ).toHaveCount(0);
  await expect(dialog.getByText(/license barcode/i)).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Enter manually' }).click();
  await expect(
    dialog.getByRole('textbox', { name: 'Name', exact: true })
  ).toBeEditable();
});

test('writable destinations starts at search and creates a corporate organization on request', async ({
  page,
}) => {
  await openStory(page, 'records-contact-import--writable-destinations');
  const search = page.getByRole('combobox', { name: 'Search contacts' });
  await expect(search).toBeEditable();
  await expect(search).toHaveValue('');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await search.fill('Horner');
  await expect(page.getByRole('option', { name: /Dou••• H\./ })).toContainText(
    'Protected'
  );

  const name = 'Lakeshore Care Cooperative';
  const email = 'office@lakeshore.example';
  await search.fill(name);
  const results = page.getByRole('listbox', { name: 'Search results' });
  await expect(results.getByRole('option')).toHaveCount(1);
  const create = results.getByRole('option', { name: 'Add contact' });
  await create.click();
  const dialog = page.getByRole('dialog', { name: 'Add contact', exact: true });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(search).toHaveValue(name);
  await expect(search).toBeFocused();

  await search.press('ArrowDown');
  await create.click();
  await dialog.getByRole('button', { name: 'Enter manually' }).click();
  await expect(
    dialog.getByRole('textbox', { name: 'Name', exact: true })
  ).toHaveValue(name);
  const destination = dialog.getByRole('combobox', { name: 'Save to' });
  const kind = dialog.getByRole('combobox', { name: 'Entity type' });
  await expect(destination.getByRole('option')).toHaveCount(2);
  await expect(destination.getByRole('option', { name: 'Local' })).toHaveValue(
    'local'
  );
  await expect(
    destination.getByRole('option', { name: 'Protected' })
  ).toHaveCount(0);
  await expect(kind.getByRole('option')).toHaveCount(2);
  await destination.selectOption('corporate');
  await expect(kind.getByRole('option')).toHaveCount(1);
  await expect(kind).toHaveValue('organization');
  await dialog.getByRole('button', { name: 'Add email address' }).click();
  await dialog
    .getByRole('textbox', { name: 'Email address 1', exact: true })
    .fill(email);
  await dialog.getByRole('button', { name: 'Save contact' }).click();
  await expect(search).toHaveValue(name);
  await search.fill(email);
  const saved = results.getByRole('option', { name: new RegExp(name) });
  await expect(saved).toContainText('Corporate');
  await expect(saved).toContainText(email);
});

for (const size of [
  { width: 320, height: 568 },
  { width: 390, height: 760 },
  { width: 402, height: 874 },
]) {
  test(
    'all four Add methods are reachable from an empty chart at ' +
      size.width +
      'px',
    async ({ page }) => {
      await page.setViewportSize(size);
      await openStory(page, 'records-entity-search--playground', {
        sample: true,
      });
      await add(page).click();
      await expectReadableMethodTitles(chooser(page));
      let firstBox: { x: number; width: number } | undefined;
      let lastBottom = size.height / 2;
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
        expect(box.y).toBeGreaterThanOrEqual(lastBottom - 1);
        if (firstBox && name !== 'Cancel') {
          expect(box.x).toBeCloseTo(firstBox.x, 0);
          expect(box.width).toBeCloseTo(firstBox.width, 0);
        }
        firstBox ??= box;
        lastBottom = box.y + box.height;
      }
      await injectAxe(page);
      await checkA11y(page, '[role="dialog"]');
      await page.keyboard.press('Escape');
      await expect(add(page)).toBeFocused();
    }
  );
}

test('all Add methods remain readable and operable at 200% text size on a narrow phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openStory(page, 'records-entity-search--playground', { sample: true });
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await add(page).click();
  const dialog = chooser(page);
  await expectReadableMethodTitles(dialog, 'en', { allowWrapping: true });
  const cancel = dialog.getByRole('button', { name: 'Cancel' });
  await expect(cancel).toBeInViewport({ ratio: 1 });
  const license = dialog.getByRole('button', {
    name: 'Scan a driver’s license',
  });
  await license.focus();
  await expect(license).toBeFocused();
  await license.press('Enter');
  await expect(review(page)).toContainText('Casey Sample');
});

test('review a license and confirm a local chart without submitting its encounter', async ({
  page,
}) => {
  await openStory(page, 'records-entity-search--chart-field-in-a-form', {
    sample: true,
  });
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

test('manual contact preserves two typed numbers and a preferred work number on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openStory(page, 'records-entity-search-device--connected-device');
  await add(page).click();
  const editor = chooser(page);
  await editor.getByRole('button', { name: 'Enter manually' }).click();
  const name = 'Avery Jordan';
  const mobile = '+1 317-555-0132';
  const work = '+1 317-555-0178';
  await editor.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await editor
    .getByRole('textbox', { name: 'Phone number 1', exact: true })
    .fill(mobile);
  await editor
    .getByRole('button', { name: 'Add phone number', exact: true })
    .click();
  const second = editor.getByRole('textbox', {
    name: 'Phone number 2',
    exact: true,
  });
  await expect(second).toBeFocused();
  await second.fill(work);
  await editor
    .getByRole('combobox', { name: 'Phone type 2', exact: true })
    .selectOption('work');
  await editor
    .getByRole('button', { name: 'Options for phone number 2' })
    .click();
  await editor
    .getByRole('button', { name: 'Preferred phone number 2' })
    .click();
  await editor.getByRole('button', { name: 'Add email address' }).click();
  await editor
    .getByRole('textbox', { name: 'Email address 1', exact: true })
    .fill('avery@example.org');

  const save = editor.getByRole('button', {
    name: 'Save contact',
    exact: true,
  });
  await expect(save).toBeInViewport({ ratio: 1 });
  const size = await save.boundingBox();
  expect(size!.height).toBeGreaterThanOrEqual(44);
  const saveLines = await save.evaluate((button) => {
    const range = document.createRange();
    range.selectNodeContents(
      button.querySelector('[data-slot="button-label"]')!
    );
    return range.getClientRects().length;
  });
  expect(saveLines).toBe(1);
  expect(size!.y).toBeGreaterThanOrEqual(568 / 2);
  expect(await editor.evaluate((node) => node.scrollWidth)).toBeLessThanOrEqual(
    320
  );
  await injectAxe(page);
  await checkA11y(page, '[role="dialog"]');
  await save.click();
  const detail = page.getByRole('dialog', { name, exact: true });
  const methodValue = (label: string) =>
    detail.getByText(label, { exact: true }).locator('+ dd');
  await expect(methodValue('Phone number · Mobile')).toHaveText(mobile);
  await expect(methodValue('Phone number · Work · Preferred')).toHaveText(work);
  await expect(methodValue('Email address · Home')).toHaveText(
    'avery@example.org'
  );
  await detail.getByRole('button', { name: 'Back to results' }).click();
  const lookup = page.getByRole('searchbox', { name: 'Search contacts' });
  await lookup.fill(mobile);
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await expect(detail).toContainText(work);
});

test('on-device QR review offers opening the existing authorized contact or editing a new one', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await openStory(page, 'records-entity-search-device--connected-device', {
    sample: true,
  });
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
  const search = page.getByRole('searchbox', { name: 'Search contacts' });
  await search.fill('Jordan');
  await add(page).click();
  const dialog = chooser(page);
  await expect(dialog.getByRole('button', { name: /^Scan/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Enable camera' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Camera access is denied'
  );
  await dialog.getByRole('button', { name: 'Open settings' }).click();
  await dialog.getByRole('button', { name: 'Scan a business card' }).click();
  await expect(review(page)).toContainText('Jordan Ellis');
  await expect(review(page)).toContainText('jordan.ellis@example.com');
  await review(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(add(page)).toBeFocused();
  await expect(search).toHaveValue('Jordan');
});

test('Arabic review and editor keep the primary action reachable after scrolling enlarged text', async ({
  page,
}) => {
  const size = { width: 320, height: 600 };
  await page.setViewportSize(size);
  await openStory(page, 'records-entity-search--add-chart-contact', {
    globals: 'locale:ar;direction:rtl',
    sample: true,
  });
  await page.getByRole('button', { name: 'إضافة جهة اتصال محلية' }).click();
  await page.addStyleTag({ content: 'html { font-size: 20px }' });
  const dialog = page.getByRole('dialog');
  await expectReadableMethodTitles(dialog, 'ar');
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
  await openStory(page, 'records-contact-import--add-contact', {
    sample: true,
  });
  await add(page).click();
  await expectReadableMethodTitles(chooser(page));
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

test('EHR identifiers keep equal numbers from two curated systems distinct', async ({
  page,
}) => {
  await openStory(page, 'records-entity-search--web-ehr');
  await add(page).click();
  const editor = chooser(page);
  await editor.getByRole('button', { name: 'Enter manually' }).click();
  const name = 'Avery Identifier';
  await editor.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  const systems = [
    'North Clinic · Medical record number',
    'North Clinic · Employee number',
  ];
  for (const [index, label] of systems.entries()) {
    await editor
      .getByRole('button', { name: 'Add identifier', exact: true })
      .click();
    const picker = editor.getByRole('combobox', {
      name: 'Numbering system ' + (index + 1),
      exact: true,
    });
    await expect(
      picker.getByRole('option', { name: 'Add a numbering system…' })
    ).toHaveCount(0);
    await picker.selectOption({ label });
    await editor
      .getByRole('textbox', {
        name: 'Identifier value ' + (index + 1),
        exact: true,
      })
      .fill('004271');
  }
  await editor.getByRole('button', { name: 'Save contact' }).click();
  const detail = page.getByRole('dialog', { name, exact: true });
  for (const [i, label] of systems.entries()) {
    await expect(
      detail.getByText(label, { exact: true }).locator('+ dd')
    ).toHaveText(['NCMR-004271', 'NCEI-004271'][i]);
  }
});

test('device identifiers can add an issuing authority and reuse it for another contact', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await openStory(page, 'records-entity-search-device--connected-device');
  await add(page).click();
  const editor = chooser(page);
  await editor.getByRole('button', { name: 'Enter manually' }).click();
  const name = 'River Chart';
  await editor.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  const addID = editor.getByRole('button', {
    name: 'Add identifier',
    exact: true,
  });
  await addID.click();
  const picker = editor.getByRole('combobox', {
    name: 'Numbering system 1',
    exact: true,
  });
  await picker.selectOption({ label: 'Add a numbering system…' });
  const create = page.getByRole('button', {
    name: 'Add numbering system',
    exact: true,
  });
  await page
    .getByRole('combobox', { name: 'Identifier type', exact: true })
    .selectOption({ label: 'Medical record number' });
  await page
    .getByRole('textbox', { name: 'Issuing authority', exact: true })
    .fill('River Hospital');
  await page
    .getByRole('textbox', { name: 'Short name', exact: true })
    .fill('RH');
  await expect(create).toBeInViewport({ ratio: 1 });
  const bounds = await create.boundingBox();
  expect(bounds!.height).toBeGreaterThanOrEqual(44);
  expect(bounds!.y).toBeGreaterThanOrEqual(760 / 2);
  await injectAxe(page);
  await checkA11y(page, '[role="dialog"]');
  await create.click();
  const system = 'River Hospital · Medical record number';
  await expect(picker.locator('option:checked')).toHaveText(system);
  await editor
    .getByRole('textbox', { name: 'Identifier value 1', exact: true })
    .fill('000813');
  await editor.getByRole('button', { name: 'Save contact' }).click();
  const detail = page.getByRole('dialog', { name, exact: true });
  await expect(
    detail.getByText(system, { exact: true }).locator('+ dd')
  ).toHaveText('RH-000813');
  await detail.getByRole('button', { name: 'Back to results' }).click();
  await add(page).click();
  await editor.getByRole('button', { name: 'Enter manually' }).click();
  await addID.click();
  await picker.selectOption({ label: system });
  await expect(
    editor.getByRole('textbox', { name: 'Identifier value 1', exact: true })
  ).toHaveValue('');
  // The host maps the numbering system after a contact has already used it.
  await picker.selectOption({ label: 'Add a numbering system…' });
  await page
    .getByRole('textbox', { name: 'Issuing authority', exact: true })
    .fill('River Hospital');
  await page
    .getByRole('textbox', { name: 'Short name', exact: true })
    .fill('RH');
  await page
    .getByRole('textbox', { name: 'Object identifier (OID)', exact: true })
    .fill('1.3.6.1.4.1.32473.7');
  await create.click();
  await expect(picker.locator('option:checked')).toHaveText(system);
  await expect(
    picker.getByRole('option', { name: system, exact: true })
  ).toHaveCount(1);
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  const search = page.getByRole('searchbox', { name: 'Search contacts' });
  await search.fill('rh-000813');
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await expect(detail).toContainText('RH-000813');
});

test('a narrow RTL device can leave numbering system creation and keep the identifier', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openStory(page, 'records-entity-search-device--personal-contacts', {
    globals: 'locale:ar;direction:rtl',
  });
  const copy = contactImportLabels('ar');
  await page
    .getByRole('button', { name: 'إضافة جهة اتصال محلية', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: copy.manual, exact: true }).click();
  await page.addStyleTag({ content: 'html { font-size: 20px }' });
  await dialog
    .getByRole('button', { name: copy.addIdentifier, exact: true })
    .click();
  const picker = dialog.getByRole('combobox', {
    name: copy.numbered(copy.numberingSystem, 1),
    exact: true,
  });
  const number = dialog.getByRole('textbox', {
    name: copy.numbered(copy.identifierValue, 1),
    exact: true,
  });
  await number.fill('00007');
  await picker.selectOption({ label: copy.newNumberingSystem });
  await expect(
    dialog.getByRole('textbox', { name: copy.issuingAuthority })
  ).toBeFocused();
  for (const name of [
    copy.backToContact,
    copy.cancel,
    copy.addNumberingSystem,
  ]) {
    const button = dialog.getByRole('button', { name, exact: true });
    await expect(button).toBeInViewport({ ratio: 1 });
    const box = (await button.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(284);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
  await dialog
    .getByRole('button', { name: copy.backToContact, exact: true })
    .click();
  await expect(picker).toBeFocused();
  await expect(number).toHaveValue('00007');
});

for (const story of [
  'records-entity-search--web-ehr',
  'records-entity-search-device--connected-device',
]) {
  test(
    story +
      ' looks up EH-1826648 and reveals the issuer only on authorized detail',
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 760 });
      await openStory(page, story);
      const query = 'EH-1826648';
      const search = page.getByRole('searchbox', {
        name: 'Search contacts',
        exact: true,
      });
      const response = page.waitForResponse(
        (r) =>
          r.url().endsWith('/protected/search') &&
          r.request().postDataJSON()?.q === query
      );
      await search.fill(query);
      const { items } = await (await response).json();
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ state: 'masked', label: 'Dou••• H.' });
      expect(JSON.stringify(items)).not.toMatch(
        /1826648|Enterprise Health|Doug Horner/
      );
      await page.getByRole('button', { name: /Dou••• H\./ }).click();
      const masked = page.getByRole('dialog', { name: 'Dou••• H.' });
      await expect(masked).not.toContainText('1826648');
      await masked.getByRole('button', { name: 'Unmask', exact: true }).click();
      const visible = page.getByRole('dialog', { name: 'Doug Horner' });
      await expect(
        visible.getByText('Enterprise Health · Medical record number', {
          exact: true,
        })
      ).toBeVisible();
      await expect(visible.getByText(query, { exact: true })).toBeVisible();
      await visible
        .getByRole('button', { name: 'Mask again', exact: true })
        .click();
      await expect(masked).toBeVisible();
      await expect(masked).not.toContainText('1826648');
    }
  );
}

test('clinic registration requests an MRN on save and can reopen the issued number', async ({
  page,
}) => {
  await page.setViewportSize({ width: 980, height: 850 });
  const submissions: unknown[] = [];
  page.on('request', (request) => {
    if (
      request.url().endsWith('/api/demo/clinic-registrations') &&
      request.method() === 'POST'
    )
      submissions.push(request.postDataJSON());
  });
  await openStory(page, 'records-entity-search--ehr-registration');
  await add(page).click();
  const editor = chooser(page);
  await editor.getByRole('button', { name: 'Enter manually' }).click();
  await expect(editor.locator('.esheet-renderer-root')).toBeVisible();
  await expect(
    editor.getByText('Assigned by the server when you save')
  ).toBeVisible();
  await expect(
    editor.getByRole('textbox', { name: /Identifier value/ })
  ).toHaveCount(1);
  const person = 'Avery Registration';
  await editor.getByRole('textbox', { name: 'Name', exact: true }).fill(person);
  await editor
    .getByRole('textbox', { name: 'Email address 1', exact: true })
    .fill('avery@work.example');
  await editor
    .getByRole('textbox', { name: 'Email address 2', exact: true })
    .fill('avery@home.example');
  await editor
    .getByRole('textbox', { name: /Identifier value/ })
    .fill('004271');
  expect(submissions).toHaveLength(0);
  await editor.getByRole('button', { name: 'Save contact' }).click();
  const card = page.getByRole('dialog', { name: person, exact: true });
  for (const value of [
    'avery@work.example',
    'avery@home.example',
    'NCEI-004271',
    'NCMR-000001',
  ])
    await expect(card.getByText(value, { exact: true })).toBeVisible();
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({
    draft: {
      identifiers: [{ value: '004271' }],
      methods: {
        emails: [
          { types: ['work'], value: 'avery@work.example' },
          { types: ['home'], value: 'avery@home.example' },
        ],
      },
    },
    identifierRequests: [
      expect.objectContaining({
        system: 'https://north.example.org/identifiers/mrn',
      }),
    ],
  });
  const { identifierRequests } = submissions[0] as {
    identifierRequests: unknown[];
  };
  expect(identifierRequests[0]).not.toHaveProperty('value');
  await card.getByRole('button', { name: 'Back to results' }).click();
  await page
    .getByRole('searchbox', { name: 'Search contacts' })
    .fill('NCMR-000001');
  await page.getByRole('button', { name: new RegExp(person) }).click();
  await expect(card.getByText('NCMR-000001', { exact: true })).toBeVisible();
});

test('phone registration keeps optional email collapsed and requires the mobile row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openStory(page, 'records-entity-search-device--phone-registration');
  await add(page).click();
  const editor = chooser(page);
  await editor.getByRole('button', { name: 'Enter manually' }).click();
  await expect(editor.locator('.esheet-renderer-root')).toBeVisible();
  const emailSection = editor.getByRole('button', {
    name: 'Email addresses',
    exact: true,
  });
  await expect(emailSection).toHaveAttribute('aria-expanded', 'false');
  await expect(editor.getByRole('button', { name: 'Add website' })).toHaveCount(
    0
  );
  const name = 'Morgan Mobile';
  await editor.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  const mobile = editor.getByRole('textbox', {
    name: 'Phone number 1',
    exact: true,
  });
  await editor
    .getByRole('textbox', { name: 'Phone number 2', exact: true })
    .fill('+1 317 555 0101');
  await editor.getByRole('button', { name: 'Save contact' }).click();
  await expect(mobile).toBeFocused();
  await mobile.fill('+1 317 555 0109');
  await emailSection.focus();
  await emailSection.press('Enter');
  await expect(emailSection).toHaveAttribute('aria-expanded', 'true');
  await editor
    .getByRole('button', { name: 'Add email address', exact: true })
    .click();
  await editor
    .getByRole('textbox', { name: 'Email address 1', exact: true })
    .fill('morgan@example.org');
  await emailSection.click();
  await expect(emailSection).toHaveAttribute('aria-expanded', 'false');
  await injectAxe(page);
  await checkA11y(page, '[role="dialog"]');
  await editor.getByRole('button', { name: 'Save contact' }).click();
  const card = page.getByRole('dialog', { name, exact: true });
  for (const value of [
    '+1 317 555 0109',
    '+1 317 555 0101',
    'morgan@example.org',
  ])
    await expect(card.getByText(value, { exact: true }).first()).toBeVisible();
});

test('Arabic phone registration keeps the email disclosure keyboard-operable and Save within thumb reach', async ({
  page,
}) => {
  const copy = contactImportLabels('ar');
  await page.setViewportSize({ width: 320, height: 568 });
  await openStory(page, 'records-entity-search-device--phone-registration', {
    globals: 'locale:ar;direction:rtl',
  });
  await page
    .getByRole('button', { name: 'إضافة جهة اتصال محلية', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: copy.manual, exact: true }).click();
  const save = dialog.getByRole('button', { name: copy.save, exact: true });
  async function expectReachableSave() {
    await expect(save).toBeInViewport({ ratio: 1 });
    const bounds = await save.boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(44);
    expect(bounds?.y).toBeGreaterThanOrEqual(284);
  }
  await expectReachableSave();
  const emails = dialog.getByRole('button', { name: copy.emails, exact: true });
  await emails.focus();
  await emails.press('Space');
  await expect(emails).toHaveAttribute('aria-expanded', 'true');
  await dialog
    .getByRole('button', { name: copy.addEmail, exact: true })
    .click();
  const email = dialog.getByRole('textbox', {
    name: copy.numbered(copy.email, 1),
    exact: true,
  });
  await expect(email).toBeFocused();
  await expect(email).toHaveCSS('direction', 'ltr');
  await expectReachableSave();
});

test('the eSheet Builder registers a contact using an edited phone question and default', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStory(page, 'composite-forms-esheet-builder--contact-registration');
  const questions = page
    .getByRole('main')
    .getByRole('textbox', { name: 'Question', exact: true });
  await expect(questions.first()).toBeVisible();
  const values = await questions.evaluateAll((inputs) =>
    inputs.map((input) => (input as HTMLInputElement).value)
  );
  const index = values.indexOf('Mobile');
  expect(index).toBeGreaterThanOrEqual(0);
  const mobileQuestion = questions.nth(index);
  await mobileQuestion.click();
  await mobileQuestion.fill('Callback mobile');
  const defaultAnswer = page.getByRole('textbox', {
    name: 'Default answer',
    exact: true,
  });
  await defaultAnswer.fill('+1 317 555 0127');
  await page.getByRole('button', { name: 'Try registration' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Enter manually' }).click();
  const mobile = dialog.getByRole('textbox', {
    name: 'Phone number 1',
    exact: true,
  });
  await expect(mobile).toHaveAccessibleDescription(/Callback mobile/);
  await expect(mobile).toHaveValue('+1 317 555 0127');
  await dialog
    .getByRole('textbox', { name: 'Name', exact: true })
    .fill('Avery Sample');
  await dialog.getByRole('button', { name: 'Save contact' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Saved Avery Sample in this preview.' })
  ).toBeVisible();
});
