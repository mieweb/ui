import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkA11y, injectAxe } from 'axe-playwright';
import type { EntitySearchPage } from '../../src/components/EntitySearch';
import { setKeyboardViewport, waitForStoryPlay } from './helpers';
import { workbenchLabels } from '../../src/components/EntitySearch/stories/workbenchLabels';

type PickerStory = 'playground' | 'chart-field-in-a-form';

async function openPicker(page: Page, story: PickerStory, globals?: string) {
  const query = new URLSearchParams({
    id: 'records-entity-search--' + story,
    viewMode: 'story',
  });
  if (globals) query.set('globals', globals);
  await page.goto(`/iframe.html?${query}`, { waitUntil: 'domcontentloaded' });
}

async function openForm(page: Page, globals?: string) {
  await openPicker(page, 'chart-field-in-a-form', globals);
  return page.getByRole('form');
}

function formValues(form: Locator) {
  return form.evaluate((element) =>
    Object.fromEntries(new FormData(element as HTMLFormElement))
  );
}

function resultRow(page: Page, name: RegExp) {
  return page.getByRole('grid').getByRole('row', { name });
}

function resultChoice(page: Page, name: RegExp) {
  return resultRow(page, name).getByRole('button', { name });
}

test('a blank chart field stays quiet and keyboard selection leaves the form unsubmitted', async ({
  page,
}) => {
  const requestedQueries: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/search') && request.method() === 'POST')
      requestedQueries.push(request.postDataJSON().q);
  });
  const form = await openForm(page);
  const chart = form.getByRole('combobox', { name: 'Chart', exact: true });
  const reason = form.getByRole('textbox', { name: 'Encounter reason' });
  const save = form.getByRole('button', { name: 'Save encounter' });
  const confirmation = form.getByText('Encounter saved.', { exact: true });
  await expect(form).toHaveAccessibleName('Encounter details');
  await expect(chart).toHaveValue('');
  await reason.fill('Follow-up after the visit');
  await chart.focus();
  await chart.fill('   ');
  await chart.press('ArrowDown');
  await expect(chart).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('grid')).toHaveCount(0);
  await expect(
    form.getByText(/no (matching contacts|matches)|\d+ results/i)
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'More options' })
  ).toHaveAttribute('aria-expanded', 'false');
  expect(requestedQueries).toEqual([]);

  const corporateResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith('/corporate/search') &&
      response.request().postDataJSON().q === 'Darryl'
  );
  await chart.fill('Darryl');
  const { items } = await (await corporateResponse).json();
  const match = items.find(
    (item: { label: string }) => item.label === 'Darryl Philbin'
  );
  const option = resultChoice(page, /Darryl Philbin/);
  await expect(option).toBeVisible();
  const identityCell = resultRow(page, /Darryl Philbin/)
    .getByRole('gridcell')
    .first();
  await expect(identityCell).toHaveAttribute('id', /.+/);
  await expect(chart).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('grid')).toHaveAttribute(
    'id',
    (await chart.getAttribute('aria-controls'))!
  );
  await waitForStoryPlay(page, 'records-entity-search--chart-field-in-a-form');
  await injectAxe(page);
  await checkA11y(page, 'form, [role="grid"]');
  await chart.press('ArrowDown');
  await expect(chart).toBeFocused();
  await expect(chart).toHaveAttribute(
    'aria-activedescendant',
    (await identityCell.getAttribute('id'))!
  );
  await chart.press('Enter');
  await expect(chart).toHaveValue('Darryl Philbin');
  await expect(page.getByRole('grid')).toHaveCount(0);
  await expect(confirmation).toHaveCount(0);
  await expect(form.getByText('Choose a chart from the results.')).toHaveCount(
    0
  );
  await expect(reason).toHaveValue('Follow-up after the visit');
  expect(await formValues(form)).toMatchObject({
    'chart.source': 'corporate',
    'chart.ref': match.ref,
    reason: 'Follow-up after the visit',
  });
  await save.click();
  await expect(confirmation).toBeVisible();
  expect(requestedQueries.some((query) => !query.trim())).toBe(false);
});

test('editing or clearing a chart drops its reference and preserves sibling fields', async ({
  page,
}) => {
  const form = await openForm(page);
  const chart = form.getByRole('combobox', { name: 'Chart', exact: true });
  const reason = form.getByRole('textbox', { name: 'Encounter reason' });
  await reason.fill('Care planning');
  await chart.fill('Horner');
  const masked = resultChoice(page, /Dou••• H\./);
  await expect(masked).toBeVisible();
  await expect(masked).toContainText('48');
  const withheldIdentity =
    /Doug Horner|1978-03-14|doug\.horner@|protected-001/i;
  expect(await masked.evaluate((element) => element.outerHTML)).not.toMatch(
    withheldIdentity
  );
  await masked.click();
  await expect(chart).toHaveValue('Dou••• H.');
  const selected = await formValues(form);
  expect(selected).toMatchObject({
    'chart.source': 'protected',
    'chart.ref': expect.any(String),
  });
  expect(await form.innerHTML()).not.toMatch(withheldIdentity);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await chart.fill('not-a-chart');
  expect(await formValues(form)).not.toHaveProperty(['chart.ref']);
  expect(await formValues(form)).not.toHaveProperty(['chart.source']);
  await expect(page.getByText(/no (matching contacts|matches)/i)).toBeVisible();
  await chart.press('Enter');
  await expect(page.getByRole('grid')).toHaveCount(0);
  await expect(form.getByText('Encounter saved.', { exact: true })).toHaveCount(
    0
  );
  const chooseChart = form.getByText('Choose a chart from the results.');
  await expect(chooseChart).toHaveCount(0);
  await form.getByRole('button', { name: 'Save encounter' }).click();
  await expect(chooseChart).toBeVisible();

  await chart.fill('Darryl');
  await resultChoice(page, /Darryl Philbin/).click();
  expect(await formValues(form)).toMatchObject({ 'chart.source': 'corporate' });
  const bar = pickerBar(page);
  await bar.openFirst('Break Glass');
  await bar.group
    .getByRole('button', { name: 'Clear chart', exact: true })
    .click();
  await expect(chart).toHaveValue('');
  await expect(page.getByRole('grid')).toHaveCount(0);
  expect(await formValues(form)).toEqual({ reason: 'Care planning' });
  await expect(reason).toHaveValue('Care planning');
});

