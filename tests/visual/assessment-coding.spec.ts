import { expect, test } from '@playwright/test';

const clinical =
  '/iframe.html?id=encounter-orders-assessment--clinical-reporting&viewMode=story';
const billing =
  '/iframe.html?id=clinical-lists-codelookup--billing-diagnosis&viewMode=story';
const archive = 'https://icdcdn.who.int/icd10/claml/icd102019en.xml.zip';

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
