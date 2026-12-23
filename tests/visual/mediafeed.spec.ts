import { expect, test, type Page } from '@playwright/test';

// These checks use the real synthetic recording from the stories. Playback is
// never stubbed: paused/currentTime verify the native playback boundary.
test.use({ locale: 'en-US', timezoneId: 'America/Indiana/Indianapolis' });

async function gotoStory(
  page: Page,
  id: string,
  options: { globals?: string; args?: string } = {}
) {
  const query = new URLSearchParams({ id, viewMode: 'story' });
  // Pin the package-default textarea composer (Storybook defaults to rich).
  query.set(
    'globals',
    [options.globals, 'composerEditor:plain'].filter(Boolean).join(';')
  );
  if (options.args) query.set('args', options.args);
  await page.goto(`/iframe.html?${query}`);
  await expect(page.locator('body')).toHaveClass(/sb-show-main/);
  await expect(page.locator('#storybook-root')).not.toBeEmpty();
}

/**
 * The close-up's Play in the thread. It shares its message with another clip,
 * so it is a gallery cell: a still with no text, its title only in its name.
 */
function closeUpInThread(page: Page) {
  return page
    .getByRole('log', { name: 'Messages' })
    .getByRole('button', { name: 'Play A closer look', exact: true });
}

async function playingCount(page: Page) {
  return page.evaluate(
    () =>
      Array.from(document.querySelectorAll('video')).filter(
        (video) => !video.paused && !video.ended
      ).length
  );
}

