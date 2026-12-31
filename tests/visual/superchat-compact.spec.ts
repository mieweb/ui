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

  test(`SuperChat centers the pinned day and hands it off in both scroll directions (${mode})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await gotoStory(page, 'superchat-superchat-panel--floating-date', {
      args: `virtualized:${virtualized}`,
    });
    const thread = page.locator('[data-slot="superchat-thread"]');
    const date = page.locator('[data-slot="superchat-floating-date"]');
    await expect(thread.getByText('On my way.')).toBeInViewport();
    await page.evaluate(() => document.fonts.ready);
    const pane = (await thread.boundingBox())!;
    const tuesday = 'Tue, Dec 8';
    const wednesday = 'Wed, Dec 9';
    const divider = thread.locator('[data-day-divider="true"]').filter({
      hasText: wednesday,
    });
    const expectPinned = async (day: string) => {
      await expect(date).toHaveText(day);
      await expect(date).toBeVisible();
      await expect
        .poll(async () => (await date.boundingBox())?.y)
        .toBeCloseTo(pane.y + 8, 0);
      const pill = (await date.boundingBox())!;
      expect(pill.x + pill.width / 2).toBeCloseTo(pane.x + pane.width / 2, 0);
    };

    // Wednesday's divider is above the viewport. The pill fades at rest and
    // either sender's timestamp brings it back at the same center point.
    await thread.evaluate((el) =>
      el.scrollBy({ top: -24, behavior: 'instant' })
    );
    await expectPinned(wednesday);
    await expect(date).toBeHidden();
    for (const own of [true, false]) {
      await thread
        .locator(`[data-self="${own}"] [data-slot="superchat-message-meta"]`)
        .last()
        .getByText(/\d+:\d+/)
        .hover();
      await expectPinned(wednesday);
      await page.keyboard.press('Escape');
      await expect(date).toBeHidden();
    }
    await page.mouse.move(0, 0);

    // Bring the boundary into the virtual window. Use the measured divider
    // from here on, since wrapped rows and virtual estimates vary by engine.
    await thread.evaluate((el) => {
      el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
    });
    const moveDivider = async (top: number) => {
      await expect
        .poll(async () => {
          const y = await divider.evaluate(
            (el) => el.getBoundingClientRect().top
          );
          const delta = y - pane.y - top;
          if (Math.abs(delta) > 0.5) {
            await thread.evaluate(
              (el, dy) => el.scrollBy({ top: dy, behavior: 'instant' }),
              delta
            );
          }
          return Math.abs(delta);
        })
        .toBeLessThanOrEqual(0.5);
    };
    const expectPush = async () => {
      await moveDivider(18);
      await expect(date).toHaveText(tuesday);
      await expect(divider).toHaveCSS('opacity', '1');
      // The outgoing date clears the approaching divider by one row gap.
      await expect
        .poll(async () => {
          const pill = (await date.boundingBox())!;
          return (await divider.boundingBox())!.y - (pill.y + pill.height);
        })
        .toBeCloseTo(8, 0);
    };

    await moveDivider(80);
    await expectPinned(tuesday);
    await expectPush();
    await moveDivider(8);
    await expectPinned(wednesday);
    await expect(divider).toHaveCSS('opacity', '0');
    await moveDivider(-40);
    await expectPinned(wednesday);
    await expectPush();
    await moveDivider(80);
    await expectPinned(tuesday);

    // The first divider is still below the pin line at the top of the log.
    await thread.evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }));
    await expect(thread.getByText('Sun, Dec 6')).toBeInViewport();
    await expect(date).toBeHidden();
  });
}
