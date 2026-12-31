import { expect, test, type Locator, type Page } from '@playwright/test';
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
    const { thread, date } = await openFloatingThread(page, virtualized);
    const tuesday = 'Tue, Dec 8';
    const wednesday = 'Wed, Dec 9';
    // Wednesday's divider is above the viewport. The pill fades at rest and
    // either sender's timestamp brings it back at the same center point.
    await thread.evaluate((el) =>
      el.scrollBy({ top: -24, behavior: 'instant' })
    );
    await expectPinned(thread, date, wednesday);
    await expect(date).toBeHidden();
    for (const own of [true, false]) {
      await thread
        .locator(`[data-self="${own}"] [data-slot="superchat-message-meta"]`)
        .last()
        .getByText(/\d+:\d+/)
        .hover();
      await expectPinned(thread, date, wednesday);
      await page.keyboard.press('Escape');
      await expect(date).toBeHidden();
    }
    await page.mouse.move(0, 0);

    await expectDayHandoff(thread, date, tuesday, wednesday);

    // The first divider is still below the pin line at the top of the log.
    await thread.evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }));
    await expect(thread.getByText('Sun, Dec 6')).toBeInViewport();
    await expect(date).toBeHidden();
  });

  test(`SuperChat keeps the date while inspecting a visible message across scrolls (${mode})`, async ({
    page,
  }) => {
    await page.clock.install();
    const { thread, date } = await openFloatingThread(page, virtualized);
    const post = thread.locator('[data-slot="superchat-message"]').nth(-3);
    const timestamp = post
      .locator('[data-slot="superchat-message-meta"]')
      .getByText(/\d+:\d+/)
      .last();
    const action = post.getByRole('button').first();
    const scroll = async (delta: number) => {
      await thread.evaluate(
        (el, top) =>
          new Promise<void>((resolve) => {
            el.addEventListener('scroll', () => resolve(), { once: true });
            el.scrollBy({ top, behavior: 'instant' });
          }),
        delta
      );
      await expectPinned(thread, date, 'Wed, Dec 9');
    };
    const expectHeld = async () => {
      // Advance past the scroll timeout and finish any CSS fade it started.
      await page.clock.fastForward(1500);
      await date.evaluate(async (pill) => {
        const fades = pill.parentElement!.getAnimations();
        await Promise.allSettled(fades.map((animation) => animation.finished));
      });
      await expectPinned(thread, date, 'Wed, Dec 9');
    };

    await scroll(-12);
    await timestamp.hover();
    await expectHeld();
    await scroll(-3);
    await expectHeld();
    await page.mouse.move(0, 0);
    await expect(date).toBeHidden();

    await action.focus();
    await scroll(-3);
    await expect(action).toBeFocused();
    await expectHeld();
    // A focused action below the fold must no longer hold the date open.
    await scroll(-320);
    await expect(action).not.toBeInViewport();
    await page.clock.fastForward(1500);
    await expect(date).toBeHidden();
  });

  test(`SuperChat leads each newest-first day with its own divider (${mode})`, async ({
    page,
  }) => {
    const { thread, date } = await openFloatingThread(
      page,
      virtualized,
      'desc'
    );
    const rows = thread.locator(
      '[data-day-divider="true"], [data-slot="superchat-bubble"]'
    );
    await expect(rows.first()).toHaveText('Wed, Dec 9');
    await expect(rows.nth(1)).toHaveText('On my way.');
    await expect(rows.nth(2)).toHaveText('Ready when you are.');
    await thread
      .locator('[data-slot="superchat-message-meta"]')
      .first()
      .hover();
    await expect(date).toBeHidden();
    await page.mouse.move(0, 0);
    await expectDayHandoff(thread, date, 'Wed, Dec 9', 'Tue, Dec 8');
    await expect(thread.getByText('I’ll bring both boards.')).toBeInViewport();
  });
}

test('SuperChat follows the log when a keyboard inset changes while the date is visible', async ({
  page,
}) => {
  const { thread, date } = await openFloatingThread(page, false);
  const start = (await thread.boundingBox())!.y;
  await thread.evaluate((el) =>
    el.scrollBy({ top: -180, behavior: 'instant' })
  );
  await expectPinned(thread, date, 'Wed, Dec 9');

  // Simulate the margin from turnLayout.inset without triggering a new scroll.
  for (const inset of [72, 0]) {
    await thread.evaluate((el, px) => {
      el.style.marginBlockStart = px + 'px';
    }, inset);
    await expect
      .poll(async () => (await thread.boundingBox())?.y)
      .toBeCloseTo(start + inset, 0);
    await expectPinned(thread, date, 'Wed, Dec 9');
  }
});

async function openFloatingThread(
  page: Page,
  virtualized: boolean,
  order: 'asc' | 'desc' = 'asc'
) {
  await page.setViewportSize({ width: 390, height: 780 });
  await gotoStory(page, 'superchat-superchat-panel--floating-date', {
    args: `virtualized:${virtualized};order:${order}`,
  });
  const thread = page.locator('[data-slot="superchat-thread"]');
  const date = page.locator('[data-slot="superchat-floating-date"]');
  await expect(thread.getByText('On my way.')).toBeInViewport();
  await page.evaluate(() => document.fonts.ready);
  return { thread, date };
}

async function expectPinned(thread: Locator, date: Locator, day: string) {
  const pane = (await thread.boundingBox())!;
  await expect(date).toHaveText(day);
  await expect(date).toBeVisible();
  await expect
    .poll(async () => (await date.boundingBox())?.y)
    .toBeCloseTo(pane.y + 8, 0);
  const pill = (await date.boundingBox())!;
  expect(pill.x + pill.width / 2).toBeCloseTo(pane.x + pane.width / 2, 0);
}

async function expectDayHandoff(
  thread: Locator,
  date: Locator,
  previous: string,
  next: string
) {
  const pane = (await thread.boundingBox())!;
  const divider = thread.locator('[data-day-divider="true"]').filter({
    hasText: next,
  });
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
    await expect(date).toHaveText(previous);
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
  await expectPinned(thread, date, previous);
  // At the pin line the original label is still on screen. Both Escape and
  // the idle fade must give it back when the floating copy goes away.
  for (const dismiss of ['escape', 'idle']) {
    await expectPush();
    await moveDivider(8);
    await expectPinned(thread, date, next);
    await expect(divider).toHaveCSS('opacity', '0');
    if (dismiss === 'escape') await thread.page().keyboard.press('Escape');
    await expect(date).toBeHidden();
    await expect(divider).not.toHaveAttribute('data-pinned');
    await expect(divider).toHaveCSS('opacity', '1');
    await expect(divider).toBeInViewport();
  }
  await moveDivider(-40);
  await expectPinned(thread, date, next);
  await expectPush();
  await moveDivider(80);
  await expectPinned(thread, date, previous);
}