async function delayProviderResponse(
  page: Page,
  match: { path: string; query?: string }
) {
  type DelayedResponse = {
    phase: 'ready' | 'held' | 'returned';
    release?: () => void;
  };
  type TestWindow = Window & { delayedChartResponse: DelayedResponse };
  await page.evaluate((match) => {
    const gate: DelayedResponse = { phase: 'ready' };
    (window as TestWindow).delayedChartResponse = gate;
    const wait = new Promise<void>((resolve) => {
      gate.release = resolve;
    });
    const realFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (
        request.method !== 'POST' ||
        !request.url.endsWith(match.path) ||
        (match.query !== undefined &&
          (await request.clone().json()).q !== match.query)
      )
        return realFetch(input, init);
      // Keep the actual provider response and model a transport which completes after cancellation.
      const response = await realFetch(request, {
        signal: new AbortController().signal,
      });
      const body = await response.text();
      gate.phase = 'held';
      await wait;
      gate.phase = 'returned';
      return new Response(body, {
        status: response.status,
        headers: response.headers,
      });
    };
  }, match);
  return {
    held: () =>
      page.waitForFunction(
        () => (window as TestWindow).delayedChartResponse.phase === 'held'
      ),
    release: async () => {
      await page.evaluate(() =>
        (window as TestWindow).delayedChartResponse.release?.()
      );
      await page.waitForFunction(
        () => (window as TestWindow).delayedChartResponse.phase === 'returned'
      );
      // Let the resumed fetch's promise handlers and the resulting React render complete.
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          )
      );
    },
  };
}

test('late results for a previous query cannot replace the current suggestions', async ({
  page,
}) => {
  const form = await openForm(page);
  const chart = form.getByRole('combobox', { name: 'Chart', exact: true });
  await expect(chart).toBeVisible();
  const delayed = await delayProviderResponse(page, {
    path: '/corporate/search',
    query: 'Darryl',
  });
  await chart.fill('Darryl');
  await delayed.held();
  await chart.fill('Horner');
  await expect(resultChoice(page, /Dou••• H\./)).toBeVisible();
  await delayed.release();
  await expect(chart).toHaveValue('Horner');
  await expect(resultChoice(page, /Darryl Philbin/)).toHaveCount(0);
  await resultChoice(page, /Dou••• H\./).click();
  expect(await formValues(form)).toMatchObject({ 'chart.source': 'protected' });
});

test('the Arabic chart picker stays within a narrow viewport and dismisses without selecting', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const form = await openForm(page, 'locale:ar;direction:rtl');
  const chart = form.getByRole('combobox', { name: 'الملف', exact: true });
  const bar = pickerBar(page, workbenchLabels.ar);
  await expectEmbeddedBar(bar, true, 'rtl');
  await bar.openFirst(workbenchLabels.ar.start);
  await page.keyboard.press('Escape');
  await expect(bar.more).toBeFocused();
  await expect(bar.group).toHaveCount(0);
  await chart.fill('Darryl');
  const option = resultChoice(page, /Darryl Philbin/);
  await expect(option).toBeInViewport({ ratio: 1 });
  const list = page.getByRole('grid');
  const box = await list.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  await expect(form).toHaveCSS('direction', 'rtl');
  await expect(list).toHaveCSS('direction', 'rtl');
  await chart.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(chart).toBeFocused();
  await expect(chart).toHaveValue('Darryl');
  expect(await formValues(form)).not.toHaveProperty(['chart.ref']);
  await chart.fill('Horner');
  const masked = resultRow(page, /Dou••• H\./);
  const cell = masked.getByRole('gridcell').filter({
    has: page.getByRole('button', {
      name: workbenchLabels.ar.unmask,
      exact: true,
    }),
  });
  await expect(cell).toBeVisible();
  await chart.press('ArrowDown');
  await chart.press('ArrowLeft');
  await expect(chart).toHaveAttribute(
    'aria-activedescendant',
    (await cell.getAttribute('id'))!
  );
  await chart.press('Enter');
  await expect(resultChoice(page, /Doug Horner/)).toBeVisible();
  await expect(chart).toBeFocused();
  await chart.press('Tab');
  await expect(list).toHaveCount(0);
  await expect(chart).not.toBeFocused();
  await expect(chart).toHaveValue('Horner');
  expect(await formValues(form)).not.toHaveProperty(['chart.ref']);
});

