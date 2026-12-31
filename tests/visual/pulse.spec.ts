import { expect, test } from '@playwright/test';
import { expectDocumentDirection, gotoStory } from './helpers';

test('select and edit a Pulse draft with the keyboard on a narrow RTL screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await gotoStory(page, 'editors-pulse--drafts-and-edit', {
    globals: 'direction:rtl;theme:dark;brand:enterprise-health',
  });
  await expectDocumentDirection(page, 'rtl');
  const drafts = page.getByRole('list', { name: 'Monitor walkthrough drafts' });
  const draft = drafts.getByRole('button', { name: 'Monitor setup' });
  await draft.focus();
  await page.keyboard.press('Enter');
  const edit = page.getByRole('button', { name: 'Edit Monitor setup' });
  await expect(edit).toBeInViewport();
  const alignment = await draft.evaluate((button) => ({
    icon: button.querySelector('svg')!.getBoundingClientRect().x,
    label: button.querySelector('bdi')!.getBoundingClientRect().x,
  }));
  expect(alignment.icon).toBeGreaterThan(alignment.label);
  await expect(drafts).toHaveScreenshot('pulse-drafts-rtl.png');
  await edit.press('Space');
  await expect(page.getByText('Export ready for preview')).toBeVisible();
  await expect(
    page.getByLabel('Monitor walkthrough', { exact: true })
  ).toHaveAttribute('src', /rhythm-strip\.mp4/);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(360);
});

test('a narrow RTL composer keeps Pulse directly reachable alongside the file picker', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await gotoStory(page, 'editors-pulse--chat-attachment', {
    globals: 'direction:rtl;theme:dark;brand:enterprise-health',
  });
  await expectDocumentDirection(page, 'rtl');
  const ribbon = page.getByRole('toolbar', { name: 'Record and capture' });
  const video = ribbon.getByRole('button', {
    name: 'Record video',
    exact: true,
  });
  await expect(video).toBeInViewport();
  const app = ribbon.getByRole('button', { name: 'Open Pulse app' });
  await expect(app).toBeInViewport();
  await app.press('Enter');
  await expect(app).toBeDisabled();
  await expect(page.locator('[data-slot="attachment-preview"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Return from Pulse' }).click();
  await expect(app).toBeEnabled();
  await expect(
    ribbon.getByRole('button', { name: 'Attach files' })
  ).toBeInViewport();
  await video.press('Enter');
  await expect(page.locator('[data-slot="attachment-preview"]')).toHaveCount(1);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(360);
});

test('the Pulse menu action attaches one video to the composer', async ({
  page,
}) => {
  await gotoStory(page, 'editors-pulse--chat-attachment');
  await page.getByRole('button', { name: 'Undock capture ribbon' }).click();
  await page.getByRole('button', { name: 'Add to message' }).click();
  await page.getByRole('menuitem', { name: 'Open Pulse app' }).click();
  await expect(
    page.getByRole('button', { name: 'Return from Pulse' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Add to message' }).click();
  await expect(
    page.getByRole('menuitem', { name: 'Open Pulse app' })
  ).toBeDisabled();
  await page.getByRole('menuitem', { name: 'Record video' }).click();
  await expect(page.locator('[data-slot="attachment-preview"]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(
    page.getByText('Demo message sent locally with video.')
  ).toBeVisible();
});

test('the Pulse ribbon inserts a video into the document', async ({ page }) => {
  await gotoStory(page, 'editors-pulse--document-video');
  await page.getByRole('button', { name: 'Record video', exact: true }).click();
  await expect(page.getByText('Sample video inserted.')).toBeVisible();
  await expect(page.locator('#storybook-root video')).toHaveCount(1);
});

test.describe('touch input on the shared capture ribbon', () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 740 },
  });

  test('tapping Pulse and re-docking do not leave tooltips over the composer', async ({
    page,
  }) => {
    await gotoStory(page, 'editors-pulse--chat-attachment');
    const tip = page.getByRole('tooltip');
    await page.getByRole('button', { name: 'Record video', exact: true }).tap();
    await expect(page.locator('[data-slot="attachment-preview"]')).toHaveCount(
      1
    );
    // Both compatibility mouse events and programmatic focus can show a tip.
    await page.waitForTimeout(350);
    await expect(tip).toHaveCount(0);
    await page.getByRole('button', { name: 'Undock capture ribbon' }).tap();
    await page.getByRole('button', { name: 'Add to message' }).tap();
    await page.getByRole('menuitem', { name: 'Dock capture ribbon' }).tap();
    await expect(
      page.getByRole('button', { name: 'Capture image' })
    ).toBeFocused();
    await page.waitForTimeout(350);
    await expect(tip).toHaveCount(0);
    await page.keyboard.press('Tab');
    await expect(tip).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(tip).toHaveCount(0);
  });
});
