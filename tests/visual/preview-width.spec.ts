import { test, expect, type Locator } from '@playwright/test';

const textareaStory = 'text-inputs-textarea--default';

function storyUrl(id: string, mode?: 'sandbox' | 'fullscreen') {
  const query = new URLSearchParams({ id, viewMode: 'story' });
  if (mode) query.set('mobilePreview', mode);
  return `/iframe.html?${query}`;
}

async function expectWithinHorizontalViewport(element: Locator) {
  await expect(element).toBeVisible();
  await expect
    .poll(() =>
      element.evaluate((node) => {
        const bounds = node.getBoundingClientRect();
        const width = node.ownerDocument.documentElement.clientWidth;
        return Math.max(0, -bounds.left, bounds.right - width);
      })
    )
    .toBeLessThanOrEqual(1);
}

async function expectNoHorizontalOverflow(document: Locator) {
  await expect
    .poll(() =>
      document.evaluate((root) => root.scrollWidth - root.clientWidth)
    )
    .toBeLessThanOrEqual(1);
}

for (const width of [320, 390, 430]) {
  test(`Textarea fits a ${width}px canvas and mobile previews`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });

    for (const mode of [undefined, 'sandbox', 'fullscreen'] as const) {
      await test.step(mode ?? 'ordinary canvas', async () => {
        await page.goto(storyUrl(textareaStory, mode));
        const field = page.getByRole('textbox', { name: 'Notes', exact: true });
        await expect(field).toBeVisible();
        await expectWithinHorizontalViewport(
          page.locator('[data-slot="textarea-wrapper"]')
        );
        await expectNoHorizontalOverflow(page.locator('html'));

        // Enter enough text to exercise wrapping, rather than only the empty
        // placeholder that exposed the original clipped fixture.
        await field.fill(
          'A visit note with enough text to wrap onto multiple lines on a phone.'
        );
        await expect(field).toContainText('A visit note');
        await expectWithinHorizontalViewport(field);
        await expectNoHorizontalOverflow(page.locator('html'));
      });
    }
  });
}

test('the original manager iframe keeps the complete Notes field visible', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('https://ozwellapi.os.mieweb.org/**', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: '' })
  );
  await page.goto(`/?path=/story/${textareaStory}`);

  const canvas = page.frameLocator('#storybook-preview-iframe');
  await expect(
    canvas.getByRole('textbox', { name: 'Notes', exact: true })
  ).toBeVisible();
  await expectWithinHorizontalViewport(
    canvas.locator('[data-slot="textarea-wrapper"]')
  );
  await expectNoHorizontalOverflow(canvas.locator('html'));
});

// The manager can crop a fixed device preview even when the iframe alone
// looks correct. Check the controls before any interaction can scroll them in.
for (const [orientation, width, height] of [
  ['portrait', 390, 710],
  ['landscape', 844, 390],
] as const) {
  test(`MediaPlayer phone ${orientation} keeps the timeline in the visible canvas`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto(
      `/?path=/story/media-mediaplayer--overlay-controls-phone-${orientation}`
    );
    const canvas = page.frameLocator('#storybook-preview-iframe');
    const bar = canvas.locator('[data-slot="media-controls-bar"]');
    await expect(bar).toBeInViewport({ ratio: 1, timeout: 15000 });
    await expect(bar.getByRole('slider', { name: 'Seek' })).toBeEnabled();
    await expect(
      canvas.getByRole('link', { name: 'Open SuperChat Inbox' })
    ).toBeInViewport({ ratio: 1 });
    await expectNoHorizontalOverflow(canvas.locator('html'));
  });
}

test('desktop Textarea keeps its intended width and horizontal centering', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(storyUrl(textareaStory));
  await expect(
    page.getByRole('textbox', { name: 'Notes', exact: true })
  ).toBeVisible();
  await expect
    .poll(() =>
      page.locator('[data-slot="textarea-wrapper"]').evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return {
          width: Math.round(bounds.width),
          centered:
            Math.abs(bounds.left + bounds.width / 2 - innerWidth / 2) < 1,
        };
      })
    )
    .toEqual({ width: 384, centered: true });
});

test('shared containment preserves a fixture with a tighter width limit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(storyUrl('editors-textarearich-kerebron--with-variables'));
  const editor = page.getByRole('textbox', {
    name: 'Letter body',
    exact: true,
  });
  await expect(editor).toBeVisible();
  await expect
    .poll(() =>
      editor.evaluate((element) => element.getBoundingClientRect().width)
    )
    .toBeLessThanOrEqual(672);
});

test('fixed-width decorators and fixtures fit alongside an already responsive Input', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const examples = [
    { id: 'text-inputs-input--with-label', selector: 'input[type="email"]' },
    {
      id: 'media-audioplayer--default',
      selector: '[data-slot="audio-player"]',
    },
    { id: 'navigation-tabs--underline', selector: '[role="tablist"]' },
  ];

  for (const { id, selector } of examples) {
    await test.step(id, async () => {
      await page.goto(storyUrl(id));
      await expectWithinHorizontalViewport(page.locator(selector));
      await expectNoHorizontalOverflow(page.locator('html'));
    });
  }
});