test('long chart suggestions scroll and stay above a panned phone keyboard', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const form = await openForm(page);
  const chart = form.getByRole('combobox', { name: 'Chart', exact: true });
  await chart.fill('patient');
  const list = page.getByRole('grid');
  const last = list.getByRole('row').last();
  await expect(last).toBeAttached();
  const keyboard = { offsetTop: 35, height: 377 };
  await setKeyboardViewport(page, keyboard);
  const keyboardTop = keyboard.offsetTop + keyboard.height;
  await expect
    .poll(() => list.evaluate((el) => el.getBoundingClientRect().bottom))
    .toBeLessThanOrEqual(keyboardTop);
  expect((await list.boundingBox())!.y).toBeGreaterThanOrEqual(
    keyboard.offsetTop
  );
  expect(await list.evaluate((el) => el.scrollHeight)).toBeGreaterThan(
    await list.evaluate((el) => el.clientHeight)
  );

  await chart.press('ArrowUp');
  await expect(chart).toHaveAttribute(
    'aria-activedescendant',
    (await last.getByRole('gridcell').first().getAttribute('id'))!
  );
  await expect
    .poll(() => list.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
  expect(
    await last.evaluate((el) => el.getBoundingClientRect().bottom)
  ).toBeLessThanOrEqual(keyboardTop + 1);
  const label = await last
    .locator('[data-slot="entity-search-name"] bdi')
    .innerText();
  await chart.press('Enter');
  await expect(chart).toHaveValue(label);
  await expect(list).toHaveCount(0);
  expect(await formValues(form)).toMatchObject({
    'chart.source': 'protected',
    'chart.ref': expect.any(String),
  });
});

const pickerStories = ['playground', 'chart-field-in-a-form'] as const;

function pickerBar(page: Page, copy = workbenchLabels.en) {
  const field = page.locator('[data-slot="entity-search-bar"]');
  const chart = field.getByRole('combobox', { name: copy.chart, exact: true });
  const add = field.getByRole('button', { name: copy.add, exact: true });
  const more = field.getByRole('button', {
    name: copy.moreOptions,
    exact: true,
  });
  const group = page.getByRole('group', {
    name: copy.moreOptions,
    exact: true,
  });
  async function openFirst(name: string) {
    await more.click();
    await expect(group).toBeVisible();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(group).toHaveAttribute(
      'id',
      (await more.getAttribute('aria-controls'))!
    );
    const first = group.getByRole('button').first();
    await expect(first).toHaveAccessibleName(name);
    return first;
  }
  return { field, chart, add, more, group, openFirst };
}

async function expectEmbeddedBar(
  bar: ReturnType<typeof pickerBar>,
  mobile: boolean,
  dir = 'ltr'
) {
  await expect(bar.field).toHaveCount(1);
  await expect(bar.field.getByRole('button')).toHaveCount(2);
  for (const control of [bar.chart, bar.add, bar.more]) {
    await expect(control).toBeVisible();
  }
  const boxes = await Promise.all(
    [bar.chart, bar.add, bar.more].map(async (control) => {
      const box = await control.boundingBox();
      if (!box) throw new Error('Missing chart picker control bounds');
      return box;
    })
  );
  const area = (await bar.field.boundingBox())!;
  const viewport = await bar.field.evaluate(() => {
    const { height, offsetTop } = window.visualViewport!;
    return { middle: offsetTop + height / 2, bottom: offsetTop + height };
  });
  for (const box of boxes) {
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(area.x);
    expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width + 1);
    expect(
      Math.abs(box.y + box.height / 2 - (area.y + area.height / 2))
    ).toBeLessThan(2);
    if (mobile) {
      expect(box.y).toBeGreaterThanOrEqual(viewport.middle - 1);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.bottom + 1);
    }
  }
  const x = boxes.map((box) => box.x);
  expect(x).toEqual([...x].sort((a, b) => (dir === 'rtl' ? b - a : a - b)));
}

async function createLocalChart(
  page: Page,
  bar: ReturnType<typeof pickerBar>,
  form?: Locator
) {
  await bar.add.click();
  const cancel = page
    .getByRole('dialog', { name: 'Add local contact' })
    .getByRole('button', { name: 'Cancel' });
  await cancel.click();
  await expect(bar.add).toBeFocused();
  await bar.chart.fill('Northside Care');
  await bar.add.click();
  const editor = page.getByRole('dialog', { name: 'Add local contact' });
  await editor.getByRole('button', { name: 'Enter manually' }).click();
  await expect(
    editor.getByRole('textbox', { name: 'Name', exact: true })
  ).toHaveValue('Northside Care');
  await editor
    .getByRole('combobox', { name: 'Entity type' })
    .selectOption('organization');
  await editor.getByRole('button', { name: 'Save contact' }).click();
  await expect(editor).toHaveCount(0);
  await expect(bar.chart).toHaveValue('Northside Care');
  const record = form && (await formValues(form));
  if (form) {
    expect(record).toMatchObject({
      'chart.source': 'local',
      'chart.ref': expect.any(String),
      reason: 'Routine follow-up',
    });
    await expect(
      form.getByText('Encounter saved.', { exact: true })
    ).toHaveCount(0);
  }
  await bar.chart.fill('Northside');
  await resultChoice(page, /Northside Care/).click();
  if (form) expect(await formValues(form)).toEqual(record);
}

