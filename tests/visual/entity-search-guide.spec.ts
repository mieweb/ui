import { readFile } from 'node:fs/promises';
import { formDefinitionSchema } from '@esheet/core';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { parse } from 'yaml';
import { checkA11y, injectAxe } from 'axe-playwright';
import directory from '../../docs/masked-entity-search/directory-fixtures.json' with { type: 'json' };
import { waitForStoryPlay } from './helpers';

async function openGuideStory(page: Page, id: string, globals?: string) {
  const query = new URLSearchParams({
    id,
    viewMode: 'story',
    mobilePreview: 'fullscreen',
  });
  if (globals) query.set('globals', globals);
  await page.goto(`/iframe.html?${query}`, { waitUntil: 'domcontentloaded' });
  await waitForStoryPlay(page, id);
}

const guideTitle = 'Sample directory and search guide';

test('a fullscreen chart lookup offers sample searches and links to its real fixture', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openGuideStory(page, 'records-entity-search--playground');
  const chart = page.getByRole('combobox', { name: 'Chart', exact: true });
  const guide = page.getByRole('button', { name: 'Search guide', exact: true });
  await expect(chart).toHaveValue('');
  await expect(page.getByText(/Horner.*Patel/)).toBeInViewport();
  await expect(guide).toHaveAccessibleDescription(/Horner.*Patel/);
  await guide.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: guideTitle });
  for (const term of ['Darryl', 'Horner', 'patient', 'Patel', 'Unmask all'])
    await expect(dialog).toContainText(term);
  await expect(dialog).toContainText(/Ale••• P\..*masked identity/);
  const fixture = dialog.getByRole('link', {
    name: 'View fictional sample data (JSON)',
  });
  const response = await page.request.get(
    await fixture.evaluate((a: HTMLAnchorElement) => a.href)
  );
  expect(response.ok()).toBe(true);
  expect(await response.json()).toEqual(directory);
  await injectAxe(page);
  await checkA11y(page, '[role="dialog"]');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(guide).toBeFocused();

  await chart.fill('Horner');
  const results = page.getByRole('grid', { name: 'Search results' });
  await results
    .getByRole('row', { name: /Dou••• H\./ })
    .getByRole('button', { name: 'Unmask', exact: true })
    .click();
  await expect(results.getByRole('row', { name: /Doug Horner/ })).toBeVisible();
  await expect(chart).toHaveValue('Horner');
});

test('the encounter guide preserves a draft and leaves chart selection to the user', async ({
  page,
}) => {
  await openGuideStory(page, 'records-entity-search--chart-field-in-a-form');
  const form = page.getByRole('form', { name: 'Encounter details' });
  const reason = form.getByRole('textbox', { name: 'Encounter reason' });
  const chart = form.getByRole('combobox', { name: 'Chart', exact: true });
  await reason.fill('Annual follow-up');
  await chart.fill('Darryl');
  await expect(page.getByRole('row', { name: /Darryl Philbin/ })).toBeVisible();
  await page.getByRole('button', { name: 'Search guide' }).click();
  const dialog = page.getByRole('dialog', { name: guideTitle });
  await expect(dialog).toContainText(/encounter reason/i);
  await dialog.getByRole('button', { name: 'Close guide' }).click();
  await expect(chart).toHaveValue('Darryl');
  await expect(reason).toHaveValue('Annual follow-up');
  expect(
    await form.evaluate((element) =>
      Object.fromEntries(new FormData(element as HTMLFormElement))
    )
  ).toEqual({ reason: 'Annual follow-up' });
});

test('the EHR directory guide explains results from more than one directory', async ({
  page,
}) => {
  await openGuideStory(page, 'records-entity-search--web-ehr');
  await page.getByRole('button', { name: 'Search guide' }).click();
  const guide = page.getByRole('dialog', { name: guideTitle });
  for (const example of ['Phil Dunphy', 'Darryl Philbin', 'Dunder Mifflin'])
    await expect(guide).toContainText(example);
  await guide.getByRole('button', { name: 'Close guide' }).click();
  await page.getByRole('searchbox', { name: 'Search contacts' }).fill('Phil');
  for (const name of [/Phil Dunphy/, /Darryl Philbin/])
    await expect(page.getByRole('button', { name })).toBeVisible();
});

test('the scoped session guide explains the identity available after Break Glass', async ({
  page,
}) => {
  await openGuideStory(page, 'records-entity-search--scoped-session-details');
  await page.getByRole('button', { name: 'Search guide' }).click();
  const guide = page.getByRole('dialog', { name: guideTitle });
  await expect(guide).toContainText(
    /reveals Alex Patel’s identity within the US partition/
  );
  await expect(guide).not.toContainText(/Ale••• P\..*masked identity/);
});

