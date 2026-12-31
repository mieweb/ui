import { expect, test } from '@playwright/test';
import { expectDocumentDirection, gotoStory } from './helpers';

test.use({ locale: 'en-US', timezoneId: 'UTC' });

for (const virtualized of [false, true]) {
  const mode = virtualized ? 'virtualized' : 'ordinary';
  for (const width of [320, 390, 430]) {
    test(`SuperChat compact dividers and bubble widths at ${width}px (${mode})`, async ({
      page,
    }) => {
      // Swap authors between renderers and exercise both writing directions.
      const viewer = virtualized ? 'u2' : 'u1';
      const direction = width === 390 ? 'rtl' : 'ltr';
      await page.setViewportSize({ width, height: 780 });
      await gotoStory(page, 'superchat-superchat-panel--compact-dividers', {
        args: `virtualized:${virtualized};currentParticipantId:${viewer}`,
        globals: `direction:${direction}`,
      });
      await expectDocumentDirection(page, direction);
      const thread = page.locator('[data-slot="superchat-thread"]');
      const rows = thread.locator('[data-slot="superchat-message"]');
      const bubbles = thread.locator('[data-slot="superchat-bubble"]');
      const dates = thread.locator('[data-slot="superchat-system-message"]');
      await expect(bubbles).toHaveCount(2);
      await expect(dates).toHaveCount(2);
      // A dropped Storybook arg must not silently exercise one renderer twice.
      await expect(thread.locator('[data-index="0"]')).toHaveCount(
        virtualized ? 1 : 0
      );
      await page.evaluate(() => document.fonts.ready);

      const pane = (await thread.boundingBox())!;
      const long = (await bubbles.first().boundingBox())!;
      const short = (await bubbles.last().boundingBox())!;
      const divider = (await dates.last().boundingBox())!;
      const reply = (await rows.last().boundingBox())!;
      // Only the two insets and the sender's avatar and gap consume width.
      const reachesLeft = (viewer === 'u1') !== (direction === 'rtl');
      expect(long.width).toBeCloseTo(pane.width - 2 * 12 - 24 - 8, 0);
      expect(long.x - pane.x).toBeCloseTo(reachesLeft ? 12 : 44, 0);
      const textWidth = await bubbles
        .last()
        .locator('p')
        .evaluate((text) => {
          const range = document.createRange();
          range.selectNodeContents(text);
          return range.getBoundingClientRect().width;
        });
      expect(short.width).toBeCloseTo(textWidth + 2 * 12, 0);
      expect(short.height).toBeCloseTo(20 + 2 * 6, 0);
      expect(divider.y - (long.y + long.height)).toBeCloseTo(8, 0);
      await expect(dates.last()).toHaveCSS('line-height', '16px');
      expect(reply.y - (divider.y + divider.height)).toBeCloseTo(8, 0);
      expect(reply.y - (long.y + long.height)).toBeLessThanOrEqual(
        short.height
      );
      expect(
        await thread.evaluate((el) => el.scrollWidth <= el.clientWidth)
      ).toBe(true);
    });
  }

  test(`SuperChat shows the day while scrolling through a long thread (${mode})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await gotoStory(page, 'superchat-superchat-panel--floating-date', {
      args: `virtualized:${virtualized}`,
    });
    const thread = page.locator('[data-slot="superchat-thread"]');
    const date = page.locator('[data-slot="superchat-floating-date"]');
    await expect(thread.getByText('On my way.')).toBeInViewport();
    await thread.evaluate((el) => {
      el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
    });
    await expect(date).toBeVisible();
    await expect(date).toHaveText('Tue, Dec 8');
    await expect(date).toBeHidden();

    // Hover a later day to distinguish the row's date from the scroll position.
    await thread.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    const rows = thread.locator('[data-slot="superchat-message"]');
    for (const [index, own] of [
      [-1, true],
      [-2, false],
    ] as const) {
      const sender = rows
        .nth(index)
        .locator('[data-slot="superchat-message-meta"]');
      await sender.hover();
      await expect(date).toHaveText('Wed, Dec 9');
      const meta = (await sender.boundingBox())!;
      await expect
        .poll(async () => (await date.boundingBox())?.y)
        .toBeCloseTo(meta.y, 0);
      const pill = (await date.boundingBox())!;
      if (own) expect(pill.x + pill.width).toBeLessThan(meta.x);
      else expect(pill.x).toBeGreaterThan(meta.x + meta.width);
    }
    await page.keyboard.press('Escape');
    await expect(date).toBeHidden();
  });
}
