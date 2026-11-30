import { expect, test } from '@playwright/test';

const docsPages = [
  'text-inputs-input',
  'choice-inputs-checkbox',
  'choice-inputs-select',
  'navigation-tabs',
];

for (const id of docsPages) {
  test(`${id} Docs keep inline code readable at phone widths`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/iframe.html?id=${id}--docs&viewMode=docs`);
    const samples = page.locator(
      '.sbdocs-content li code:not(pre *, .sb-unstyled *)'
    );
    await expect(samples.first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      // Measure the text itself so hiding or clipping an example cannot pass.
      const overflowing = await samples.evaluateAll((codes) =>
        codes.flatMap((code) => {
          const item = code.closest('li')!.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(code);
          const lines = [...range.getClientRects()];
          const fits =
            lines.length > 0 &&
            lines.every(
              (line) =>
                line.left >= item.left - 1 && line.right <= item.right + 1
            );
          return fits ? [] : [code.textContent];
        })
      );
      expect(overflowing, `inline code at ${width}px`).toEqual([]);
      expect(
        await page
          .locator('html')
          .evaluate((el) => el.scrollWidth - el.clientWidth)
      ).toBeLessThanOrEqual(1);
    }
  });
}
