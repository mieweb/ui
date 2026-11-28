import { test, expect, type Locator } from '@playwright/test';

const docsId = 'text-inputs-textarea--docs';
const primaryId = 'story--text-inputs-textarea--default--primary';

async function expectNoDocumentOverflow(document: Locator) {
  await expect
    .poll(() =>
      document.evaluate((element) => element.scrollWidth - element.clientWidth)
    )
    .toBeLessThanOrEqual(1);
}

async function expectPrimaryFieldContained(primary: Locator) {
  await expect(
    primary.getByRole('textbox', { name: 'Notes', exact: true })
  ).toBeVisible();

  // Check the initial geometry before any focus/click action. Automatically
  // scrolling a centered canvas can conceal clipping at its leading edge.
  await expect
    .poll(() =>
      primary.locator('[data-slot="textarea-wrapper"]').evaluate((field) => {
        const canvas = field.closest('.docs-story')!;
        const bounds = field.getBoundingClientRect();
        const canvasBounds = canvas.getBoundingClientRect();
        let initiallyUnscrolled = true;
        for (
          let ancestor = field.parentElement;
          ancestor && ancestor !== canvas.parentElement;
          ancestor = ancestor.parentElement
        ) {
          initiallyUnscrolled &&= ancestor.scrollLeft === 0;
        }
        return {
          fitsCanvas:
            bounds.left >= canvasBounds.left - 1 &&
            bounds.right <= canvasBounds.right + 1,
          fitsViewport:
            bounds.left >= -1 &&
            bounds.right <= document.documentElement.clientWidth + 1,
          initiallyUnscrolled,
        };
      })
    )
    .toEqual({
      fitsCanvas: true,
      fitsViewport: true,
      initiallyUnscrolled: true,
    });
}

async function expectKeyboardScrollable(region: Locator) {
  await expect(region).toHaveAttribute('tabindex', '0');
  await expect(region).toHaveCSS('overflow-x', 'auto');
  await region.focus();
  await expect(region).toBeFocused();

  if (
    await region.evaluate(
      (element) => element.scrollWidth > element.clientWidth
    )
  ) {
    await region.press('ArrowRight');
    await expect
      .poll(() => region.evaluate((element) => element.scrollLeft))
      .toBeGreaterThan(0);
  }
}

for (const width of [320, 390, 430]) {
  test(`Textarea docs fit ${width}px while code and controls scroll locally`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/iframe.html?id=${docsId}&viewMode=docs`);

    await expectPrimaryFieldContained(page.locator(`#${primaryId}`));
    await expectNoDocumentOverflow(page.locator('html'));

    const installation = page.getByRole('region', {
      name: 'Installation example',
      exact: true,
    });
    await expect(installation).toContainText("from '@mieweb/ui'");
    await expectKeyboardScrollable(installation);
    await expectNoDocumentOverflow(page.locator('html'));

    const controls = page.getByRole('region', {
      name: 'Component controls',
      exact: true,
    });
    const table = controls.getByRole('table');
    await expect(table).toHaveCount(1);
    await expect(table.getByRole('columnheader')).toHaveCount(4);
    expect(await table.evaluate((element) => element.tagName)).toBe('TABLE');
    await expectKeyboardScrollable(controls);

    // The controls table is deliberately wider than a phone. Its final column
    // must remain reachable inside its own scroll region, with table semantics.
    await controls.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
    });
    await expect
      .poll(() =>
        controls.evaluate((element) => {
          const headers = element.querySelectorAll('thead th');
          const last = headers[headers.length - 1].getBoundingClientRect();
          const region = element.getBoundingClientRect();
          return last.left >= region.left - 1 && last.right <= region.right + 1;
        })
      )
      .toBe(true);
    await expectNoDocumentOverflow(page.locator('html'));
  });
}

test('the manager docs iframe contains the initial primary field', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('https://ozwellapi.os.mieweb.org/**', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: '' })
  );
  await page.goto(`/?path=/docs/${docsId}`);
  const docs = page.frameLocator('#storybook-preview-iframe');
  await expectPrimaryFieldContained(docs.locator(`#${primaryId}`));
  await expectNoDocumentOverflow(docs.locator('html'));
});

test('desktop docs preserve the primary fixture width and centering', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/iframe.html?id=${docsId}&viewMode=docs`);
  const primary = page.locator(`#${primaryId}`);
  await expectPrimaryFieldContained(primary);
  await expect
    .poll(() =>
      primary.locator('[data-slot="textarea-wrapper"]').evaluate((element) => {
        const field = element.getBoundingClientRect();
        const canvas = element.closest('.docs-story')!.getBoundingClientRect();
        return {
          width: Math.round(field.width),
          centered:
            Math.abs(
              field.left + field.width / 2 - canvas.left - canvas.width / 2
            ) < 1,
        };
      })
    )
    .toEqual({ width: 384, centered: true });
  await expectNoDocumentOverflow(page.locator('html'));
});