test.describe('MediaFeed - native playback and conversation integration', () => {
  test('only the selected native clip plays; navigation and fullscreen transfer playback', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await gotoStory(page, 'media-mediafeed--default');
    const feed = page.locator('[data-slot="viewport"][role="feed"]');
    await expect(feed).toBeVisible({ timeout: 15000 });
    const firstClip = feed.getByRole('article', {
      name: 'A conversation in motion',
    });
    const firstVideo = firstClip.locator('video');
    await expect(firstVideo).toHaveAttribute('src', /^blob:/);
    await expect
      .poll(() =>
        firstVideo.evaluate(
          (video: HTMLVideoElement) => !video.paused && video.currentTime > 0
        )
      )
      .toBe(true);
    await expect.poll(() => playingCount(page)).toBe(1);

    // The image has no transport. Leaving the first clip must pause it, even
    // though every card remains mounted in the inline feed.
    await page.getByRole('button', { name: 'Next item', exact: true }).click();
    await expect(
      feed.getByRole('article', { name: 'The next idea' })
    ).toHaveAttribute('data-active', 'true');
    await expect
      .poll(() =>
        firstVideo.evaluate((video: HTMLVideoElement) => video.paused)
      )
      .toBe(true);
    await expect.poll(() => playingCount(page)).toBe(0);

    await page.getByRole('button', { name: 'Next item', exact: true }).click();
    const lastClip = feed.getByRole('article', { name: 'One more update' });
    const lastVideo = lastClip.locator('video');
    await expect(lastClip).toHaveAttribute('data-active', 'true');
    await expect
      .poll(() =>
        lastVideo.evaluate(
          (video: HTMLVideoElement) => !video.paused && video.currentTime > 0
        )
      )
      .toBe(true);
    await expect.poll(() => playingCount(page)).toBe(1);

    const fullscreenTrigger = lastClip.getByRole('button', {
      name: 'Open fullscreen',
      exact: true,
    });
    await fullscreenTrigger.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect
      .poll(() => lastVideo.evaluate((video: HTMLVideoElement) => video.paused))
      .toBe(true);
    await expect
      .poll(() =>
        dialog
          .locator('video')
          .evaluate((video: HTMLVideoElement) => !video.paused)
      )
      .toBe(true);
    await expect.poll(() => playingCount(page)).toBe(1);

    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(fullscreenTrigger).toBeFocused();
    await expect
      .poll(() =>
        lastVideo.evaluate((video: HTMLVideoElement) => !video.paused)
      )
      .toBe(true);
    await expect.poll(() => playingCount(page)).toBe(1);
  });

  test('Inbox Playground plays the selected recording and returns to the draft', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await gotoStory(page, 'superchat-inbox--playground');
    const thread = page.getByRole('log', { name: 'Messages' });
    const card = thread.getByRole('button', { name: 'Play Rhythm detail' });
    await expect(card).toBeInViewport({ timeout: 15000 });
    await expect(card.locator('img')).toBeVisible();
    await expect(thread.locator('video')).toHaveCount(0);

    const draft = page.getByRole('textbox', { name: 'Message', exact: true });
    await draft.fill('Can we review these together?');
    await card.click();
    const feed = page.getByRole('feed');
    const detail = feed.getByRole('article', { name: 'Rhythm detail' });
    await expect(detail).toHaveAttribute('data-active', 'true');
    await expect(detail.locator('video')).toHaveJSProperty('paused', false);
    await page.getByRole('button', { name: 'Previous item' }).click();
    const overview = feed.getByRole('article', { name: 'Intake recording' });
    await expect(overview).toHaveAttribute('data-active', 'true');
    await expect
      .poll(() =>
        overview
          .locator('video')
          .evaluate(
            (video: HTMLVideoElement) => !video.paused && video.currentTime > 0
          )
      )
      .toBe(true);
    await expect.poll(() => playingCount(page)).toBe(1);
    await page.getByRole('button', { name: 'Back to conversation' }).click();
    await expect(card).toBeFocused();
    await expect(draft).toHaveValue('Can we review these together?');
    await expect.poll(() => playingCount(page)).toBe(0);
  });

  test('thread Play opens and plays the chosen clip; Back preserves draft and another conversation opens its thread', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoStory(page, 'superchat-inbox--media-conversation');
    const feed = page.locator('[data-slot="viewport"][role="feed"]');
    const messages = page.getByRole('log', { name: 'Messages' });
    await expect(messages).toBeVisible({ timeout: 15000 });
    await expect(
      page.getByRole('button', { name: 'Conversation', exact: true })
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Media', exact: true })
    ).toHaveCount(0);
    const attachment = closeUpInThread(page);
    const threadVideo = attachment.locator('video');
    await expect(threadVideo).toHaveAttribute('src', /^blob:/);
    await expect.poll(() => playingCount(page)).toBe(0);
    const composer = page.getByRole('textbox', {
      name: 'Message',
      exact: true,
    });
    await composer.fill('Keep this reply while I browse the recording.');

    await attachment.click();
    await expect(feed).toBeVisible();
    const clip = feed.getByRole('article', {
      name: 'A closer look',
      exact: true,
    });
    await expect(clip).toHaveAttribute('data-active', 'true');
    await expect(clip).toBeFocused();
    await expect
      .poll(() =>
        clip
          .locator('video')
          .evaluate(
            (video: HTMLVideoElement) => !video.paused && video.currentTime > 0
          )
      )
      .toBe(true);
    await expect.poll(() => playingCount(page)).toBe(1);
    await clip
      .getByRole('button', { name: 'Open fullscreen', exact: true })
      .click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect
      .poll(() =>
        dialog
          .locator('video')
          .evaluate((video: HTMLVideoElement) => !video.paused)
      )
      .toBe(true);
    await expect.poll(() => playingCount(page)).toBe(1);
    await dialog.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect.poll(() => playingCount(page)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect
      .poll(() =>
        clip
          .locator('video')
          .evaluate((video: HTMLVideoElement) => video.paused)
      )
      .toBe(true);
    await clip.getByRole('button', { name: 'Play', exact: true }).click();
    await expect.poll(() => playingCount(page)).toBe(1);
    await page
      .getByRole('button', { name: 'Back to conversation', exact: true })
      .click();
    await expect(messages).toBeVisible();
    await expect(attachment).toBeFocused();
    await expect(feed).toHaveCount(0);
    await expect.poll(() => playingCount(page)).toBe(0);
    await expect(composer).toHaveValue(
      'Keep this reply while I browse the recording.'
    );
    await attachment.click();
    await expect(feed).toBeVisible();
    await expect.poll(() => playingCount(page)).toBe(1);
    await expect(composer).toHaveValue(
      'Keep this reply while I browse the recording.'
    );

    await composer.clear();
    await page.getByRole('button', { name: /Planning/ }).click();
    await expect(
      page.getByRole('heading', { name: 'Planning', exact: true })
    ).toBeVisible();
    await expect(messages).toBeVisible();
    await expect(
      page.getByText('No media to display.', { exact: true })
    ).toHaveCount(0);
    await expect(feed).toHaveCount(0);
    await expect(page.locator('video')).toHaveCount(0);
  });
});