for (const story of pickerStories) {
  for (const width of [320, 1280]) {
    test(`${story} places Add and More inside the chart field and offers Unmask on an eligible record at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
      await openPicker(page, story);
      const bar = pickerBar(page);
      const { chart } = bar;
      const unmask = page.getByRole('button', { name: 'Unmask', exact: true });
      const remask = page.getByRole('button', {
        name: 'Mask again',
        exact: true,
      });
      const start = page.getByRole('button', {
        name: 'Break Glass',
        exact: true,
      });
      const list = page.getByRole('grid');
      const selected = page.getByRole('region', { name: 'Selected chart' });
      const form = page.getByRole('form', { name: 'Encounter details' });
      const reason = page.getByRole('textbox', { name: 'Encounter reason' });
      const inForm = story === 'chart-field-in-a-form';
      const mobile = width === 320;
      await expect(chart).toHaveValue('');
      await expect(chart).toHaveAttribute('placeholder', 'Search');
      await expect(list).toHaveCount(0);
      await expectEmbeddedBar(bar, mobile);
      await expect(unmask).toHaveCount(0);
      await expect(start).toHaveCount(0);
      const first = await bar.openFirst('Break Glass');
      await expect(first).toBeEnabled();
      await page.keyboard.press('Escape');
      await expect(bar.group).toHaveCount(0);
      await expect(bar.more).toBeFocused();
      if (inForm) await reason.fill('Routine follow-up');
      await createLocalChart(page, bar, inForm ? form : undefined);
      await chart.fill('Horner');
      const maskedHorner = resultChoice(page, /Dou••• H\./);
      await expect(maskedHorner).toBeVisible();
      await expect(
        resultRow(page, /Dou••• H\./).getByRole('button', {
          name: 'Unmask',
          exact: true,
        })
      ).toBeEnabled();
      if (mobile) {
        await setKeyboardViewport(page, { offsetTop: 35, height: 377 });
        await expect
          .poll(() =>
            bar.field.evaluate((el) => el.getBoundingClientRect().bottom)
          )
          .toBeLessThanOrEqual(413);
        await expectEmbeddedBar(bar, true);
        const area = (await bar.field.boundingBox())!;
        await expect
          .poll(() => list.evaluate((el) => el.getBoundingClientRect().bottom))
          .toBeLessThanOrEqual(area.y + 1);
      }
      await maskedHorner.click();
      if (mobile)
        await setKeyboardViewport(page, { offsetTop: 0, height: 568 });
      await expect(
        selected.getByRole('button', { name: 'Unmask', exact: true })
      ).toBeEnabled();
      await expect(selected).toContainText(/Age\s*48/);
      await expect(selected.locator('time')).toHaveCount(0);
      const before = inForm ? await formValues(form) : undefined;
      await unmask.click();
      await expect(chart).toHaveValue('Doug Horner');
      await expect(
        selected.getByText('March 14, 1978', { exact: true })
      ).toHaveAttribute('datetime', '1978-03-14');
      const portrait = selected.getByRole('img', { name: 'Doug Horner' });
      await expect(portrait).toBeVisible();
      await expect
        .poll(() =>
          portrait.evaluate((image) => (image as HTMLImageElement).naturalWidth)
        )
        .toBeGreaterThan(0);
      await expect(remask).toBeEnabled();
      if (mobile) {
        await page.evaluate(() =>
          window.scrollTo(0, document.documentElement.scrollHeight)
        );
        await expectEmbeddedBar(bar, true);
      }
      await remask.click();
      await expect(chart).toHaveValue('Dou••• H.');
      await expect(selected.locator('time, img')).toHaveCount(0);
      await expect(selected).toContainText(/Age\s*48/);
      expect(await selected.innerHTML()).not.toMatch(
        /1978-03-14|Doug Horner|doug\.horner@/i
      );
      if (inForm) expect(await formValues(form)).toEqual(before);

      await chart.fill('Patel');
      await expect(
        page.getByText('No matching contacts', { exact: true })
      ).toBeVisible();
      await expect(unmask).toHaveCount(0);
      await (await bar.openFirst('Break Glass')).click();
      const prompt = page.getByRole('dialog', { name: 'Break Glass' });
      const confirm = prompt.getByRole('button', {
        name: 'Confirm Break Glass',
      });
      await expect(prompt).toContainText('Your active partitions');
      await expect(prompt).toContainText('Matching charts stay masked.');
      await expect(confirm).toBeDisabled();
      await prompt.getByRole('button', { name: 'Cancel' }).click();
      await expect(bar.more).toBeFocused();
      await expect(chart).toHaveValue('Patel');
      await (await bar.openFirst('Break Glass')).click();
      const justification = prompt.getByRole('textbox', {
        name: 'Reason for access',
      });
      await justification.fill('Too short');
      await expect(confirm).toBeDisabled();
      await justification.fill('Care coordination across this partition');
      await expect(confirm).toBeEnabled();
      const [grant] = await Promise.all([
        page.waitForResponse(
          (resp) =>
            resp.url().endsWith('/break-glass-sessions') &&
            resp.request().method() === 'POST'
        ),
        confirm.click(),
      ]);
      expect(grant.ok()).toBe(true);
      expect(grant.request().postDataJSON().confirmedPolicy).toEqual({
        discoveryScope: 'myPartitions',
        mayRevealIdentity: false,
      });
      await expect(prompt).toHaveCount(0);
      await expect(bar.group).toHaveCount(0);
      const active = page.getByRole('status', {
        name: 'Break Glass',
        exact: true,
      });
      await expect(active).toContainText('Your active partitions');
      await expect(active).toContainText('Access expires');
      const patel = resultChoice(page, /Ale••• P\./);
      await expect(patel).toBeVisible();
      await expect(patel).toContainText(/Age\s*36/);
      await expect(
        resultRow(page, /Ale••• P\./).getByRole('button', {
          name: 'Unmask',
          exact: true,
        })
      ).toHaveCount(0);
      await patel.click();
      await expect(chart).toHaveValue('Ale••• P.');
      await expect(selected).toContainText(/Age\s*36/);
      await expect(selected.locator('time, img')).toHaveCount(0);
      await expect(unmask).toHaveCount(0);
      if (inForm) {
        expect(await formValues(form)).toMatchObject({
          'chart.source': 'protected',
          'chart.ref': expect.any(String),
          reason: 'Routine follow-up',
        });
      }
      await (await bar.openFirst('End Break Glass')).click();
      await expect(chart).toHaveValue('Patel');
      await expect(active).toHaveCount(0);
      await expect(selected).toHaveCount(0);
      await expect(unmask).toHaveCount(0);
      if (inForm)
        expect(await formValues(form)).toEqual({ reason: 'Routine follow-up' });
      await chart.fill('Patel');
      await chart.focus();
      await expect(
        page.getByText('No matching contacts', { exact: true })
      ).toBeVisible();
      await expect(patel).toHaveCount(0);
      await expect(
        page.getByText('Encounter saved.', { exact: true })
      ).toHaveCount(0);
    });
  }
}

for (const story of pickerStories) {
  test(`${story} retains independent ordinary Unmask grants across searches until each is remasked`, async ({
    page,
  }) => {
    await openPicker(page, story);
    const { chart } = pickerBar(page);
    const selection = page.getByRole('region', { name: 'Selected chart' });
    const form = page.getByRole('form');
    if (story === 'chart-field-in-a-form')
      await form
        .getByRole('textbox', { name: 'Encounter reason' })
        .fill('Follow-up assessment');
    async function reveal(query: string, masked: RegExp, fullName: string) {
      await chart.fill(query);
      const [response] = await Promise.all([
        page.waitForResponse(
          (resp) =>
            resp.url().endsWith('/reveal') && resp.request().method() === 'POST'
        ),
        resultRow(page, masked)
          .getByRole('button', { name: 'Unmask', exact: true })
          .click(),
      ]);
      expect(response.ok()).toBe(true);
      await expect(chart).toHaveValue(query);
      await expect(resultChoice(page, new RegExp(fullName))).toBeVisible();
      await expect(selection).toHaveCount(0);
      if (story === 'chart-field-in-a-form') {
        expect(await formValues(form)).toEqual({
          reason: 'Follow-up assessment',
        });
        await expect(
          form.getByText('Encounter saved.', { exact: true })
        ).toHaveCount(0);
      }
      return (await response.json()).ref as string;
    }
    const maskedHorner = /Dou••• H\./;
    await reveal('patient', /Ril••• C\./, 'Riley Chen');
    const unrelated = resultRow(page, maskedHorner);
    await expect(
      unrelated.getByRole('button', { name: 'Unmask', exact: true })
    ).toBeEnabled();
    await expect(unrelated.locator('time, img')).toHaveCount(0);
    const ref = await reveal('Horner', maskedHorner, 'Doug Horner');
    await chart.fill('patient');
    await expect(resultChoice(page, /Riley Chen/)).toBeVisible();
    await expect(resultChoice(page, /Doug Horner/)).toBeVisible();
    await expect(resultChoice(page, /Ave••• R\./)).toBeVisible();
    await chart.fill('Horner');
    const visible = resultChoice(page, /Doug Horner/);
    await expect(visible).toContainText(/Age\s*48/);
    await expect(visible.locator('time')).toHaveAttribute(
      'datetime',
      '1978-03-14'
    );
    // The identity button already announces the permitted name, so its portrait is decorative.
    await expect
      .poll(() =>
        visible
          .locator('img')
          .evaluate((el) => (el as HTMLImageElement).naturalWidth)
      )
      .toBeGreaterThan(0);
    await visible.click();
    if (story === 'chart-field-in-a-form') {
      expect(await formValues(form)).toEqual({
        'chart.source': 'protected',
        'chart.ref': ref,
        reason: 'Follow-up assessment',
      });
    }
    await selection.getByRole('button', { name: 'Mask again' }).click();
    await expect(chart).toHaveValue('Dou••• H.');
    await chart.fill('patient');
    const remasked = resultChoice(page, maskedHorner);
    await expect(remasked).toBeVisible();
    await expect(remasked.locator('time, img')).toHaveCount(0);
    await resultChoice(page, /Riley Chen/).click();
    await expect(
      selection.locator('time[datetime="1988-04-19"]')
    ).toBeVisible();
    await selection.getByRole('button', { name: 'Mask again' }).click();
    await expect(chart).toHaveValue('Ril••• C.');
    await chart.fill('Horner');
    await expect(remasked).toBeVisible();
    await expect(resultChoice(page, /Doug Horner/)).toHaveCount(0);
  });
}

async function paginateProtectedResults(page: Page, observedQuery: string) {
  type TestWindow = Window & { observedChartPages: EntitySearchPage[] };
  // Let the real provider issue every cursor. Capture its pages before the picker receives
  // them so reading the finished search is independent of browser-network event ordering.
  await page.evaluate((observedQuery) => {
    const pages: EntitySearchPage[] = [];
    (window as TestWindow).observedChartPages = pages;
    const fetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (
        !request.url.endsWith('/protected/search') ||
        request.method !== 'POST'
      )
        return fetch(input, init);
      const query = await request.clone().json();
      const response = await fetch(request, {
        body: JSON.stringify({ ...query, pageSize: 2 }),
      });
      if (response.ok && query.q === observedQuery)
        pages.push(await response.clone().json());
      return response;
    };
  }, observedQuery);
  return () => page.evaluate(() => (window as TestWindow).observedChartPages);
}

for (const story of pickerStories) {
  for (const width of [390, 1280]) {
    test(`${story} uses Unmask all on eligible matches across pages at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.clock.install();
      await openPicker(page, story);
      const { chart, more, group, field } = pickerBar(page);
      await expect(chart).toBeVisible();
      const readPatientPages = await paginateProtectedResults(page, 'patient');
      const form = page.getByRole('form', { name: 'Encounter details' });
      const inForm = story === 'chart-field-in-a-form';
      if (inForm)
        await form
          .getByRole('textbox', { name: 'Encounter reason' })
          .fill('Care planning');
      const grid = page.getByRole('grid', { name: 'Search results' });
      const bulk = group.getByRole('button', {
        name: 'Unmask all',
        exact: true,
      });
      await more.click();
      await expect(bulk).toBeDisabled();
      await more.click();

      // This ordinary grant predates the bulk command. Its deadline must stay unchanged.
      await chart.fill('Horner');
      const [original] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response.url().endsWith('/reveal') &&
            response.request().method() === 'POST'
        ),
        resultRow(page, /Dou••• H\./)
          .getByRole('button', { name: 'Unmask', exact: true })
          .click(),
      ]);
      const existing = await original.json();
      await expect(resultRow(page, /Doug Horner/)).toBeVisible();
      await page.clock.fastForward(120_000);
      await chart.fill('Patel');
      await expect(
        page.getByText(workbenchLabels.en.empty, { exact: true })
      ).toBeVisible();
      await more.click();
      await expect(bulk).toBeDisabled();
      await group
        .getByRole('button', { name: 'Break Glass', exact: true })
        .click();
      const prompt = page.getByRole('dialog', { name: 'Break Glass' });
      await prompt
        .getByRole('textbox', { name: 'Reason for access' })
        .fill('Review the patient charts in my partition.');
      await prompt.getByRole('button', { name: 'Confirm Break Glass' }).click();
      const patel = resultRow(page, /Ale••• P\./);
      await expect(patel).toBeVisible();
      await more.click();
      await expect(bulk).toBeDisabled();
      await more.click();

      await chart.fill('patient');
      await expect(resultRow(page, /Ril••• C\./)).toBeVisible();
      const loaded = await readPatientPages();
      expect(loaded.length).toBeGreaterThan(1);
      const eligible = loaded.flatMap(({ items }) =>
        items
          .filter((item) => item.ordinaryAction === 'reveal')
          .map((item) => item.ref)
      );
      expect(loaded[0].nextCursor).toBeTruthy();
      expect(
        loaded
          .slice(1)
          .some(({ items }) =>
            items.some((item) => item.ordinaryAction === 'reveal')
          )
      ).toBe(true);
      expect(eligible.length).toBeGreaterThan(1);
      expect(eligible).not.toContain(existing.ref);
      const requested: string[] = [];
      page.on('request', (request) => {
        const match = new URL(request.url()).pathname.match(
          /\/protected\/entities\/([^/]+)\/reveal$/
        );
        if (match && request.method() === 'POST')
          requested.push(decodeURIComponent(match[1]));
      });
      const keyboard = { offsetTop: 35, height: 377 };
      if (width === 390) await setKeyboardViewport(page, keyboard);
      await more.click();
      await expect(grid).toHaveCount(0);
      await expect(bulk).toBeEnabled();
      if (width === 390) {
        const end = group.getByRole('button', {
          name: 'End Break Glass',
          exact: true,
        });
        for (const command of [end, bulk]) {
          const box = (await command.boundingBox())!;
          expect(box.y).toBeGreaterThanOrEqual(
            keyboard.offsetTop + keyboard.height / 2
          );
          expect(box.y + box.height).toBeLessThanOrEqual(
            keyboard.offsetTop + keyboard.height
          );
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
        const menu = (await group.boundingBox())!;
        expect(menu.y + menu.height).toBeLessThanOrEqual(
          (await field.boundingBox())!.y
        );
      }
      await bulk.click();
      await expect(group).toHaveCount(0);
      await expect(chart).toBeFocused();
      await expect(chart).toHaveValue('patient');
      await expect(
        grid.getByRole('button', { name: 'Mask again', exact: true })
      ).toHaveCount(eligible.length + 1);
      expect(requested.sort()).toEqual(eligible.sort());
      const summary = page.getByRole('status', {
        name: 'Unmask all',
        exact: true,
      });
      await expect(summary).toHaveText(
        `Confirmed ${eligible.length} of ${eligible.length} unmask requests.`
      );
      const placement = await summary.evaluate(
        (status, results) => {
          const message = status.getBoundingClientRect();
          const popup = results.getBoundingClientRect();
          const viewport = window.visualViewport!;
          return {
            fullyVisible:
              message.top >= viewport.offsetTop &&
              message.bottom <= viewport.offsetTop + viewport.height,
            separateFromResults:
              message.bottom <= popup.top || message.top >= popup.bottom,
          };
        },
        await grid.elementHandle()
      );
      expect(placement).toEqual({
        fullyVisible: true,
        separateFromResults: true,
      });
      await expect(patel).toBeVisible();
      await expect(
        patel.getByRole('button', { name: 'Unmask', exact: true })
      ).toHaveCount(0);
      await expect(patel.locator('time, img')).toHaveCount(0);
      await expect(
        resultRow(page, /Riley Chen/).locator('time')
      ).toHaveAttribute('datetime', '1988-04-19');
      await expect(
        page.getByRole('region', { name: 'Selected chart' })
      ).toHaveCount(0);
      if (inForm) {
        expect(await formValues(form)).toEqual({ reason: 'Care planning' });
        await expect(
          form.getByText('Encounter saved.', { exact: true })
        ).toHaveCount(0);
      }

      await page.clock.fastForward(
        Date.parse(existing.expiresAt) -
          (await page.evaluate(() => Date.now())) +
          1
      );
      await expect(
        resultRow(page, /Dou••• H\./).getByRole('button', {
          name: 'Unmask',
          exact: true,
        })
      ).toBeEnabled();
      await expect(
        grid.getByRole('button', { name: 'Mask again', exact: true })
      ).toHaveCount(eligible.length);
      await expect(patel).toBeVisible();
      await expect(chart).toHaveValue('patient');
    });
  }
}

