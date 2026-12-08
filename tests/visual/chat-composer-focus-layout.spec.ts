import { expect, test } from '@playwright/test';
import { gotoStory } from './helpers';

for (const editor of ['plain', 'rich']) {
  for (const direction of ['ltr', 'rtl']) {
    test(`mobile ${editor} ${direction}: focus expands and dismissal compacts the composer`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoStory(page, 'chat-chatcomposer--capture-menu', {
        globals: `composerEditor:${editor};direction:${direction}`,
      });
      const input = page.getByRole('textbox', { name: 'Message input' });
      const grid = page.locator('[data-slot="chat-composer-grid"]');
      const add = page.getByRole('button', { name: 'Add to message' });
      const row = () =>
        add.evaluate(
          (el) =>
            getComputedStyle(el.closest('[class*="col-start-1"]')!).gridRowStart
        );
      await expect(input).toBeVisible();
      await expect.poll(row).toBe('1');
      await input.click();
      await expect.poll(row).toBe('2');
      await input.fill('Keep this draft');
      await add.click();
      await expect.poll(row).toBe('2');
      await expect(
        page.getByRole('menuitem', { name: /dock capture ribbon/i })
      ).toBeVisible();
      await page.keyboard.press('Escape');
      await input.focus();
      await input.evaluate((el) => (el as HTMLElement).blur());
      await expect.poll(row).toBe('1');
      if (editor === 'plain')
        await expect(input).toHaveValue('Keep this draft');
      else await expect(input).toHaveText('Keep this draft');
      const bounds = await grid.boundingBox();
      expect(bounds!.width).toBeLessThanOrEqual(390);
      await input.focus();
      await expect.poll(row).toBe('2');
    });
  }
}

test('reduced motion skips the focus layout animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoStory(page, 'chat-chatcomposer--capture-menu');
  await page.getByRole('textbox', { name: 'Message input' }).focus();
  await expect
    .poll(() =>
      page
        .locator('[data-slot="chat-composer-grid"]')
        .evaluate((el) => el.getAnimations({ subtree: true }).length)
    )
    .toBe(0);
});

test('desktop stays in one row and explicit stacked layout stays in two', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 844 });
  await gotoStory(page, 'chat-chatcomposer--capture-menu');
  const input = page.getByRole('textbox', { name: 'Message input' });
  const add = page.getByRole('button', { name: 'Add to message' });
  const row = () =>
    add.evaluate(
      (el) =>
        getComputedStyle(el.closest('[class*="col-start-1"]')!).gridRowStart
    );
  await expect.poll(row).toBe('1');
  await input.focus();
  await expect.poll(row).toBe('1');
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoStory(page, 'chat-chatcomposer--capture-menu', {
    args: 'layout:stacked',
  });
  await expect.poll(row).toBe('2');
  await input.focus();
  await input.evaluate((el) => (el as HTMLElement).blur());
  await expect.poll(row).toBe('2');
});
