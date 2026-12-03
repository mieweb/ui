import { expect, test, type Page } from '@playwright/test';
import { checkA11y, injectAxe } from 'axe-playwright';
import { enterpriseHealthBrand } from '../../src/brands/enterprise-health';
import { workbenchLabels } from '../../src/components/EntitySearch/stories/workbenchLabels';

function openStory(page: Page, id: string, globals?: string) {
  const query = new URLSearchParams({
    id,
    viewMode: 'story',
    mobilePreview: 'fullscreen',
  });
  if (globals) query.set('globals', globals);
  return page.goto(`/iframe.html?${query}`);
}

async function waitForStoryPlay(page: Page, storyId: string) {
  // Storybook records this event after the story's own interactions finish.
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

async function expectThumbReach(page: Page, labels = workbenchLabels.en) {
  const controls = [
    page.getByRole('searchbox', { name: labels.search }),
    page.getByRole('combobox', { name: labels.source, exact: true }),
    page.getByRole('button', { name: labels.add }),
    page.getByRole('button', { name: labels.start, exact: true }),
  ];
  for (const control of controls) {
    await expect(control).toBeInViewport({ ratio: 1 });
    const bounds = await control.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const viewport = window.visualViewport;
      return {
        inLowerHalf:
          rect.top >=
            (viewport?.offsetTop ?? 0) +
              (viewport?.height ?? window.innerHeight) / 2 &&
          rect.bottom <=
            (viewport?.offsetTop ?? 0) +
              (viewport?.height ?? window.innerHeight) +
              1,
        usableTarget: rect.width >= 44 && rect.height >= 44,
      };
    });
    expect(bounds).toEqual({ inLowerHalf: true, usableTarget: true });
  }
}