test('retrying a partial Unmask all sends only the failed ordinary request', async ({
  page,
}) => {
  const form = await openForm(page);
  const { chart, more, group } = pickerBar(page);
  await form.getByRole('textbox', { name: 'Encounter reason' }).fill('Handoff');
  await chart.fill('patient');
  const grid = page.getByRole('grid', { name: 'Search results' });
  const unmask = grid.getByRole('button', { name: 'Unmask', exact: true });
  await expect(resultRow(page, /Ril••• C\./)).toBeVisible();
  const total = await unmask.count();
  expect(total).toBeGreaterThan(1);
  // Give just the first mutation a stale selector; the real provider denies it.
  await page.evaluate(() => {
    const fetch = window.fetch.bind(window);
    let denied = false;
    window.fetch = (input, init) => {
      const request = new Request(input, init);
      if (
        !denied &&
        request.method === 'POST' &&
        request.url.endsWith('/reveal')
      ) {
        denied = true;
        const headers = new Headers(request.headers);
        headers.set('X-Break-Glass-Session', 'expired-test-session');
        return fetch(request, { headers });
      }
      return fetch(input, init);
    };
  });
  const posts: string[] = [];
  const sessions: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'POST') return;
    if (request.url().endsWith('/reveal')) posts.push(request.url());
    if (request.url().endsWith('/break-glass-sessions'))
      sessions.push(request.url());
  });
  await more.click();
  await group.getByRole('button', { name: 'Unmask all', exact: true }).click();
  const status = page.getByRole('status', { name: 'Unmask all', exact: true });
  await expect(status).toContainText(
    `Confirmed ${total - 1} of ${total} unmask requests`
  );
  await expect(unmask).toHaveCount(1);
  const failedLabel = await grid
    .getByRole('row')
    .filter({
      has: page.getByRole('button', { name: 'Unmask', exact: true }),
    })
    .locator('[data-slot="entity-search-name"] bdi')
    .innerText();
  expect(posts).toHaveLength(total);
  await more.click();
  await group.getByText('Unconfirmed', { exact: true }).click();
  const failed = group.getByRole('listitem');
  await expect(failed).toHaveCount(1);
  await expect(failed).toHaveText(failedLabel);
  await group
    .getByRole('button', { name: 'Retry failed requests', exact: true })
    .click();
  await expect(group).toHaveCount(0);
  await expect(chart).toBeFocused();
  await expect(status).toContainText(
    `Confirmed ${total} of ${total} unmask requests`
  );
  await expect(grid.getByRole('button', { name: 'Mask again' })).toHaveCount(
    total
  );
  expect(posts).toHaveLength(total + 1);
  expect(posts.at(-1)).toBe(posts[0]);
  expect(sessions).toHaveLength(0);
  await expect(chart).toHaveValue('patient');
  expect(await formValues(form)).toEqual({ reason: 'Handoff' });
  await more.click();
  await expect(
    group.getByRole('button', { name: 'Retry failed requests' })
  ).toHaveCount(0);
  await expect(
    group.getByRole('button', { name: 'Unmask all', exact: true })
  ).toBeDisabled();
});

