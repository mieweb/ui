import { expect, type Locator, type Page } from '@playwright/test';

export async function expectArrowRightToScroll(region: Locator) {
  await expect(region).toBeFocused();
  const scrollLeft = () => region.evaluate((element) => element.scrollLeft);
  const start = await scrollLeft();
  const { keyboard } = region.page();
  // WebKit starts scrolling while the key is held. Release it once the region moves.
  await keyboard.down('ArrowRight');
  try {
    await expect.poll(scrollLeft).toBeGreaterThan(start);
  } finally {
    await keyboard.up('ArrowRight');
  }
}

// Helper to navigate to a story and wait for it to render
export async function gotoStory(
  page: Page,
  storyId: string,
  { globals, args }: { globals?: string; args?: string } = {}
) {
  // Storybook shows the rich ChatComposer input by default; these tests pin
  // the package default (the textarea) unless a test asks otherwise.
  const allGlobals = [
    globals,
    !globals?.includes('composerEditor:') && 'composerEditor:plain',
  ]
    .filter(Boolean)
    .join(';');
  // Navigate to the story iframe
  await page.goto(
    `/iframe.html?id=${storyId}&viewMode=story&globals=${allGlobals}${
      args ? `&args=${args}` : ''
    }`
  );

  // Wait for either success or error state
  const result = await page.waitForFunction(
    () => {
      const body = document.body;
      const root = document.querySelector('#storybook-root');
      // Success: main is showing and root has content
      if (
        body?.classList.contains('sb-show-main') &&
        root &&
        root.children.length > 0
      ) {
        return 'success';
      }
      // Error: no preview is showing
      if (
        body?.classList.contains('sb-show-nopreview') ||
        body?.classList.contains('sb-show-errordisplay')
      ) {
        return 'error';
      }
      return false;
    },
    { timeout: 20000 }
  );

  const status = await result.jsonValue();
  if (status === 'error') {
    throw new Error(
      `Story '${storyId}' failed to render - check if the story exists`
    );
  }

  // Additional delay for any animations/renders
  await page.waitForTimeout(500);
}

// Guard against a silent globals failure: a "RTL" snapshot taken while the
// document never left LTR would pass forever without testing anything.
export async function expectDocumentDirection(
  page: Page,
  direction: 'ltr' | 'rtl'
) {
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.body).direction))
    .toBe(direction);
}
