import { expect, test, type Locator } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { waitForStoryPlay } from './helpers';

// Chromium loops one fictional video frame as the camera. Permission, media streams,
// video playback, barcode decoding, OCR and the review are the production path.
const cases = [
  {
    fixture: 'contact',
    action: 'Scan a QR code',
    name: 'Pixel Example',
    detail: 'pixel@example.org',
  },
  {
    fixture: 'license',
    action: 'Scan a driver’s license',
    name: 'Sample Camera',
    detail: '21 Test Street',
  },
  {
    fixture: 'card',
    action: 'Scan a business card',
    name: 'Pixel Reader',
    detail: 'artist@example.org',
  },
];

async function expectCameraActionsReachable(
  dialog: Locator,
  controls: Locator[],
  { scrollable = false } = {}
) {
  const body = dialog.getByRole('region', { name: 'Contact details' });
  // Font-size changes animate the shared buttons. Measure the settled layout.
  await dialog.evaluate(async (node) => {
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    await Promise.all(
      node
        .getAnimations({ subtree: true })
        .map((animation) => animation.finished.catch(() => undefined))
    );
  });
  const height = await dialog.page().evaluate(() => window.innerHeight);
  const before = [];
  for (const control of controls) {
    await expect(control).toBeInViewport({ ratio: 1 });
    const bounds = (await control.boundingBox())!;
    expect(bounds.y).toBeGreaterThanOrEqual(height / 2);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(height + 1);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    expect(bounds.width).toBeGreaterThanOrEqual(44);
    before.push(bounds);
  }
  await body.focus();
  await body.press('End');
  if (scrollable)
    await expect
      .poll(() => body.evaluate((node) => node.scrollTop))
      .toBeGreaterThan(0);
  for (const [index, control] of controls.entries()) {
    await expect(control).toBeInViewport({ ratio: 1 });
    expect((await control.boundingBox())!.y).toBeCloseTo(before[index].y, 0);
  }
}

for (const { fixture, action, name, detail } of cases) {
  test(`reads ${fixture} pixels from a camera and releases it after capture`, async ({
    playwright,
    baseURL,
  }, testInfo) => {
    const videoPath = testInfo.outputPath('camera.y4m');
    const compressed = await readFile(
      new URL(
        './fixtures/contact-camera/' + fixture + '.y4m.gz',
        import.meta.url
      )
    );
    await writeFile(videoPath, gunzipSync(compressed));
    const browser = await playwright.chromium.launch({
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--use-file-for-fake-video-capture=' + videoPath,
      ],
    });
    try {
      const page = await browser.newPage({
        baseURL,
        permissions: ['camera'],
        viewport:
          fixture === 'card'
            ? { width: 320, height: 568 }
            : { width: 390, height: 760 },
      });
      await page.addInitScript(() => {
        const tracks: MediaStreamTrack[] = [];
        Object.assign(window, { captureTracks: tracks });
        const acquire = navigator.mediaDevices.getUserMedia.bind(
          navigator.mediaDevices
        );
        navigator.mediaDevices.getUserMedia = async (constraints) => {
          const stream = await acquire(constraints);
          tracks.push(...stream.getTracks());
          return stream;
        };
      });
      const story = 'records-entity-search--playground';
      await page.goto(
        '/iframe.html?id=' + story + '&viewMode=story&mobilePreview=fullscreen'
      );
      await waitForStoryPlay(page, story);
      await page
        .getByRole('button', { name: 'Add local contact', exact: true })
        .click();
      const chooser = page.getByRole('dialog', { name: 'Add local contact' });
      const method = chooser.getByRole('button', { name: action, exact: true });
      await expect(method).toBeVisible();
      await expect(page.locator('body')).toHaveAttribute(
        'data-clarity-mask',
        'true'
      );
      await expect(
        page.locator('script[src^="https://www.clarity.ms/tag/"]')
      ).toHaveCount(0);
      const trackStates = () =>
        page.evaluate(() =>
          (
            window as Window & { captureTracks: MediaStreamTrack[] }
          ).captureTracks.map((track) => track.readyState)
        );
      expect(await trackStates()).toEqual([]);

      if (fixture === 'card') {
        await chooser.getByRole('button', { name: 'Scan a QR code' }).click();
        await expect.poll(trackStates).toContain('live');
        const cancel = chooser.getByRole('button', { name: 'Cancel scan' });
        await expect(cancel).toBeFocused();
        await expectCameraActionsReachable(chooser, [cancel]);
        await cancel.click();
        await expect(
          chooser.getByRole('button', { name: 'Scan a QR code' })
        ).toBeFocused();
        await expect.poll(trackStates).toEqual(['ended']);
      }
      await method.click();
      if (fixture === 'card') {
        const capture = chooser.getByRole('button', { name: 'Capture card' });
        const cancel = chooser.getByRole('button', { name: 'Cancel scan' });
        await expect(capture).toBeEnabled();
        await expectCameraActionsReachable(chooser, [capture, cancel]);
        await page.addStyleTag({ content: 'html { font-size: 200% }' });
        await expectCameraActionsReachable(chooser, [capture, cancel], {
          scrollable: true,
        });
        await capture.click();
      }
      const review = page.getByRole('dialog', { name: 'Review scan' });
      await expect(review).toContainText(name, { timeout: 20_000 });
      await expect(review).toContainText(detail);
      await expect(review.getByRole('checkbox')).not.toBeChecked();
      expect(await trackStates()).toEqual(
        fixture === 'card' ? ['ended', 'ended'] : ['ended']
      );
    } finally {
      await browser.close();
    }
  });
}

