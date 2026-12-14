import { expect, test } from '@playwright/test';
import { gotoStory } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test('one vertical touch scrolls the timeline and dismisses the composer keyboard', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Trusted multi-step touch input uses Chromium’s DevTools Protocol.'
  );
  await gotoStory(page, 'chat-chatcomposer--mobile-keyboard-shell', {
    args: 'source:native',
  });
  const draft = page.getByRole('textbox');
  const timeline = page.getByRole('region', { name: 'Messages' });
  const dismiss = page.getByRole('button', { name: 'Dismiss keyboard' });
  await draft.fill('Keep this draft');
  await expect(dismiss).toBeHidden();
  // A browser cannot open an iPhone keyboard. Supply the native geometry
  // event, then let the browser handle the real touch and its default scroll.
  await page.evaluate(() =>
    window.dispatchEvent(
      Object.assign(new Event('keyboardWillShow'), { keyboardHeight: 300 })
    )
  );
  await expect(dismiss).toBeVisible();
  const bounds = await timeline.boundingBox();
  if (!bounds) throw new Error('The message history must be visible.');
  const x = bounds.x + 32;
  const y = bounds.y + Math.min(160, bounds.height * 0.6);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y }],
  });
  for (let dy = 18; dy <= 108; dy += 18) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y - dy }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await expect(draft).not.toBeFocused();
  await expect
    .poll(() => timeline.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
  await expect(draft).toHaveValue('Keep this draft');
  await expect(dismiss).toBeHidden();

  await draft.focus();
  await dismiss.tap();
  await expect(draft).not.toBeFocused();
  await expect(draft).toHaveValue('Keep this draft');
});