test.describe('touch and keyboard access to protected suggestions', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  for (const story of pickerStories) {
    test(`${story} reveals an open suggestion, remasks on tap or expiry, and selects only on the identity`, async ({
      page,
    }) => {
      await page.clock.install();
      await openPicker(page, story);
      const { chart, field } = pickerBar(page);
      const form = page.getByRole('form');
      const inForm = story === 'chart-field-in-a-form';
      if (inForm)
        await form
          .getByRole('textbox', { name: 'Encounter reason' })
          .fill('Review prior visit');
      await chart.fill('Horner');
      const masked = resultRow(page, /Dou••• H\./);
      const visible = resultRow(page, /Doug Horner/);
      const unmask = masked.getByRole('button', {
        name: 'Unmask',
        exact: true,
      });
      const grid = page.getByRole('grid', { name: 'Search results' });
      await expect(chart).toHaveAttribute('aria-haspopup', 'grid');
      async function expectAttachedPopup() {
        await expect(grid).toBeVisible();
        await expect
          .poll(
            async () => {
              const [popup, bar] = await Promise.all([
                grid.boundingBox(),
                field.boundingBox(),
              ]);
              if (!popup || !bar) return Infinity;
              return Math.abs(bar.y - (popup.y + popup.height) - 4);
            },
            { message: 'The result popup sits 2–6px above the search field' }
          )
          .toBeLessThanOrEqual(2);
      }
      await expectAttachedPopup();
      await setKeyboardViewport(page, { offsetTop: 35, height: 377 });
      await expectAttachedPopup();
      await expect(unmask).toBeInViewport({ ratio: 1 });
      await expect
        .poll(
          () =>
            unmask.evaluate((el) => {
              const { height, width, bottom } = el.getBoundingClientRect();
              const viewport = window.visualViewport!;
              return (
                height >= 44 &&
                width >= 44 &&
                bottom <= viewport.offsetTop + viewport.height + 1
              );
            }),
          {
            message:
              'The full-size Unmask button stays above the phone keyboard',
          }
        )
        .toBe(true);
      await waitForStoryPlay(page, 'records-entity-search--' + story);
      await injectAxe(page);
      await checkA11y(page, '[role="grid"]');

      const delayed = await delayProviderResponse(page, { path: '/reveal' });
      await unmask.tap();
      await delayed.held();
      await expect(grid).toBeVisible();
      await expect(chart).toHaveValue('Horner');
      if (inForm)
        expect(await formValues(form)).toEqual({
          reason: 'Review prior visit',
        });
      await delayed.release();
      await expect(visible.locator('time')).toHaveAttribute(
        'datetime',
        '1978-03-14'
      );
      await expect(chart).toBeFocused();
      const visibleAnnouncement = page.getByRole('status').filter({
        hasText: 'Identity visible · Doug Horner',
      });
      const maskedAnnouncement = page.getByRole('status').filter({
        hasText: 'Masked · Dou••• H.',
      });
      await expect(visibleAnnouncement).toHaveCount(1);
      await visible.getByRole('button', { name: 'Mask again' }).tap();
      await expect(unmask).toBeEnabled();
      await expect(masked.locator('time, img')).toHaveCount(0);
      await expect(maskedAnnouncement).toHaveCount(1);
      await expect(visibleAnnouncement).toHaveCount(0);

      await chart.press('Escape');
      await expect(grid).toHaveCount(0);
      await chart.press('ArrowDown');
      await expect(grid).toBeVisible();
      await chart.press('ArrowRight');
      const actionCell = masked.getByRole('gridcell').filter({
        has: page.getByRole('button', { name: 'Unmask', exact: true }),
      });
      const actionId = (await actionCell.getAttribute('id'))!;
      await expect(chart).toHaveAttribute('aria-activedescendant', actionId);
      await chart.press('Enter');
      await expect(
        visible.getByRole('button', { name: 'Mask again' })
      ).toBeEnabled();
      await expect(chart).toHaveAttribute('aria-activedescendant', actionId);
      await expect(chart).toHaveValue('Horner');
      await expect(visibleAnnouncement).toHaveCount(1);
      await page.clock.fastForward(5 * 60_000 + 1);
      await expect(unmask).toBeEnabled();
      await expect(maskedAnnouncement).toHaveCount(1);
      await expect(visibleAnnouncement).toHaveCount(0);
      await expect(masked.locator('time, img')).toHaveCount(0);
      await expect(chart).toHaveValue('Horner');
      await expect(grid).toBeVisible();
      await expect(
        page.getByRole('region', { name: 'Selected chart' })
      ).toHaveCount(0);
      if (inForm) {
        expect(await formValues(form)).toEqual({
          reason: 'Review prior visit',
        });
        await expect(
          form.getByText('Encounter saved.', { exact: true })
        ).toHaveCount(0);
      }
      await resultChoice(page, /Dou••• H\./).tap();
      await expect(chart).toHaveValue('Dou••• H.');
      await expect(grid).toHaveCount(0);
      if (inForm)
        expect(await formValues(form)).toMatchObject({
          'chart.source': 'protected',
          'chart.ref': expect.any(String),
          reason: 'Review prior visit',
        });
    });
  }
});

