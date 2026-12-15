import { expect, type Locator, type Page } from '@playwright/test';

// Mobile WebKit reserves plain Tab for text entry. Alt+Tab visits links and buttons.
export function tabThroughControls(page: Page, browserName: string) {
  return page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
}

export async function waitForStoryPlay(page: Page, storyId: string) {
  // Storybook records this event after interactions and the automatic accessibility audit finish.
  const playStatus = await page.waitForFunction((id) => {
    const preview = window as Window & {
      __STORYBOOK_ADDONS_CHANNEL__?: {
        last(event: string): { storyId: string; status: string }[] | undefined;
      };
    };
    const finished =
      preview.__STORYBOOK_ADDONS_CHANNEL__?.last('storyFinished')?.[0];
    return finished?.storyId === id && finished.status;
  }, storyId);
  expect(await playStatus.jsonValue()).toBe('success');
}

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

/** Mobile Safari preserves layout viewport height and reports keyboard geometry through visualViewport. */
export async function setKeyboardViewport(
  page: Page,
  geometry: { height: number; offsetTop: number }
) {
  await page.evaluate(({ height, offsetTop }) => {
    const viewport = window.visualViewport!;
    Object.defineProperties(viewport, {
      height: { configurable: true, value: height },
      offsetTop: { configurable: true, value: offsetTop },
    });
    viewport.dispatchEvent(new Event('resize'));
    viewport.dispatchEvent(new Event('scroll'));
  }, geometry);
}
