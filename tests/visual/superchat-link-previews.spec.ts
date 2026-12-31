import { expect, test } from '@playwright/test';
import { checkA11y, injectAxe } from 'axe-playwright';
import { expectDocumentDirection, gotoStory } from './helpers';

test.use({ locale: 'en-US', timezoneId: 'UTC' });

const story = 'superchat-superchat-panel--link-previews';
const card = '[data-slot="superchat-link-preview"]';

for (const [name, width, globals] of [
  ['desktop', 960, 'brand:enterprise-health'],
  ['phone', 390, 'brand:enterprise-health'],
  ['rtl-dark', 390, 'brand:bluehive;direction:rtl;theme:dark'],
] as const) {
  test(`SuperChat link previews on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const requests = new Set<string>();
    page.on('request', (request) =>
      requests.add(new URL(request.url()).hostname)
    );
    await gotoStory(page, story, { globals });
    await expectDocumentDirection(page, name === 'rtl-dark' ? 'rtl' : 'ltr');
    const log = page.getByRole('log', { name: 'Messages' });
    await expect(log.locator(card)).toHaveCount(2);
    const first = log.locator(card).first();
    await expect(first).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    // Metadata cannot change the destination or make a browser request to it.
    for (const preview of await log.locator(card).all()) {
      const url = new URL((await preview.getAttribute('href'))!);
      await expect(preview).toContainText(url.hostname);
      expect(requests.has(url.hostname)).toBe(false);
      const bounds = await preview.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBe(width);
    await expect(log).toHaveScreenshot(`superchat-link-previews-${name}.png`);

    const href = await first.getAttribute('href');
    const source = log
      .locator(`[data-slot="superchat-bubble"] a[href="${href}"]`)
      .first();
    await source.focus();
    await page.keyboard.press('Tab');
    await expect(first).toBeFocused();
    await expect(first).toBeInViewport();
  });
}

test('editing a message replaces the preview with its next link', async ({
  page,
}) => {
  await gotoStory(page, story);
  const message = page
    .getByRole('article')
    .filter({ hasText: 'Yes, please share' });
  const preview = message.locator(card);
  await expect(preview).toContainText('Saturday clinic arrival guide');
  await injectAxe(page);
  await checkA11y(page, card);
  await message.hover();
  await message.getByRole('button', { name: 'Message actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit message' }).click();
  const editor = message.getByRole('textbox', { name: 'Edit message' });
  await editor.fill(
    'Yes, please share the [map](https://maps.example.org/clinic).'
  );
  await editor.press('Control+Enter');
  await expect(preview).toContainText('West entrance and parking');
  await expect(preview).toHaveAttribute(
    'href',
    'https://maps.example.org/clinic'
  );
  await expect(page.locator(card)).toHaveCount(2);
});

const choices = 'superchat-superchat-panel--link-preview-choices';
const enterpriseHealth = 'https://www.enterprisehealth.com';

for (const [name, width, globals] of [
  ['phone', 390, 'brand:enterprise-health'],
  ['desktop', 960, 'brand:enterprise-health'],
  ['rtl-dark', 390, 'brand:bluehive;direction:rtl;theme:dark'],
] as const) {
  test(`link sharing choices on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const requests: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (
        url.hostname === 'www.enterprisehealth.com' ||
        url.pathname.endsWith('link-preview.jpg')
      )
        requests.push(url.hostname);
    });
    await gotoStory(page, choices, { globals });
    await expectDocumentDirection(page, name === 'rtl-dark' ? 'rtl' : 'ltr');
    const image = page.getByRole('img', { name: 'Enterprise Health logo' });
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute('src', /^blob:/);
    await image.evaluate((element: HTMLImageElement) => element.decode());
    const message = page.getByRole('textbox', { name: 'Message', exact: true });
    const mode = page.getByRole('combobox', { name: 'Link preview' });
    await expect(mode).toHaveCount(0);
    await message.fill(enterpriseHealth);
    await expect(mode).toHaveValue('text');
    await mode.selectOption('image');
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot(`superchat-link-choices-${name}.png`);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBe(width);
    await expect(mode).toBeInViewport();
    await expect(
      page.getByRole('button', { name: 'Send message', exact: true })
    ).toBeInViewport();
    expect(requests).toEqual(['localhost']);
  });
}

test('the sender chooses an independent preview for each new message', async ({
  page,
}) => {
  await gotoStory(page, choices);
  const input = page.getByRole('textbox', { name: 'Message', exact: true });
  const mode = page.getByRole('combobox', { name: 'Link preview' });
  const rows = page.getByRole('article');
  let count = await rows.count();
  await injectAxe(page);
  for (const choice of ['url', 'text', 'image']) {
    await input.fill(enterpriseHealth);
    await expect(mode).toHaveValue('text');
    await mode.selectOption(choice);
    if (choice === 'url') {
      await checkA11y(page, '[data-slot="superchat-link-preview-mode"]');
    }
    await page
      .getByRole('button', { name: 'Send message', exact: true })
      .click();
    await expect(rows).toHaveCount(++count);
    await expect(mode).toHaveCount(0);
    await expect(rows.last()).toContainText(enterpriseHealth);
    await expect(rows.last().locator(card)).toHaveCount(
      choice === 'url' ? 0 : 1
    );
    await expect(
      rows.last().getByRole('img', { name: 'Enterprise Health logo' })
    ).toHaveCount(choice === 'image' ? 1 : 0);
  }
});
