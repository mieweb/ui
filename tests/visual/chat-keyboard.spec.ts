import { expect, test } from '@playwright/test';
import { gotoStory, setKeyboardViewport } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test('SuperChat keeps a sent message at the visible top when the keyboard pans the outer page', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('https://ozwellapi.os.mieweb.org/**', (route) =>
    route.abort()
  );
  await page.route('https://placehold.co/**', (route) => route.abort());
  await page.goto(
    '/?path=/story/superchat-inbox--playground&globals=composerEditor:plain'
  );
  const canvas = page.frameLocator('#storybook-preview-iframe');
  await canvas.getByRole('button', { name: /Intake review/ }).tap();
  const thread = canvas.getByRole('log', { name: 'Messages' });
  const draft = canvas.getByRole('textbox', { name: 'Message', exact: true });
  await draft.fill('Hi');
  // Let the lazy history and expanding composer finish changing the layout.
  await expect(thread.getByRole('region', { name: 'Diagram' })).toBeVisible();
  await expect(thread.getByRole('gridcell', { name: '93010' })).toBeVisible();
  await canvas
    .locator('[data-slot="chat-composer-grid"]')
    .evaluate(async (grid) => {
      await Promise.allSettled(grid.getAnimations().map((a) => a.finished));
    });
  // Safari pans the page while the embedded thread retains its layout height.
  const keyboard = { offsetTop: 350, height: 494 };
  await setKeyboardViewport(page, keyboard);
  await thread.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  const bottomGap = () =>
    thread.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop);
  await expect.poll(bottomGap).toBeLessThanOrEqual(1);
  await canvas.getByRole('button', { name: 'Send message', exact: true }).tap();
  await expect(draft).toBeFocused();
  const sent = thread
    .locator('[data-slot="superchat-turn"]')
    .getByRole('article');
  await expect(sent.getByText('Hi', { exact: true })).toBeVisible();
  // boundingBox reports the outer page's coordinates. After scrolling, only
  // the thread's 16px padding should separate the row from the visible top.
  await expect.poll(bottomGap).toBeLessThanOrEqual(1);
  const bounds = (await sent.boundingBox())!;
  expect(bounds.y).toBeGreaterThanOrEqual(keyboard.offsetTop);
  expect(bounds.y).toBeLessThanOrEqual(keyboard.offsetTop + 18);
  await expect(
    canvas.locator('[data-slot="superchat-jump-to-bottom"]')
  ).toBeHidden();
});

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