test.describe('MediaFeed - overlay layout', () => {
  test('the player drives playback, the clip keeps its shape, focus reads top to bottom', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStory(page, 'media-mediafeed--overlay-phone-portrait');
    const feed = page.locator('[data-slot="viewport"][role="feed"]');
    await expect(feed).toBeVisible({ timeout: 15000 });
    await expect(
      page.locator('[data-component="media-feed"]').first()
    ).toHaveAttribute('data-theme', 'dark');
    const clip = feed.getByRole('article', {
      name: 'Filmed upright on a phone',
    });
    const video = clip.locator('video');
    await expect(video).toHaveAttribute('src', /^blob:/);
    await expect
      .poll(() =>
        video.evaluate(
          (element: HTMLVideoElement) =>
            !element.controls && !element.paused && element.currentTime > 0
        )
      )
      .toBe(true);
    // The video fills the item and fits the clip inside it at its own shape:
    // an upright clip on an upright phone is as tall as the stage.
    const fit = await video.evaluate((element: HTMLVideoElement) => {
      const item = element
        .closest('[data-slot="item"]')!
        .getBoundingClientRect();
      const box = element.getBoundingClientRect();
      return {
        objectFit: getComputedStyle(element).objectFit,
        fillsItem:
          Math.abs(box.width - item.width) < 2 &&
          Math.abs(box.height - item.height) < 2,
        upright: element.videoHeight > element.videoWidth,
      };
    });
    expect(fit).toEqual({
      objectFit: 'contain',
      fillsItem: true,
      upright: true,
    });

    await clip.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect
      .poll(() => video.evaluate((element: HTMLVideoElement) => element.paused))
      .toBe(true);

    // Details come before the player's bar in the tab order.
    await clip.focus();
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(
        () => !!document.activeElement?.closest('[data-slot="details"]')
      )
    ).toBe(true);

    // Previous/Next sit on the end edge.
    const next = await page
      .getByRole('button', { name: 'Next item', exact: true })
      .boundingBox();
    expect(next!.x + next!.width).toBeGreaterThan(390 - 48);
  });

  test('navigation stays on the end edge, the left in RTL', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStory(page, 'media-mediafeed--overlay-translated-rtl', {
      globals: 'direction:rtl',
    });
    const next = page.getByRole('button', {
      name: 'الانتقال إلى الوسائط التالية',
      exact: true,
    });
    await expect(next).toBeVisible({ timeout: 15000 });
    const box = await next.boundingBox();
    expect(box!.x).toBeLessThan(48);
  });

  test('on a phone held sideways, navigation keeps clear of the actions', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 844, height: 390 });
    await gotoStory(page, 'media-mediafeed--overlay-phone-landscape');
    const clip = page.getByRole('article', {
      name: 'Filmed upright on a phone',
    });
    const like = clip.getByRole('button', { name: /^Like / });
    await expect(like).toBeVisible({ timeout: 15000 });
    const next = await page
      .getByRole('button', { name: 'Next item', exact: true })
      .boundingBox();
    const action = await like.boundingBox();
    expect(next!.y + next!.height).toBeLessThanOrEqual(action!.y);
  });
});

