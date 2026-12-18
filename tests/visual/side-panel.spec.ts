import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectDocumentDirection, gotoStory } from './helpers';

// SidePanel: from md an in-flow column at the frame's inline end with a
// resize handle on its inline-start edge; below md an overlay that covers the
// frame and inerts the primary view, returning focus to the opener on hide.
test.use({ locale: 'en-US', timezoneId: 'UTC' });

const STORY = 'navigation-sidepanel--default';
const DESKTOP = { width: 1024, height: 700 };
const PHONE = { width: 390, height: 844 };

const desktopVariants = [
  ['', ''],
  ['-dark', 'theme:dark'],
  ['-rtl', 'direction:rtl'],
] as const;

async function box(locator: Locator) {
  const rect = await locator.boundingBox();
  expect(rect).not.toBeNull();
  return rect!;
}

async function openStory(page: Page, globals: string) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await gotoStory(page, STORY, { globals });
  const panel = page.locator('aside[data-slot="side-panel"]');
  await expect(panel).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
  return {
    panel,
    frame: panel.locator('xpath=..'),
    main: page.locator('main'),
  };
}

test.describe('Visual Regression Tests - SidePanel', () => {
  for (const [name, globals] of desktopVariants) {
    test(`SidePanel - Desktop${name}`, async ({ page }) => {
      const rtl = name === '-rtl';
      await page.setViewportSize(DESKTOP);
      const { panel, frame, main } = await openStory(page, globals);
      await expectDocumentDirection(page, rtl ? 'rtl' : 'ltr');

      // In flow at the inline end, beside the primary view.
      const [frameBox, panelBox, mainBox] = await Promise.all([
        box(frame),
        box(panel),
        box(main),
      ]);
      expect(panelBox.width).toBeCloseTo(384, 0);
      if (rtl) {
        expect(panelBox.x).toBeCloseTo(frameBox.x, 0);
        expect(mainBox.x).toBeGreaterThanOrEqual(
          panelBox.x + panelBox.width - 1
        );
      } else {
        expect(panelBox.x + panelBox.width).toBeCloseTo(
          frameBox.x + frameBox.width,
          0
        );
        expect(mainBox.x + mainBox.width).toBeLessThanOrEqual(panelBox.x + 1);
      }
      await expect(main).not.toHaveAttribute('inert');

      // The resize handle sits on the panel's inline-start edge.
      const handleBox = await box(panel.getByRole('separator'));
      const handleCenter = handleBox.x + handleBox.width / 2;
      const inlineStart = rtl ? panelBox.x + panelBox.width : panelBox.x;
      expect(Math.abs(handleCenter - inlineStart)).toBeLessThanOrEqual(4);

      // The hide icon points toward the inline end in either direction.
      const iconScale = await panel
        .getByRole('button', { name: 'Hide panel' })
        .locator('svg')
        .evaluate((icon) => getComputedStyle(icon).scale);
      expect(iconScale).toBe(rtl ? '-1 1' : 'none');

      await expect(frame).toHaveScreenshot(`side-panel-desktop${name}.png`, {
        animations: 'disabled',
      });

      // A long close label, once focused, truncates instead of pushing the
      // hide button out of the panel.
      const closeActive = panel.locator(
        '[data-slot="side-panel-close-active"]'
      );
      await closeActive.focus();
      await closeActive.evaluate((button) => {
        const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
        walker.nextNode()!.nodeValue = `Close ${'very-long-file-name-'.repeat(20)}.ts`;
      });
      const hideBox = await box(
        panel.getByRole('button', { name: 'Hide panel' })
      );
      expect(hideBox.x).toBeGreaterThanOrEqual(panelBox.x);
      expect(hideBox.x + hideBox.width).toBeLessThanOrEqual(
        panelBox.x + panelBox.width
      );
    });
  }

  test('SidePanel - Mobile overlay', async ({ page }) => {
    await page.setViewportSize(PHONE);
    const { panel, frame, main } = await openStory(page, '');

    // Covers the frame and takes the primary view out of reach.
    const [frameBox, panelBox] = await Promise.all([box(frame), box(panel)]);
    expect(panelBox.x).toBeCloseTo(frameBox.x, 0);
    expect(panelBox.width).toBeCloseTo(frameBox.width, 0);
    // The frame's 1px bottom border sits outside the overlay's inset-0 box.
    expect(panelBox.height).toBeGreaterThanOrEqual(frameBox.height - 1);
    await expect(main).toHaveAttribute('inert');
    await expect(panel.getByRole('separator')).toBeHidden();

    await expect(frame).toHaveScreenshot('side-panel-mobile.png', {
      animations: 'disabled',
    });

    // Opening from the toggle moves focus into the panel, and hiding from the
    // keyboard returns it to the toggle. (The story loads open, with no
    // opener, so close it first.)
    const hide = panel.getByRole('button', { name: 'Hide panel' });
    await hide.click();
    await expect(panel).toBeHidden();
    await expect(main).not.toHaveAttribute('inert');
    const toggle = main.getByRole('button', { name: 'Panel' });
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(panel.getByRole('tab', { selected: true })).toBeFocused();
    await hide.focus();
    await page.keyboard.press('Enter');
    await expect(panel).toBeHidden();
    await expect(toggle).toBeFocused();
  });
});
