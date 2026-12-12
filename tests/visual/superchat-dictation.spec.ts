import { expect, test } from '@playwright/test';
import { checkA11y, injectAxe } from 'axe-playwright';

test.beforeEach(async ({ page }) => {
  // Deterministic microphone/PCM capture without permissions, hardware, or model downloads.
  await page.addInitScript(() => {
    // Layout tests mount the real story, which preloads Whisper. Intercept
    // its inline worker before it can import the runtime or fetch weights.
    const NativeWorker = globalThis.Worker;
    class WhisperWorker extends EventTarget {
      onmessage: ((event: MessageEvent) => void) | null = null;
      postMessage(message: { type: string; id?: number; want?: string }) {
        if (message.type === 'transcribe') {
          const send = (type: string, text: string) =>
            this.onmessage?.(
              new MessageEvent('message', {
                data: { type, id: message.id, text },
              })
            );
          send('partial', 'Actual worker preview');
          setTimeout(() => send('result', 'Actual worker preview words'), 150);
          return;
        }
        if (message.type !== 'warm') return;
        const delay = Number(
          new URLSearchParams(location.search).get('mockModelLoadDelay') || 0
        );
        setTimeout(
          () =>
            this.onmessage?.(
              new MessageEvent('message', {
                data: {
                  type: 'loadState',
                  patch: { active: false, progress: 1, done: true },
                },
              })
            ),
          delay
        );
      }
      terminate() {}
    }
    globalThis.Worker = new Proxy(NativeWorker, {
      construct(target, args: ConstructorParameters<typeof Worker>) {
        return String(args[0]).startsWith('blob:')
          ? new WhisperWorker()
          : new target(...args);
      },
    });
    const stream = {
      getTracks: () => [{ stop() {} }],
      getAudioTracks: () => [{ readyState: 'live', addEventListener() {} }],
    };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => stream },
    });
    class Recorder {
      state = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable?: (e: { data: Blob }) => void;
      onstop?: () => void;
      start() {
        this.state = 'recording';
      }
      stop() {
        if (this.state === 'inactive') return;
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob(['mock audio']) });
        this.onstop?.();
      }
    }
    class Context {
      sampleRate = 16000;
      destination = {};
      timer?: ReturnType<typeof setInterval>;
      resume() {
        return Promise.resolve();
      }
      createMediaStreamSource() {
        return { connect() {}, disconnect() {} };
      }
      createGain() {
        return { gain: { value: 0 }, connect() {}, disconnect() {} };
      }
      createScriptProcessor() {
        const node = {
          onaudioprocess: null as null | ((e: unknown) => void),
          connect() {},
          disconnect() {},
        };
        this.timer = setInterval(
          () =>
            node.onaudioprocess?.({
              inputBuffer: { getChannelData: () => new Float32Array(4096) },
            }),
          256
        );
        return node;
      }
      close() {
        clearInterval(this.timer);
        return Promise.resolve();
      }
    }
    Object.defineProperty(globalThis, 'MediaRecorder', {
      value: Recorder,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'AudioContext', {
      value: Context,
      configurable: true,
    });
  });
  await page.route(
    /https:\/\/(cdn\.jsdelivr\.net\/npm\/@huggingface|huggingface\.co|[^/]+\.r2\.dev)\//,
    (route) => route.abort()
  );
});

test('real dictation provider displays worker previews before Stop', async ({
  page,
}) => {
  const modelRequests: string[] = [];
  page.on('request', (request) => {
    if (/huggingface|r2\.dev/.test(request.url()))
      modelRequests.push(request.url());
  });
  await page.goto(
    '/iframe.html?id=superchat-superchat-panel--dictation&viewMode=story'
  );
  const input = page.getByRole('textbox', { name: 'Message', exact: true });
  await expect(input).toBeVisible();
  await page.getByRole('button', { name: 'Start dictation' }).click();
  await expect(input).toHaveText(/Actual worker preview/);
  await expect(
    page.getByRole('button', { name: 'Stop dictation' })
  ).toBeVisible();
  expect(modelRequests).toEqual([]);
});

test('real dictation keeps the microphone usable while the model loads', async ({
  page,
}) => {
  await page.goto(
    '/iframe.html?id=superchat-superchat-panel--dictation&viewMode=story&mockModelLoadDelay=3000'
  );
  const mic = page.getByRole('button', {
    name: 'Start dictation',
    exact: true,
  });
  await expect(mic).toBeEnabled();
  await mic.click();
  await expect(
    page.getByRole('button', { name: 'Stop dictation', exact: true })
  ).toBeVisible();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Speech recognition model ready.' })
  ).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Message', exact: true })
    .press('Escape');
  await expect(mic).toBeEnabled();
});

