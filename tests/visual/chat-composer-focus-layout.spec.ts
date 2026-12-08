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

test('mobile expansion and collapse interpolate without stretching grid rows', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoStory(page, 'chat-chatcomposer--capture-menu', {
    globals: 'composerEditor:plain',
  });
  const samples = await page.getByRole('textbox').evaluate(async (input) => {
    const grid = input.closest('[data-slot="chat-composer-grid"]')!;
    const sample = () => {
      const bounds = grid.getBoundingClientRect();
      return Array.from(grid.children)
        .filter((cell) => cell.getBoundingClientRect().height > 0)
        .map((cell) => {
          const rect = cell.getBoundingClientRect();
          return {
            gridHeight: bounds.height,
            height: rect.height,
            width: rect.width,
            x: rect.x - bounds.x,
            y: rect.y - bounds.y,
          };
        });
    };
    const results = [];
    for (const focused of [true, false]) {
      const before = sample();
      if (focused) (input as HTMLElement).focus();
      else (input as HTMLElement).blur();
      // React's focus update commits before the next task.
      await new Promise((resolve) => setTimeout(resolve, 0));
      const animations = grid.getAnimations({ subtree: true });
      for (const animation of animations) {
        animation.pause();
        animation.currentTime = 0;
      }
      const start = sample();
      for (const animation of animations) animation.currentTime = 150;
      const middle = sample();
      for (const animation of animations) animation.currentTime = 299;
      const lastFrame = sample();
      for (const animation of animations) animation.finish();
      results.push({
        before,
        start,
        middle,
        lastFrame,
        end: sample(),
        count: animations.length,
      });
    }
    return results;
  });
  for (const result of samples) {
    expect(result.count).toBeGreaterThan(0);
    for (let cell = 0; cell < result.before.length; cell++) {
      for (const dimension of [
        'gridHeight',
        'height',
        'width',
        'x',
        'y',
      ] as const) {
        expect(
          Math.abs(
            result.start[cell][dimension] - result.before[cell][dimension]
          )
        ).toBeLessThan(1);
        expect(
          Math.abs(
            result.lastFrame[cell][dimension] - result.end[cell][dimension]
          )
        ).toBeLessThan(1);
        expect(result.middle[cell][dimension]).toBeGreaterThanOrEqual(
          Math.min(result.start[cell][dimension], result.end[cell][dimension]) -
            1
        );
        expect(result.middle[cell][dimension]).toBeLessThanOrEqual(
          Math.max(result.start[cell][dimension], result.end[cell][dimension]) +
            1
        );
      }
    }
  }
});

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