test.describe('MediaPlayer - overlay controls', () => {
  for (const [name, story, viewport] of [
    [
      'wide',
      'media-mediaplayer--overlay-controls',
      { width: 800, height: 600 },
    ],
    [
      'phone-portrait',
      'media-mediaplayer--overlay-controls-phone-portrait',
      { width: 390, height: 844 },
    ],
    [
      'with-captions',
      'media-mediaplayer--overlay-controls-with-captions',
      { width: 800, height: 600 },
    ],
    [
      'small',
      'media-mediaplayer--overlay-controls-small',
      { width: 400, height: 300 },
    ],
  ] as const) {
    test(name, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize(viewport);
      await gotoStory(page, story);
      await expect(
        page.getByRole('slider', { name: 'Seek', exact: true })
      ).toBeVisible({ timeout: 15000 });
      if (name === 'small') {
        // Under 20rem the container query leaves speed to the larger view;
        // the 5% screenshot tolerance could miss one small button.
        const speed = page.locator('button[aria-label^="Playback speed"]');
        await expect(speed).toHaveCount(1);
        await expect(speed).toBeHidden();
      }
      await page.evaluate(() => document.fonts.ready);
      // Keep the phone story's static poster visible. The other examples
      // generate video frames at runtime, so compare only their controls.
      await expect(page).toHaveScreenshot(`mediaplayer-overlay-${name}.png`, {
        animations: 'disabled',
        stylePath:
          name === 'phone-portrait' ? undefined : 'tests/visual/hide-video.css',
      });
    });
  }

  test('the bar stays left to right in RTL, as media timelines do', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 800, height: 600 });
    await gotoStory(page, 'media-mediaplayer--overlay-controls', {
      globals: 'direction:rtl',
    });
    const play = page.getByRole('button', { name: 'Play', exact: true });
    const mute = page.getByRole('button', { name: 'Mute', exact: true });
    await expect(play).toBeVisible({ timeout: 15000 });
    const playBox = (await play.boundingBox())!;
    const muteBox = (await mute.boundingBox())!;
    expect(playBox.x).toBeLessThan(muteBox.x);
    // The seek bar fills toward the right, too.
    expect(
      await page
        .locator('[data-slot="media-controls-bar"]')
        .evaluate((bar) => getComputedStyle(bar).direction)
    ).toBe('ltr');
  });
});

test.describe('MediaPlayer - touch seeking', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  for (const direction of ['ltr', 'rtl']) {
    test(`${direction}: drag from either endpoint clear of edge gestures`, async ({
      page,
      context,
      browserName,
    }) => {
      test.skip(
        browserName !== 'chromium',
        'Touch drags use the DevTools Protocol.'
      );
      // The Storybook preview host returns the entire clip even for byte
      // ranges. Reproduce that response with the real recording locally.
      await page.route('**/superchat/*.{mp4,webm}', async (route) => {
        const response = await page.request.get(route.request().url());
        await route.fulfill({
          body: await response.body(),
          contentType: response.headers()['content-type'],
        });
      });
      await gotoStory(
        page,
        'media-mediaplayer--overlay-controls-phone-portrait',
        {
          globals: `direction:${direction}`,
        }
      );
      const seek = page.getByRole('slider', { name: 'Seek' });
      await expect(seek).toBeEnabled({ timeout: 15000 });
      const track = (await seek.boundingBox())!;
      const thumb = seek.locator('[data-slot="slider-thumb"]');
      const video = page.locator('video');
      const cdp = await context.newCDPSession(page);
      // The thumb extends past the track. Check the whole thumb, then start
      // a real touch drag on its center, just as a viewer would.
      for (const key of ['Home', 'End']) {
        await seek.press(key);
        const box = (await thumb.boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        expect(box.x).toBeGreaterThanOrEqual(24);
        expect(
          page.viewportSize()!.width - box.x - box.width
        ).toBeGreaterThanOrEqual(24);
        expect(x).toBeCloseTo(
          key === 'Home' ? track.x : track.x + track.width,
          0
        );

        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x, y }],
        });
        // Check the preview before release. A player that seeks only on
        // touchend would still pass the final position check below.
        const previewX = Math.round(track.x + track.width * 0.73);
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: previewX, y }],
        });
        const fraction = (previewX - track.x) / track.width;
        await expect
          .poll(() =>
            video.evaluate((el: HTMLVideoElement) =>
              el.seeking ? null : el.currentTime / el.duration
            )
          )
          .toBeCloseTo(fraction, 3);
        const range = seek.locator('[data-slot="slider-range"]');
        await expect(range).toHaveCSS('transition-property', 'none');
        const fill = (await range.boundingBox())!;
        expect(fill.x + fill.width).toBeCloseTo(previewX, 0);
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: track.x + track.width / 2, y }],
        });
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          touchPoints: [],
        });
        await expect
          .poll(() =>
            video.evaluate(
              (el: HTMLVideoElement) => el.currentTime / el.duration
            )
          )
          .toBeCloseTo(0.5, 1);
        await expect(video).toHaveJSProperty('paused', true);
      }
    });
  }
});