for (const trigger of ['suggestion', 'selected chart']) {
  test(`a late Unmask from the ${trigger} cannot restore the identity after a different chart is chosen`, async ({
    page,
  }) => {
    const form = await openForm(page);
    const chart = form.getByRole('combobox', { name: 'Chart', exact: true });
    const reason = form.getByRole('textbox', { name: 'Encounter reason' });
    await reason.fill('Transition of care');
    await chart.fill('Horner');
    if (trigger === 'selected chart')
      await resultChoice(page, /Dou••• H\./).click();
    const source =
      trigger === 'selected chart'
        ? page.getByRole('region', { name: 'Selected chart' })
        : resultRow(page, /Dou••• H\./);
    const unmask = source.getByRole('button', { name: 'Unmask', exact: true });
    await expect(unmask).toBeEnabled();
    const delayed = await delayProviderResponse(page, { path: '/reveal' });
    await unmask.click();
    await delayed.held();
    await chart.fill('Darryl');
    await resultChoice(page, /Darryl Philbin/).click();
    const submitted = await formValues(form);
    const revoked = page.waitForResponse(
      (response) =>
        response.url().endsWith('/reveal') &&
        response.request().method() === 'DELETE'
    );
    await delayed.release();
    expect((await revoked).ok()).toBe(true);
    await expect(chart).toHaveValue('Darryl Philbin');
    await expect(unmask).toHaveCount(0);
    expect(await formValues(form)).toEqual(submitted);
    expect(submitted).toMatchObject({
      'chart.source': 'corporate',
      reason: 'Transition of care',
    });
    expect(await form.innerHTML()).not.toMatch(
      /Doug Horner|1978-03-14|doug\.horner@/i
    );
    await chart.fill('Horner');
    await expect(resultChoice(page, /Dou••• H\./)).toBeVisible();
    await expect(resultChoice(page, /Doug Horner/)).toHaveCount(0);
  });
}

for (const story of ['playground', 'chart-field-in-a-form'] as const) {
  test(
    story + ' finds a chart by its authority-qualified MRN',
    async ({ page }) => {
      await openPicker(page, story);
      const input = page.getByRole('combobox', { name: 'Chart', exact: true });
      await input.fill('EH-1826648');
      const masked = resultRow(page, /Dou••• H\./);
      await expect(masked).toBeVisible();
      await expect(masked).not.toContainText('1826648');
      await masked.getByRole('button', { name: 'Unmask', exact: true }).click();
      await resultChoice(page, /Doug Horner/).click();
      const selected = page.getByRole('region', { name: 'Selected chart' });
      await expect(selected).toContainText(
        'Enterprise Health · Medical record number'
      );
      await expect(selected).toContainText('EH-1826648');
      await selected
        .getByRole('button', { name: 'Mask again', exact: true })
        .click();
      await expect(selected).not.toContainText('1826648');
    }
  );
}
