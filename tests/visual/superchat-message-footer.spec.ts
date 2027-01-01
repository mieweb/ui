import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectDocumentDirection, gotoStory } from './helpers';

// SuperChat's per-message host footer: version arrows under the local user's
// message and a model badge with feedback under agents'. Each footer stays
// within the 85% cap and lines up with its bubble's edge, in either
// direction and on a phone. Times are fixed in the fixtures, so the locale
// and zone fix how they print.
test.use({ locale: 'en-US', timezoneId: 'UTC' });

const STORY = 'superchat-inbox--message-footer';
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 960, height: 860 };

const variants = [
  ['', DESKTOP, ''],
  ['-dark', DESKTOP, 'theme:dark'],
  ['-phone', PHONE, ''],
  ['-rtl', DESKTOP, 'direction:rtl'],
  ['-phone-rtl', PHONE, 'direction:rtl'],
] as const;

/** Opens the conversation (a phone starts on the list) at its first message. */
async function openThreadStart(page: Page) {
  const conversation = page.getByRole('button', { name: /Intake review/ });
  if (await conversation.isVisible()) await conversation.click();
  const thread = page.getByRole('log', { name: 'Messages' });
  await expect(thread).toBeVisible({ timeout: 15000 });
  // A phone mounts the log after the tap. Let it finish opening at the
  // newest message before scrolling back to the footer under test.
  await page.evaluate(() => document.fonts.ready);
  await expect
    .poll(() =>
      thread.evaluate(
        (log) => log.scrollHeight - log.scrollTop - log.clientHeight
      )
    )
    .toBeLessThan(2);
  await thread.evaluate((log) => log.scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(() => thread.evaluate((log) => log.scrollTop)).toBe(0);
  return thread;
}

/** The first message row whose footer holds the given control. */
function rowWithFooterControl(thread: Locator, control: string) {
  return thread
    .locator('[data-slot="superchat-message"]')
    .filter({
      has: thread.page().getByRole('button', { name: control, exact: true }),
    })
    .first();
}

/**
 * The footer stays within 85% of the message column and starts on the
 * bubble's side: the inline end for the local user, the inline start for
 * others.
 */
async function expectFooterAligned(
  row: Locator,
  { isSelf, rtl }: { isSelf: boolean; rtl: boolean }
) {
  const footer = row.locator('[data-slot="superchat-message-footer"]');
  const bubble = row.locator('[data-slot="superchat-bubble"]');
  const column = footer.locator('xpath=..');
  const [footerBox, bubbleBox, columnBox] = await Promise.all([
    footer.boundingBox(),
    bubble.boundingBox(),
    column.boundingBox(),
  ]);
  expect(footerBox!.width).toBeLessThanOrEqual(columnBox!.width * 0.85 + 1);
  expect(footerBox!.x).toBeGreaterThanOrEqual(columnBox!.x - 1);
  expect(footerBox!.x + footerBox!.width).toBeLessThanOrEqual(
    columnBox!.x + columnBox!.width + 1
  );
  // Self messages sit at the inline end; the physical side flips with RTL.
  const alignRight = isSelf !== rtl;
  if (alignRight) {
    expect(
      Math.abs(
        footerBox!.x + footerBox!.width - (bubbleBox!.x + bubbleBox!.width)
      )
    ).toBeLessThanOrEqual(1);
  } else {
    expect(Math.abs(footerBox!.x - bubbleBox!.x)).toBeLessThanOrEqual(1);
  }
}

test.describe('Visual Regression Tests - SuperChat message footer', () => {
  for (const [name, viewport, globals] of variants) {
    test(`SuperChat - Message footer${name}`, async ({ page }) => {
      const rtl = name.endsWith('-rtl');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize(viewport);
      await gotoStory(page, STORY, { globals });
      await expectDocumentDirection(page, rtl ? 'rtl' : 'ltr');

      const thread = await openThreadStart(page);
      const selfRow = rowWithFooterControl(thread, 'Previous version');
      const agentRow = rowWithFooterControl(thread, 'Good response');
      await expect(selfRow).toBeVisible();
      await expect(agentRow).toBeVisible();
      await expectFooterAligned(selfRow, { isSelf: true, rtl });
      await expectFooterAligned(agentRow, { isSelf: false, rtl });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth
        )
      ).toBe(true);

      await expect(page).toHaveScreenshot(
        `superchat-message-footer${name}.png`,
        { animations: 'disabled' }
      );
    });
  }
});
