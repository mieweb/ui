import { expect, test, type Page } from '@playwright/test';
import { checkA11y, injectAxe } from 'axe-playwright';
import { setKeyboardViewport } from './helpers';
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
  for (const control of controls) {
    await expect(control).toBeInViewport({ ratio: 1 });
  }
  const bar = page.locator('[data-slot="entity-search-bar"]');
  // Read the controls and their RTL container in one layout frame.
  const { boxes, field, viewport } = await bar.evaluate(
    (container, buttons) => ({
      field: container.getBoundingClientRect().toJSON(),
      boxes: buttons.map((control) => control.getBoundingClientRect().toJSON()),
      viewport: {
        width: window.visualViewport?.width ?? window.innerWidth,
        height: window.visualViewport?.height ?? window.innerHeight,
        top: window.visualViewport?.offsetTop ?? 0,
      },
    }),
    await Promise.all(controls.map((control) => control.elementHandle()))
  );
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

test('entity search previews have no automatic interaction scripts', async ({
  request,
}) => {
  const response = await request.get('/index.json');
  expect(response.ok()).toBe(true);
  const index: { entries: Record<string, { type: string; tags: string[] }> } =
    await response.json();
  const stories = Object.entries(index.entries).filter(
    ([id, entry]) =>
      entry.type === 'story' && /^records-entity-search(?:-device)?--/.test(id)
  );
  expect(stories.length).toBeGreaterThan(0);
  expect(
    stories
      .filter(([, entry]) => entry.tags.includes('play-fn'))
      .map(([id]) => id)
  ).toEqual([]);
});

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
    // At 320px a font swap can unwrap a line once the last result comes
    // into view. Measure menu behavior after that layout has settled.
    await page.evaluate(() => document.fonts.ready);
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
  await setKeyboardViewport(page, { height: 412, offsetTop: 35 });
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
      const search = page.getByRole('searchbox', { name: 'Search contacts' });
      await search.fill(scenario.query);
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
  await page.getByRole('button', { name: /Dou••• H\./ }).click();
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
  await expect(masked).toContainText(/Age\s*36/);
  await masked.click();
  const card = page.getByRole('dialog', { name: 'Ale••• P.' });
  await expect(card).toContainText(/Age\s*36/);
  await expect(card.getByRole('button', { name: 'Unmask' })).toHaveCount(0);
  await expect(card).not.toContainText(/Date of birth|1990/);
  expect(await card.innerHTML()).not.toContain('1990-08-21');
  await card.getByRole('button', { name: 'Back to results' }).click();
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

test('device bookmarks follow permission changes, preserve the search and stay on device', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/entity-search/'))
      calls.push(request.url());
  });
  await openStory(page, 'records-entity-search-device--device-address-book');
  const copy = workbenchLabels.en;
  const search = page.getByRole('searchbox', { name: copy.search });
  const monica = page.getByRole('button', { name: /Monica Geller/ });
  const card = page.getByRole('dialog', { name: 'Monica Geller' });
  await expect(page.getByText(copy.permissionHint)).toBeVisible();
  await expect(search).toHaveValue('');
  await expect(monica).toHaveCount(0);

  const options = await openOptions(page);
  const permission = options.getByRole('combobox', { name: copy.access });
  const directory = options.getByRole('combobox', { name: copy.source });
  await expect(permission).toHaveValue('prompt');
  await permission.selectOption('full');
  await page.keyboard.press('Escape');
  for (const name of ['Rachel Green', 'Monica Geller', 'Joey Tribbiani']) {
    await expect(
      page.getByRole('button', { name: new RegExp(name) })
    ).toBeVisible();
  }
  await search.fill('Geller');
  await monica.click();
  await expect(card.getByText('monica.geller@example.com')).toBeVisible();
  await expect
    .poll(() =>
      card
        .locator('img')
        .evaluate((image: HTMLImageElement) => image.naturalWidth)
    )
    .toBeGreaterThan(0);
  await card.getByRole('button', { name: copy.bookmark }).click();
  await card.getByRole('button', { name: copy.close }).click();

  await openOptions(page);
  await permission.selectOption('rachel');
  await directory.selectOption('saved');
  await expect(options).toHaveCount(0);
  await expect(page.getByText(copy.empty, { exact: true })).toBeVisible();
  await expect(monica).toHaveCount(0);
  await openOptions(page);
  await permission.selectOption('rachel-monica');
  await expect(monica).toBeVisible();
  await permission.selectOption('denied');
  await expect(directory).toHaveValue('saved');
  await expect(options.getByRole('button', { name: copy.start })).toHaveCount(
    0
  );
  await expect(page.getByRole('button', { name: copy.add })).toBeEnabled();
  await expect(page.getByText(copy.deniedHint)).toBeVisible();
  await expect(page.getByText(copy.empty, { exact: true })).toBeVisible();
  await expect(monica).toHaveCount(0);

  await permission.selectOption('full');
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('button', { name: copy.moreOptions })
  ).toBeFocused();
  await expect(search).toHaveValue('Geller');
  await monica.click();
  await expect(card.getByRole('button', { name: copy.forget })).toBeVisible();
  expect(calls).toEqual([]);
});
