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
  return page.goto(`/iframe.html?${query}`, { waitUntil: 'domcontentloaded' });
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

async function openOptions(page: Page, labels = workbenchLabels.en) {
  const more = page.getByRole('button', {
    name: labels.moreOptions,
    exact: true,
  });
  await more.click();
  const group = page.getByRole('group', {
    name: labels.moreOptions,
    exact: true,
  });
  await expect(group).toBeVisible();
  return group;
}

async function expectThumbReach(page: Page, labels = workbenchLabels.en) {
  const controls = [
    page.getByRole('searchbox', { name: labels.search }),
    page.getByRole('button', { name: labels.add }),
    page.getByRole('button', { name: labels.moreOptions, exact: true }),
  ];
  const boxes = await Promise.all(
    controls.map(async (control) => {
      await expect(control).toBeInViewport({ ratio: 1 });
      const rect = await control.boundingBox();
      if (!rect) throw new Error('Missing directory control bounds');
      return rect;
    })
  );
  const viewport = await page.evaluate(() => ({
    width: window.visualViewport?.width ?? window.innerWidth,
    height: window.visualViewport?.height ?? window.innerHeight,
    top: window.visualViewport?.offsetTop ?? 0,
  }));
  for (const box of boxes) {
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.y).toBeGreaterThanOrEqual(viewport.top + viewport.height / 2);
    expect(box.y + box.height).toBeLessThanOrEqual(
      viewport.top + viewport.height + 1
    );
    // The input and both icon buttons share one centerline.
    expect(
      Math.abs(box.y + box.height / 2 - boxes[0].y - boxes[0].height / 2)
    ).toBeLessThan(2);
  }
  const field = await page
    .locator('[data-slot="entity-search-bar"]')
    .boundingBox();
  if (!field) throw new Error('Missing phone search bar');
  expect(field.width).toBeGreaterThanOrEqual(viewport.width - 32);
  for (const box of boxes) {
    expect(box.x).toBeGreaterThanOrEqual(field.x);
    expect(box.x + box.width).toBeLessThanOrEqual(field.x + field.width);
  }
  await expect(
    page.getByRole('combobox', { name: labels.source, exact: true })
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: labels.start, exact: true })
  ).toHaveCount(0);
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
    const more = page.getByRole('button', { name: 'More options' });
    const scrollTop = await list.evaluate((el) => el.scrollTop);
    await more.focus();
    await more.press('Enter');
    const panel = page.getByRole('group', { name: 'More options' });
    await expect(panel).toBeVisible();
    await expect(
      panel.getByRole('combobox', { name: 'Directory' })
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(more).toBeFocused();
    expect(await list.evaluate((el) => el.scrollTop)).toBe(scrollTop);
    await more.click();
    await page.getByRole('heading', { name: 'EHR directory' }).click();
    await expect(panel).toHaveCount(0);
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
  const options = await openOptions(page);
  await options
    .getByRole('combobox', { name: 'Directory' })
    .selectOption('corporate');
  await expect(options).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'More options' })
  ).toBeFocused();
  await expect(search).toHaveValue('Phil');
  await expect(
    page
      .locator('[data-slot="entity-search-summary"]')
      .getByText('Corporate', { exact: true })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Phil Dunphy/ })).toHaveCount(
    0
  );
  await expect(
    page.getByRole('button', { name: /Darryl Philbin/ })
  ).toBeVisible();
  const main = await page.getByRole('main').boundingBox();
  expect(main?.y).toBe(35);
});

test('Arabic dark EHR exposes named Add and More options within one thumb-reachable row at 320px', async ({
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
  const rtlOptions = await openOptions(page, workbenchLabels.ar);
  await expect(
    rtlOptions.getByRole('combobox', { name: workbenchLabels.ar.source })
  ).toBeVisible();
  await expect(
    rtlOptions.getByRole('button', { name: workbenchLabels.ar.start })
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('button', { name: workbenchLabels.ar.moreOptions })
  ).toBeFocused();
  await add.click();
  const dialog = page.getByRole('dialog', { name: workbenchLabels.ar.add });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: workbenchLabels.ar.cancel }).click();
  await expect(add).toBeFocused();
});

test('desktop directory applies a source directly and keeps session access in the toolbar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  const id = 'records-entity-search--web-ehr';
  await openStory(page, id);
  await waitForStoryPlay(page, id);
  const sources = page.getByRole('radiogroup', { name: 'Directory' });
  await expect(
    sources.getByRole('radio', { name: 'All', exact: true })
  ).toBeChecked();
  await expect(page.getByRole('button', { name: 'More options' })).toHaveCount(
    0
  );
  await expect(
    page.getByRole('button', { name: 'Add local contact' })
  ).toHaveCount(1);
  const search = page.getByRole('searchbox', { name: 'Search contacts' });
  await search.fill('Horner');
  await sources.getByRole('radio', { name: 'Protected', exact: true }).click();
  await expect(
    sources.getByRole('radio', { name: 'Protected', exact: true })
  ).toBeChecked();
  await expect(search).toHaveValue('Horner');
  await expect(page.getByRole('button', { name: /Dou••• H\./ })).toBeVisible();
  const start = page.getByRole('button', { name: 'Break Glass', exact: true });
  await expect(start).toHaveCount(1);
  await start.click();
  const prompt = page.getByRole('dialog', { name: 'Break Glass' });
  await expect(
    prompt.getByRole('button', { name: 'Confirm Break Glass' })
  ).toBeDisabled();
  await prompt.getByRole('button', { name: 'Cancel' }).click();
  await expect(prompt).toHaveCount(0);
  await expect(start).toBeFocused();
});