for (const variant of ['desktop', 'phone', 'dark', 'rtl'] as const) {
  test(`progressive dictation with pulse and waveform (${variant})`, async ({
    page,
  }) => {
    if (variant === 'phone')
      await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(
      `/iframe.html?id=superchat-superchat-panel--simulated-dictation&viewMode=story&globals=${variant === 'dark' ? 'theme:dark' : variant === 'rtl' ? 'direction:rtl' : ''}`
    );
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await expect(input).toBeVisible();
    await page.getByRole('button', { name: 'Start dictation' }).click();
    const stop = page.getByRole('button', { name: 'Stop dictation' });
    await expect(stop).toHaveAttribute('aria-pressed', 'true');
    await expect(
      page.locator('[data-slot="record-button-waveform"]')
    ).toBeVisible();
    await expect(
      page.locator('[data-slot="record-button-pulse"]').first()
    ).toBeAttached();
    await expect(
      page.locator('[data-slot="dictation-button-status"]')
    ).toHaveClass(/sr-only/);
    await expect(input).toHaveText(/Please summarize/);
    await injectAxe(page);
    await checkA11y(page, '[data-slot="dictation-button"]');
    const control = page.locator('[data-slot="dictation-button"]');
    await control.scrollIntoViewIfNeeded();
    const box = (await control.boundingBox())!;
    // Whole-pixel crops avoid fractional flex positions changing image dimensions.
    await expect(page).toHaveScreenshot(`dictation-recording-${variant}.png`, {
      animations: 'disabled',
      clip: {
        x: Math.round(box.x),
        y: Math.round(box.y),
        width: 40,
        height: 40,
      },
    });
    await stop.click();
    await expect(input).toHaveText('Please summarize my last visit.');
    await expect(
      page.getByRole('button', { name: 'Start dictation' })
    ).toBeVisible();
  });
}

test('Escape discards provisional words without sending', async ({ page }) => {
  await page.goto(
    '/iframe.html?id=superchat-superchat-panel--simulated-dictation&viewMode=story'
  );
  const input = page.getByRole('textbox', { name: 'Message', exact: true });
  await input.fill('Original draft');
  await page.getByRole('button', { name: 'Start dictation' }).click();
  // Rich drafts preserve paragraph boundaries, which textContent does not separate with spaces.
  await expect(input).toHaveText(/Original draft\s*Please/);
  await input.press('Escape');
  await expect(input).toHaveText('Original draft');
  await expect(
    page.getByRole('button', { name: 'Start dictation' })
  ).toBeVisible();
});

for (const story of ['dictation', 'simulated-dictation']) {
  test(`${story} keeps the composer inside the viewport and scrolls the thread`, async ({
    page,
  }) => {
    await page.goto(
      `/iframe.html?id=superchat-superchat-panel--${story}&viewMode=story`
    );
    const composer = page.locator('[data-slot="chat-composer"]');
    await expect(composer).toBeVisible();
    if (story === 'dictation')
      await expect(
        page.getByRole('status').filter({ hasText: /Speech recognition model/ })
      ).not.toBeEmpty();
    await expect
      .poll(async () => {
        const box = await composer.boundingBox();
        return box ? box.y + box.height : Infinity;
      })
      .toBeLessThanOrEqual(page.viewportSize()!.height);
    const scroller = page.locator('[data-slot="superchat-thread"]');
    await expect(scroller).toBeVisible();
    const dimensions = await scroller.evaluate((element) => ({
      height: element.clientHeight,
      content: element.scrollHeight,
    }));
    expect(dimensions.height).toBeGreaterThan(0);
    expect(dimensions.content).toBeGreaterThan(dimensions.height);
    // Measure both scroll positions in one task so font/model-status updates
    // between browser round trips cannot masquerade as scroll-induced movement.
    const positions = await scroller.evaluate((element) => {
      const composer = document.querySelector('[data-slot="chat-composer"]')!;
      element.scrollTop = 0;
      const before = composer.getBoundingClientRect().y;
      element.scrollTop = element.scrollHeight;
      return {
        before,
        after: composer.getBoundingClientRect().y,
        scrollTop: element.scrollTop,
      };
    });
    expect(positions.scrollTop).toBeGreaterThan(0);
    expect(positions.after).toBe(positions.before);
  });

  test(`${story} keeps composer controls visible when the viewport is resized`, async ({
    page,
  }) => {
    await page.goto(
      `/iframe.html?id=superchat-superchat-panel--${story}&viewMode=story`
    );
    const composer = page.locator('[data-slot="chat-composer"]');
    await expect(composer).toBeVisible();
    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 800, height: 550 },
      { width: 390, height: 600 },
      { width: 844, height: 390 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(viewport);
      await expect
        .poll(() =>
          composer.evaluate((element) => {
            const box = element.getBoundingClientRect();
            return (
              box.left >= 0 &&
              box.right <= innerWidth + 1 &&
              box.bottom <= innerHeight + 1
            );
          })
        )
        .toBe(true);
      for (const name of ['Start dictation', 'Send message']) {
        const control = page.getByRole('button', { name, exact: true });
        await expect(control).toBeVisible();
        const box = (await control.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
      }
    }
  });
}