test('the phone guide presents localized instructions with searchable fixture names', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openGuideStory(
    page,
    'records-entity-search-device--connected-device',
    'locale:ar'
  );
  const trigger = page.getByRole('button', { name: 'دليل البحث' });
  await trigger.click();
  const guide = page.getByRole('dialog', {
    name: 'دليل البحث في البيانات التجريبية',
  });
  await expect(guide).toHaveCSS('direction', 'rtl');
  await expect(guide).toContainText('Geller');
  await expect(guide).toContainText('Patel');
  const fixture = guide.getByRole('link', {
    name: 'عرض البيانات التجريبية بصيغة JSON',
  });
  await fixture.focus();
  const close = guide.getByRole('button', { name: 'إغلاق الدليل' });
  await expect(close).toBeInViewport({ ratio: 1 });
  await close.click();
  await expect(trigger).toBeFocused();
  await page
    .getByRole('searchbox', { name: 'البحث عن جهات اتصال' })
    .fill('Geller');
  await expect(
    page.getByRole('button', { name: /Monica Geller/ })
  ).toBeVisible();
});

for (const story of ['personal-contacts', 'device-address-book']) {
  test(`${story} describes searches available in the local address book`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openGuideStory(page, 'records-entity-search-device--' + story);
    await page.getByRole('button', { name: 'Search guide' }).click();
    const guide = page.getByRole('dialog', { name: guideTitle });
    for (const term of ['Rachel', 'Geller', 'Joey'])
      await expect(guide).toContainText(term);
    await expect(guide).not.toContainText(/Break Glass|Unmask all/);
    await guide.getByRole('button', { name: 'Close guide' }).click();
    if (story === 'personal-contacts') {
      for (const name of [/Rachel Green/, /Monica Geller/, /Joey Tribbiani/])
        await expect(page.getByRole('button', { name })).toBeVisible();
    } else {
      await page.getByRole('button', { name: 'More options' }).click();
      await page
        .getByRole('combobox', { name: 'Device contacts access' })
        .selectOption('full');
      await page.keyboard.press('Escape');
    }
    await page
      .getByRole('searchbox', { name: 'Search contacts' })
      .fill('Geller');
    await expect(
      page.getByRole('button', { name: /Monica Geller/ })
    ).toBeVisible();
  });
}

async function expectRegistrationSource(
  guide: Locator,
  linkName: string,
  formId: string
) {
  const link = guide.getByRole('link', { name: linkName });
  const url = await link.evaluate((element: HTMLAnchorElement) => element.href);
  const response = await guide.page().request.get(url);
  expect(response.ok()).toBe(true);
  const yaml = await response.text();
  const source = await readFile(
    new URL(
      `../../docs/masked-entity-search/${formId}.esheet.yaml`,
      import.meta.url
    ),
    'utf8'
  );
  expect(yaml).toBe(source);
  expect(formDefinitionSchema.parse(parse(yaml)).id).toBe(formId);

  const builderId = 'composite-forms-esheet-builder--contact-registration';
  const index = await guide.page().request.get('/index.json');
  const builder = guide.getByRole('link', { name: /eSheet Builder/ });
  if ((await index.json()).entries[builderId]) {
    await expect(builder).toHaveAttribute(
      'href',
      './?path=/story/' + builderId
    );
  } else {
    await expect(builder).toHaveCount(0);
  }
}

test('the clinic registration guide explains how to receive and find the assigned MRN', async ({
  page,
}) => {
  await openGuideStory(page, 'records-entity-search--ehr-registration');
  const trigger = page.getByRole('button', { name: 'Search guide' });
  await expect(trigger).toHaveAccessibleDescription(/medical record number/);
  await trigger.click();
  const guide = page.getByRole('dialog', { name: guideTitle });
  await expect(guide).toHaveAccessibleDescription(
    /Add local contact.*Enter manually/
  );
  await expect(guide).toContainText(/Work and home email.*employee number/);
  await expect(guide).toContainText(
    /search for the full number.*leading zeros/
  );
  await expect(guide.getByText('NCMR-000001', { exact: true })).toBeVisible();
  await expectRegistrationSource(
    guide,
    'View the registration eSheet (YAML)',
    'clinic-registration'
  );
});

test('the Arabic phone registration guide explains typed numbers and optional email', async ({
  page,
}) => {
  await openGuideStory(
    page,
    'records-entity-search-device--phone-registration',
    'locale:ar'
  );
  const trigger = page.getByRole('button', { name: 'دليل البحث' });
  await expect(trigger).toHaveAccessibleDescription(/رقما هاتف محمول/);
  await trigger.click();
  const guide = page.getByRole('dialog', {
    name: 'دليل البحث في البيانات التجريبية',
  });
  await expect(guide).toHaveAccessibleDescription(
    /إضافة جهة اتصال محلية.*إدخال يدوي/
  );
  await expect(guide).toContainText(
    /الهاتف المحمول المطلوب.*العمل المحمول اختياري/
  );
  await expect(guide).toContainText(/وسّع قسم عناوين البريد الإلكتروني/);
  await expect(guide.getByText('Morgan', { exact: true })).toBeVisible();
  await expectRegistrationSource(
    guide,
    'عرض نموذج التسجيل eSheet بصيغة YAML',
    'phone-registration'
  );
});