for (const scenario of [
  {
    name: 'EHR',
    id: 'records-entity-search--web-ehr',
    width: 1140,
    query: 'Phil',
    match: 'Darryl Philbin',
  },
  {
    name: 'connected phone',
    id: 'records-entity-search-device--connected-device',
    width: 390,
    query: 'Geller',
    match: 'Monica Geller',
  },
]) {
  test(
    scenario.name +
      ' lets a reviewer type on first render without a scripted interruption',
    async ({ page }) => {
      await page.setViewportSize({ width: scenario.width, height: 800 });
      await openStory(page, scenario.id);
      // Start at the first accessible input, before waiting for any play function.
      const search = page.getByRole('searchbox', { name: 'Search contacts' });
      await search.fill(scenario.query);
      await waitForStoryPlay(page, scenario.id);
      await expect(
        page.getByRole('button', { name: new RegExp(scenario.match) })
      ).toBeVisible();
      await expect(search).toHaveValue(scenario.query);
      await expect(search).toBeFocused();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(
        page.getByRole('status', { name: 'Break Glass' })
      ).toHaveCount(0);
    }
  );
}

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
  const search = page.getByRole('searchbox', { name: 'Search contacts' });
  const initialOptions = await openOptions(page);
  await expect(
    initialOptions.getByRole('combobox', { name: 'Directory', exact: true })
  ).toHaveValue('all');
  await expect(
    initialOptions.getByRole('combobox', { name: 'Device contacts access' })
  ).toHaveValue('full');
  await page.keyboard.press('Escape');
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
  const localOptions = await openOptions(page);
  await localOptions
    .getByRole('combobox', { name: 'Directory' })
    .selectOption('local');
  await expect(localOptions).toHaveCount(0);
  await search.fill('Geller');
  await expect(
    page.getByRole('button', { name: /Monica Geller/ })
  ).toBeVisible();
  await search.fill('Patel');
  await expect(
    page.getByText('No matching contacts', { exact: true })
  ).toBeVisible();
  expect(remoteQueries).toEqual([]);
  await expect(
    page
      .locator('[data-slot="entity-search-summary"]')
      .getByText('On device', { exact: true })
  ).toBeVisible();

  const sources = await openOptions(page);
  await sources
    .getByRole('combobox', { name: 'Directory' })
    .selectOption('protected');
  await expect(sources).toHaveCount(0);
  const access = await openOptions(page);
  await access
    .getByRole('button', { name: 'Break Glass', exact: true })
    .click();
  await expect(access).toHaveCount(0);
  const dialog = page.getByRole('dialog', { name: 'Break Glass' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(
    page.getByRole('button', { name: 'More options' })
  ).toBeFocused();
  const retry = await openOptions(page);
  await retry.getByRole('button', { name: 'Break Glass', exact: true }).click();
  await expect(dialog).toBeVisible();
  // The confirmation form must remain accessible after the disclosure closes.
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
  await expect(
    page.getByRole('status').filter({ hasText: 'Granted scope' })
  ).toContainText('Break Glass');
  const endOptions = await openOptions(page);
  await endOptions.getByRole('button', { name: 'End Break Glass' }).click();
  await expect(endOptions).toHaveCount(0);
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

test('on-device address book changes permission in the phone menu and keeps searches local', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/entity-search/'))
      calls.push(request.url());
  });
  const story = 'records-entity-search-device--device-address-book';
  await openStory(page, story);
  await waitForStoryPlay(page, story);
  const search = page.getByRole('searchbox', { name: 'Search contacts' });
  await search.fill('Monica');
  await expect(
    page.getByRole('button', { name: /Monica Geller/ })
  ).toBeVisible();
  const group = await openOptions(page);
  const permission = group.getByRole('combobox', {
    name: 'Device contacts access',
  });
  await permission.selectOption('denied');
  await expect(group).toBeVisible();
  await expect(group.getByRole('button', { name: 'Break Glass' })).toHaveCount(
    0
  );
  await expect(
    page.getByRole('button', { name: 'Add local contact' })
  ).toHaveCount(0);
  await expect(
    page.getByText('No matching contacts', { exact: true })
  ).toBeVisible();
  await permission.selectOption('full');
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('button', { name: 'More options' })
  ).toBeFocused();
  await expect(search).toHaveValue('Monica');
  await expect(
    page.getByRole('button', { name: /Monica Geller/ })
  ).toBeVisible();
  expect(calls).toEqual([]);
});
