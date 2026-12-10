import { expect, test } from '@playwright/test';
import { gotoStory } from './helpers';

for (const editor of ['plain', 'rich']) {
  test(`mobile ${editor}: multiline drafts collapse to the first line and reopen for editing`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoStory(page, 'chat-chatcomposer--capture-menu', {
      globals: `composerEditor:${editor}`,
    });
    const input = page.getByRole('textbox', { name: 'Message input' });
    const grid = page.locator('[data-slot="chat-composer-grid"]');
    const scroller = grid.locator('[data-mieweb-chat-input]');
    await expect(input).toBeVisible();
    const restingHeight = (await grid.boundingBox())!.height;
    const oneLineHeight = (await scroller.boundingBox())!.height;

    const lines = [
      'This is a composer while in focus taking up more room across two lines.',
      ...Array.from({ length: 9 }, (_, index) => `Draft line ${index + 2}`),
    ];
    await input.fill(lines[0]);
    await expect
      .poll(async () => (await scroller.boundingBox())!.height)
      .toBeGreaterThan(oneLineHeight);
    expect((await scroller.boundingBox())!.height).toBeLessThan(160);
    await input.fill(lines.join('\n'));
    // Collapse the selection at the end, as after typing the last line.
    await input.press('ControlOrMeta+a');
    await input.press('ArrowRight');
    await expect(scroller).toHaveCSS('height', '160px');
    await scroller.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect
      .poll(() => scroller.evaluate((el) => el.scrollTop))
      .toBeGreaterThan(0);

    await input.blur();
    await expect
      .poll(async () => (await grid.boundingBox())!.height)
      .toBeLessThanOrEqual(restingHeight + 1);
    await expect
      .poll(async () => (await scroller.boundingBox())!.height)
      .toBeLessThanOrEqual(oneLineHeight + 1);
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(0);
    if (editor === 'rich') {
      const firstLine = (await input.locator('p').first().boundingBox())!.y;
      const viewport = (await scroller.boundingBox())!;
      expect(firstLine).toBeGreaterThanOrEqual(viewport.y);
      expect(firstLine).toBeLessThan(viewport.y + viewport.height);
    }

    await input.focus();
    await expect(scroller).toHaveCSS('height', '160px');
    if (editor === 'plain') {
      await expect(input).toHaveValue(lines.join('\n'));
    } else {
      await expect(input.locator('p')).toHaveText(lines);
      await expect
        .poll(() =>
          scroller.evaluate((el) => {
            const caret = el.ownerDocument
              .getSelection()!
              .getRangeAt(0)
              .getBoundingClientRect();
            const viewport = el.getBoundingClientRect();
            return (
              caret.height > 0 &&
              caret.top >= viewport.top - 1 &&
              caret.bottom <= viewport.bottom + 1
            );
          })
        )
        .toBe(true);
    }
  });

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

for (const editor of ['plain', 'rich']) {
  test(`${editor}: desktop and explicitly stacked drafts stay multiline on blur`, async ({
    page,
  }) => {
    for (const { width, args, row } of [
      { width: 1024, args: undefined, row: '1' },
      { width: 390, args: 'layout:stacked', row: '2' },
    ]) {
      await page.setViewportSize({ width, height: 844 });
      await gotoStory(page, 'chat-chatcomposer--capture-menu', {
        globals: `composerEditor:${editor}`,
        args,
      });
      const input = page.getByRole('textbox', { name: 'Message input' });
      const add = page.getByRole('button', { name: 'Add to message' });
      const gridRow = () =>
        add.evaluate(
          (el) =>
            getComputedStyle(el.closest('[class*="col-start-1"]')!).gridRowStart
        );
      const scroller = page.locator('[data-mieweb-chat-input]');
      await expect(input).toBeVisible();
      const emptyHeight = (await scroller.boundingBox())!.height;
      await expect.poll(gridRow).toBe(row);
      await input.fill('First line\nSecond line\nThird line');
      await expect.poll(gridRow).toBe(row);
      await input.blur();
      await expect.poll(gridRow).toBe(row);
      await expect
        .poll(async () => (await scroller.boundingBox())!.height)
        .toBeGreaterThan(emptyHeight * 2);
    }
  });
}
