import { expect, test, type Page } from '@playwright/test';

const conditionsOnly =
  '/iframe.html?id=encounter-orders-assessment--conditions-only&viewMode=story';
const clinical =
  '/iframe.html?id=encounter-orders-assessment--clinical-reporting&viewMode=story';
const billing =
  '/iframe.html?id=clinical-lists-codelookup--billing-diagnosis&viewMode=story';
const archive = 'https://icdcdn.who.int/icd10/claml/icd102019en.xml.zip';

async function serveClinicalArchive(page: Page) {
  const source = process.env.CODIFY_WHO_ARCHIVE;
  test.skip(
    !source,
    'Supply the pinned local archive to exercise clinical search offline.'
  );
  await page.route(archive, (route) =>
    route.fulfill({
      path: source!,
      headers: { 'Access-Control-Allow-Origin': '*' },
    })
  );
}

test('offline Clinical Reporting reuses a WHO-only cache and names the missing catalogs', async ({
  page,
}) => {
  await serveClinicalArchive(page);
  const input = page.getByRole('combobox', { name: 'Search medical codes' });
  const list = page.getByRole('listbox');
  await page.goto(conditionsOnly);
  await input.fill('J45');
  await expect(list).toContainText('J45.9', { timeout: 15000 });
  await page.route(archive, (route) => route.abort());
  await page.route('**/codify/**', (route) => route.abort());
  await page.goto(clinical);
  await expect(page.getByRole('alert')).toContainText('occupational programs', {
    timeout: 15000,
  });
  await input.fill('J45');
  await expect(list).toContainText('J45.9');
  await list.getByText('Asthma', { exact: true }).click();
  await expect(page.getByText('Inspect saved assessment')).toBeVisible();
  await page.unroute('**/codify/**');
  await page.getByRole('button', { name: 'Retry' }).click();
  await input.fill('hearing conservation');
  await expect(list).toContainText('OSHA 1910.95', { timeout: 15000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('Conditions Only offers retry without falling back to programs or free text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 790 });
  await page.route(archive, (route) => route.abort());
  await page.goto(
    conditionsOnly + '&globals=direction:rtl;brand:bluehive;theme:dark'
  );
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByRole('combobox')).toHaveCount(1);
  await expect(page.getByRole('checkbox', { name: 'Show plan' })).toHaveCount(
    0
  );
  const input = page.getByRole('combobox', { name: 'Search medical codes' });
  await input.fill('benzene');
  await input.press('Enter');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(page.getByText('Inspect saved assessment')).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);
});

test('Conditions Only saves three- and four-character WHO codes and excludes other catalogs', async ({
  page,
}) => {
  await serveClinicalArchive(page);
  const standardRequests: string[] = [];
  page.context().on('request', (request) => {
    if (request.url().includes('/codify/en/'))
      standardRequests.push(request.url());
  });
  await page.goto(conditionsOnly);
  const input = page.getByRole('combobox', { name: 'Search medical codes' });
  const list = page.getByRole('listbox');
  await input.fill('benzene');
  await expect(list).toContainText('T52.1', { timeout: 15000 });
  await expect(list).not.toContainText(/OSHA|surveillance|free text/i);
  await input.fill('J45');
  await expect(list).toContainText('J45.9');
  await expect(list.getByRole('option')).toHaveCount(5);
  await input.press('ArrowDown');
  await input.press('Enter');
  await expect(page.getByText('Asthma', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Add order|Refine|Revise/i })
  ).toHaveCount(0);
  await input.fill('J45.20');
  await input.press('Enter');
  await expect(input).toHaveValue('J45.20');
  await expect(list).toHaveCount(0);
  await input.fill('j450');
  await list
    .getByText('Predominantly allergic asthma', { exact: true })
    .click();
  await page.getByText('Inspect saved assessment').click();
  const saved = JSON.parse(await page.locator('details pre').innerText());
  const clinicalCode = {
    system: 'ICD10WHO',
    version: '2019-covid-expanded',
    purpose: 'clinical',
  };
  expect(saved).toMatchObject([
    { coding: [{ ...clinicalCode, code: 'J45', display: 'Asthma' }] },
    {
      coding: [
        {
          ...clinicalCode,
          code: 'J45.0',
          display: 'Predominantly allergic asthma',
        },
      ],
    },
  ]);
  expect(standardRequests).toEqual([]);
});

