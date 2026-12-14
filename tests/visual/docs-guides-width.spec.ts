import { expect, test } from '@playwright/test';
import type { StoryIndex } from 'storybook/internal/types';

test('every authored Docs guide fits a 390px viewport', async ({
  page,
  request,
}) => {
  const response = await request.get('/index.json');
  expect(response.ok()).toBe(true);
  const index: StoryIndex = await response.json();
  const guides = Object.values(index.entries).filter(
    (entry) => entry.type === 'docs' && entry.importPath.endsWith('.mdx')
  );
  expect(guides.length).toBeGreaterThan(0);
  test.setTimeout(30_000 + guides.length * 5_000);
  await page.setViewportSize({ width: 390, height: 844 });

  for (const { id } of guides) {
    await test.step(id, async () => {
      await page.goto(`/iframe.html?id=${id}&viewMode=docs`, {
        waitUntil: 'domcontentloaded',
      });
      await expect(
        page.locator('.sbdocs-content').getByRole('heading').first()
      ).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page
        .locator('html')
        .evaluate((el) => el.scrollWidth - el.clientWidth);
      expect
        .soft(overflow, `${id} horizontal overflow in pixels`)
        .toBeLessThanOrEqual(1);
    });
  }
});