for (const [width, height] of [
  [320, 568],
  [390, 844],
]) {
  test(`directory actions stay thumb-reachable before and after scrolling at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openStory(page, 'records-entity-search--mobile');
    const list = page.getByRole('list', { name: 'Search results' });
    await expect(
      list.getByRole('button', { name: /Darryl Philbin/ })
    ).toBeAttached();
    await expectThumbReach(page);
    const last = list.getByRole('button').last();
    await last.scrollIntoViewIfNeeded();
    expect(await list.evaluate((element) => element.scrollTop)).toBeGreaterThan(
      0
    );
    await expectThumbReach(page);
    await last.click();
    const detail = page.getByRole('dialog');
    await expect(detail).toBeVisible();
    await detail.getByRole('button', { name: 'Back to results' }).click();
    await expect(detail).toHaveCount(0);
  });
}

test('directory follows a panned phone keyboard viewport while searching', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openStory(page, 'records-entity-search--mobile');
  const search = page.getByRole('searchbox', { name: 'Search contacts' });
  await search.focus();
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    // Safari keeps the layout viewport tall and reports keyboard geometry here.
    Object.defineProperties(viewport, {
      height: { configurable: true, value: 412 },
      offsetTop: { configurable: true, value: 35 },
    });
    viewport.dispatchEvent(new Event('resize'));
    viewport.dispatchEvent(new Event('scroll'));
  });
  await expect
    .poll(() =>
      page.getByRole('main').evaluate((el) => el.getBoundingClientRect().height)
    )
    .toBe(412);
  await expectThumbReach(page);
  await expect(search).toBeFocused();
  await search.fill('Phil');
  await expect(page.getByRole('button', { name: /Phil Dunphy/ })).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Darryl Philbin/ })
  ).toBeVisible();
  const main = await page.getByRole('main').boundingBox();
  expect(main?.y).toBe(35);
});

test('Arabic dark EHR keeps its full Add label and thumb-reachable controls at 320px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openStory(
    page,
    'records-entity-search--mobile',
    'locale:ar;direction:rtl;theme:dark;brand:enterprise-health'
  );
  const root = page.locator('html');
  await expect(root).toHaveAttribute('lang', 'ar');
  await expect(root).toHaveAttribute('dir', 'rtl');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  expect(
    await root.evaluate((el) =>
      getComputedStyle(el).getPropertyValue('--mieweb-primary-500').trim()
    )
  ).toBe(enterpriseHealthBrand.colors.primary[500]);
  await expect(page.getByRole('main')).toHaveCSS('direction', 'rtl');
  await expectThumbReach(page, workbenchLabels.ar);
  expect(await root.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true
  );

  const add = page.getByRole('button', {
    name: 'إضافة جهة اتصال محلية',
    exact: true,
  });
  const label = add.getByText('إضافة جهة اتصال محلية', { exact: true });
  await expect(label).toBeVisible();
  // A truncated label still supplies the full accessible name. Measure each visible line.
  const fits = await label.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const box = el.getBoundingClientRect();
    return Array.from(range.getClientRects()).every(
      (line) =>
        line.left >= box.left - 1 &&
        line.right <= box.right + 1 &&
        line.top >= box.top - 1 &&
        line.bottom <= box.bottom + 1
    );
  });
  expect(fits).toBe(true);
  await add.click();
  await expect(
    page.getByRole('dialog', { name: workbenchLabels.ar.add })
  ).toBeVisible();
});

test('an open protected chart replaces the exact birth date with age when its reveal expires', async ({
  page,
}) => {
  await page.clock.install();
  const story = 'records-entity-search--ordinary-reveal';
  await openStory(page, story);
  await waitForStoryPlay(page, story);
  const maskedCard = page.getByRole('dialog', { name: 'Dou••• H.' });
  await expect(maskedCard).toContainText(/Age\s*48/);
  await maskedCard.getByRole('button', { name: 'Unmask' }).click();
  const visibleCard = page.getByRole('dialog', { name: 'Doug Horner' });
  await expect(
    visibleCard.getByText('March 14, 1978', { exact: true })
  ).toBeVisible();
  const results = page.getByRole('list', { name: 'Search results' });
  await expect(
    results.getByRole('button', { name: /Doug Horner/ })
  ).toContainText('Mar 14, 1978');

  await page.clock.fastForward(5 * 60_000 + 1);
  await expect(maskedCard).toContainText(/Age\s*48/);
  await expect(
    results.getByRole('button', { name: /Dou••• H\./ })
  ).toContainText(/Age\s*48/);
  // Verify the date is gone from text, accessible labels, and machine-readable date attributes.
  const host = page.getByRole('main');
  await expect(host).not.toContainText(/Date of birth|1978/);
  expect(await host.innerHTML()).not.toContain('1978-03-14');
});

test('connected phone keeps local queries on device and receives only the permitted protected row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const storyId = 'records-entity-search-device--connected-device';
  await openStory(page, storyId);
  await waitForStoryPlay(page, storyId);
  const source = page.getByRole('combobox', { name: 'Directory', exact: true });
  const search = page.getByRole('searchbox', { name: 'Search contacts' });
  await expect(source).toHaveValue('all');
  await expect(search).toHaveValue('');
  // Wait for the final All response before counting requests for Local.
  const results = page.getByRole('list', { name: 'Search results' });
  await expect(
    results.getByRole('button', { name: /Dou••• H\./ })
  ).toBeVisible();
  await expect(results).toHaveAttribute('aria-busy', 'false');
  const remoteQueries: string[] = [];
  page.on('request', (request) => {
    if (/\/api\/entity-search\/[^/]+\/search$/.test(request.url()))
      remoteQueries.push(request.postDataJSON().q);
  });
  await source.selectOption('local');
  await search.fill('Geller');
  await expect(
    page.getByRole('button', { name: /Monica Geller/ })
  ).toBeVisible();
  await search.fill('Patel');
  await expect(
    page.getByText('No matching contacts', { exact: true })
  ).toBeVisible();
  expect(remoteQueries).toEqual([]);

  await source.selectOption('protected');
  await page.getByRole('button', { name: 'Break Glass', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Break Glass' });
  await expect(dialog).toBeVisible();
  // The dialog uses a portal outside #storybook-root.
  await injectAxe(page);
  await checkA11y(page, '[role="dialog"]');
  await dialog
    .getByRole('textbox', { name: 'Reason for access' })
    .fill('Synthetic care coordination test');
  const [searchResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith('/protected/search') &&
        Boolean(response.request().headers()['x-break-glass-session'])
    ),
    dialog.getByRole('button', { name: 'Confirm Break Glass' }).click(),
  ]);
  const allowed = await searchResponse.json();
  expect(allowed).toEqual({
    items: [
      {
        ref: expect.any(String),
        source: 'protected',
        kind: 'person',
        state: 'masked',
        label: 'Ale••• P.',
        age: 36,
        expiresAt: expect.any(String),
      },
    ],
  });
  const masked = page.getByRole('button', { name: /Ale••• P\./ });
  await expect(masked).toBeVisible();
  await expect(page.getByRole('button', { name: /Alex Patel/i })).toHaveCount(
    0
  );
  await page.getByRole('button', { name: 'End Break Glass' }).click();
  await expect(
    page.getByText('No matching contacts', { exact: true })
  ).toBeVisible();
  await expect(masked).toHaveCount(0);
  await expect(search).toHaveValue('Patel');

  const selector = searchResponse.request().headers()['x-break-glass-session'];
  const statuses = await page.evaluate(
    async ({ ref, selector }) => {
      const path =
        '/api/entity-search/protected/entities/' + encodeURIComponent(ref);
      const stale = await fetch(path, {
        headers: { 'X-Break-Glass-Session': selector },
      });
      const ordinary = await fetch(path);
      return [stale.status, ordinary.status];
    },
    { ref: allowed.items[0].ref as string, selector }
  );
  expect(statuses).toEqual([403, 404]);
});