for (const rtl of [false, true]) {
  test(`Clinical Assessment keeps programs available without WHO (${rtl ? 'narrow RTL' : 'desktop'})`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: rtl ? 375 : 1100, height: 790 });
    await page.route(archive, (route) => route.abort());
    await page.goto(
      clinical + (rtl ? '&globals=direction:rtl;brand:bluehive;theme:dark' : '')
    );
    const mode = page.getByRole('combobox', { name: 'What to add' });
    const input = page.getByRole('combobox', { name: 'Search medical codes' });
    await expect(mode).toHaveValue('problem');
    await expect(
      page.getByText('WHO ICD-10 diagnoses are unavailable.')
    ).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    await expect(page.getByText(/billing|coding purpose/i)).toHaveCount(0);
    if (rtl) {
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await mode.locator('option[value="problem"]').evaluate((option) => {
        option.textContent = 'Add an occupational health concern';
      });
    }
    const box = await mode.boundingBox();
    const search = await input.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(rtl ? search!.y > box!.y : search!.x > box!.x).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true);
    await testInfo.attach('Clinical Assessment with retry', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
    await input.fill('hearing conservation');
    await expect(page.getByRole('listbox')).toContainText(/OSHA/);
    await input.fill('J45.20');
    await expect(page.getByRole('listbox')).toContainText(
      'Use “J45.20” as free text'
    );
    await expect(page.getByRole('listbox')).not.toContainText(
      /intermittent asthma/i
    );
  });
}

test('Clinical Add concern shows required orders only inside a program', async ({
  page,
}) => {
  await page.route(archive, (route) => route.abort());
  await page.goto(clinical);
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible({
    timeout: 15000,
  });
  const input = page.getByRole('combobox', { name: 'Search medical codes' });
  const list = page.getByRole('listbox');
  await input.fill('hearing conservation');
  await expect(list).toContainText('OSHA 1910.95', { timeout: 15000 });
  await list
    .getByRole('button', { name: /Show required orders of .*hearing/i })
    .click();
  await expect(list).toContainText('LOINC 89015-2');
  await list.getByRole('option', { name: /HCPCS 92551/ }).click();
  await expect(
    page.getByRole('region', { name: 'Orders not linked to a concern' })
  ).toContainText('HCPCS 92551');
  await expect(page.getByText('Inspect saved assessment')).toHaveCount(0);

  await input.fill('92551');
  await expect(list).toContainText('Use “92551” as free text');
  await expect(list).not.toContainText('HCPCS');
  await input.fill('bloodborne pathogens');
  await list
    .getByRole('button', { name: /Show required orders of .*bloodborne/i })
    .click();
  await expect(list).toContainText('CVX 45');
});

test('legacy Billable Only keeps required orders available in Add concern', async ({
  page,
}) => {
  await page.goto(
    '/iframe.html?id=encounter-orders-assessment--billable-only&viewMode=story'
  );
  await page
    .getByRole('combobox', { name: 'What to add' })
    .selectOption('problem');
  const input = page.getByRole('combobox', { name: 'Search medical codes' });
  const list = page.getByRole('listbox');
  await input.fill('hearing conservation');
  await list
    .getByRole('button', { name: /Show required orders of .*hearing/i })
    .click({ timeout: 15000 });
  await expect(list).toContainText('LOINC 89015-2');
  await list.getByRole('option', { name: /HCPCS 92551/ }).click();
  await expect(
    page.getByRole('region', { name: 'Orders not linked to a concern' })
  ).toContainText('HCPCS 92551');
  await input.fill('92551');
  await expect(list).toContainText('Use “92551” as free text');
  await expect(list).not.toContainText('HCPCS');
  await input.fill('J45.20');
  await expect(list).toContainText('J45.20');
});

test('a billing form selects ICD-10-CM independently of Assessment', async ({
  page,
}) => {
  let clinicalRequests = 0;
  await page.route(archive, (route) => {
    clinicalRequests++;
    return route.abort();
  });
  await page.goto(billing);
  const input = page.getByRole('combobox', { name: 'Search medical codes' });
  await input.fill('J45.20');
  await page
    .getByText('Mild intermittent asthma, uncomplicated', { exact: true })
    .click();
  await expect(page.getByRole('status')).toContainText('J45.20');
  await expect(page.getByRole('combobox', { name: 'What to add' })).toHaveCount(
    0
  );
  expect(clinicalRequests).toBe(0);
});

test('keyboard selection saves a clinical concern without a billing step', async ({
  page,
}) => {
  await serveClinicalArchive(page);
  await page.goto(clinical);
  const input = page.getByRole('combobox', { name: 'Search medical codes' });
  await input.fill('J45');
  await expect(page.getByRole('listbox')).toContainText('J45.9', {
    timeout: 15000,
  });
  await input.press('ArrowDown');
  await input.press('Enter');
  await expect(
    page.getByText(/billing|coding purpose|add coding/i)
  ).toHaveCount(0);
  await page.getByText('Inspect saved assessment').click();
  const saved = JSON.parse(await page.locator('details pre').innerText());
  expect(saved).toHaveLength(1);
  expect(saved[0].coding).toMatchObject([
    {
      system: 'ICD10WHO',
      code: 'J45',
      display: 'Asthma',
      version: '2019-covid-expanded',
      purpose: 'clinical',
      primary: true,
    },
  ]);
});
