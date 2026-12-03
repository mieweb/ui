import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkA11y, injectAxe } from 'axe-playwright';
import { setKeyboardViewport } from './helpers';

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
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(
    form.getByText(/no (matching contacts|matches)|\d+ results/i)
  ).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'More options' })).toHaveCount(
    0
  );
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
  const option = page.getByRole('option', { name: /Darryl Philbin/ });
  await expect(option).toBeVisible();
  await expect(option).toHaveAttribute('id', /.+/);
  await expect(chart).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('listbox')).toHaveAttribute(
    'id',
    (await chart.getAttribute('aria-controls'))!
  );
  await injectAxe(page);
  await checkA11y(page, 'form, [role="listbox"]');
  await chart.press('ArrowDown');
  await expect(chart).toBeFocused();
  await expect(chart).toHaveAttribute(
    'aria-activedescendant',
    (await option.getAttribute('id'))!
  );
  await chart.press('Enter');
  await expect(chart).toHaveValue('Darryl Philbin');
  await expect(page.getByRole('listbox')).toHaveCount(0);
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
  const masked = page.getByRole('option', { name: /Dou••• H\./ });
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
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(form.getByText('Encounter saved.', { exact: true })).toHaveCount(
    0
  );
  const chooseChart = form.getByText('Choose a chart from the results.');
  await expect(chooseChart).toHaveCount(0);
  await form.getByRole('button', { name: 'Save encounter' }).click();
  await expect(chooseChart).toBeVisible();

  await chart.fill('Darryl');
  await page.getByRole('option', { name: /Darryl Philbin/ }).click();
  expect(await formValues(form)).toMatchObject({ 'chart.source': 'corporate' });
  await form.getByRole('button', { name: 'Clear chart' }).click();
  await expect(chart).toHaveValue('');
  await expect(page.getByRole('listbox')).toHaveCount(0);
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
  await expect(page.getByRole('option', { name: /Dou••• H\./ })).toBeVisible();
  await delayed.release();
  await expect(chart).toHaveValue('Horner');
  await expect(
    page.getByRole('option', { name: /Darryl Philbin/ })
  ).toHaveCount(0);
  await page.getByRole('option', { name: /Dou••• H\./ }).click();
  expect(await formValues(form)).toMatchObject({ 'chart.source': 'protected' });
});