test.describe('SuperChat - overlay media view', () => {
  async function openCloseUp(page: Page, story: string) {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoStory(page, story);
    const teamUpdates = page.getByRole('button', { name: /Team updates/ });
    // A phone starts on the conversation list.
    if (await teamUpdates.isVisible()) await teamUpdates.click();
    const attachment = closeUpInThread(page);
    await expect(attachment.locator('video')).toHaveAttribute('src', /^blob:/, {
      timeout: 15000,
    });
    await attachment.click();
    return attachment;
  }

  test('covers a phone as a dialog, and Escape goes back to the thread', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const attachment = await openCloseUp(
      page,
      'superchat-inbox--media-conversation-phone-portrait'
    );
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box).toMatchObject({ x: 0, y: 0, width: 390, height: 844 });
    await expect(
      dialog.getByRole('article', { name: 'A closer look', exact: true })
    ).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(attachment).toBeFocused();
  });

  test('keeps Tab and Shift+Tab inside the phone dialog, on shown controls', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openCloseUp(
      page,
      'superchat-inbox--media-conversation-phone-portrait'
    );
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const focusIsOnAShownControlInside = () =>
      dialog.evaluate((panel) => {
        const active = document.activeElement as HTMLElement | null;
        return (
          !!active &&
          panel.contains(active) &&
          active.checkVisibility({ visibilityProperty: true })
        );
      });
    // Enough presses to pass both ends of the dialog more than once.
    for (const key of ['Shift+Tab', 'Tab']) {
      for (let press = 0; press < 30; press++) {
        await page.keyboard.press(key);
        expect(await focusIsOnAShownControlInside()).toBe(true);
      }
    }
  });

  test('Back sits at the start edge in RTL, its arrow flipped', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoStory(
      page,
      'superchat-inbox--media-conversation-phone-portrait',
      {
        globals: 'direction:rtl',
      }
    );
    const teamUpdates = page.getByRole('button', { name: /Team updates/ });
    if (await teamUpdates.isVisible()) await teamUpdates.click();
    const attachment = closeUpInThread(page);
    await expect(attachment.locator('video')).toHaveAttribute('src', /^blob:/, {
      timeout: 15000,
    });
    await attachment.click();
    const back = page
      .getByRole('dialog')
      .getByRole('button', { name: 'Back to conversation', exact: true });
    const box = (await back.boundingBox())!;
    expect(box.x + box.width).toBeGreaterThan(390 - 60);
    expect(
      await back.locator('svg').evaluate((icon) => getComputedStyle(icon).scale)
    ).toBe('-1 1');
  });

  for (const [name, story, viewport] of [
    [
      'portrait',
      'superchat-inbox--media-conversation-phone-portrait',
      { width: 390, height: 844 },
    ],
    [
      'landscape',
      'superchat-inbox--media-conversation-phone-landscape',
      { width: 844, height: 390 },
    ],
  ] as const) {
    test(`phone ${name}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await openCloseUp(page, story);
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      // Video frames aren't deterministic; the layout around them is.
      await expect(page).toHaveScreenshot(
        `superchat-overlay-phone-${name}.png`,
        { animations: 'disabled', stylePath: 'tests/visual/hide-video.css' }
      );
    });
  }
});

test.describe('MediaFeed - deterministic visual coverage', () => {
  const cases: {
    name: string;
    globals: string;
    mobile?: boolean;
    rtl?: boolean;
    story?: string;
    viewport?: { width: number; height: number };
  }[] = [
    { name: 'desktop-light', globals: 'theme:light;brand:bluehive' },
    { name: 'desktop-dark', globals: 'theme:dark;brand:bluehive' },
    {
      name: 'desktop-enterprise-health',
      globals: 'theme:light;brand:enterprise-health',
    },
    {
      name: 'mobile-light',
      globals: 'theme:light;brand:bluehive',
      mobile: true,
    },
    { name: 'mobile-dark', globals: 'theme:dark;brand:bluehive', mobile: true },
    {
      name: 'overlay-portrait',
      globals: 'theme:light;brand:bluehive',
      story: 'media-mediafeed--overlay-phone-portrait',
      viewport: { width: 390, height: 844 },
    },
    {
      name: 'overlay-landscape',
      globals: 'theme:light;brand:bluehive',
      story: 'media-mediafeed--overlay-phone-landscape',
      viewport: { width: 844, height: 390 },
    },
    {
      name: 'overlay-rtl',
      globals: 'theme:dark;brand:bluehive;direction:rtl',
      story: 'media-mediafeed--overlay-translated-rtl',
      viewport: { width: 390, height: 844 },
      rtl: true,
    },
    {
      name: 'translated-rtl',
      globals: 'theme:light;brand:bluehive;direction:rtl',
      mobile: true,
      rtl: true,
    },
  ];

  for (const scenario of cases) {
    test(scenario.name, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize(
        scenario.viewport ??
          (scenario.mobile
            ? { width: 390, height: 844 }
            : { width: 960, height: 860 })
      );
      await gotoStory(
        page,
        scenario.story ??
          (scenario.rtl
            ? 'media-mediafeed--translated-rtl'
            : scenario.mobile
              ? 'media-mediafeed--mobile'
              : 'media-mediafeed--default'),
        { globals: scenario.globals, args: 'autoPlay:!false' }
      );
      const feed = page.locator('[data-slot="viewport"][role="feed"]');
      await expect(feed).toBeVisible({ timeout: 15000 });
      await page
        .getByRole('button', {
          name: scenario.rtl ? 'الانتقال إلى الوسائط التالية' : 'Next item',
          exact: true,
        })
        .click();
      const imageCard = feed.getByRole('article', { name: 'The next idea' });
      await expect(imageCard).toHaveAttribute('data-active', 'true');
      const image = imageCard.getByRole('img', {
        name: 'An abstract landscape with a sun and teal circle',
      });
      await expect(image).toBeVisible();
      await expect
        .poll(() =>
          image.evaluate(
            (element: HTMLImageElement) =>
              element.complete && element.naturalWidth > 0
          )
        )
        .toBe(true);
      await page.evaluate(() => document.fonts.ready);
      if (scenario.rtl)
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth
          )
        )
        .toBe(true);
      // The selected image and reduced-motion playback boundary keep this
      // frame stable without masking clipped videos outside the viewport.
      await expect(page).toHaveScreenshot(`mediafeed-${scenario.name}.png`, {
        animations: 'disabled',
      });
    });
  }
});
