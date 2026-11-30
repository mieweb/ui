import { expect, test } from '@playwright/test';

for (const example of [
  { pageId: 'components-grids-overview', width: 320, lastColumn: 'Entry' },
  {
    pageId: 'modules-superchat-overview',
    width: 390,
    lastColumn: 'Purpose',
  },
]) {
  test(`${example.pageId} keeps a wide table keyboard-scrollable at ${example.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: example.width, height: 844 });
    await page.goto(`/iframe.html?id=${example.pageId}--docs&viewMode=docs`);

    // These tables come from two paths: a compiled MDX page and an imported README.
    const region = page
      .getByRole('group', { name: 'Documentation table' })
      .filter({
        has: page.getByRole('columnheader', {
          name: example.lastColumn,
          exact: true,
        }),
      })
      .first();
    const table = region.getByRole('table');
    await expect(table).toBeVisible();
    const last = table.getByRole('columnheader').last();
    await expect(last).toHaveText(example.lastColumn);

    await region.focus();
    await expect(region).toBeFocused();
    // WebKit scrolls the focused region while the key is down.
    await region.press('ArrowRight', { delay: 150 });
    await expect
      .poll(() => region.evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(0);
    await last.scrollIntoViewIfNeeded();
    const regionBox = (await region.boundingBox())!;
    await expect
      .poll(async () => {
        const lastBox = (await last.boundingBox())!;
        return lastBox.x + lastBox.width;
      })
      .toBeLessThanOrEqual(regionBox.x + regionBox.width + 1);
    expect(regionBox.x + regionBox.width).toBeLessThanOrEqual(example.width);
    expect(
      await page
        .locator('html')
        .evaluate((el) => el.scrollWidth - el.clientWidth)
    ).toBeLessThanOrEqual(1);
  });
}

test('the Autocomplete story description keeps its last comparison column within the page', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto(
    '/iframe.html?id=choice-inputs-autocomplete--docs&viewMode=docs'
  );

  // Storybook renders story descriptions through a different Markdown renderer.
  const table = page
    .locator('#anchor--choice-inputs-autocomplete--live-data-explorer')
    .getByRole('table', { name: '', exact: true })
    .filter({
      has: page.getByRole('columnheader', { name: 'Capture attributes' }),
    });
  const last = table.getByRole('columnheader').last();
  await expect(last).toHaveText(/Capture attributes/);
  const bounds = (await last.boundingBox())!;
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  expect(
    await page.locator('html').evaluate((el) => el.scrollWidth - el.clientWidth)
  ).toBeLessThanOrEqual(1);
});
