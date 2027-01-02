import { expect, test, type Locator } from '@playwright/test';

async function fits(element: Locator) {
  await expect(element).toBeVisible();
  const bounds = await element.evaluate((node) => {
    const { left, right, width } = node.getBoundingClientRect();
    const root = node.ownerDocument.documentElement;
    return {
      left,
      right,
      width,
      scroll: root.scrollWidth,
      viewport: root.clientWidth,
    };
  });
  expect(bounds.width).toBeGreaterThan(0);
  expect(bounds.left).toBeGreaterThanOrEqual(-1);
  expect(bounds.right).toBeLessThanOrEqual(bounds.viewport + 1);
  expect(bounds.scroll).toBeLessThanOrEqual(bounds.viewport + 1);
}

for (const width of [320, 375, 390, 430, 844]) {
  test(`standalone form at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 844 });
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.goto('/');
    await page.getByRole('textbox', { name: 'Title' }).fill('Keyboard check');
    await page.getByRole('combobox', { name: 'Category' }).click();
    const options = page.getByRole('listbox');
    await fits(options);
    await expect(options).toBeInViewport({ ratio: 0.99 });
    await page.getByRole('option', { name: 'Question' }).click();
    const editor = page.getByRole('textbox', { name: 'Notes' });
    await fits(editor);
    const text = 'Accents, أشجار, 日本語. '.repeat(15).trim();
    await editor.fill(text);
    await fits(editor);
    await page.getByRole('button', { name: 'Review' }).click();
    const modal = page.getByRole('dialog');
    await fits(modal);
    await expect(modal).toBeInViewport({ ratio: 0.99 });
    await expect(modal).toContainText(text);
    await expect(modal).toContainText('Question');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(modal).toHaveCount(0);
    await page.getByRole('button', { name: 'Review' }).click();
    await page.getByRole('button', { name: 'Save note' }).click();
    await expect(page.getByRole('status')).toContainText('Note saved');
    await expect(page.getByRole('status')).toContainText(text);
    await expect(page.locator('iframe')).toHaveCount(0);
    expect(
      requests.filter((url) => /storybook|iframe\.html|index\.json/.test(url))
    ).toEqual([]);
  });
}

test('Spanish, large text, dark mode and RTL', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.addStyleTag({ content: 'html { font-size: 125%; }' });
  await page.getByRole('button', { name: 'Dark mode' }).click();
  await page.getByRole('button', { name: 'Right-to-left layout' }).click();
  await page
    .getByRole('button', { name: 'Change language to Spanish' })
    .click();
  const root = page.locator('html');
  await expect(root).toHaveAttribute('lang', 'es');
  await expect(root).toHaveAttribute('dir', 'rtl');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await fits(page.getByRole('textbox', { name: 'Notas' }));
  await fits(page.getByRole('button', { name: 'Revisar' }));
});

test('bundled catalog works offline and returns to the draft', async ({
  page,
  baseURL,
}) => {
  await page.route('**/*', (route) =>
    route.request().url().startsWith(baseURL!)
      ? route.continue()
      : route.abort()
  );
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Title' }).fill('Retained');
  await page.getByRole('link', { name: 'Storybook' }).click();
  const catalog = page.frameLocator('iframe[title="Storybook"]');
  const preview = catalog.frameLocator('#storybook-preview-iframe');
  await fits(preview.getByRole('textbox', { name: 'Notes' }));
  await expect(
    catalog.getByRole('button', { name: 'Open mobile sandbox' })
  ).toHaveCount(0);
  await catalog
    .locator('button[aria-controls="storybook-mobile-menu"]')
    .click();
  await catalog.getByRole('searchbox').fill('Pulse Chat Attachment');
  await catalog.getByRole('option', { name: /Chat Attachment.*Pulse/ }).click();
  for (const name of ['Record video', 'Open Pulse app']) {
    await expect(
      preview.getByRole('button', { name, exact: true })
    ).toBeVisible();
  }
  await page.getByRole('link', { name: 'Playground' }).click();
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(
    'Retained'
  );
});
