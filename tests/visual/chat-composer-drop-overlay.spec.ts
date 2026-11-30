import { expect, test, type Locator, type Page } from '@playwright/test';
import { gotoStory } from './helpers';

// While files are dragged over the one-row composer, the dashed drop overlay
// must contain its icon and label (it used to stack them past the border).

/** Starts a file drag over the composer card and returns the overlay. */
async function dragFileOverComposer(page: Page): Promise<Locator> {
  const card = page.locator('[data-slot="chat-composer-card"]');
  await card.evaluate((element) => {
    const data = new DataTransfer();
    data.items.add(new File(['x'], 'photo.png', { type: 'image/png' }));
    element.dispatchEvent(
      new DragEvent('dragenter', {
        bubbles: true,
        cancelable: true,
        dataTransfer: data,
      })
    );
  });
  const overlay = page.locator('.border-dashed');
  await expect(overlay).toBeVisible();
  return overlay;
}

/** Asserts the overlay's icon and label sit inside its dashed border box. */
async function expectContentInside(overlay: Locator) {
  const bounds = await overlay.boundingBox();
  const icon = await overlay.locator('svg').boundingBox();
  const label = await overlay.locator('p').boundingBox();
  for (const box of [icon, label]) {
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(bounds!.x);
    expect(box!.y).toBeGreaterThanOrEqual(bounds!.y);
    expect(box!.x + box!.width).toBeLessThanOrEqual(
      bounds!.x + bounds!.width + 0.5
    );
    expect(box!.y + box!.height).toBeLessThanOrEqual(
      bounds!.y + bounds!.height + 0.5
    );
  }
}

test.describe('ChatComposer - drop overlay', () => {
  // At 960px wide the composer is a single row; narrower it wraps to two.
  test('one-row composer', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 400 });
    await gotoStory(page, 'chat-chatcomposer--default', {
      globals: 'theme:light',
    });
    const overlay = await dragFileOverComposer(page);
    await expectContentInside(overlay);
    await expect(page.locator('[data-slot="chat-composer"]')).toHaveScreenshot(
      'chat-composer-drop-overlay-one-row.png',
      { animations: 'disabled' }
    );
  });
});
