import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectDocumentDirection, gotoStory } from './helpers';

// SuperChat's host header actions: Back (phones only), then the host's
// actions, then Close, reachable in that order by Tab. On a narrow panel the
// title and participants give way, so they never run under the actions and
// nothing leaves the header, in either direction.
test.use({ locale: 'en-US', timezoneId: 'UTC' });

const STORY = 'superchat-inbox--header-actions';
const DESKTOP = { width: 960, height: 860 };
const PHONE = { width: 390, height: 844 };
const NARROW = { width: 320, height: 700 };
const ACTIONS = ['Rename conversation', 'Copy link', 'Delete conversation'];

const variants = [
  ['', DESKTOP, ''],
  ['-phone', PHONE, ''],
  ['-rtl', DESKTOP, 'direction:rtl'],
  ['-narrow-rtl', NARROW, 'direction:rtl'],
] as const;

/** Opens the conversation (a phone starts on the list) and returns its header. */
async function openHeader(page: Page) {
  const row = page.getByRole('button', { name: /Intake review/ });
  if (await row.isVisible()) await row.click();
  const header = page
    .locator('section[data-slot="superchat"]')
    .getByRole('banner');
  await expect(header).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
  return header;
}

async function box(locator: Locator) {
  const rect = await locator.boundingBox();
  expect(rect).not.toBeNull();
  return rect!;
}

/**
 * The title block and the action group sit side by side without overlapping
 * (the actions at the inline end), and both stay inside the header.
 */
async function expectHeaderFits(header: Locator, rtl: boolean) {
  const [headerBox, participantsBox, endBox] = await Promise.all([
    box(header),
    box(header.locator('[data-slot="superchat-participants"]')),
    box(header.locator('[data-slot="superchat-header-end"]')),
  ]);
  if (rtl) {
    expect(participantsBox.x).toBeGreaterThanOrEqual(
      endBox.x + endBox.width - 1
    );
  } else {
    expect(participantsBox.x + participantsBox.width).toBeLessThanOrEqual(
      endBox.x + 1
    );
  }
  expect(endBox.x).toBeGreaterThanOrEqual(headerBox.x - 1);
  expect(endBox.x + endBox.width).toBeLessThanOrEqual(
    headerBox.x + headerBox.width + 1
  );
  // Avatars that don't fit spill out of their row; the row must clip them so
  // they never paint under the actions.
  const spills = await header
    .locator('[data-slot="superchat-participants"]')
    .evaluate((row) => {
      const rowBox = row.getBoundingClientRect();
      const overflows = Array.from(row.children).some((avatar) => {
        const r = avatar.getBoundingClientRect();
        return r.left < rowBox.left - 1 || r.right > rowBox.right + 1;
      });
      return overflows && getComputedStyle(row).overflowX === 'visible';
    });
  expect(spills).toBe(false);
}

test.describe('Visual Regression Tests - SuperChat header actions', () => {
  for (const [name, viewport, globals] of variants) {
    test(`SuperChat - Header actions${name}`, async ({ page }) => {
      const rtl = name.endsWith('-rtl');
      const phone = viewport.width < 640;
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize(viewport);
      await gotoStory(page, STORY, { globals });
      await expectDocumentDirection(page, rtl ? 'rtl' : 'ltr');

      const header = await openHeader(page);
      const back = header.getByRole('button', {
        name: 'Back to conversations',
      });
      const order = [...ACTIONS, 'Close conversation'].map((label) =>
        header.getByRole('button', { name: label })
      );
      for (const control of order) await expect(control).toBeVisible();
      await expectHeaderFits(header, rtl);

      // Keyboard: Back → actions → Close on a phone; Back is hidden (and so
      // out of the tab order) from `sm` up.
      await (phone ? expect(back).toBeVisible() : expect(back).toBeHidden());
      const sequence = phone ? [back, ...order] : order;
      await sequence[0]!.focus();
      for (const control of sequence.slice(1)) {
        await page.keyboard.press('Tab');
        await expect(control).toBeFocused();
      }
      await page.locator(':focus').blur();

      await expect(header).toHaveScreenshot(
        `superchat-header-actions${name}.png`,
        { animations: 'disabled' }
      );
    });
  }
});
