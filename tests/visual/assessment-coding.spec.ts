import { expect, test } from '@playwright/test';

const story =
  '/iframe.html?id=encounter-orders-assessment--clinical-and-billing&viewMode=story';
const archive = 'https://icdcdn.who.int/icd10/claml/icd102019en.xml.zip';

for (const rtl of [false, true]) {
  test(`Assessment keeps billing available without WHO (${rtl ? 'narrow RTL' : 'desktop'})`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: rtl ? 375 : 1100, height: 790 });
    await page.route(archive, (route) => route.abort());
    await page.goto(
      story + (rtl ? '&globals=direction:rtl;brand:bluehive;theme:dark' : '')
    );
    const purpose = page.getByRole('combobox', { name: 'Coding purpose' });
    const mode = page.getByRole('combobox', { name: 'What to add' });
    const input = page.getByRole('combobox', { name: 'Search medical codes' });
    await expect(purpose).toHaveValue('clinical');
    await expect(
      page.getByText('WHO ICD-10 diagnoses are unavailable.')
    ).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    if (rtl) {
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await purpose
        .locator('option')
        .first()
        .evaluate((option) => {
          option.textContent =
            'Clinical documentation and occupational health reporting';
        });
    }
    const box = await purpose.boundingBox();
    const search = await input.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(rtl ? search!.y > box!.y : search!.x > box!.x).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true);
    await testInfo.attach('Coding purpose and retry', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
    await input.fill('hearing conservation');
    await expect(page.getByRole('listbox')).toContainText(/OSHA/);
    await input.fill('J45.20');
    await expect(page.getByRole('listbox')).not.toContainText(
      /intermittent asthma/i
    );
    await purpose.focus();
    await purpose.selectOption('billing');
    await expect(purpose).toHaveValue('billing');
    await expect(input).toHaveValue('J45.20');
    await expect(page.getByRole('listbox')).toContainText(
      /Mild intermittent asthma, uncomplicated/i,
      { timeout: 15000 }
    );
    await mode.selectOption('order');
    await expect(purpose).toHaveCount(0);
  });
}

test('keyboard selection and explicit append save both codes on one concern', async ({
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
  await page.goto(story);
  const input = page
    .getByRole('combobox', { name: 'Search medical codes' })
    .last();
  await input.fill('J45');
  await expect(page.getByRole('listbox')).toContainText('J45.9', {
    timeout: 15000,
  });
  await input.press('ArrowDown');
  await input.press('Enter');
  await page.getByRole('button', { name: 'Add coding' }).click();
  const form = page.getByRole('form', { name: 'Add coding for Asthma' });
  await expect(
    form.getByRole('combobox', { name: 'Coding purpose' })
  ).toHaveValue('billing');
  await form
    .getByRole('combobox', { name: 'Search medical codes' })
    .fill('J45.20');
  await page
    .getByText('Mild intermittent asthma, uncomplicated', { exact: true })
    .click();
  await page.getByText('Inspect saved codings').click();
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
    { system: 'ICD10', code: 'J45.20', purpose: 'billing', primary: false },
  ]);
});