for (const story of [
  'records-entity-search-device--personal-contacts',
  'records-entity-search-device--device-address-book',
  'records-contact-import--writable-destinations',
  'composite-forms-esheet-builder--contact-registration',
  'composite-forms-esheet-builder--docs',
]) {
  const viewMode = story.endsWith('--docs') ? 'docs' : 'story';
  test(`initial ${story} preview masks contact details`, async ({ page }) => {
    await page.goto('/iframe.html?id=' + story + '&viewMode=' + viewMode);
    if (viewMode === 'story') await waitForStoryPlay(page, story);
    await expect(page.locator('body')).toHaveAttribute(
      'data-clarity-mask',
      'true'
    );
    await expect(
      page.locator('script[src^="https://www.clarity.ms/tag/"]')
    ).toHaveCount(0);
  });

  test(`entering ${story} stops replay in a reused preview document`, async ({
    page,
  }) => {
    await page.goto('/iframe.html?id=actions-button--primary&viewMode=story');
    await waitForStoryPlay(page, 'actions-button--primary');
    await page.evaluate(
      ({ storyId, viewMode }) => {
        const preview = window as Window & {
          clarity?: (command: string) => void;
          __STORYBOOK_ADDONS_CHANNEL__?: {
            emit(
              event: string,
              selection: { storyId: string; viewMode: string }
            ): void;
          };
        };
        // Represent the recorder already running in the unrelated story.
        document.body.dataset.privacyDocument = 'reused';
        preview.clarity = (command) => {
          document.body.dataset.replayCommand = command;
        };
        preview.__STORYBOOK_ADDONS_CHANNEL__!.emit('setCurrentStory', {
          storyId,
          viewMode,
        });
      },
      { storyId: story, viewMode }
    );
    if (viewMode === 'story') await waitForStoryPlay(page, story);
    await expect(page.locator('body')).toHaveAttribute(
      'data-clarity-mask',
      'true'
    );
    await expect(page.locator('body')).toHaveAttribute(
      'data-replay-command',
      'stop'
    );
    await expect(page.locator('body')).toHaveAttribute(
      'data-privacy-document',
      'reused'
    );
  });
}
