import { expect, test, type Locator, type Page } from '@playwright/test';
import { checkA11y, injectAxe } from 'axe-playwright';
import { setKeyboardViewport } from './helpers';

async function openForm(page: Page, globals?: string) {
  const query = new URLSearchParams({
    id: 'records-entity-search--chart-field-in-a-form',
    viewMode: 'story',
  });
  if (globals) query.set('globals', globals);
  await page.goto(`/iframe.html?${query}`, { waitUntil: 'domcontentloaded' });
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

test('late results for a previous query cannot replace the current suggestions', async ({
  page,
}) => {
  const form = await openForm(page);
  const chart = form.getByRole('combobox', { name: 'Chart', exact: true });
  await expect(chart).toBeVisible();
  type DelayedResponse = {
    phase: 'ready' | 'held' | 'returned';
    release?: () => void;
  };
  type TestWindow = Window & { delayedChartResponse: DelayedResponse };
  await page.evaluate(() => {
    const gate: DelayedResponse = { phase: 'ready' };
    (window as TestWindow).delayedChartResponse = gate;
    const wait = new Promise<void>((resolve) => {
      gate.release = resolve;
    });
    const realFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (
        !request.url.endsWith('/corporate/search') ||
        (await request.clone().json()).q !== 'Darryl'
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
  });

  await chart.fill('Darryl');
  await page.waitForFunction(
    () => (window as TestWindow).delayedChartResponse.phase === 'held'
  );
  await chart.fill('Horner');
  await expect(page.getByRole('option', { name: /Dou••• H\./ })).toBeVisible();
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