test('the Arabic chart picker stays within a narrow viewport and dismisses without selecting', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const form = await openForm(page, 'locale:ar;direction:rtl');
  const chart = form.getByRole('combobox', { name: 'الملف', exact: true });
  await expectReachableActions(page, [
    page.getByRole('button', { name: 'كشف الهوية', exact: true }),
    page.getByRole('button', { name: 'وصول استثنائي', exact: true }),
  ]);
  await chart.fill('Darryl');
  const option = page.getByRole('option', { name: /Darryl Philbin/ });
  await expect(option).toBeInViewport({ ratio: 1 });
  const list = page.getByRole('listbox');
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
  await expect(page.getByRole('option', { name: /Dou••• H\./ })).toBeVisible();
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
  const list = page.getByRole('listbox');
  const last = list.getByRole('option').last();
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
    (await last.getAttribute('id'))!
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

async function expectReachableActions(
  page: Page,
  actions: Locator[],
  list?: Locator
) {
  const viewport = await page.evaluate(() => {
    const { offsetTop, height, offsetLeft, width } = window.visualViewport!;
    return {
      top: offsetTop,
      bottom: offsetTop + height,
      middle: offsetTop + height / 2,
      left: offsetLeft,
      right: offsetLeft + width,
    };
  });
  for (const button of actions) {
    await expect(button).toBeVisible();
    await expect
      .poll(
        async () => {
          const box = await button.boundingBox();
          if (!box) return false;
          return (
            box.height >= 44 &&
            box.width >= 44 &&
            box.x >= viewport.left &&
            box.x + box.width <= viewport.right + 1 &&
            box.y >= viewport.middle - 1 &&
            box.y + box.height <= viewport.bottom + 1
          );
        },
        {
          message:
            'Access action stays fully thumb-reachable in the visible viewport',
        }
      )
      .toBe(true);
    if (list) {
      const actionBox = (await button.boundingBox())!;
      const popup = (await list.boundingBox())!;
      expect(
        popup.y + popup.height <= actionBox.y + 1 ||
          popup.y >= actionBox.y + actionBox.height - 1
      ).toBe(true);
    }
  }
}

for (const story of pickerStories) {
  for (const width of [320, 1280]) {
    test(`${story} offers ordinary Unmask and scoped Break Glass directly at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
      await openPicker(page, story);
      const chart = page.getByRole('combobox', { name: 'Chart', exact: true });
      const unmask = page.getByRole('button', { name: 'Unmask', exact: true });
      const remask = page.getByRole('button', {
        name: 'Mask again',
        exact: true,
      });
      const start = page.getByRole('button', {
        name: 'Break Glass',
        exact: true,
      });
      const end = page.getByRole('button', {
        name: 'End Break Glass',
        exact: true,
      });
      const list = page.getByRole('listbox');
      const selected = page.getByRole('region', { name: 'Selected chart' });
      const form = page.getByRole('form', { name: 'Encounter details' });
      const reason = page.getByRole('textbox', { name: 'Encounter reason' });
      const inForm = story === 'chart-field-in-a-form';
      const mobile = width === 320;
      await expect(chart).toHaveValue('');
      await expect(list).toHaveCount(0);
      await expect(unmask).toBeVisible();
      await expect(unmask).toBeDisabled();
      await expect(unmask).toHaveAccessibleDescription(/Horner.*Patel/);
      await expect(start).toBeVisible();
      await expect(start).toBeEnabled();
      if (mobile) await expectReachableActions(page, [unmask, start]);
      if (inForm) await reason.fill('Routine follow-up');
      await chart.fill('Horner');
      const maskedHorner = page.getByRole('option', { name: /Dou••• H\./ });
      await expect(maskedHorner).toBeVisible();
      await expect(unmask).toBeDisabled();
      if (mobile) {
        await setKeyboardViewport(page, { offsetTop: 35, height: 377 });
        await expectReachableActions(page, [unmask, start], list);
      }
      await maskedHorner.click();
      if (mobile)
        await setKeyboardViewport(page, { offsetTop: 0, height: 568 });
      await expect(unmask).toBeEnabled();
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
        await expectReachableActions(page, [remask, start]);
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
      await expect(unmask).toBeDisabled();
      await start.click();
      const prompt = page.getByRole('dialog', { name: 'Break Glass' });
      const confirm = prompt.getByRole('button', {
        name: 'Confirm Break Glass',
      });
      await expect(prompt).toContainText('Your active partitions');
      await expect(prompt).toContainText('Matching charts stay masked.');
      await expect(confirm).toBeDisabled();
      await prompt.getByRole('button', { name: 'Cancel' }).click();
      await expect(start).toBeFocused();
      await expect(chart).toHaveValue('Patel');
      await start.click();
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
      await expect(end).toBeVisible();
      const active = page.getByRole('status', {
        name: 'Break Glass',
        exact: true,
      });
      await expect(active).toContainText('Your active partitions');
      await expect(active).toContainText('Access expires');
      const patel = page.getByRole('option', { name: /Ale••• P\./ });
      await expect(patel).toBeVisible();
      await expect(patel).toContainText(/Age\s*36/);
      await patel.click();
      await expect(chart).toHaveValue('Ale••• P.');
      await expect(selected).toContainText(/Age\s*36/);
      await expect(selected.locator('time, img')).toHaveCount(0);
      await expect(unmask).toBeDisabled();
      if (inForm) {
        expect(await formValues(form)).toMatchObject({
          'chart.source': 'protected',
          'chart.ref': expect.any(String),
          reason: 'Routine follow-up',
        });
      }
      await end.click();
      await expect(start).toBeEnabled();
      await expect(chart).toHaveValue('Patel');
      await expect(active).toHaveCount(0);
      await expect(selected).toHaveCount(0);
      await expect(unmask).toBeDisabled();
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

test('an Unmask response arriving after the user chooses a different chart cannot restore the former identity', async ({
  page,
}) => {
  const form = await openForm(page);
  const chart = form.getByRole('combobox', { name: 'Chart', exact: true });
  const reason = form.getByRole('textbox', { name: 'Encounter reason' });
  await reason.fill('Transition of care');
  await chart.fill('Horner');
  await page.getByRole('option', { name: /Dou••• H\./ }).click();
  const unmask = page.getByRole('button', { name: 'Unmask', exact: true });
  await expect(unmask).toBeEnabled();
  const delayed = await delayProviderResponse(page, { path: '/reveal' });
  await unmask.click();
  await delayed.held();
  await chart.fill('Darryl');
  await page.getByRole('option', { name: /Darryl Philbin/ }).click();
  const submitted = await formValues(form);
  const revoked = page.waitForResponse(
    (response) =>
      response.url().endsWith('/reveal') &&
      response.request().method() === 'DELETE'
  );
  await delayed.release();
  expect((await revoked).ok()).toBe(true);
  await expect(chart).toHaveValue('Darryl Philbin');
  await expect(unmask).toBeDisabled();
  expect(await formValues(form)).toEqual(submitted);
  expect(submitted).toMatchObject({
    'chart.source': 'corporate',
    reason: 'Transition of care',
  });
  expect(await form.innerHTML()).not.toMatch(
    /Doug Horner|1978-03-14|doug\.horner@/i
  );
  await chart.fill('Horner');
  await expect(page.getByRole('option', { name: /Dou••• H\./ })).toBeVisible();
  await expect(page.getByRole('option', { name: /Doug Horner/ })).toHaveCount(
    0
  );
});
