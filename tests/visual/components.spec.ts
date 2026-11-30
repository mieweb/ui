import { test, expect, type Page } from '@playwright/test';
import { gotoStory, expectDocumentDirection } from './helpers';

async function previewPng(page: Page, width: number, height: number) {
  const data = await page.evaluate(
    ([width, height]) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d')!;
      context.fillStyle = 'white';
      context.fillRect(0, 0, width, height);
      return canvas.toDataURL();
    },
    [width, height]
  );
  return Buffer.from(data.split(',')[1], 'base64');
}

// Warm up the server before running tests
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  // Warm up the manager without waiting for optional external widgets/fonts.
  // Each test waits for its own story to render before making assertions.
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.close();
});

test.describe('Visual Regression Tests - Core Components', () => {
  test('Button - Primary', async ({ page }) => {
    await gotoStory(page, 'actions-button--primary');
    await expect(page).toHaveScreenshot('button-primary.png');
  });

  test('Button - All variants', async ({ page }) => {
    await gotoStory(page, 'actions-button--all-variants');
    await expect(page).toHaveScreenshot('button-all-variants.png');
  });

  test('Button - Icons in children stay on one line', async ({ page }) => {
    await gotoStory(page, 'actions-button--icons-in-children');
    await expect(page).toHaveScreenshot('button-icons-in-children.png');
  });

  test('Button - Missing-utilities fallback keeps icon and label inline', async ({
    page,
  }) => {
    await gotoStory(page, 'actions-button--icons-in-children');
    // Simulate a consumer whose Tailwind build never generated the
    // library's utility classes: only the injected critical CSS remains.
    await page.evaluate(() => {
      document
        .querySelectorAll("button[data-slot='button']")
        .forEach((button) => {
          button.removeAttribute('class');
          button
            .querySelectorAll('[class]')
            .forEach((el) => el.removeAttribute('class'));
        });
    });
    await expect(page).toHaveScreenshot('button-missing-utilities.png');
  });

  test('Button - Outline dark hover/active stays WCAG AA legible', async ({
    page,
  }) => {
    // Issue #511: the dark hover fill left the label at ~3.3:1 contrast.
    // Axe never sees interaction states, so guard them here with both
    // screenshots and a computed-style contrast check (the 5% pixel
    // tolerance alone can mask small color shifts).
    await gotoStory(page, 'actions-button--outline', {
      globals: 'theme:dark',
    });
    const button = page.locator("button[data-slot='button']");

    const labelContrast = () =>
      button.evaluate((el) => {
        const toLinear = (channel: number) => {
          const v = channel / 255;
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        };
        const luminance = (color: string) => {
          const [r, g, b] = (color.match(/\d+(\.\d+)?/g) ?? []).map(Number);
          return (
            0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
          );
        };
        const style = getComputedStyle(el);
        const [lighter, darker] = [
          luminance(style.color),
          luminance(style.backgroundColor),
        ].sort((a, b) => b - a);
        return (lighter + 0.05) / (darker + 0.05);
      });

    await button.hover();
    await page.waitForTimeout(300); // let the 200ms color transition settle
    expect(await labelContrast()).toBeGreaterThanOrEqual(4.5); // WCAG AA
    await expect(page).toHaveScreenshot('button-outline-dark-hover.png');

    await page.mouse.down();
    await page.waitForTimeout(300);
    expect(await labelContrast()).toBeGreaterThanOrEqual(4.5);
    await expect(page).toHaveScreenshot('button-outline-dark-active.png');
    await page.mouse.up();
  });

  test('SuperChat Inbox - Edit message with multi-line draft', async ({
    page,
  }) => {
    await gotoStory(page, 'superchat-inbox--playground');
    // The first self-authored message carries the overflow menu with Edit.
    await page.getByRole('button', { name: 'Message actions' }).first().click();
    await page.getByRole('menuitem', { name: 'Edit message' }).click();
    const editor = page.getByRole('textbox', { name: 'Edit message' });
    await editor.fill('First line of the edit');
    // Plain Enter must add a newline, not save.
    await editor.press('End');
    await editor.press('Enter');
    await editor.pressSequentially('Second line of the edit');
    await expect(editor).toHaveValue(
      'First line of the edit\nSecond line of the edit'
    );
    // Capture the editor itself: the thread scrolls, so a page shot would
    // show unrelated messages instead of the edit state.
    const messageEditor = page.locator(
      '[data-slot="superchat-message-editor"]'
    );
    // Pin the isolated editor's width and crop on whole pixels: fractional bubble
    // positions otherwise add a pixel to the element screenshot on some runners.
    await messageEditor.evaluate((element) => {
      element.style.width = '464px';
      element.style.maxWidth = 'none';
    });
    await messageEditor.scrollIntoViewIfNeeded();
    const box = (await messageEditor.boundingBox())!;
    await expect(page).toHaveScreenshot('superchat-inbox-edit-multiline.png', {
      clip: {
        x: Math.round(box.x),
        y: Math.round(box.y),
        width: 464,
        height: Math.round(box.height),
      },
    });
  });

  test('Input - Default', async ({ page }) => {
    await gotoStory(page, 'text-inputs-input--default');
    await expect(page).toHaveScreenshot('input-default.png');
  });

  test('ChatComposer - With selectors', async ({ page }) => {
    await gotoStory(page, 'chat-chatcomposer--with-selectors');
    await expect(page).toHaveScreenshot('chat-composer-with-selectors.png');
  });

  test('ChatComposer - With selectors (mobile stacked)', async ({ page }) => {
    // Focusing below md expands the input above the controls.
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStory(page, 'chat-chatcomposer--with-selectors');
    await page.getByRole('textbox').focus();
    await page
      .locator('[data-slot="chat-composer-grid"]')
      .evaluate(async (el) => {
        await Promise.all(
          el
            .getAnimations({ subtree: true })
            .map((animation) => animation.finished)
        );
      });
    await expect(page).toHaveScreenshot(
      'chat-composer-with-selectors-mobile.png'
    );
  });

  for (const [name, options, viewport] of [
    ['', {}, null],
    ['-dark', { globals: 'theme:dark' }, null],
    ['-rtl', { globals: 'direction:rtl' }, null],
    ['-condensed', { globals: 'density:condensed' }, null],
    ['-mobile', {}, { width: 390, height: 844 }],
  ] as const) {
    test(`ChatComposer - Selectors end slot${name}`, async ({ page }) => {
      if (viewport) await page.setViewportSize(viewport);
      await gotoStory(page, 'chat-chatcomposer--with-selectors-end-slot', {
        ...options,
      });
      if (viewport) {
        await page.getByRole('textbox').focus();
        await page
          .locator('[data-slot="chat-composer-grid"]')
          .evaluate(async (el) => {
            await Promise.all(
              el
                .getAnimations({ subtree: true })
                .map((animation) => animation.finished)
            );
          });
      }
      // The end slot follows the model selector in reading order, so it
      // sits physically left of it under RTL and right of it otherwise.
      const [model, slot] = await Promise.all([
        page
          .locator("[data-slot='composer-model-selector-trigger']")
          .boundingBox(),
        page.locator("[data-slot='composer-selector-trigger']").boundingBox(),
      ]);
      if (name === '-rtl') {
        expect(slot!.x).toBeLessThan(model!.x);
      } else {
        expect(slot!.x).toBeGreaterThan(model!.x);
      }
      await expect(page).toHaveScreenshot(
        `chat-composer-selectors-end-slot${name}.png`
      );
    });
  }

  for (const [name, options, viewport] of [
    ['', {}, null],
    ['-dark', { globals: 'theme:dark' }, null],
    ['-rtl', { globals: 'direction:rtl' }, null],
    ['-condensed', { globals: 'density:condensed' }, null],
    ['-mobile', {}, { width: 390, height: 844 }],
  ] as const) {
    test(`HeyOzwellSelector - Error menu${name}`, async ({ page }) => {
      if (viewport) await page.setViewportSize(viewport);
      await gotoStory(page, 'voice-hey-ozwell-selector--error-state', {
        ...options,
      });
      const trigger = page.locator("[data-slot='composer-selector-trigger']");
      // The phase icon leads the label: right of it under RTL, left otherwise.
      const [icon, text] = await Promise.all([
        trigger.locator('svg').first().boundingBox(),
        trigger.locator('span').first().boundingBox(),
      ]);
      if (name === '-rtl') {
        expect(icon!.x).toBeGreaterThan(text!.x);
      } else {
        expect(icon!.x).toBeLessThan(text!.x);
      }
      await trigger.click();
      await expect(
        page.getByText('Microphone permission denied')
      ).toBeVisible();
      await expect(page).toHaveScreenshot(
        `hey-ozwell-selector-error-menu${name}.png`
      );
    });
  }

  test('ChatComposer - With record button', async ({ page }) => {
    // The 40px RecordButton in micSlot must overflow-center in the h-8
    // control row without inflating the pill height.
    await gotoStory(page, 'chat-chatcomposer--with-record-button');
    await expect(page).toHaveScreenshot('chat-composer-with-record-button.png');
  });

  // The docked ribbon is inside the card above the input.
  for (const [name, options, viewport] of [
    ['', {}, null],
    ['-dark', { globals: 'theme:dark' }, null],
    ['-rtl', { globals: 'direction:rtl' }, null],
    ['-mobile', {}, { width: 320, height: 844 }],
  ] as const) {
    test(`ChatComposer capture ribbon - Docked${name}`, async ({ page }) => {
      if (viewport) await page.setViewportSize(viewport);
      await gotoStory(page, 'chat-chatcomposer--capture-document', {
        ...options,
      });
      if (name === '-rtl') await expectDocumentDirection(page, 'rtl');
      if (viewport) {
        await page.getByRole('textbox').focus();
        await page
          .locator('[data-slot="chat-composer-grid"]')
          .evaluate(async (el) => {
            await Promise.all(
              el
                .getAnimations({ subtree: true })
                .map((animation) => animation.finished)
            );
          });
      }
      const ribbon = page.locator("[data-slot='chat-composer-capture-ribbon']");
      await expect(ribbon).toBeVisible();
      await expect(
        page.locator('[data-slot="chat-composer-card"]').locator(ribbon)
      ).toBeVisible();
      const input = await page.getByRole('textbox').boundingBox();
      const ribbonBounds = await ribbon.boundingBox();
      expect(ribbonBounds!.y + ribbonBounds!.height).toBeLessThanOrEqual(
        input!.y
      );
      // Record leads Capture in reading order: physically right of it under
      // RTL, left of it otherwise.
      if (!viewport) {
        const [record, capture] = await Promise.all([
          ribbon.getByRole('group', { name: 'Record' }).boundingBox(),
          ribbon.getByRole('group', { name: 'Capture' }).boundingBox(),
        ]);
        if (name === '-rtl') {
          expect(record!.x).toBeGreaterThan(capture!.x);
        } else {
          expect(record!.x).toBeLessThan(capture!.x);
        }
      }
      if (viewport) {
        const box = await ribbon.boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth
          )
        ).toBeLessThanOrEqual(1);
      }
      await expect(ribbon).toHaveScreenshot(
        `chat-composer-capture-ribbon${name}.png`
      );
      if (viewport) {
        // Compact actions and undock fit without scrolling or wrapping.
        expect(
          await ribbon.evaluate(
            (element) => element.scrollWidth - element.clientWidth
          )
        ).toBeLessThanOrEqual(1);
        await expect(
          ribbon.getByRole('button', { name: 'More capture actions' })
        ).toBeVisible();
        const undock = ribbon.getByRole('button', {
          name: 'Undock capture ribbon',
          exact: true,
        });
        await expect
          .poll(() =>
            undock.evaluate((button) => {
              const bounds = button.getBoundingClientRect();
              const toolbar = button
                .closest('[role="toolbar"]')!
                .getBoundingClientRect();
              return (
                bounds.left >= toolbar.left &&
                bounds.right <= toolbar.right &&
                button.contains(
                  document.elementFromPoint(
                    bounds.left + bounds.width / 2,
                    bounds.top + bounds.height / 2
                  )
                )
              );
            })
          )
          .toBe(true);
        await undock.click();
        await expect(ribbon).toBeHidden();
      }
    });
  }

  test('ChatComposer capture ribbon - Dock and undock from the + menu', async ({
    page,
  }) => {
    await gotoStory(page, 'chat-chatcomposer--capture-menu');
    const ribbon = page.locator("[data-slot='chat-composer-capture-ribbon']");
    await expect(ribbon).toHaveCount(0);

    const add = page.locator("[data-slot='chat-composer-add-button']");
    await add.click();
    await add.press('ArrowUp');
    await expect(
      page.getByRole('menuitem', { name: 'Dock capture ribbon' })
    ).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();
    await expect(add).toBeFocused();
    await add.focus();
    await add.press('ArrowDown');
    await expect(page.getByRole('menuitem').first()).toBeFocused();
    const dockToggle = page.getByRole('menuitem', {
      name: 'Dock capture ribbon',
    });
    await page.keyboard.press('End');
    await expect(dockToggle).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(ribbon).toBeVisible();
    await expect(ribbon.getByRole('button').first()).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(ribbon.getByRole('button').nth(1)).toBeFocused();

    await ribbon.getByRole('button', { name: 'Undock capture ribbon' }).click();
    await expect(ribbon).toHaveCount(0);
    await expect(add).toBeFocused();
  });

  test('ChatComposer capture ribbon - Scan document attaches a page', async ({
    page,
  }) => {
    await gotoStory(page, 'chat-chatcomposer--capture-document');
    await page.getByRole('button', { name: 'Scan document' }).click();
    await expect(page.getByText('Capture files attached: 1')).toBeVisible();
    await expect(
      page.locator("[data-slot='chat-composer-attachments']")
    ).toBeVisible();
  });

  test('SuperChat Playground inherits the default capture menu', async ({
    page,
  }) => {
    await gotoStory(page, 'superchat-superchat-panel--playground');
    const composer = page.locator('[data-slot="chat-composer-card"]');
    const ribbon = composer.getByRole('toolbar', {
      name: 'Record and capture',
    });
    await expect(ribbon).toHaveCount(0);
    await composer.getByRole('button', { name: 'Add to message' }).click();
    await expect(
      page.getByRole('menuitem', { name: 'Attach files' })
    ).toBeVisible();
    await expect(
      page.getByRole('menuitem', { name: 'Capture image' })
    ).toBeVisible();
    await page.getByRole('menuitem', { name: 'Dock capture ribbon' }).click();
    await expect(ribbon).toBeVisible();
  });

  test('ChatComposer capture ribbon - Translated touch layout in Enterprise Health', async ({
    browser,
  }) => {
    const page = await browser.newPage({
      viewport: { width: 320, height: 760 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      await gotoStory(page, 'chat-chatcomposer--capture-translated', {
        globals: 'brand:enterprise-health;theme:dark',
      });
      const ribbon = page.getByRole('toolbar', { name: 'Record and capture' });
      await expect(
        ribbon.getByText('Medien und Dokumente erfassen:')
      ).toBeHidden();
      await expect(
        ribbon.getByRole('button', { name: 'Dateien zur Nachricht hinzufügen' })
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth
        )
      ).toBeLessThanOrEqual(1);
    } finally {
      await page.close();
    }
  });

  // Clicking right after mount can land before ProseMirror is interactive,
  // leaving the caret at the document start (the heading) — and headings drop
  // images in markdown serialization, so the round-trip silently loses the
  // capture on slow CI runners. Retry until the caret really sits in the
  // target paragraph — and stays there through a settle beat, because the
  // story's async document load can replace the doc right after a verified
  // click and yank the selection back to the start.
  async function placeCaretInParagraph(page: Page, text: string) {
    const paragraph = page.locator('.ProseMirror p', { hasText: text });
    const caretParagraphText = () =>
      page.evaluate(() => {
        const node = window.getSelection()?.anchorNode;
        const element = node instanceof Element ? node : node?.parentElement;
        return element?.closest('p')?.textContent ?? '';
      });
    await expect(async () => {
      await paragraph.click();
      expect(await caretParagraphText()).toContain(text);
      await page.waitForTimeout(150);
      expect(await caretParagraphText()).toContain(text);
    }).toPass();
  }

  // Real-editor round-trip (mieweb/ui#733): capture → uploadHandler → image
  // node in the live Kerebron document → serialized markdown. Complements the
  // unit tests, which mock the editor because tree-sitter WASM can't run in
  // jsdom.
  test('RichMediaCaptureEditor - Attach files round-trips into markdown via uploadHandler', async ({
    page,
  }) => {
    await gotoStory(
      page,
      'editors-richmediacaptureeditor--with-upload-handler'
    );
    // Insertion happens at the caret, exactly like paste — put it in the
    // paragraph (markdown headings cannot carry images through serialization).
    await placeCaretInParagraph(page, 'Attach evidence below.');
    // The unrestricted hidden input backs "Attach files" (the other is
    // accept="image/*" for Capture image).
    await page.locator('input[type="file"]:not([accept])').setInputFiles({
      name: 'note-photo.png',
      mimeType: 'image/png',
      buffer: Buffer.from('fake-png-bytes'),
    });
    await expect(page.getByRole('status')).toHaveText('Attached', {
      timeout: 15000,
    });
    // The story echoes the serialized document; the image node must carry the
    // uploaded URL (the mock returns an object URL), not a base64 embed.
    await expect(page.getByTestId('markdown-output')).toContainText(
      '![note-photo.png](blob:'
    );
  });

  // Heading appearance (mieweb/ui#796): the surface must keep Kerebron's
  // `kb-editor` class when labelling attributes are applied through setProps,
  // and the story must load kerebron.css — otherwise every `.kb-editor` rule
  // stops matching and h1–h6 render as body text while the commands keep
  // "working" in the DOM. The unit tests guard the class string; this guards
  // the rendered result end to end, "## " input rule included.
  test('RichMediaCaptureEditor - headings render styled, not as body text', async ({
    page,
  }) => {
    await gotoStory(page, 'editors-richmediacaptureeditor--default');
    await placeCaretInParagraph(page, 'Capture something');
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('## Heading two');
    await expect(page.locator('.ProseMirror h2')).toHaveText('Heading two');

    const fontOf = (selector: string) =>
      page
        .locator(`.ProseMirror ${selector}`)
        .first()
        .evaluate((el) => {
          const style = getComputedStyle(el);
          return {
            size: parseFloat(style.fontSize),
            weight: parseInt(style.fontWeight, 10),
          };
        });
    const [h1, h2, p] = await Promise.all([
      fontOf('h1'),
      fontOf('h2'),
      fontOf('p'),
    ]);
    // Regressed surfaces render headings at exactly the paragraph's 16px/400.
    expect(h1.size).toBeGreaterThan(p.size);
    expect(h2.size).toBeGreaterThan(p.size);
    expect(h1.weight).toBeGreaterThanOrEqual(700);
    expect(h2.weight).toBeGreaterThanOrEqual(700);

    await expect(page).toHaveScreenshot(
      'rich-media-capture-editor-headings.png'
    );
  });

  // TextAreaRich (Kerebron) mediaCapture opt-in (mieweb/ui#734): the same
  // ribbon docked above the comment field, round-tripping through the real
  // editor into the HTML the field emits.
  test('TextAreaRich Kerebron - mediaCapture attach round-trips into HTML via uploadHandler', async ({
    page,
  }) => {
    await gotoStory(page, 'editors-textarearich-kerebron--with-media-capture');
    await placeCaretInParagraph(page, 'Attach evidence below.');
    await page.locator('input[type="file"]:not([accept])').setInputFiles({
      name: 'note-photo.png',
      mimeType: 'image/png',
      buffer: Buffer.from('fake-png-bytes'),
    });
    await expect(page.getByRole('status')).toHaveText('Attached', {
      timeout: 15000,
    });
    // The story echoes the field's HTML: the image carries the uploaded URL
    // (the mock returns an object URL), not a base64 embed.
    await expect(page.getByTestId('html-output')).toContainText('src="blob:');
  });

  // Image annotation (mieweb/ui#735): hover a document image, draw on it in
  // the dialog, save — the flattened PNG replaces the image node's src
  // through the same uploadHandler pipeline.
  test('TextAreaRich Kerebron - annotate flattens and replaces the image', async ({
    page,
  }) => {
    await gotoStory(page, 'editors-textarearich-kerebron--with-media-capture');
    await page
      .locator('.ProseMirror p', { hasText: 'Attach evidence below.' })
      .click();
    // A real decodable PNG — the annotate canvas has to actually load it.
    const dataUrl = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 200;
      c.height = 120;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#cccccc';
      ctx.fillRect(0, 0, 200, 120);
      return c.toDataURL('image/png');
    });
    await page.locator('input[type="file"]:not([accept])').setInputFiles({
      name: 'evidence.png',
      mimeType: 'image/png',
      buffer: Buffer.from(dataUrl.split(',')[1], 'base64'),
    });
    await expect(page.getByRole('status')).toHaveText('Attached', {
      timeout: 15000,
    });
    // ProseMirror renders a decorative separator <img> too — pick by alt.
    const docImage = page.locator('.ProseMirror img[alt="evidence.png"]');
    const srcBefore = await docImage.getAttribute('src');

    await docImage.hover();
    await page.waitForTimeout(450); // the affordance's placement settle window
    await page.locator('[data-slot="annotate-image-button"]').click();
    const canvas = page.locator('[data-slot="annotate-canvas"]');
    await expect(canvas).toBeVisible();
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.7, {
      steps: 8,
    });
    await page.mouse.up();
    await page.getByRole('button', { name: 'Save annotation' }).click();

    await expect(page.getByRole('status')).toHaveText('Image annotated', {
      timeout: 15000,
    });
    await expect(canvas).not.toBeVisible();
    // The node kept its alt but carries the flattened PNG's new upload URL.
    const srcAfter = await docImage.getAttribute('src');
    expect(srcAfter).toMatch(/^blob:/);
    expect(srcAfter).not.toBe(srcBefore);
    await expect(page.getByTestId('html-output')).toContainText(
      'alt="evidence.png"'
    );
  });

  test('DictationButton - Mock provider', async ({ page }) => {
    await gotoStory(page, 'media-dictationbutton--mock-provider');
    await expect(page).toHaveScreenshot('dictation-button-mock-provider.png');
  });

  test('DictationButton - In chat composer', async ({ page }) => {
    // Dictation is the composer's only mic, in micSlot.
    await gotoStory(page, 'media-dictationbutton--in-chat-composer');
    await expect(page).toHaveScreenshot('dictation-button-in-composer.png');
  });

  test('DictationButton - In chat composer (dark)', async ({ page }) => {
    await gotoStory(page, 'media-dictationbutton--in-chat-composer', {
      globals: 'theme:dark',
    });
    await expect(page).toHaveScreenshot(
      'dictation-button-in-composer-dark.png'
    );
  });

  test('DictationButton - In chat composer (RTL)', async ({ page }) => {
    await gotoStory(page, 'media-dictationbutton--in-chat-composer', {
      globals: 'direction:rtl',
    });
    // The mic precedes Send in reading order, so under RTL it sits to its right.
    const [mic, send] = await Promise.all([
      page.locator("[data-slot='dictation-button']").boundingBox(),
      page.locator("[data-slot='chat-composer-send-button']").boundingBox(),
    ]);
    expect(mic!.x).toBeGreaterThan(send!.x);
    await expect(page).toHaveScreenshot('dictation-button-in-composer-rtl.png');
  });

  test('DictationButton - In chat composer (condensed)', async ({ page }) => {
    await gotoStory(page, 'media-dictationbutton--in-chat-composer', {
      globals: 'density:condensed',
    });
    await expect(page.locator("[data-slot='dictation-button']")).toHaveCSS(
      'gap',
      '4px'
    );
    await expect(page).toHaveScreenshot(
      'dictation-button-in-composer-condensed.png'
    );
  });

  test('DictationButton - In chat composer (mobile stacked)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStory(page, 'media-dictationbutton--in-chat-composer');
    await expect(page).toHaveScreenshot(
      'dictation-button-in-composer-mobile.png'
    );
  });

  for (const width of [320, 390]) {
    for (const rtl of [false, true]) {
      test(`ChatComposer - Compact capture ribbon ${width}${rtl ? ' RTL' : ''}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 844 });
        await gotoStory(
          page,
          'chat-chatcomposer--capture-docked',
          rtl ? { globals: 'direction:rtl' } : undefined
        );
        const ribbon = page.getByRole('toolbar', {
          name: 'Record and capture',
        });
        await expect(
          ribbon.getByRole('button', { name: 'Capture image', exact: true })
        ).toBeVisible();
        await expect(
          ribbon.getByRole('button', { name: 'Attach files', exact: true })
        ).toBeVisible();
        await expect(
          ribbon.getByRole('button', { name: 'Undock capture ribbon' })
        ).toBeVisible();
        const more = ribbon.getByRole('button', {
          name: 'More capture actions',
        });
        if (width === 390) {
          // A narrow desktop/sidebar container must behave like a narrow phone.
          await page.locator('[data-slot="chat-composer"]').evaluate((el) => {
            el.style.maxWidth = '280px';
          });
        }
        await more.click();
        await expect(
          page.getByRole('menuitem', { name: 'Record audio', exact: true })
        ).toBeFocused();
        await page.keyboard.press('End');
        await expect(
          page.getByRole('menuitem', { name: 'Capture screen', exact: true })
        ).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(more).toBeFocused();
        expect(
          await ribbon.evaluate((el) => el.scrollWidth <= el.clientWidth)
        ).toBe(true);
        await page.setViewportSize({ width: 1280, height: 844 });
        await page.locator('[data-slot="chat-composer"]').evaluate((el) => {
          el.style.maxWidth = '';
        });
        await expect(more).not.toBeVisible();
        await expect(
          ribbon.getByRole('button', { name: 'Record audio', exact: true })
        ).toBeVisible();
      });
    }
  }

  test('RichMediaCaptureEditor - Narrow capture overflow', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await gotoStory(
      page,
      'editors-richmediacaptureeditor--native-with-document'
    );
    const ribbon = page.getByRole('toolbar', { name: 'Record and capture' });
    await expect(
      ribbon.getByRole('button', { name: 'Capture image', exact: true })
    ).toBeVisible();
    await expect(
      ribbon.getByRole('button', { name: 'Attach files', exact: true })
    ).toBeVisible();
    await ribbon.getByRole('button', { name: 'More capture actions' }).click();
    await expect(
      page.getByRole('menuitem', { name: 'Scan document', exact: true })
    ).toBeVisible();
    expect(
      await ribbon.evaluate((el) => el.scrollWidth <= el.clientWidth)
    ).toBe(true);
    await page.keyboard.press('Escape');
  });

  for (const width of [320, 390, 1280]) {
    test(`MessagingSplitView - Responsive navigation ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await gotoStory(page, 'chat-messaging--split-view-story');
      const split = page.locator('[data-slot="messaging-split-view"]');
      const list = page.locator('[data-slot="messaging-list-pane"]');
      const thread = page.locator('[data-slot="messaging-thread-pane"]');
      const checkOverflow = async () => {
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth
          )
        ).toBe(true);
      };
      await expect(thread).toBeVisible();
      const send = page.getByRole('button', {
        name: 'Send message',
        exact: true,
      });
      const sendBox = await send.boundingBox();
      expect(sendBox!.x).toBeGreaterThanOrEqual(0);
      expect(sendBox!.x + sendBox!.width).toBeLessThanOrEqual(width);
      if (width < 768) {
        await expect(list).toBeHidden();
        await page
          .getByRole('button', { name: 'Go back', exact: true })
          .click();
        await expect(list).toBeVisible();
        await expect(thread).toBeHidden();
        expect((await list.boundingBox())!.width).toBeCloseTo(
          (await split.boundingBox())!.width,
          0
        );
        await checkOverflow();
        await list.getByRole('button').first().click();
        await expect(thread).toBeVisible();
        await expect(list).toBeHidden();
      } else {
        await expect(list).toBeVisible();
        await expect(list).toHaveCSS('width', '320px');
      }
      await checkOverflow();
    });
  }

  test('ChatComposer - Compact capture menus preserve focus and expansion', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await gotoStory(page, 'chat-chatcomposer--capture-menu');
    const composer = page.locator('[data-slot="chat-composer"]');
    const input = composer.getByRole('textbox');
    const cell = composer
      .locator('[data-slot="chat-composer-grid"] > div')
      .first();
    const add = composer.getByRole('button', {
      name: 'Add to message',
      exact: true,
    });
    await input.fill('Keep this capture draft');
    await expect(cell).toHaveClass(/col-span-3/);
    await add.focus();
    await page.keyboard.press('ArrowDown');
    await expect(
      page.getByRole('menuitem', { name: 'Record audio', exact: true })
    ).toBeFocused();
    await expect(cell).toHaveClass(/col-span-3/);
    await page.keyboard.press('Escape');
    await expect(add).toBeFocused();
    await expect(cell).toHaveClass(/col-span-3/);
    await page.keyboard.press('ArrowDown');
    const dock = page.getByRole('menuitem', { name: 'Dock capture ribbon' });
    await dock.focus();
    await page.keyboard.press('Enter');
    const ribbon = composer.getByRole('toolbar', {
      name: 'Record and capture',
    });
    await expect(
      ribbon.getByRole('button', { name: 'Capture image', exact: true })
    ).toBeFocused();
    const more = ribbon.getByRole('button', { name: 'More capture actions' });
    await more.click();
    await expect(
      page.getByRole('menuitem', { name: 'Record audio', exact: true })
    ).toBeFocused();
    await expect(cell).toHaveClass(/col-span-3/);
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();
    await expect(cell).toHaveClass(/col-span-3/);
    await page.getByRole('link', { name: /View source on GitHub/ }).focus();
    await expect(cell).toHaveClass(/col-span-1/);
    await expect(input).toHaveValue('Keep this capture draft');
  });

  for (const editor of ['plain', 'rich']) {
    test(`ChatComposer - Annotates staged images with ${editor} input`, async ({
      page,
    }) => {
      await gotoStory(page, 'chat-chatcomposer--capture-docked', {
        globals: `composerEditor:${editor}`,
      });
      const picker = page.locator('input[type="file"]').first();
      await picker.setInputFiles({
        name: 'screenshot.png',
        mimeType: 'image/png',
        buffer: await previewPng(page, 160, 100),
      });
      const preview = page.locator('[data-slot="attachment-preview"]');
      const handle = preview.getByRole('button', {
        name: 'Resize image preview screenshot.png (bottom-end)',
      });
      const before = (await preview.boundingBox())!;
      const corner = (await handle.boundingBox())!;
      await page.mouse.move(
        corner.x + corner.width / 2,
        corner.y + corner.height / 2
      );
      await page.mouse.down();
      await page.mouse.move(
        corner.x + corner.width / 2 - 48,
        corner.y + corner.height / 2 - 30,
        { steps: 6 }
      );
      await page.mouse.up();
      await expect
        .poll(async () => (await preview.boundingBox())!.width)
        .toBeLessThan(before.width - 30);
      const resized = (await preview.boundingBox())!;
      expect(resized.width / resized.height).toBeCloseTo(1.6, 1);
      await handle.focus();
      await page.keyboard.press('End');
      await page.keyboard.press('Home');
      await expect(preview).toHaveCSS('width', '64px');
      const original = await preview.locator('img').getAttribute('src');
      await page
        .getByRole('button', { name: 'Edit image screenshot.png', exact: true })
        .click();
      await expect(
        page.getByRole('button', { name: 'Send message', exact: true })
      ).toBeDisabled();
      const canvas = page.locator('[data-slot="annotate-canvas"]');
      await expect(canvas).toBeVisible();
      const box = (await canvas.boundingBox())!;
      await page.mouse.move(box.x + 20, box.y + 20);
      await page.mouse.down();
      await page.mouse.move(box.x + 80, box.y + 50, { steps: 6 });
      await page.mouse.up();
      await page.getByRole('button', { name: 'Save annotation' }).click();
      await expect(canvas).toBeHidden();
      await expect(preview).toHaveCount(1);
      await expect(preview.locator('img')).not.toHaveAttribute(
        'src',
        original!
      );
      const edited = await preview.locator('img').getAttribute('src');
      await page
        .getByRole('button', { name: 'Edit image screenshot.png', exact: true })
        .click();
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(preview.locator('img')).toHaveAttribute('src', edited!);
    });
  }

  test('ChatComposer - tall image previews keep mobile composer controls in view', async ({
    page,
  }) => {
    const viewport = { width: 390, height: 667 };
    await page.setViewportSize(viewport);
    await gotoStory(page, 'chat-chatcomposer--capture-docked');
    const composer = page.locator('[data-slot="chat-composer"]');
    await composer
      .locator('input[type="file"]')
      .first()
      .setInputFiles({
        name: 'scrolling-screenshot.png',
        mimeType: 'image/png',
        buffer: await previewPng(page, 400, 4000),
      });
    const preview = composer.locator('[data-slot="attachment-preview"]');
    const image = preview.getByRole('img', {
      name: 'scrolling-screenshot.png',
    });
    await expect(image).toHaveJSProperty('naturalHeight', 4000);
    await expect(image).toHaveCSS('object-fit', 'contain');
    const expectControlsInView = async () => {
      expect((await image.boundingBox())!.height).toBeLessThanOrEqual(
        viewport.height * 0.35 + 1
      );
      await expect(preview).toBeInViewport({ ratio: 1 });
      await expect(composer.getByRole('textbox')).toBeInViewport({ ratio: 1 });
      await expect(
        composer.getByRole('button', { name: 'Send message', exact: true })
      ).toBeInViewport({ ratio: 1 });
    };
    await expectControlsInView();
    const initialWidth = (await preview.boundingBox())!.width;
    await preview.getByRole('button', { name: /\(bottom-end\)/ }).press('End');
    await expect
      .poll(async () => (await preview.boundingBox())!.width)
      .toBeGreaterThan(initialWidth);
    await expectControlsInView();
  });

  test('ChatComposer - adjacent image resize handles target only their own tile', async ({
    page,
  }) => {
    await gotoStory(page, 'chat-chatcomposer--capture-docked');
    const buffer = await previewPng(page, 160, 100);
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles(
        ['first.png', 'second.png'].map((name) => ({
          name,
          mimeType: 'image/png',
          buffer,
        }))
      );
    const previews = page.locator('[data-slot="attachment-preview"]');
    await expect(previews).toHaveCount(2);
    for (const direction of ['ltr', 'rtl']) {
      await previews
        .first()
        .locator('..')
        .evaluate((element, dir) => {
          element.setAttribute('dir', dir);
        }, direction);
      for (let index = 0; index < 2; index++) {
        const preview = previews.nth(index);
        const tile = (await preview.boundingBox())!;
        const handles = preview.locator(
          '[data-slot="attachment-resize-handle"]'
        );
        await expect(handles).toHaveCount(4);
        for (const handle of await handles.all()) {
          const box = (await handle.boundingBox())!;
          expect(box.x).toBeGreaterThanOrEqual(tile.x);
          expect(box.y).toBeGreaterThanOrEqual(tile.y);
          expect(box.x + box.width).toBeLessThanOrEqual(tile.x + tile.width);
          expect(box.y + box.height).toBeLessThanOrEqual(tile.y + tile.height);
          const atLeft = box.x + box.width / 2 < tile.x + tile.width / 2;
          const atTop = box.y + box.height / 2 < tile.y + tile.height / 2;
          await expect(handle).toHaveCSS(
            'cursor',
            atLeft === atTop ? 'nwse-resize' : 'nesw-resize'
          );
        }
        const neighbor = previews.nth(1 - index);
        const neighborWidth = (await neighbor.boundingBox())!.width;
        const handle = preview.getByRole('button', { name: /\(bottom-end\)/ });
        const box = (await handle.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(
          box.x + box.width / 2 + (direction === 'rtl' ? 32 : -32),
          box.y + box.height / 2,
          { steps: 4 }
        );
        await page.mouse.up();
        await expect
          .poll(async () => (await preview.boundingBox())!.width)
          .toBeLessThan(tile.width - 20);
        expect((await neighbor.boundingBox())!.width).toBe(neighborWidth);
      }
    }
  });

  test('ChatComposer - With leading slot', async ({ page }) => {
    await gotoStory(page, 'chat-chatcomposer--with-leading-slot');
    const leading = page.locator("[data-slot='chat-composer-leading-slot']");
    const add = page.locator("[data-slot='chat-composer-add-button']");
    await expect(leading).toBeVisible();
    await expect(add).toBeVisible();
    const [leadingBox, addBox] = await Promise.all([
      leading.boundingBox(),
      add.boundingBox(),
    ]);
    expect(leadingBox?.y).toBe(addBox?.y);
    expect(leadingBox?.x).toBeLessThan(addBox?.x ?? 0);
  });

  test('ChatComposer - With leading slot (mobile expands on focus)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStory(page, 'chat-chatcomposer--with-leading-slot');
    const leading = page.locator("[data-slot='chat-composer-leading-slot']");
    const input = page.locator("[data-slot='chat-composer-input']");
    const inputCell = page
      .locator('[data-slot="chat-composer-grid"] > div')
      .first();
    await expect(inputCell).toHaveCSS('grid-column-start', '2');
    await input.focus();
    await expect(inputCell).toHaveCSS('grid-column-end', 'span 3');
    await expect
      .poll(async () => {
        const [leadingBox, inputBox] = await Promise.all([
          leading.boundingBox(),
          input.boundingBox(),
        ]);
        return (leadingBox?.y ?? 0) > (inputBox?.y ?? Infinity);
      })
      .toBe(true);
  });

  test('ChatComposer - Mobile model popup preserves composing layout', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStory(page, 'chat-chatcomposer--with-selectors');
    const composer = page.locator('[data-slot="chat-composer"]');
    const input = composer.locator('[data-slot="chat-composer-input"]');
    const inputCell = composer
      .locator('[data-slot="chat-composer-grid"] > div')
      .first();
    const trigger = composer.locator(
      '[data-slot="composer-model-selector-trigger"]'
    );
    await input.fill('Keep this draft');
    await expect(inputCell).toHaveCSS('grid-column-end', 'span 3');
    await trigger.click();
    const list = page.getByRole('listbox', { name: 'Model', exact: true });
    await expect(list).toBeFocused();
    await expect(inputCell).toHaveCSS('grid-column-end', 'span 3');
    await page.getByRole('button', { name: 'OpenAI', exact: true }).focus();
    await expect(inputCell).toHaveCSS('grid-column-end', 'span 3');
    await page.getByRole('option', { name: 'GPT-5 mini', exact: true }).click();
    await expect(trigger).toContainText('GPT-5 mini');
    await expect(trigger).toBeFocused();
    await expect(inputCell).toHaveCSS('grid-column-end', 'span 3');
    await trigger.click();
    await expect(list).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(list).not.toBeVisible();
    await expect(trigger).toBeFocused();
    await expect(inputCell).toHaveCSS('grid-column-end', 'span 3');
    await page.getByRole('link', { name: /View source on GitHub/ }).focus();
    await expect(inputCell).toHaveCSS('grid-column-end', 'span 1');
    await expect(input).toHaveValue('Keep this draft');
  });

  test('ChatComposer - With leading slot (condensed)', async ({ page }) => {
    await gotoStory(page, 'chat-chatcomposer--with-leading-slot', {
      globals: 'density:condensed',
    });
    await expect(
      page.locator("[data-slot='chat-composer-leading-slot']")
    ).toHaveCSS('height', '24px');
  });

  test('ChatComposer - With selectors (condensed)', async ({ page }) => {
    // Condensed density: 24px icon buttons, 12px input text, tighter
    // selector row (body.condensed rules in condensed-view.css).
    await gotoStory(page, 'chat-chatcomposer--with-selectors', {
      globals: 'density:condensed',
    });
    await expect(page).toHaveScreenshot(
      'chat-composer-with-selectors-condensed.png'
    );
  });

  test('ChatComposer - Read only (condensed)', async ({ page }) => {
    // The compact banner needs an explicit line-height: Tailwind 3's
    // text-sm would otherwise pin the row at the comfortable height.
    await gotoStory(page, 'chat-chatcomposer--read-only', {
      globals: 'density:condensed',
    });
    await expect(page).toHaveScreenshot(
      'chat-composer-read-only-condensed.png'
    );
  });

  test('ChatComposer - Mention menu opens and inserts the full name (condensed)', async ({
    page,
  }) => {
    // The @mention listbox is shared with MessageComposer; condensed rules
    // shrink the menu and its options.
    await gotoStory(page, 'chat-chatcomposer--with-mentions', {
      globals: 'density:condensed',
    });
    const textarea = page.locator("[data-slot='chat-composer-input']");
    await textarea.click();
    await textarea.pressSequentially('@');
    await page
      .locator("[data-slot='chat-composer-mention-list']")
      .waitFor({ state: 'visible' });
    await expect(page).toHaveScreenshot(
      'chat-composer-mention-menu-condensed.png'
    );
    await page.getByRole('option', { name: /Dr\. Sarah Chen/ }).click();
    await expect(textarea).toHaveValue('@Dr. Sarah Chen ');
  });

  test('ChatComposer - With attachments (condensed)', async ({ page }) => {
    // Condensed attachment-chip row (chat-composer-attachments rules).
    await gotoStory(page, 'chat-chatcomposer--with-attachments', {
      globals: 'density:condensed',
    });
    await page
      .locator("[data-slot='chat-composer-attachments']")
      .waitFor({ state: 'visible' });
    await expect(page).toHaveScreenshot(
      'chat-composer-with-attachments-condensed.png'
    );
  });

  test('ChatComposer - With reply-to preview', async ({ page }) => {
    await gotoStory(page, 'chat-chatcomposer--with-reply-to');
    await page
      .locator("[data-slot='chat-composer-reply-preview']")
      .waitFor({ state: 'visible' });
    await expect(page).toHaveScreenshot('chat-composer-with-reply-to.png');
  });

  test('ChatComposer - With reply-to preview (condensed)', async ({ page }) => {
    // Condensed reply-preview row (chat-composer-reply-preview rules).
    await gotoStory(page, 'chat-chatcomposer--with-reply-to', {
      globals: 'density:condensed',
    });
    await page
      .locator("[data-slot='chat-composer-reply-preview']")
      .waitFor({ state: 'visible' });
    await expect(page).toHaveScreenshot(
      'chat-composer-with-reply-to-condensed.png'
    );
  });

  test('ChatComposer - With reply-to preview (dark)', async ({ page }) => {
    // Dark-mode reply-preview colors (bg/border/text dark: variants).
    await gotoStory(page, 'chat-chatcomposer--with-reply-to', {
      globals: 'theme:dark',
    });
    await page
      .locator("[data-slot='chat-composer-reply-preview']")
      .waitFor({ state: 'visible' });
    await expect(page).toHaveScreenshot('chat-composer-with-reply-to-dark.png');
  });

  test('ChatComposer - With reply-to preview (RTL)', async ({ page }) => {
    // border-s-4 accent must flip to the right edge under dir="rtl".
    await gotoStory(page, 'chat-chatcomposer--with-reply-to', {
      globals: 'direction:rtl',
    });
    await page
      .locator("[data-slot='chat-composer-reply-preview']")
      .waitFor({ state: 'visible' });
    await expect(page).toHaveScreenshot('chat-composer-with-reply-to-rtl.png');
  });

  test('ChatComposer - With record button (condensed)', async ({ page }) => {
    // Condensed mic-slot row height (chat-composer-mic-slot rule).
    await gotoStory(page, 'chat-chatcomposer--with-record-button', {
      globals: 'density:condensed',
    });
    await expect(page).toHaveScreenshot(
      'chat-composer-with-record-button-condensed.png'
    );
  });

  test('ChatComposer - Streaming (condensed)', async ({ page }) => {
    // Condensed stop button (chat-composer-stop-button rules).
    await gotoStory(page, 'chat-chatcomposer--streaming', {
      globals: 'density:condensed',
    });
    await expect(page).toHaveScreenshot(
      'chat-composer-streaming-condensed.png'
    );
  });

  test('ChatComposer - Character limit (condensed)', async ({ page }) => {
    // Condensed character counter (chat-composer-char-count rule).
    await gotoStory(page, 'chat-chatcomposer--character-limit', {
      globals: 'density:condensed',
    });
    await expect(page).toHaveScreenshot(
      'chat-composer-character-limit-condensed.png'
    );
  });

  test('ChatComposer - Mobile keyboard shell (native) moves only the composer dock', async ({
    page,
  }) => {
    // Issue #514 / PR #516: with source:'native' the shell keeps its full
    // height and only the composer dock pads up by --mieweb-keyboard-inset.
    // The native path is driven by synthetic keyboardWillShow/Hide window
    // events, so it can be exercised deterministically here.
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStory(page, 'chat-chatcomposer--mobile-keyboard-shell', {
      args: 'source:native',
    });

    const html = page.locator('html');
    const header = page.locator('#storybook-root header');
    const composer = page.locator("[data-slot='chat-composer-input']");

    await expect(html).toHaveAttribute('data-keyboard-source', 'native');
    await expect(html).not.toHaveAttribute('data-keyboard-open');
    const closedHeaderBox = await header.boundingBox();
    const closedComposerBox = await composer.boundingBox();
    await expect(page).toHaveScreenshot(
      'chat-composer-keyboard-shell-native-closed.png'
    );

    const keyboardHeight = 320;
    await page.evaluate((height) => {
      window.dispatchEvent(
        Object.assign(new Event('keyboardWillShow'), { keyboardHeight: height })
      );
    }, keyboardHeight);
    // Let the 250ms padding-bottom transition finish.
    await page.waitForTimeout(400);

    await expect(html).toHaveAttribute('data-keyboard-open', '');
    const cssVars = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return {
        inset: style.getPropertyValue('--mieweb-keyboard-inset').trim(),
        viewportHeight: style
          .getPropertyValue('--mieweb-visual-viewport-height')
          .trim(),
        offsetTop: style
          .getPropertyValue('--mieweb-visual-viewport-offset-top')
          .trim(),
      };
    });
    expect(cssVars.inset).toBe(`${keyboardHeight}px`);
    // Native mode must leave the visual-viewport variables unset.
    expect(cssVars.viewportHeight).toBe('');
    expect(cssVars.offsetTop).toBe('');

    // The full-height shell and its header must not move…
    const openHeaderBox = await header.boundingBox();
    expect(openHeaderBox).toEqual(closedHeaderBox);
    // …while the composer dock rides up by roughly the keyboard height
    // (inset + 0.5rem open padding replaces the 1rem closed padding).
    const openComposerBox = await composer.boundingBox();
    const composerRise =
      (closedComposerBox?.y ?? 0) - (openComposerBox?.y ?? 0);
    expect(composerRise).toBeGreaterThan(keyboardHeight - 32);
    expect(composerRise).toBeLessThanOrEqual(keyboardHeight);
    await expect(page).toHaveScreenshot(
      'chat-composer-keyboard-shell-native-open.png'
    );

    await page.evaluate(() => {
      window.dispatchEvent(new Event('keyboardWillHide'));
    });
    await page.waitForTimeout(400);
    await expect(html).not.toHaveAttribute('data-keyboard-open');
    expect(await composer.boundingBox()).toEqual(closedComposerBox);
  });

  test('Modal - Full-screen mobile clears the safe areas', async ({ page }) => {
    // Issue #548: below `sm` the full-screen Modal must pad itself clear of
    // the status bar and home indicator. Chromium cannot emulate
    // env(safe-area-inset-*), so simulate a notch through the override vars.
    const safeTop = 59;
    const safeBottom = 34;
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStory(page, 'overlays-modal--default');
    await page.addStyleTag({
      content: `:root { --mieweb-safe-area-top: ${safeTop}px; --mieweb-safe-area-bottom: ${safeBottom}px; }`,
    });
    await page.getByRole('button', { name: 'Open Modal' }).click();

    const dialog = page.locator("[data-slot='modal']");
    await expect(dialog).toBeVisible();
    await dialog.evaluate((element) =>
      Promise.all(
        element.getAnimations({ subtree: true }).map((a) => a.finished)
      )
    );

    const layout = await dialog.evaluate((element) => {
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      const header = element
        .querySelector("[data-slot='modal-header']")!
        .getBoundingClientRect();
      const footer = element
        .querySelector("[data-slot='modal-footer']")!
        .getBoundingClientRect();
      return {
        paddingTop: style.paddingTop,
        paddingBottom: style.paddingBottom,
        headerOffset: header.top - box.top,
        footerOffset: box.bottom - footer.bottom,
      };
    });
    expect(layout.paddingTop).toBe(`${safeTop}px`);
    expect(layout.paddingBottom).toBe(`${safeBottom}px`);
    // Border is 1px, so the slots start just inside the inset.
    expect(layout.headerOffset).toBeGreaterThanOrEqual(safeTop);
    expect(layout.footerOffset).toBeGreaterThanOrEqual(safeBottom);

    // Above `sm` the dialog is centred and rounded: no inset padding.
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(dialog).toHaveCSS('padding-top', '0px');
    await expect(dialog).toHaveCSS('padding-bottom', '0px');
  });

  test('MessageThread - Full thread with shared composer', async ({ page }) => {
    // MessageThread now embeds the shared ChatComposer in its border-t frame
    // (composer unification #465). Message footers show wall-clock times, so
    // mask them to keep the snapshot deterministic.
    // Story data timestamps messages relative to Date.now(); near midnight
    // UTC the "N hours ago" messages cross a day boundary and grow an extra
    // Today/Yesterday separator, shifting the whole thread (CI-only flake).
    // Freeze the clock at midday so the separators are deterministic.
    await page.clock.setFixedTime(new Date('2026-01-15T12:00:00'));
    await gotoStory(page, 'chat-messaging--full-thread');
    await page
      .locator("[data-slot='chat-composer-input']")
      .waitFor({ state: 'visible' });
    await expect(page).toHaveScreenshot('message-thread-full.png', {
      mask: [page.locator("[data-slot='message-footer']")],
    });
  });

  test('MessageThread - Full thread with shared composer (dark)', async ({
    page,
  }) => {
    // Dark-mode composer frame (border-t dark:border-neutral-700) around the
    // shared ChatComposer card.
    // Story data timestamps messages relative to Date.now(); near midnight
    // UTC the "N hours ago" messages cross a day boundary and grow an extra
    // Today/Yesterday separator, shifting the whole thread (CI-only flake).
    // Freeze the clock at midday so the separators are deterministic.
    await page.clock.setFixedTime(new Date('2026-01-15T12:00:00'));
    await gotoStory(page, 'chat-messaging--full-thread', {
      globals: 'theme:dark',
    });
    await page
      .locator("[data-slot='chat-composer-input']")
      .waitFor({ state: 'visible' });
    await expect(page).toHaveScreenshot('message-thread-full-dark.png', {
      mask: [page.locator("[data-slot='message-footer']")],
    });
  });

  test('MessageThread - Composer frame', async ({ page }) => {
    // The new composer region in isolation: border-t p-3 wrapper holding the
    // ChatComposer card (no timestamps, so no masking needed).
    await gotoStory(page, 'chat-messaging--full-thread');
    const composer = page.locator("[data-slot='message-thread-composer']");
    await composer.waitFor({ state: 'visible' });
    await expect(composer).toHaveScreenshot('message-thread-composer.png');
  });

  test('SuperChat - Playground', async ({ page }) => {
    // SuperChat panel with the embedded ChatComposer.
    await gotoStory(page, 'superchat-superchat-panel--playground');
    await page
      .getByRole('textbox', { name: 'Message', exact: true })
      .waitFor({ state: 'visible' });
    await expect(page).toHaveScreenshot('superchat-playground.png');
  });

  for (const [name, options] of [
    ['', {}],
    ['-rtl', { globals: 'direction:rtl' }],
  ] as const) {
    test(`SuperChatConversations - List header${name}`, async ({ page }) => {
      // Short enough that the list scrolls under the fixed header.
      await page.setViewportSize({ width: 320, height: 190 });
      await gotoStory(
        page,
        'superchat-conversations-list--list-header',
        options
      );
      const search = page.getByRole('searchbox', {
        name: 'Search conversations',
      });
      await search.waitFor({ state: 'visible' });

      // The icon sits at the input's inline start, and the text clears it.
      const icon = page.locator(
        "[data-slot='superchat-conversations-search'] svg"
      );
      const [iconBox, inputBox] = await Promise.all([
        icon.boundingBox(),
        search.boundingBox(),
      ]);
      if (name === '-rtl') {
        expect(
          inputBox!.x + inputBox!.width - (iconBox!.x + iconBox!.width)
        ).toBeLessThan(24);
      } else {
        expect(iconBox!.x - inputBox!.x).toBeLessThan(24);
      }
      expect(
        await search.evaluate((el) => getComputedStyle(el).paddingInlineStart)
      ).toBe('32px');

      // The header stays put while the list scrolls.
      const list = page.locator("[data-slot='superchat-conversation-list']");
      const headerTop = (await search.boundingBox())!.y;
      const scrolled = await list.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
        return el.scrollTop;
      });
      expect(scrolled).toBeGreaterThan(0);
      expect((await search.boundingBox())!.y).toBe(headerTop);

      await expect(page).toHaveScreenshot(
        `superchat-conversations-list-header${name}.png`
      );
    });
  }

  test('SuperChat - Composer selectors', async ({ page }) => {
    // Agent + model selector row in the SuperChat composer.
    await gotoStory(page, 'superchat-superchat-panel--composer-selectors');
    const composer = page.locator("[data-slot='chat-composer']");
    await composer.waitFor({ state: 'visible' });
    await expect(composer).toHaveScreenshot('superchat-composer-selectors.png');
  });

  test('SuperChat - Read only', async ({ page }) => {
    // Disabled composer with the read-only placeholder.
    await gotoStory(page, 'superchat-superchat-panel--playground', {
      args: 'readOnly:!true',
    });
    await expect(
      page.getByRole('textbox', { name: 'Message', exact: true })
    ).toHaveAttribute('contenteditable', 'false');
    await expect(page).toHaveScreenshot('superchat-read-only.png');
  });

  test.describe('SuperChat - nested conversations and reply tree', () => {
    // Message times print in the local zone; pin it so baselines match CI.
    test.use({ timezoneId: 'UTC', locale: 'en-US' });

    const conversationList = (page: Page) =>
      page.locator("[data-slot='superchat-conversations']");
    const headerChevron = (page: Page) =>
      page
        .locator(
          "[data-slot='superchat-conversation-list'] button[aria-expanded] svg"
        )
        .first();
    const chevronTransform = (page: Page) =>
      headerChevron(page).evaluate((el) => {
        const style = getComputedStyle(el);
        return { rotate: style.rotate, scale: style.scale };
      });

    test('Inbox - Nested conversation child selected', async ({ page }) => {
      await gotoStory(page, 'superchat-inbox--nested-conversations');
      const child = page.getByRole('button', { name: /^Agent messages/ });
      await child.click();
      await expect(child).toHaveAttribute('aria-current', 'true');
      await expect(
        page.locator("[data-slot='superchat'] h2").first()
      ).toHaveText(/· Agent messages$/);
      // Open header: chevron points down.
      // The chevron animates between states; wait for it to settle.
      await expect
        .poll(() => chevronTransform(page))
        .toEqual({
          rotate: '90deg',
          scale: 'none',
        });
      await expect(conversationList(page)).toHaveScreenshot(
        'superchat-nested-conversations.png'
      );
    });

    test('Inbox - Nested conversations (RTL)', async ({ page }) => {
      await gotoStory(page, 'superchat-inbox--nested-conversations', {
        globals: 'direction:rtl',
      });
      await expectDocumentDirection(page, 'rtl');
      const children = page.locator(
        "[data-slot='superchat-conversation-children']"
      );
      // Children indent from, and draw their guide on, the inline start —
      // the right edge under RTL.
      expect(
        await children.evaluate((el) => {
          const style = getComputedStyle(el);
          return {
            borderLeftWidth: style.borderLeftWidth,
            borderRightWidth: style.borderRightWidth,
            marginRight: style.marginRight,
          };
        })
      ).toEqual({
        borderLeftWidth: '0px',
        borderRightWidth: '1px',
        marginRight: '20px',
      });
      // Open: points down, unmirrored (mirroring would flip it up).
      // The chevron animates between states; wait for it to settle.
      await expect
        .poll(() => chevronTransform(page))
        .toEqual({
          rotate: '90deg',
          scale: 'none',
        });
      await expect(conversationList(page)).toHaveScreenshot(
        'superchat-nested-conversations-rtl.png'
      );

      // Collapsing the active header mirrors the chevron toward the inline end.
      await page.getByRole('button', { name: /^Patient 4821/ }).click();
      await expect(children).toHaveCount(0);
      // The chevron animates between states; wait for it to settle.
      await expect
        .poll(() => chevronTransform(page))
        .toEqual({
          rotate: 'none',
          scale: '-1 1',
        });
    });

    test('Reply tree expanded', async ({ page }) => {
      await gotoStory(page, 'superchat-superchat-panel--threaded');
      const thread = page.locator("[data-slot='superchat-thread']");
      await thread.waitFor({ state: 'visible' });
      // A reply indents toward the inline end of its parent.
      const branches = page.locator(
        "[data-slot='superchat-message'][data-message-id]"
      );
      const root = await branches.nth(0).boundingBox();
      const reply = await branches.nth(1).boundingBox();
      if (!root || !reply) throw new Error('Thread branches not rendered');
      expect(reply.x).toBeGreaterThan(root.x);
      await expect(thread).toHaveScreenshot('superchat-threaded.png');
    });
  });

  test('AIChat - Playground', async ({ page }) => {
    // AIChat with the embedded ChatComposer.
    await gotoStory(page, 'chat-aichat--playground');
    await page
      .locator("[data-slot='chat-composer-input']")
      .waitFor({ state: 'visible' });
    await expect(page).toHaveScreenshot('ai-chat-playground.png');
  });

  test('AIChat - Talk to text', async ({ page }) => {
    // RecordButton in the composer's mic slot.
    await gotoStory(page, 'chat-aichat--talk-to-text');
    await page
      .locator("[data-slot='chat-composer-mic-slot']")
      .waitFor({ state: 'visible' });
    await expect(page).toHaveScreenshot('ai-chat-talk-to-text.png');
  });

  test('AIChat - Playground (condensed)', async ({ page }) => {
    // body.condensed tightens the ai-chat-composer padding
    // (condensed-view.css) on top of the composer's own condensed rules.
    await gotoStory(page, 'chat-aichat--playground', {
      globals: 'density:condensed',
    });
    await page
      .locator("[data-slot='chat-composer-input']")
      .waitFor({ state: 'visible' });
    await expect(page).toHaveScreenshot('ai-chat-playground-condensed.png');
  });

  test('OzwellChat - Streaming Response settles with jump button', async ({
    page,
  }) => {
    // The story streams its long answer on real timers; install a fake clock
    // and pause it so time only advances via runFor() — the run is fully
    // deterministic: the demo's kickoff (800ms), 120ms stream ticks, and the
    // trailing follow-up fire exactly when told to.
    await page.clock.install({ time: new Date('2026-01-15T12:00:00') });
    await page.clock.pauseAt(new Date('2026-01-15T12:00:01'));
    await gotoStory(page, 'chat-ozwellchat--streaming-response');

    await page.clock.runFor(800); // kickoff fires, stream begins
    // Advance until the final sentence lands. Stepping 1s at a time (less
    // than the 1.2s follow-up delay) guarantees we stop after the stream
    // completes but before the follow-up message fires.
    const endText = page.getByText(/documented in the encounter note/);
    for (let i = 0; i < 30 && (await endText.count()) === 0; i++) {
      await page.clock.runFor(1000);
    }
    // Reveal-then-hold: the view held at the reply's first line, so the
    // completed answer sits below the fold behind the jump button, which
    // already carries its "New messages" hint (chunks landed while holding).
    const jumpButton = page.locator("[data-slot='ai-chat-jump-to-bottom']");
    await expect(jumpButton).toBeVisible();
    await expect(page).toHaveScreenshot('ozwell-chat-streaming-settled.png');

    // Land the trailing follow-up, then jump to the bottom via the button —
    // the hook rejects programmatic scrolls, and its spring animation runs
    // on rAF, which the fake clock drives: advance until it settles.
    await page.clock.runFor(1300);
    await jumpButton.click();
    for (let i = 0; i < 30 && (await jumpButton.isVisible()); i++) {
      await page.clock.runFor(500);
    }
    await expect(
      page.getByText('Anything else you’d like me to pull from the chart?')
    ).toBeInViewport();
    await expect(jumpButton).toBeHidden();
    await expect(page).toHaveScreenshot('ozwell-chat-streaming-bottom.png');
  });

  test('AIMessage - Thinking active (streaming)', async ({ page }) => {
    // Expanded violet "Thinking" pill with the reasoning text visible.
    await gotoStory(page, 'chat-aimessage--thinking-active');
    await expect(page).toHaveScreenshot('ai-message-thinking-active.png');
  });

  test('AIMessage - Thinking complete', async ({ page }) => {
    // Collapsed "Thought" pill above the answer text.
    await gotoStory(page, 'chat-aimessage--thinking-complete');
    await expect(page).toHaveScreenshot('ai-message-thinking-complete.png');
  });

  test('AIMessage - Thinking auto-collapses when streaming finishes', async ({
    page,
  }) => {
    // The story streams for ~3s, then completes: the pill must start
    // expanded and auto-collapse on the transition (ThinkingBlock's
    // autoCollapsed state driving CollapsiblePill's defaultOpen resync).
    await gotoStory(page, 'chat-aimessage--thinking-auto-collapse');
    const pill = page.getByRole('button', { name: /^thinking$/i });
    await expect(pill).toHaveAttribute('aria-expanded', 'true');

    const collapsed = page.getByRole('button', {
      name: /^thought( for \d+s)?$/i,
    });
    await expect(collapsed).toHaveAttribute('aria-expanded', 'false', {
      timeout: 10000,
    });
    // Settled collapsed state (collapse animation is 300ms; screenshot
    // auto-disables animations). The elapsed label is timing-dependent
    // ("Thought for 3s"), well inside the 5% diff tolerance.
    await expect(page).toHaveScreenshot(
      'ai-message-thinking-auto-collapse.png'
    );
  });

  test('MCPToolCallGroup - Settled run collapses to one line and expands', async ({
    page,
  }) => {
    await gotoStory(page, 'chat-mcptoolcall--group');
    const header = page.getByRole('button', { name: 'Used 5 tools' });
    const rows = page.locator("[data-slot='ai-tool-call-row']");
    await expect(header).toHaveAttribute('aria-expanded', 'false');
    await expect(rows).toHaveCount(0);
    await expect(page).toHaveScreenshot('mcp-tool-call-group-collapsed.png');

    await header.click();
    await expect(header).toHaveAttribute('aria-expanded', 'true');
    await expect(rows).toHaveCount(5);
    await expect(page).toHaveScreenshot('mcp-tool-call-group-expanded.png');
  });

  for (const [name, options, viewport] of [
    ['', {}, null],
    ['-dark', { globals: 'theme:dark' }, null],
    ['-rtl', { globals: 'direction:rtl' }, null],
    ['-mobile', {}, { width: 390, height: 844 }],
  ] as const) {
    test(`MCPToolCallGroup - Pinned approval and error rows${name}`, async ({
      page,
    }) => {
      if (viewport) await page.setViewportSize(viewport);
      await gotoStory(page, 'chat-mcptoolcall--group-needs-attention', {
        ...options,
      });
      const isRtl = name === '-rtl';
      if (isRtl) await expectDocumentDirection(page, 'rtl');

      // Collapsing by hand leaves the approval and failed calls listed.
      const header = page.getByRole('button', { name: /^Running 3 tools/ });
      await header.click();
      await expect(header).toHaveAttribute('aria-expanded', 'false');
      const rows = page.locator("[data-slot='ai-tool-call-row']");
      await expect(rows).toHaveCount(2);
      await expect(
        page.getByText('ENOENT: no such file or directory, open notes.txt')
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Allow once', exact: true })
      ).toBeVisible();

      // The status badge sits at the row's inline end: physically right of
      // the tool name in LTR and left of it in RTL.
      const approvalRow = rows.filter({ hasText: 'delete_file' });
      const [toolName, badge] = await Promise.all([
        approvalRow.locator('code').boundingBox(),
        approvalRow.getByText('Needs approval', { exact: true }).boundingBox(),
      ]);
      if (isRtl) {
        expect(badge!.x + badge!.width).toBeLessThan(toolName!.x);
      } else {
        expect(badge!.x).toBeGreaterThan(toolName!.x + toolName!.width);
      }

      // The list's guide rule is on the inline-start side.
      const rule = await page.getByRole('list').evaluate((el) => ({
        left: getComputedStyle(el).borderLeftWidth,
        right: getComputedStyle(el).borderRightWidth,
      }));
      expect(rule).toEqual(
        isRtl ? { left: '0px', right: '1px' } : { left: '1px', right: '0px' }
      );

      // Parameter JSON is an LTR island even in an RTL document.
      const showInput = approvalRow.getByRole('button', {
        name: 'Show input',
        exact: true,
      });
      await showInput.click();
      const paramsDirection = await approvalRow
        .locator('pre')
        .first()
        .evaluate((el) => getComputedStyle(el).direction);
      expect(paramsDirection).toBe('ltr');
      await showInput.click();

      if (viewport) {
        const scrollWidth = await page.evaluate(
          () => document.documentElement.scrollWidth
        );
        expect(scrollWidth).toBeLessThanOrEqual(viewport.width);
      }
      await expect(page).toHaveScreenshot(
        `mcp-tool-call-group-needs-attention${name}.png`
      );
    });
  }

  for (const [name, options] of [
    ['', {}],
    ['-rtl', { globals: 'direction:rtl' }],
  ] as const) {
    test(`MCPToolCallGroup - Translated labels at narrow width${name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await gotoStory(page, 'chat-mcptoolcall--group-labels', { ...options });
      if (name === '-rtl') await expectDocumentDirection(page, 'rtl');

      const header = page.getByRole('button', {
        name: '5 herramientas usadas',
      });
      await header.click();
      const rows = page.locator("[data-slot='ai-tool-call-row']");
      await expect(rows).toHaveCount(5);

      // Longer labels must not push the badge out of its row.
      for (const row of await rows.all()) {
        const [trigger, badge] = await Promise.all([
          row.getByRole('button').first().boundingBox(),
          row.getByText('Hecho', { exact: true }).boundingBox(),
        ]);
        expect(badge!.x).toBeGreaterThanOrEqual(trigger!.x);
        expect(badge!.x + badge!.width).toBeLessThanOrEqual(
          trigger!.x + trigger!.width + 0.5
        );
      }
      const scrollWidth = await page.evaluate(
        () => document.documentElement.scrollWidth
      );
      expect(scrollWidth).toBeLessThanOrEqual(320);
      await expect(page).toHaveScreenshot(
        `mcp-tool-call-group-labels-narrow${name}.png`
      );
    });
  }

  for (const [name, options, viewport] of [
    ['', {}, null],
    ['-rtl', { globals: 'direction:rtl' }, null],
    ['-narrow', {}, { width: 320, height: 640 }],
  ] as const) {
    test(`MCPToolCallGroup - Display names with tool ids${name}`, async ({
      page,
    }) => {
      if (viewport) await page.setViewportSize(viewport);
      await gotoStory(page, 'chat-mcptoolcall--group-display-names', {
        ...options,
      });
      const isRtl = name === '-rtl';
      if (isRtl) await expectDocumentDirection(page, 'rtl');

      // Host-supplied names are direction-isolated, so English text keeps
      // its trailing "/" in place inside an RTL document.
      const firstLabel = page.getByText('Looked at files in src/', {
        exact: true,
      });
      expect(
        await firstLabel.evaluate((el) => getComputedStyle(el).direction)
      ).toBe('ltr');

      // The call awaiting approval keeps the group and its own row open.
      const header = page.getByRole('button', { name: /^Running 3 tools/ });
      await expect(header).toHaveAttribute('aria-expanded', 'true');
      const rows = page.locator("[data-slot='ai-tool-call-row']");
      await expect(rows).toHaveCount(3);
      await expect(
        page.getByRole('button', { name: 'Allow once', exact: true })
      ).toBeVisible();

      const longName = 'Read src/components/AI/MCPToolCallGroup.tsx';
      const readRow = rows.filter({ hasText: longName });
      await readRow.getByRole('button').first().click();

      const rowNames = [
        ['Looked at files in src/', 'Done'],
        [longName, 'Done'],
        ['Delete the build folder', 'Needs approval'],
      ] as const;
      for (const [index, [displayName, status]] of rowNames.entries()) {
        const trigger = rows.nth(index).getByRole('button').first();
        // The row shows the display name as plain text, not the tool id.
        await expect(trigger.locator('code')).toHaveCount(0);
        const [triggerBox, label, badge] = await Promise.all([
          trigger.boundingBox(),
          trigger.getByText(displayName, { exact: true }).boundingBox(),
          trigger.getByText(status, { exact: true }).boundingBox(),
        ]);
        // The badge stays inside the row, at its inline end, and leaves the
        // name room to show.
        expect(label!.width).toBeGreaterThan(40);
        expect(badge!.x).toBeGreaterThanOrEqual(triggerBox!.x);
        expect(badge!.x + badge!.width).toBeLessThanOrEqual(
          triggerBox!.x + triggerBox!.width + 0.5
        );
        if (isRtl) {
          expect(badge!.x + badge!.width).toBeLessThan(label!.x);
        } else {
          expect(badge!.x).toBeGreaterThan(label!.x + label!.width);
        }
      }

      // Expanded rows show the full name and the raw tool id.
      for (const [row, toolName] of [
        [readRow, 'read_file'],
        [rows.nth(2), 'delete_file'],
      ] as const) {
        await expect(row.locator("[data-slot='ai-tool-call-id']")).toHaveText(
          `Tool ID ${toolName}`
        );
      }
      // Opened, the row wraps the long name instead of truncating it.
      if (viewport) {
        const rowLabel = await readRow
          .getByRole('button')
          .first()
          .getByText(longName, { exact: true })
          .evaluate((el) => ({
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
          }));
        expect(rowLabel.scrollWidth).toBeLessThanOrEqual(rowLabel.clientWidth);
        const scrollWidth = await page.evaluate(
          () => document.documentElement.scrollWidth
        );
        expect(scrollWidth).toBeLessThanOrEqual(viewport.width);
      }
      await expect(page).toHaveScreenshot(
        `mcp-tool-call-group-display-names${name}.png`
      );
    });
  }

  for (const [name, options, viewport] of [
    ['', {}, null],
    ['-dark', { globals: 'theme:dark' }, null],
    ['-rtl', { globals: 'direction:rtl' }, null],
    ['-narrow', {}, { width: 320, height: 900 }],
  ] as const) {
    test(`MCPToolCallGroup - Approval metadata${name}`, async ({ page }) => {
      if (viewport) await page.setViewportSize(viewport);
      await gotoStory(page, 'chat-mcptoolcall--group-approval-metadata', {
        ...options,
      });
      if (name === '-rtl') await expectDocumentDirection(page, 'rtl');

      // Approval opens the details: description, hints and labeled inputs.
      await expect(page.getByText('Provider notes:')).toBeVisible();
      await expect(page.getByText('Host name', { exact: true })).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Allow once', exact: true })
      ).toBeVisible();
      if (viewport) {
        const scrollWidth = await page.evaluate(
          () => document.documentElement.scrollWidth
        );
        expect(scrollWidth).toBeLessThanOrEqual(viewport.width);
      }
      await expect(page).toHaveScreenshot(
        `mcp-tool-call-group-approval-metadata${name}.png`
      );
    });

    test(`MCPToolCallGroup - Outcomes${name}`, async ({ page }) => {
      if (viewport) await page.setViewportSize(viewport);
      await gotoStory(page, 'chat-mcptoolcall--group-outcomes', { ...options });
      if (name === '-rtl') await expectDocumentDirection(page, 'rtl');

      // Collapsed, the failed and unconfirmed calls stay listed and counted.
      await expect(
        page.getByText('1 not confirmed', { exact: true })
      ).toBeVisible();
      // The unconfirmed notice waits in the row's details.
      await expect(
        page.locator("[data-slot='ai-tool-call-uncertain']")
      ).toHaveCount(0);
      await expect(page).toHaveScreenshot(
        `mcp-tool-call-group-outcomes${name}.png`
      );
    });

    test(`MCPToolCallGroup - Rich results${name}`, async ({ page }) => {
      if (viewport) await page.setViewportSize(viewport);
      await gotoStory(page, 'chat-mcptoolcall--group-rich-results', {
        ...options,
      });
      if (name === '-rtl') await expectDocumentDirection(page, 'rtl');

      await page.getByRole('button', { name: /^Used 2 tools/ }).click();
      const rows = page.locator("[data-slot='ai-tool-call-row']");
      for (const index of [0, 1]) {
        await rows.nth(index).getByRole('button').first().click();
      }
      await expect(rows.locator('table')).toBeVisible();
      await expect(
        page.getByRole('img', { name: 'CPU usage per host over 24 hours' })
      ).toBeVisible();
      if (viewport) {
        const scrollWidth = await page.evaluate(
          () => document.documentElement.scrollWidth
        );
        expect(scrollWidth).toBeLessThanOrEqual(viewport.width);
      }
      await expect(page).toHaveScreenshot(
        `mcp-tool-call-group-rich-results${name}.png`
      );
    });
  }

  for (const [name, reducedMotion] of [
    ['', 'no-preference'],
    ['-reduced-motion', 'reduce'],
  ] as const) {
    test(`MCPToolCallGroup - Live run collapses when it settles${name}`, async ({
      page,
    }) => {
      // A fake, paused clock drives both the story's 700ms call cadence and
      // the motion runtime's rAF loop, so each frame is stepped explicitly.
      await page.emulateMedia({ reducedMotion });
      await page.clock.install({ time: new Date('2026-01-15T12:00:00') });
      await page.clock.pauseAt(new Date('2026-01-15T12:00:01'));
      await gotoStory(page, 'chat-mcptoolcall--group-motion');

      const rows = page.locator("[data-slot='ai-tool-call-row']");
      await page.getByRole('button', { name: 'Play run' }).click();
      await expect(rows).toHaveCount(1);
      for (let count = 2; count <= 5; count++) {
        await page.clock.runFor(700);
        await expect(rows).toHaveCount(count);
      }
      const header = page.getByRole('button', { name: /^Running 5 tools/ });
      await expect(header).toHaveAttribute('aria-expanded', 'true');
      await page.clock.runFor(300); // let the fifth row finish entering
      const fullHeight = (await rows.first().boundingBox())!.height;

      // The fifth call settles 700ms after it arrived; the group collapses.
      await page.clock.runFor(400);
      const settled = page.getByRole('button', { name: 'Used 5 tools' });
      await expect(settled).toHaveAttribute('aria-expanded', 'false');

      if (reducedMotion === 'reduce') {
        // No exit animation: rows go without the clock advancing a frame.
        await expect(rows).toHaveCount(0);
      } else {
        // Midway through the 200ms collapse the rows are still shrinking.
        await page.clock.runFor(100);
        const midHeight = (await rows.first().boundingBox())!.height;
        expect(midHeight).toBeGreaterThan(0);
        expect(midHeight).toBeLessThan(fullHeight);
        await page.clock.runFor(400);
        await expect(rows).toHaveCount(0);
      }
      await expect(page).toHaveScreenshot(
        `mcp-tool-call-group-live-settled${name}.png`
      );
    });
  }

  test('Avatar - Default', async ({ page }) => {
    await gotoStory(page, 'data-display-avatar--default');
    await expect(page).toHaveScreenshot('avatar-default.png');
  });

  test('Badge - Default', async ({ page }) => {
    await gotoStory(page, 'data-display-badge--default');
    await expect(page).toHaveScreenshot('badge-default.png');
  });

  test('Badge - Removable', async ({ page }) => {
    await gotoStory(page, 'data-display-badge--removable');
    await expect(page).toHaveScreenshot('badge-removable.png');
  });

  test('Badge - Removable (dark)', async ({ page }) => {
    await gotoStory(page, 'data-display-badge--removable', {
      globals: 'theme:dark',
    });
    await expect(page).toHaveScreenshot('badge-removable-dark.png');
  });

  test('Card - Default', async ({ page }) => {
    await gotoStory(page, 'layout-card--default');
    await expect(page).toHaveScreenshot('card-default.png');
  });

  test('Checkbox - Default', async ({ page }) => {
    await gotoStory(page, 'choice-inputs-checkbox--default');
    await expect(page).toHaveScreenshot('checkbox-default.png');
  });

  test('Switch - Default', async ({ page }) => {
    await gotoStory(page, 'choice-inputs-switch--default');
    await expect(page).toHaveScreenshot('switch-default.png');
  });

  test('Select - Default', async ({ page }) => {
    await gotoStory(page, 'choice-inputs-select--default');
    await expect(page).toHaveScreenshot('select-default.png');
  });

  test('Select - Opens directly above a trigger near the viewport bottom', async ({
    page,
  }) => {
    await gotoStory(page, 'choice-inputs-select--default');
    const trigger = page.getByRole('combobox').first();
    await trigger.evaluate((element) => {
      Object.assign(element.style, {
        position: 'fixed',
        bottom: '12px',
        left: '24px',
        width: '240px',
      });
    });
    await trigger.click();
    const popup = page.locator('[data-slot="select-dropdown"]');
    await expect(popup).toBeVisible();
    await expect
      .poll(async () => {
        const anchor = await trigger.boundingBox();
        const menu = await popup.boundingBox();
        if (!anchor || !menu) return Infinity;
        return Math.abs(anchor.y - (menu.y + menu.height) - 4);
      })
      .toBeLessThan(2);
  });

  test('Select - With descriptions (open, narrow)', async ({ page }) => {
    // Narrow enough that the longest description wraps to a second line.
    await page.setViewportSize({ width: 320, height: 480 });
    await gotoStory(page, 'choice-inputs-select--with-descriptions', {
      args: 'defaultValue:ticket',
    });
    await page.getByRole('combobox').click();
    const option = page.getByRole('option', { name: 'Ticket' });
    await expect(option).toHaveAttribute('aria-selected', 'true');

    const description = option.locator(
      "[data-slot='select-option-description']"
    );
    const label = option.getByText('Ticket', { exact: true });
    const check = option.locator('svg');
    const [descriptionBox, labelBox, checkBox] = await Promise.all([
      description.boundingBox(),
      label.boundingBox(),
      check.boundingBox(),
    ]);
    // Wraps rather than truncating: taller than one line of the label.
    expect(descriptionBox!.height).toBeGreaterThan(labelBox!.height * 1.5);
    // Starts under the label, and never runs into the checkmark.
    expect(Math.abs(descriptionBox!.x - labelBox!.x)).toBeLessThan(1);
    expect(descriptionBox!.x + descriptionBox!.width).toBeLessThanOrEqual(
      checkBox!.x
    );

    await expect(page).toHaveScreenshot('select-with-descriptions-open.png');
  });

  test('Select - Search stays anchored inside a transformed dialog', async ({
    page,
  }) => {
    await gotoStory(page, 'choice-inputs-select--searchable');
    const trigger = page.getByRole('combobox').first();
    await trigger.evaluate((element) => {
      const wrapper = element.closest<HTMLElement>(
        '[data-slot="select-wrapper"]'
      )!;
      wrapper.setAttribute('role', 'dialog');
      wrapper.setAttribute('aria-modal', 'true');
      wrapper.style.transform = 'translate(80px, 40px) scale(0.9)';
    });
    await trigger.click();
    const popup = page.locator('[data-slot="select-dropdown"]');
    await page.evaluate(() => {
      const root = document.documentElement;
      root.setAttribute('data-theme', 'dark');
      root.classList.add('dark');
      root.style.colorScheme = 'light';
      root.style.setProperty('--mieweb-card', '#111827', 'important');
      root.style.setProperty(
        '--mieweb-card-foreground',
        '#f9fafb',
        'important'
      );
    });
    await popup.evaluate((element) => {
      element.style.colorScheme = 'light';
    });
    await expect(popup).toHaveCSS('background-color', 'rgb(17, 24, 39)');
    await expect(
      popup.locator('[role="option"][aria-selected="false"]').first()
    ).toHaveCSS('color', 'rgb(249, 250, 251)');
    await expect(
      page.getByRole('dialog').getByRole('textbox', { name: 'Search options' })
    ).toBeVisible();
    await expect(
      page.getByRole('textbox', { name: 'Search options' })
    ).toBeFocused();
    await expect
      .poll(async () => {
        const anchor = await trigger.boundingBox();
        const menu = await popup.boundingBox();
        if (!anchor || !menu) return Infinity;
        return Math.max(
          Math.abs(menu.x - anchor.x),
          Math.abs(menu.y - anchor.y - anchor.height - 4),
          Math.abs(menu.width - anchor.width)
        );
      })
      .toBeLessThan(2);
  });

  test('CountryDropdown - Default (empty placeholder)', async ({ page }) => {
    await gotoStory(page, 'choice-inputs-countrydropdown--default');
    await expect(page).toHaveScreenshot('countrydropdown-default.png');
  });

  test('CountryDropdown - Default value', async ({ page }) => {
    await gotoStory(page, 'choice-inputs-countrydropdown--default-value');
    await expect(page).toHaveScreenshot('countrydropdown-default-value.png');
  });

  test('CountryCodeDropdown - Default (US)', async ({ page }) => {
    await gotoStory(page, 'choice-inputs-countrycodedropdown--default');
    await expect(page).toHaveScreenshot('countrycodedropdown-default.png');
  });

  test('Dropdown - Submenu flyout opens inline-end (RTL)', async ({ page }) => {
    // Under dir="rtl" DropdownSubmenu swaps its anchored placement to
    // 'left-start' so the flyout, chevron, and open/close arrow keys all
    // agree on the inline-end side.
    await gotoStory(page, 'choice-inputs-dropdown--with-submenu', {
      globals: 'direction:rtl',
    });
    await page.getByRole('button', { name: 'Export' }).click();
    const trigger = page.locator("[data-slot='dropdown-submenu-trigger']");
    await trigger.click();
    const submenu = page.locator("[data-slot='dropdown-submenu']");
    await submenu.waitFor({ state: 'visible' });
    // The 5% page-diff tolerance can swallow a side-flip on a small panel,
    // so assert the geometry directly: the flyout's right edge must sit at
    // or before the trigger's left edge. Poll so the open animation (scale
    // from the landing side) settles first.
    const triggerBox = await trigger.evaluate((el) =>
      ((r) => ({ left: r.left }))(el.getBoundingClientRect())
    );
    await expect
      .poll(() => submenu.evaluate((el) => el.getBoundingClientRect().right))
      .toBeLessThanOrEqual(triggerBox.left);
    await expect(page).toHaveScreenshot('dropdown-submenu-rtl.png', {
      animations: 'disabled',
    });
  });

  test('Dropdown - RTL island on an LTR page keeps its direction', async ({
    page,
  }) => {
    // The panel portals to <body>, so without the carried `dir` it would
    // inherit the LTR document direction and `bottom-start` would anchor to
    // the physical left. Inside a local dir="rtl" island both must follow
    // the trigger: panel direction rtl, start edge = right.
    await gotoStory(page, 'choice-inputs-dropdown--direction-islands');
    const trigger = page
      .locator('[data-testid="rtl-island"]')
      .getByRole('button');
    await trigger.click();
    const menu = page.locator('[data-slot="dropdown-menu"]');
    await menu.waitFor({ state: 'visible' });
    await expect(menu).toHaveAttribute('dir', 'rtl');
    await expect(menu).toHaveCSS('direction', 'rtl');
    // Closeness, not one-sided: `right <= trigger.right` would also pass for
    // a left-anchored panel. Poll so the open animation settles first.
    const triggerRight = await trigger.evaluate(
      (el) => el.getBoundingClientRect().right
    );
    await expect
      .poll(() =>
        menu.evaluate(
          (el, expected) =>
            Math.abs(el.getBoundingClientRect().right - expected),
          triggerRight
        )
      )
      .toBeLessThanOrEqual(1.5);
    await expect(page).toHaveScreenshot('dropdown-direction-island-rtl.png', {
      animations: 'disabled',
    });
  });

  test('Dropdown - LTR island on an RTL page keeps its direction', async ({
    page,
  }) => {
    // The inverse island: on a dir="rtl" document the LTR island's menu must
    // stay LTR and `bottom-start` must anchor to the physical left.
    await gotoStory(page, 'choice-inputs-dropdown--direction-islands', {
      globals: 'direction:rtl',
    });
    // Guard the premise: the island sets dir="ltr" itself, so every assertion
    // below would also pass on an LTR page if the global stopped applying.
    await expectDocumentDirection(page, 'rtl');
    const trigger = page
      .locator('[data-testid="ltr-island"]')
      .getByRole('button');
    await trigger.click();
    const menu = page.locator('[data-slot="dropdown-menu"]');
    await menu.waitFor({ state: 'visible' });
    await expect(menu).toHaveAttribute('dir', 'ltr');
    await expect(menu).toHaveCSS('direction', 'ltr');
    const triggerLeft = await trigger.evaluate(
      (el) => el.getBoundingClientRect().left
    );
    await expect
      .poll(() =>
        menu.evaluate(
          (el, expected) =>
            Math.abs(el.getBoundingClientRect().left - expected),
          triggerLeft
        )
      )
      .toBeLessThanOrEqual(1.5);
    await expect(page).toHaveScreenshot('dropdown-direction-island-ltr.png', {
      animations: 'disabled',
    });
  });

  test('CountBadge - Row action menu anchors inline-end (RTL)', async ({
    page,
  }) => {
    // The portal row menu hugs the trigger's inline-end edge: LTR pins its
    // right edge to the trigger's right (translateX(-100%)); under dir="rtl"
    // it pins its left edge to the trigger's left and opens toward the
    // inline-end instead. DashboardWidget and FileManager share the recipe.
    await gotoStory(page, 'data-display-countbadge--hover-menu-info', {
      globals: 'direction:rtl',
    });
    await page.getByRole('button', { name: 'Open Enc 5' }).click();
    const actionBtn = page.locator('button[aria-label^="Actions for"]').first();
    await actionBtn.click();
    const menu = page.locator('[role="menu"]');
    await menu.waitFor({ state: 'visible' });
    // Geometry, not just pixels: the 5% page-diff tolerance can swallow a
    // side swap on a small menu. Poll: positioning lands in a layout effect.
    // Equality (±0.5px), not one-sided: `left >= trigger.left` would also
    // pass for a menu still anchored to the trigger's right edge.
    const btnBox = await actionBtn.boundingBox();
    await expect
      .poll(() => menu.evaluate((el) => el.getBoundingClientRect().left))
      .toBeCloseTo(btnBox!.x, 0);
    await expect(page).toHaveScreenshot('countbadge-row-menu-rtl.png', {
      animations: 'disabled',
    });
  });

  test('Tooltip - Logical placements (LTR)', async ({ page }) => {
    // `start`/`end` resolve against the trigger's text direction: in LTR
    // start = left of the trigger, end = right.
    await gotoStory(page, 'overlays-tooltip--logical-placements');
    const startTip = page
      .getByRole('tooltip')
      .filter({ hasText: 'Inline start' });
    const endTip = page.getByRole('tooltip').filter({ hasText: 'Inline end' });
    const startBtn = page.getByRole('button', { name: 'Start' });
    const endBtn = page.getByRole('button', { name: 'End' });
    // Geometry, not just pixels: the 5% page-diff tolerance can swallow a
    // side swap on a small tooltip. Poll: positioning lands in a rAF.
    const startBox = await startBtn.boundingBox();
    const endBox = await endBtn.boundingBox();
    await expect
      .poll(() => startTip.evaluate((el) => el.getBoundingClientRect().right))
      .toBeLessThanOrEqual(startBox!.x);
    await expect
      .poll(() => endTip.evaluate((el) => el.getBoundingClientRect().left))
      .toBeGreaterThanOrEqual(endBox!.x + endBox!.width);
    await expect(page).toHaveScreenshot('tooltip-logical-placements.png', {
      animations: 'disabled',
    });
  });

  test('Tooltip - Logical placements swap (RTL)', async ({ page }) => {
    // Under dir="rtl" the logical placements mirror: start = right of the
    // trigger, end = left.
    await gotoStory(page, 'overlays-tooltip--logical-placements', {
      globals: 'direction:rtl',
    });
    const startTip = page
      .getByRole('tooltip')
      .filter({ hasText: 'Inline start' });
    const endTip = page.getByRole('tooltip').filter({ hasText: 'Inline end' });
    const startBtn = page.getByRole('button', { name: 'Start' });
    const endBtn = page.getByRole('button', { name: 'End' });
    const startBox = await startBtn.boundingBox();
    const endBox = await endBtn.boundingBox();
    await expect
      .poll(() => startTip.evaluate((el) => el.getBoundingClientRect().left))
      .toBeGreaterThanOrEqual(startBox!.x + startBox!.width);
    await expect
      .poll(() => endTip.evaluate((el) => el.getBoundingClientRect().right))
      .toBeLessThanOrEqual(endBox!.x);
    await expect(page).toHaveScreenshot('tooltip-logical-placements-rtl.png', {
      animations: 'disabled',
    });
  });

  test('LoadingPage - bar and shimmer animations mirror under RTL', async ({
    page,
  }) => {
    // `animate-loading-bar` / `animate-shimmer` emitted no CSS at all before
    // this batch (their keyframes were never defined), so assert they resolve
    // to real animations and swap to the `-rtl` mirrors under dir="rtl".
    await gotoStory(page, 'loading-loadingpage--progress-bar-colors');
    const bar = page.locator('.animate-loading-bar');
    await expect
      .poll(() => bar.evaluate((el) => getComputedStyle(el).animationName))
      .toBe('loading-bar');
    await expect(page).toHaveScreenshot('loading-bar-colors.png', {
      animations: 'disabled',
    });
    await gotoStory(page, 'loading-loadingpage--progress-bar-colors', {
      globals: 'direction:rtl',
    });
    await expect
      .poll(() => bar.evaluate((el) => getComputedStyle(el).animationName))
      .toBe('loading-bar-rtl');
    await expect(page).toHaveScreenshot('loading-bar-colors-rtl.png', {
      animations: 'disabled',
    });
    await gotoStory(page, 'loading-loadingpage--skeletons');
    const wave = page.locator('.animate-shimmer').first();
    await expect
      .poll(() => wave.evaluate((el) => getComputedStyle(el).animationName))
      .toBe('shimmer');
    await expect(page).toHaveScreenshot('loading-skeletons.png', {
      animations: 'disabled',
    });
    await gotoStory(page, 'loading-loadingpage--skeletons', {
      globals: 'direction:rtl',
    });
    await expect
      .poll(() => wave.evaluate((el) => getComputedStyle(el).animationName))
      .toBe('shimmer-rtl');
    await expect(page).toHaveScreenshot('loading-skeletons-rtl.png', {
      animations: 'disabled',
    });
  });

  test('Deck - bar chart marker label stays centered in RTL', async ({
    page,
  }) => {
    // The label anchors at `start-1/2` (right: 50% in RTL), so the physical
    // centering translate must mirror: `-translate-x-1/2 rtl:translate-x-1/2`.
    // Without the mirror the label lands a full label-width off the divider.
    await gotoStory(page, 'presentations-deck--rtl');
    const label = page
      .locator('[data-slot="deck-bar-chart"] span.start-1\\/2')
      .first();
    // Center-to-center offset within a 1px subpixel-rounding budget — an
    // unmirrored label sits a half label-width (tens of px) off the divider.
    await expect
      .poll(() =>
        label.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const center = r.left + r.width / 2;
          const p = el.parentElement!.getBoundingClientRect();
          return Math.abs(center - (p.left + p.width / 2));
        })
      )
      .toBeLessThanOrEqual(1);
    const chart = page.locator('[data-slot="deck-bar-chart"]').first();
    await chart.scrollIntoViewIfNeeded();
    await expect(chart).toHaveScreenshot('deck-bar-chart-rtl.png', {
      animations: 'disabled',
    });
  });

  test('BookingDialog - Consent switch thumb mirrors (RTL)', async ({
    page,
  }) => {
    const translateX = () =>
      page
        .locator("[data-slot='consent-switch-thumb']")
        .first()
        .evaluate((el) => parseFloat(getComputedStyle(el).translate));
    // Normal density: the component's own rtl:-translate-x-* utilities
    // drive the travel (-0.125rem resting, -1.25rem checked).
    await gotoStory(page, 'users-integrations-bookingdialog--default', {
      globals: 'direction:rtl',
    });
    const toggle = page.locator("[data-slot='consent-switch-toggle']").first();
    await expect.poll(translateX).toBe(-2);
    await toggle.click();
    await expect.poll(translateX).toBe(-20);
    // Condensed density: condensed-view.css repositions the thumb with
    // physical `translate` + `transform: none !important`, trampling the
    // utilities above — dedicated :dir(rtl) condensed rules mirror it
    // (-0.125rem resting, -0.875rem checked).
    await gotoStory(page, 'users-integrations-bookingdialog--default', {
      globals: 'direction:rtl;density:condensed',
    });
    await expect.poll(translateX).toBe(-2);
    await toggle.click();
    await expect.poll(translateX).toBe(-14);
    const consent = page.locator("[data-slot='booking-dialog-consent']");
    await consent.scrollIntoViewIfNeeded();
    await expect(consent).toHaveScreenshot(
      'booking-consent-condensed-rtl.png',
      { animations: 'disabled' }
    );
  });

  // #319 LTR islands: phone numbers, dates, URLs and dial codes carry an
  // explicit dir="ltr" so bidi can't reorder their separators under RTL.
  const direction = (locator: ReturnType<Page['locator']>) =>
    locator.evaluate((el) => getComputedStyle(el).direction);

  test('PhoneInput - formatted value is an LTR island (RTL)', async ({
    page,
  }) => {
    await gotoStory(page, 'text-inputs-phoneinput--pre-filled', {
      globals: 'direction:rtl',
    });
    const input = page.locator('input[type="tel"]').first();
    await expect(input).toHaveValue('(555) 123-4567');
    await expect.poll(() => direction(input)).toBe('ltr');
    await expect(page).toHaveScreenshot('phoneinput-prefilled-rtl.png', {
      animations: 'disabled',
    });
  });

  test('WebsiteInput - URL is an LTR island (RTL)', async ({ page }) => {
    await gotoStory(page, 'text-inputs-websiteinput--with-value', {
      globals: 'direction:rtl',
    });
    const input = page.locator('input[type="url"]').first();
    await expect(input).toHaveValue('https://bluehivehealth.com');
    await expect.poll(() => direction(input)).toBe('ltr');
    await expect(page).toHaveScreenshot('websiteinput-value-rtl.png', {
      animations: 'disabled',
    });
  });

  test('DateInput - MM/DD/YYYY is an LTR island (RTL)', async ({ page }) => {
    await gotoStory(page, 'date-time-dateinput--default', {
      globals: 'direction:rtl',
    });
    const input = page.locator('input[inputmode="numeric"]').first();
    await input.fill('12252024');
    await expect(input).toHaveValue('12/25/2024');
    await expect.poll(() => direction(input)).toBe('ltr');
    await expect(page).toHaveScreenshot('dateinput-value-rtl.png', {
      animations: 'disabled',
    });
  });

  test('CountryCodeDropdown - dial codes are LTR islands (RTL)', async ({
    page,
  }) => {
    // "+1" is digits plus a direction-neutral "+": without the island, RTL
    // bidi renders it as "1+".
    await gotoStory(page, 'choice-inputs-countrycodedropdown--default', {
      globals: 'direction:rtl',
    });
    const triggerCode = page.locator('[data-slot="country-dropdown-dialcode"]');
    await expect(triggerCode).toHaveText('+1');
    await expect.poll(() => direction(triggerCode)).toBe('ltr');
    await page.locator('[data-slot="country-dropdown-trigger"]').click();
    const optionCode = page
      .locator('[data-slot="country-dropdown-option-dialcode"]')
      .first();
    await expect.poll(() => direction(optionCode)).toBe('ltr');
    await expect(page).toHaveScreenshot('countrycodedropdown-open-rtl.png', {
      animations: 'disabled',
    });
  });

  test('Table - numeric cells are right-aligned LTR islands', async ({
    page,
  }) => {
    const priceCell = () =>
      page.locator('td[dir="ltr"]', { hasText: '$100.00' }).first();
    // LTR base: numeric opts in to physical right alignment + tabular-nums.
    await gotoStory(page, 'grids-table--with-footer');
    await expect
      .poll(() =>
        priceCell().evaluate((el) => {
          const s = getComputedStyle(el);
          return [s.direction, s.textAlign, s.fontVariantNumeric].join(' ');
        })
      )
      .toBe('ltr end tabular-nums');
    // The header label is bidi-isolated so RTL-script column names keep
    // their natural direction inside the alignment island.
    await expect(page.locator('th[dir="ltr"] bdi').first()).toHaveText(
      'Quantity'
    );
    await expect(page).toHaveScreenshot('table-footer-numeric.png');
    // RTL: cells stay dir="ltr" islands, so the digits and the physical
    // right alignment are identical to the LTR rendering.
    await gotoStory(page, 'grids-table--with-footer', {
      globals: 'direction:rtl',
    });
    await expect
      .poll(() =>
        priceCell().evaluate((el) => {
          const r = el.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(el);
          const text = range.getBoundingClientRect();
          // Text hugs the cell's right padding edge (p-4 = 16px) in RTL too.
          return Math.abs(r.right - 16 - text.right);
        })
      )
      .toBeLessThanOrEqual(1);
    await expect(page).toHaveScreenshot('table-footer-numeric-rtl.png');
  });

  test('Table - Default', async ({ page }) => {
    await gotoStory(page, 'grids-table--default');
    await expect(page).toHaveScreenshot('table-default.png');
  });

  test('Spinner - Default', async ({ page }) => {
    await gotoStory(page, 'loading-spinner--default');
    await expect(page).toHaveScreenshot('spinner-default.png', {
      animations: 'disabled',
    });
  });

  test('Progress - Default', async ({ page }) => {
    await gotoStory(page, 'loading-progress--default');
    await expect(page).toHaveScreenshot('progress-default.png', {
      animations: 'disabled',
    });
  });

  // CompletenessMeter's bar composes Progress (#549)
  test('CompletenessMeter - Default', async ({ page }) => {
    await gotoStory(page, 'record-details-completenessmeter--default');
    await expect(page).toHaveScreenshot('completenessmeter-default.png', {
      animations: 'disabled',
    });
  });

  // TagEditor chips render removable Badges (#549)
  test('TagEditor - Default', async ({ page }) => {
    await gotoStory(page, 'text-inputs-tageditor--default');
    await expect(page).toHaveScreenshot('tageditor-default.png');
  });

  // ProviderSearchFilters active-filter chips render removable Badges (#549)
  test('ProviderSearchFilters - Active filters', async ({ page }) => {
    await gotoStory(
      page,
      'providers-providersearchfilters--active-filters-demo'
    );
    await expect(page).toHaveScreenshot(
      'providersearchfilters-active-filters.png'
    );
  });

  test('Text - All variants', async ({ page }) => {
    await gotoStory(page, 'foundations-text--all-variants');
    await expect(page).toHaveScreenshot('text-all-variants.png');
  });

  test('Breadcrumb - Default', async ({ page }) => {
    await gotoStory(page, 'navigation-breadcrumb--default');
    await expect(page).toHaveScreenshot('breadcrumb-default.png');
  });

  test('Tabs - Underline', async ({ page }) => {
    await gotoStory(page, 'navigation-tabs--underline');
    await expect(page).toHaveScreenshot('tabs-underline.png');
  });

  test('Tabs - Dark keyboard focus ring blends with theme', async ({
    page,
  }) => {
    // Issue #512: Tailwind's ring-offset color defaults to #fff, so the
    // focus-visible ring on a dark background rendered as a white box
    // swallowing the tab label, and the unlayered global :focus-visible
    // outline stacked a second indicator on top of the ring.
    await gotoStory(page, 'navigation-tabs--disabled-tab', {
      globals: 'theme:dark',
    });
    await page.getByRole('tab', { name: 'Enabled', exact: true }).click();
    await page.keyboard.press('ArrowRight'); // :focus-visible on "Also Enabled"
    await page.waitForTimeout(300); // let the 200ms transition-all settle
    const focused = page.getByRole('tab', { name: 'Also Enabled' });

    const ring = await focused.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        boxShadow: style.boxShadow,
        outlineStyle: style.outlineStyle,
        pageBackground: getComputedStyle(document.body).backgroundColor,
      };
    });
    // Ring offset must match the themed background, not default white.
    expect(ring.boxShadow).toContain(ring.pageBackground);
    expect(ring.boxShadow).not.toContain('rgb(255, 255, 255)');
    // focus-visible:outline-none must win over the global outline rule.
    expect(ring.outlineStyle).toBe('none');

    await expect(page).toHaveScreenshot('tabs-focus-dark.png');
  });

  // Components with branding fixes
  test('Toast - Success', async ({ page }) => {
    await gotoStory(page, 'feedback-toast--success');
    await expect(page).toHaveScreenshot('toast-success.png');
  });

  test('AudioPlayer - Compact', async ({ page }) => {
    await gotoStory(page, 'media-audioplayer--compact');
    await expect(page).toHaveScreenshot('audioplayer-compact.png');
  });

  test('AudioPlayer - Podcast Player', async ({ page }) => {
    await gotoStory(page, 'media-audioplayer--podcast-player');
    await expect(page).toHaveScreenshot('audioplayer-podcast-player.png');
  });

  test('AudioPlayer - Compact thumb anchors inline-start (RTL)', async ({
    page,
  }) => {
    await gotoStory(page, 'media-audioplayer--compact', {
      globals: 'direction:rtl',
    });
    const bar = page.locator("[data-slot='audio-player-progress']");
    const thumb = page.locator("[data-slot='audio-player-progress-thumb']");
    // At progress 0 the thumb must sit centred on the bar's inline-start
    // edge — the RIGHT edge in RTL. Closeness, not a one-sided bound: the
    // old physical layout parked it on the left edge.
    const barBox = await bar.evaluate((el) =>
      ((r) => ({ left: r.left, right: r.right }))(el.getBoundingClientRect())
    );
    await expect
      .poll(() =>
        thumb.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return r.left + r.width / 2;
        })
      )
      .toBeGreaterThanOrEqual(barBox.right - 1.5);
    await expect
      .poll(() =>
        thumb.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return r.left + r.width / 2;
        })
      )
      .toBeLessThanOrEqual(barBox.right + 1.5);
    await expect(page).toHaveScreenshot('audioplayer-compact-rtl.png');
  });

  test('Slider - Thumb and fill track the value (LTR)', async ({ page }) => {
    await gotoStory(page, 'choice-inputs-slider--with-value');
    const track = page.locator("[data-slot='slider-track']");
    const thumb = page.locator("[data-slot='slider-thumb']");
    const box = await track.evaluate((el) =>
      ((r) => ({ left: r.left, right: r.right, width: r.width }))(
        el.getBoundingClientRect()
      )
    );
    // value 75 of 0–100: thumb centre at 75% from the left edge (±1.5px).
    const expected = box.left + box.width * 0.75;
    await expect
      .poll(() =>
        thumb.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return r.left + r.width / 2;
        })
      )
      .toBeGreaterThanOrEqual(expected - 1.5);
    await expect
      .poll(() =>
        thumb.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return r.left + r.width / 2;
        })
      )
      .toBeLessThanOrEqual(expected + 1.5);
    await expect(page).toHaveScreenshot('slider-with-value.png');
  });

  test('Slider - Fill anchors inline-start and mirrors (RTL)', async ({
    page,
  }) => {
    await gotoStory(page, 'choice-inputs-slider--with-value', {
      globals: 'direction:rtl',
    });
    const track = page.locator("[data-slot='slider-track']");
    const range = page.locator("[data-slot='slider-range']");
    const thumb = page.locator("[data-slot='slider-thumb']");
    const box = await track.evaluate((el) =>
      ((r) => ({ left: r.left, right: r.right, width: r.width }))(
        el.getBoundingClientRect()
      )
    );
    // value 75 of 0–100 in RTL: thumb centre at 75% from the RIGHT edge
    // (±1.5px) and the fill anchored to the right edge. Closeness, not a
    // one-sided bound: the old physical layout also kept the thumb inside
    // the track.
    const expected = box.right - box.width * 0.75;
    await expect
      .poll(() =>
        thumb.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return r.left + r.width / 2;
        })
      )
      .toBeGreaterThanOrEqual(expected - 1.5);
    await expect
      .poll(() =>
        thumb.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return r.left + r.width / 2;
        })
      )
      .toBeLessThanOrEqual(expected + 1.5);
    const rangeRight = await range.evaluate(
      (el) => el.getBoundingClientRect().right
    );
    expect(Math.abs(rangeRight - box.right)).toBeLessThanOrEqual(1.5);
    await expect(page).toHaveScreenshot('slider-with-value-rtl.png');
  });

  test('CommandPalette - Default', async ({ page }) => {
    await gotoStory(page, 'navigation-commandpalette--default');
    await expect(page).toHaveScreenshot('commandpalette-default.png');
  });

  test('AGGrid - Default', async ({ page }) => {
    await gotoStory(page, 'deprecated-aggrid--default');
    await expect(page).toHaveScreenshot('aggrid-default.png');
  });

  test('AGGrid - mirrors via enableRtl (RTL)', async ({ page }) => {
    await gotoStory(page, 'deprecated-aggrid--default', {
      globals: 'direction:rtl',
    });
    // The wrapper resolves the inherited dir and passes AG Grid's native
    // enableRtl — the root wrapper gains .ag-rtl and lays out right-to-left.
    const root = page.locator('.ag-root-wrapper').first();
    await expect(root).toHaveClass(/ag-rtl/);
    await expect
      .poll(() => root.evaluate((el) => getComputedStyle(el).direction))
      .toBe('rtl');
    await expect(page).toHaveScreenshot('aggrid-default-rtl.png');
  });
});

// EH frontdoor ports (ui#420). Globe is intentionally not covered: it renders
// through WebGL (react-globe.gl/three optional peers), which is not
// pixel-deterministic across machines.
test.describe('Visual Regression Tests - EH Frontdoor Components', () => {
  test('Button - Hover effects (sheen/orbit)', async ({ page }) => {
    // The `effect` prop layers mie-fx-* plain CSS (styles/effects.css) on the
    // button; the resting frame must match a plain button.
    await gotoStory(page, 'actions-button--hover-effects');
    await expect(page).toHaveScreenshot('button-hover-effects.png', {
      animations: 'disabled',
    });
  });

  test('MegaMenu - Open panel with feature column', async ({ page }) => {
    // Brand-sensitive: primary-950 feature gradient, viewport-clamped
    // 880px panel, aria-current route marker.
    await gotoStory(page, 'navigation-megamenu--smart-featured');
    await expect(page).toHaveScreenshot('megamenu-smart-featured.png', {
      animations: 'disabled',
    });
  });

  test('MegaMenuBar - Dark header bar', async ({ page }) => {
    // The light-variant triggers on a primary-800 bar — the SiteHeader
    // building block.
    await gotoStory(page, 'navigation-megamenu--bar');
    await expect(page).toHaveScreenshot('megamenu-bar.png', {
      animations: 'disabled',
    });
  });

  test('MegaMenu - Grouped panel (RTL)', async ({ page }) => {
    // Grouped renders all three mirrored icon sites: the group-link
    // ChevronRight, the "Explore the platform" allLabel ArrowRight, and
    // the featured "Take the tour" CTA ArrowRight — each must flip via
    // rtl:-scale-x-100 under dir="rtl".
    await gotoStory(page, 'navigation-megamenu--grouped', {
      globals: 'direction:rtl',
    });
    // The 5% page-diff tolerance can swallow icon-sized regressions, so
    // assert the mirror directly. Tailwind 4 renders -scale-x-100 via the
    // CSS `scale` property, not `transform`.
    const icons = page.locator(
      'svg.lucide-chevron-right, svg.lucide-arrow-right'
    );
    await expect(icons).toHaveCount(3);
    for (const icon of await icons.all()) {
      expect(await icon.evaluate((el) => getComputedStyle(el).scale)).toBe(
        '-1 1'
      );
    }
    // The panel clamp is logical too: under RTL its inline-start (right)
    // edge must align with the trigger root's right edge instead of the
    // LTR left-anchoring. Assert closeness, not just an upper bound — the
    // old left-anchored layout also kept the panel's right edge inside the
    // root, so a one-sided check could not catch a regression.
    const panel = page.locator("[data-slot='mega-menu-panel']");
    await expect
      .poll(() =>
        panel.evaluate((el) => {
          const rootRight = el.parentElement!.getBoundingClientRect().right;
          return Math.abs(rootRight - el.getBoundingClientRect().right);
        })
      )
      .toBeLessThanOrEqual(1.5);
    expect(
      await panel.evaluate((el) => el.getBoundingClientRect().left)
    ).toBeGreaterThanOrEqual(15);
    await expect(page).toHaveScreenshot('megamenu-grouped-rtl.png', {
      animations: 'disabled',
    });
  });

  test('VideoCard - Default', async ({ page }) => {
    // Mask the YouTube thumbnail (external i.ytimg.com fetch is not
    // deterministic); the play button, duration pill, and copy stack are.
    await gotoStory(page, 'media-videocard--default');
    await expect(page).toHaveScreenshot('videocard-default.png', {
      animations: 'disabled',
      mask: [page.locator('img')],
    });
  });

  test('PlayButton - Sizes and ring modes', async ({ page }) => {
    // Brand-sensitive: white disc, primary triangle, conic progress ring.
    await gotoStory(page, 'media-videocard--play-button-only');
    await expect(page).toHaveScreenshot('playbutton-only.png', {
      animations: 'disabled',
    });
  });

  test('YearTimeline - Default (desktop rail)', async ({ page }) => {
    // md+ layout: grid-cols-[var(--yt-label)_1fr] label rail beside the
    // gradient spine.
    await gotoStory(page, 'data-display-yeartimeline--default');
    await expect(page).toHaveScreenshot('yeartimeline-default.png', {
      animations: 'disabled',
    });
  });

  test('YearTimeline - Default (mobile stacked)', async ({ page }) => {
    // Below md the label rail collapses and rows stack on grid-cols-12.
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStory(page, 'data-display-yeartimeline--default');
    await expect(page).toHaveScreenshot('yeartimeline-default-mobile.png', {
      animations: 'disabled',
    });
  });

  test('YearTimeline - Pinned to September (RTL)', async ({ page }) => {
    // Deterministic pinned `now`. Locks the mirrored month grid plus the
    // insetInlineStart positioning and rtl:translate-x mirroring of the
    // today pill and playhead — they must stay aligned in September,
    // measured from the right edge under dir="rtl".
    await gotoStory(page, 'data-display-yeartimeline--pinned-to-september', {
      globals: 'direction:rtl',
    });
    // The 5% page-diff tolerance can swallow marker-only regressions, so
    // assert the geometry directly: dropping either rtl:translate-x
    // compensation would skew one marker off the shared September line.
    const centerX = (slot: string) =>
      page
        .locator(`[data-slot='${slot}']`)
        .evaluate((el) =>
          ((r) => r.left + r.width / 2)(el.getBoundingClientRect())
        );
    expect(
      Math.abs(
        (await centerX('year-timeline-today')) -
          (await centerX('year-timeline-playhead'))
      )
    ).toBeLessThanOrEqual(1.5);
    // The gridlines overlay must span exactly the month-scale column
    // (inset by the label rail on the inline-start side) — reverting its
    // insetInlineStart to physical `left` would misplace it in RTL while
    // staying under the screenshot threshold.
    const bounds = (locator: ReturnType<typeof page.locator>) =>
      locator.evaluate((el) =>
        ((r) => ({ left: r.left, right: r.right }))(el.getBoundingClientRect())
      );
    const gridlines = await bounds(
      page.locator("[data-slot='year-timeline-gridlines']")
    );
    const monthScale = await bounds(
      page.locator("[data-slot='year-timeline-today']").locator('..')
    );
    expect(Math.abs(gridlines.left - monthScale.left)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(gridlines.right - monthScale.right)).toBeLessThanOrEqual(
      1.5
    );
    await expect(page).toHaveScreenshot(
      'yeartimeline-pinned-september-rtl.png',
      {
        animations: 'disabled',
      }
    );
  });

  test('SliderCalculator - ROI panel', async ({ page }) => {
    // Brand-sensitive: primary-800→950 radial panel, accent-gradient slider
    // fill, tabular-nums results.
    await gotoStory(page, 'composite-forms-slidercalculator--roi');
    await expect(page).toHaveScreenshot('slidercalculator-roi.png', {
      animations: 'disabled',
    });
  });

  test('OrbitRing - Default', async ({ page }) => {
    // The mie-spin rotation is frozen; layout, glow ring, and satellite
    // chips are what we pin.
    await gotoStory(page, 'showcase-orbitring--default');
    await expect(page).toHaveScreenshot('orbitring-default.png', {
      animations: 'disabled',
    });
  });

  test('RadialExplorer - Static spoke', async ({ page }) => {
    // attractMs: 0 with a fixed active spoke — no attract-loop rotation, so
    // the detail card is deterministic.
    await gotoStory(page, 'showcase-radialexplorer--static');
    await expect(page).toHaveScreenshot('radialexplorer-static.png', {
      animations: 'disabled',
    });
  });

  test('RadialExplorer - Static spoke (RTL)', async ({ page }) => {
    // The footer CTA ArrowRight must flip via rtl:-scale-x-100; the radial
    // wheel itself stays rotationally symmetric (rtl-ignore trig).
    await gotoStory(page, 'showcase-radialexplorer--static', {
      globals: 'direction:rtl',
    });
    // Direct mirror assertion — the icon is far smaller than the 5%
    // page-diff tolerance (Tailwind 4 maps -scale-x-100 to CSS `scale`).
    const ctaArrow = page.locator('svg.lucide-arrow-right');
    await expect(ctaArrow).toHaveCount(1);
    expect(await ctaArrow.evaluate((el) => getComputedStyle(el).scale)).toBe(
      '-1 1'
    );
    await expect(page).toHaveScreenshot('radialexplorer-static-rtl.png', {
      animations: 'disabled',
    });
  });

  // ---------------------------------------------------------------------------
  // Views
  //
  // Every view pins "today" through the `now` prop and reads dates in an
  // explicit `timeZone`, so these are stable on any agent clock. The accent
  // wash / border / marker treatment is shared across the family, which is what
  // makes it worth pinning: a token regression would land in all six at once.
  // ---------------------------------------------------------------------------

  test('ListView - Grouped by stage', async ({ page }) => {
    await gotoStory(page, 'views-listview--grouped-by-stage');
    await expect(page).toHaveScreenshot('listview-grouped.png', {
      animations: 'disabled',
    });
  });

  test('ListView - Condensed', async ({ page }) => {
    // Density is CSS-only, keyed off data-slot, so this has to be driven by the
    // `density` global — the Compact story only sets the component's own prop,
    // which would leave the `body.condensed` rules in condensed-view.css
    // inactive and let a regression in them pass.
    await gotoStory(page, 'views-listview--grouped-by-stage', {
      globals: 'density:condensed',
    });
    await expect(page).toHaveScreenshot('listview-condensed.png', {
      animations: 'disabled',
    });
  });

  test('BoardView - Default', async ({ page }) => {
    // Cards at rest: no drag in flight, so the transform is identity.
    await gotoStory(page, 'views-boardview--default');
    await expect(page).toHaveScreenshot('boardview-default.png', {
      animations: 'disabled',
    });
  });

  test('CalendarView - Multi-day spans', async ({ page }) => {
    // The six-week grid plus bars that repeat across week rows — the layout
    // most likely to break silently.
    await gotoStory(page, 'views-calendarview--multi-day-spans');
    await expect(page).toHaveScreenshot('calendarview-spans.png', {
      animations: 'disabled',
    });
  });

  test('GanttView - Swimlanes', async ({ page }) => {
    await gotoStory(page, 'views-ganttview--swimlanes');
    await expect(page).toHaveScreenshot('ganttview-swimlanes.png', {
      animations: 'disabled',
    });
  });

  test('ViewSwitcher - RTL', async ({ page }) => {
    // Logical properties only: the pills must mirror without a physical-
    // direction utility anywhere in the family.
    await gotoStory(page, 'views-viewswitcher--rtl');
    await expect(page).toHaveScreenshot('viewswitcher-rtl.png', {
      animations: 'disabled',
    });
  });

  test('ViewSet - With a detail pane', async ({ page }) => {
    // The assembled page: toolbar, switcher, filters, the active view and the
    // detail column. Deliberately not the Default story — that one sets a
    // `storageKey`, so a previous run's view choice would be restored from
    // localStorage and the snapshot would depend on test order.
    await gotoStory(page, 'views-viewset--with-detail-pane');
    await expect(page).toHaveScreenshot('viewset-detail.png', {
      animations: 'disabled',
    });
  });

  test('ViewSet - With a detail pane (mobile)', async ({ page }) => {
    // Below lg the detail column drops under the view; below sm the switcher
    // drops its labels to icons.
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStory(page, 'views-viewset--with-detail-pane');
    await expect(page).toHaveScreenshot('viewset-detail-mobile.png', {
      animations: 'disabled',
    });
  });
});

test.describe('Visual Regression Tests - Templates', () => {
  // Sections are taller than the viewport, so capture the whole story.
  const sections: [string, string, { globals?: string }?][] = [
    ['conversion-herosection--split', 'template-hero-split.png'],
    ['conversion-herosection--rtl', 'template-hero-rtl.png'],
    ['conversion-ctasection--band', 'template-cta-band.png'],
    [
      'conversion-leadformsection--split',
      'template-leadform-dark.png',
      { globals: 'theme:dark' },
    ],
    ['conversion-pricingsection--default', 'template-pricing.png'],
    ['content-featuregridsection--cards', 'template-featuregrid.png'],
    ['content-processstepssection--four-steps', 'template-processsteps.png'],
    ['content-comparisonsection--two-columns', 'template-comparison.png'],
    ['social-proof-statssection--cards', 'template-stats-cards.png'],
    ['social-proof-testimonialsection--cards', 'template-testimonials.png'],
    // Pinned at the first frame by `animations: 'disabled'`: track, mask and duplicate copy.
    [
      'social-proof-logocloudsection--marquee',
      'template-logocloud-marquee.png',
    ],
    ['social-proof-statssection--ruled', 'template-stats-ruled.png'],
    ['reports-benchmarktablesection--default', 'report-benchmark-table.png'],
    ['reports-rankedlistsection--side-by-side', 'report-ranked-lists.png'],
    [
      'reports-tilecartogramsection--united-states',
      'report-tile-cartogram.png',
    ],
    ['reports-metriclistsection--maturing', 'report-metric-list.png'],
    [
      'reports-reportmethodology--default',
      'report-methodology-dark.png',
      { globals: 'theme:dark' },
    ],
  ];

  for (const [storyId, file, options] of sections) {
    test(`Templates - ${storyId}`, async ({ page }) => {
      await gotoStory(page, storyId, options);
      await expect(page).toHaveScreenshot(file, {
        animations: 'disabled',
        fullPage: true,
      });
    });
  }

  test('Templates - Campaign page (mobile)', async ({ page }) => {
    // The assembled page at phone width: stacked CTAs, one-column grids,
    // the lead form under its heading.
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStory(page, 'pages-landingpage--campaign');
    await expect(page).toHaveScreenshot('template-campaign-mobile.png', {
      animations: 'disabled',
      fullPage: true,
    });
  });
});

test.describe('Visual Regression Tests - Record pages', () => {
  // Fixtures pin `now`, so day headers and relative times stay stable.
  const shots: [string, string, string?][] = [
    ['records-recordlayout--contact', 'recordlayout-contact.png'],
    [
      'records-recordlayout--contact',
      'recordlayout-contact-dark.png',
      'theme:dark',
    ],
    ['record-details-recordheader--contact', 'recordheader-contact.png'],
    ['record-details-propertylist--groups', 'propertylist-groups.png'],
    ['record-details-avatargroup--presence', 'avatargroup-presence.png'],
    [
      'record-details-reviewcard--absolute-date',
      'reviewcard-absolute-date.png',
    ],
    ['records-activityfeed--default', 'activityfeed-default.png'],
    ['records-fieldhistory--default', 'fieldhistory-default.png'],
    ['records-actionplan--default', 'actionplan-default.png'],
  ];
  for (const [id, file, globals] of shots) {
    test(`${id}${globals ? ` (${globals})` : ''}`, async ({ page }) => {
      await gotoStory(page, id, { globals });
      await expect(page).toHaveScreenshot(file, {
        animations: 'disabled',
        fullPage: true,
      });
    });
  }

  test('RecordLayout - Contact (mobile)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStory(page, 'records-recordlayout--contact');
    await expect(page).toHaveScreenshot('recordlayout-contact-mobile.png', {
      animations: 'disabled',
      fullPage: true,
    });
  });

  test('OrgChart - Default', async ({ page }) => {
    await gotoStory(page, 'records-orgchart--default');
    // The elk layout resolves after the first render.
    await page.locator('.react-flow__node').first().waitFor();
    await page.waitForTimeout(500);
    await expect(page).toHaveScreenshot('orgchart-default.png', {
      animations: 'disabled',
    });
  });
});

test.describe('Visual Regression Tests - Deck', () => {
  // Reduced motion shows every reveal and skips the count-up, so frames are stable.
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  const decks: [string, string, { globals?: string; mobile?: boolean }?][] = [
    ['presentations-deck--all-slide-types', 'deck-cover.png'],
    [
      'presentations-deck--all-slide-types',
      'deck-cover-eh.png',
      { globals: 'brand:enterprise-health' },
    ],
    ['presentations-deck--light-tone', 'deck-light-metrics.png'],
    [
      'presentations-deck--all-slide-types',
      'deck-cover-mobile.png',
      { mobile: true },
    ],
  ];

  for (const [storyId, file, options] of decks) {
    test(`Deck - ${file}`, async ({ page }) => {
      if (options?.mobile)
        await page.setViewportSize({ width: 390, height: 844 });
      await gotoStory(page, storyId, options);
      await expect(page).toHaveScreenshot(file, { animations: 'disabled' });
    });
  }

  test('Deck - Chart slide', async ({ page }) => {
    await gotoStory(page, 'presentations-deck--all-slide-types');
    await page
      .locator('[data-slot="deck-slide"][data-index="3"]')
      .scrollIntoViewIfNeeded();
    await expect(page.locator('[data-index="3"]')).toHaveAttribute(
      'data-seen',
      ''
    );
    await expect(page).toHaveScreenshot('deck-chart.png', {
      animations: 'disabled',
    });
  });

  test('Deck - Adoption curve labels stay LTR in RTL', async ({ page }) => {
    // The adoption-curve SVG stays physical (LTR) by design; the label strip
    // beneath it carries dir="ltr" so labels keep tracking their bands.
    await gotoStory(page, 'presentations-deck--all-slide-types', {
      globals: 'direction:rtl',
    });
    const slide = page.locator('[data-slot="deck-slide"][data-index="17"]');
    await slide.scrollIntoViewIfNeeded();
    await expect(slide).toHaveAttribute('data-seen', '');
    const strip = slide.locator('div[dir="ltr"]');
    await expect(strip).toHaveCount(1);
    await expect(strip).toHaveCSS('direction', 'ltr');
    // Flex order must not reverse: first band label (innovators) remains at
    // the strip's left edge, last (laggards) at the right.
    const cells = strip.locator('> div');
    const first = await cells.first().boundingBox();
    const last = await cells.last().boundingBox();
    const stripBox = await strip.boundingBox();
    if (!first || !last || !stripBox) throw new Error('strip not rendered');
    expect(Math.abs(first.x - stripBox.x)).toBeLessThanOrEqual(1.5);
    expect(first.x + first.width).toBeLessThanOrEqual(last.x);
    await expect(page).toHaveScreenshot('deck-adoption-curve-rtl.png', {
      animations: 'disabled',
    });
  });
});

test.describe('Visual Regression Tests - RichEditor (kerebron.css)', () => {
  // Guards the unlayered `.kb-editor` revert rules in src/styles/kerebron.css:
  // Tailwind preflight (and @mieweb/q's unlayered copy of it) must not strip
  // heading sizes, list markers, link color, or code styling inside the editor.
  const formattedStory = 'editors-richeditor--formatted-content';

  async function waitForFormatted(page: Page) {
    // Content appears only after the tree-sitter WASM markdown parser loads.
    await page
      .locator('.kb-editor h1')
      .waitFor({ state: 'visible', timeout: 30000 });
    await page
      .locator('.kb-editor ul li')
      .first()
      .waitFor({ state: 'visible' });
  }

  test('RichEditor - Formatted content (light)', async ({ page }) => {
    await gotoStory(page, formattedStory);
    await waitForFormatted(page);
    await expect(page).toHaveScreenshot('richeditor-formatted-light.png');
  });

  test('RichEditor - Formatted content (dark)', async ({ page }) => {
    await gotoStory(page, formattedStory, { globals: 'theme:dark' });
    await waitForFormatted(page);
    await expect(page).toHaveScreenshot('richeditor-formatted-dark.png');
  });

  test('RichEditor - mirrors under RTL with LTR code island', async ({
    page,
  }) => {
    // Guards the kerebron.css RTL overrides (#319): Kerebron's content.css
    // uses physical list/blockquote rules, and code blocks inherited the
    // surrounding direction (bidi-reordering program code).
    await gotoStory(page, formattedStory, { globals: 'direction:rtl' });
    await waitForFormatted(page);
    // Prose follows the inherited direction…
    await expect(page.locator('.ProseMirror').first()).toHaveCSS(
      'direction',
      'rtl'
    );
    // …lists pad from the inline start (logical override)…
    const list = page.locator('.kb-editor ul').first();
    await expect(list).toHaveCSS('padding-right', '30px');
    await expect(list).toHaveCSS('padding-left', '0px');
    // …and code blocks stay LTR islands (code must not bidi-reorder).
    await expect(page.locator('.codecrock-root').first()).toHaveCSS(
      'direction',
      'ltr'
    );
    await expect(page).toHaveScreenshot('richeditor-formatted-rtl.png', {
      animations: 'disabled',
    });

    // Blockquote mirror: wrap the h1 and assert the quote bar sits on the
    // inline-start (right) edge instead of staying physically left.
    await page.locator('.kb-editor h1').click();
    await page.getByRole('button', { name: 'Wrap in block quote' }).click();
    const quote = page.locator('.kb-editor blockquote').first();
    await expect(quote).not.toHaveCSS('border-right-width', '0px');
    await expect(quote).toHaveCSS('border-left-width', '0px');
    await expect(quote).toHaveCSS('padding-left', '0px');
  });

  test('RichEditor - Heading dropdown opens with active state', async ({
    page,
  }) => {
    // Guards the extension-menu patch: without it the toolbar dropdowns
    // never fire (dnt-shim MouseEvent bug) and freshly rendered items
    // carry no active/disabled state.
    await gotoStory(page, formattedStory);
    await waitForFormatted(page);
    await page.locator('.kb-editor h1').click();
    await page
      .locator('.kb-dropdown__label', { hasText: 'Heading' })
      .first()
      .click();
    await page
      .locator('.kb-custom-menu__overflow-item', { hasText: 'Heading 1' })
      .first()
      .waitFor({ state: 'visible' });
    // DOM assertion first: the screenshot's global diff threshold could
    // swallow one item's styling. Pre-patch, freshly rendered items never
    // ran update(), so these attributes were absent entirely.
    await expect(
      page
        .locator('.kb-custom-menu__overflow-item', { hasText: 'Heading 1' })
        .first()
        .locator('.kb-menu__button')
    ).toHaveAttribute('aria-disabled', 'true'); // caret is in the h1
    await expect(
      page
        .locator('.kb-custom-menu__overflow-item', { hasText: 'Heading 2' })
        .first()
        .locator('.kb-menu__button')
    ).toHaveAttribute('aria-disabled', 'false');
    await expect(page).toHaveScreenshot('richeditor-heading-dropdown.png');

    // The regression being guarded is command dispatch (dnt-shim MouseEvent
    // bug): activate an item via its wrapper label and assert the document
    // actually changed.
    await page
      .locator('.kb-custom-menu__overflow-item', { hasText: 'Heading 2' })
      .first()
      .locator('.kb-custom-menu__overflow-item-label')
      .click();
    await expect(page.locator('.kb-editor h1')).toHaveCount(0);
    await expect(page.locator('.kb-editor h2')).toHaveCount(2);
  });

  test('RichEditor - Lists dropdown opens with active state', async ({
    page,
  }) => {
    await gotoStory(page, formattedStory);
    await waitForFormatted(page);
    await page.locator('.kb-editor ul li').first().click();
    await page
      .locator('.kb-dropdown__label', { hasText: 'Lists' })
      .first()
      .click();
    await page
      .locator('.kb-custom-menu__overflow-item', { hasText: 'Bullet' })
      .first()
      .waitFor({ state: 'visible' });
    // No state-attribute assertion here: list toggles are select-only cmdItems
    // (no enable/active spec), so update() sets nothing observable on them —
    // the heading test asserts aria state, and the dispatch below guards the
    // command path.
    await expect(page).toHaveScreenshot('richeditor-lists-dropdown.png');

    const lists = page.locator('.kb-editor ul');
    const nestedLists = page.locator('.kb-editor ul ul');
    const initialLists = await lists.count();
    const initialNestedLists = await nestedLists.count();

    // Activate "Bullet List" via its ICON with the cursor in a plain
    // paragraph: the click lands inside the inner menu button, which must
    // dispatch the command exactly once (guards the dom.contains() fix —
    // a double dispatch would nest a second list).
    await page.locator('.kb-editor p', { hasText: 'inline code' }).click();
    await page
      .locator('.kb-dropdown__label', { hasText: 'Lists' })
      .first()
      .click();
    await page
      .locator('.kb-custom-menu__overflow-item', { hasText: 'Bullet' })
      .first()
      .locator('.kb-icon')
      .first()
      .click();
    await expect(lists).toHaveCount(initialLists + 1);
    await expect(nestedLists).toHaveCount(initialNestedLists);
    await expect(page.locator('.kb-editor ol')).toHaveCount(1);
  });

  test('RichEditor - dropdown opens below its trigger on a scrolled page', async ({
    page,
  }) => {
    // Guards the renderPinnedDropdown scroll offset in the extension-menu
    // patch (#690): the pinned dropdown is appended to document.body with
    // position:absolute, so without adding window.scrollX/Y to the trigger's
    // viewport rect it opened scrollY px above the trigger — off-screen on
    // any scrolled page, making the toolbar dropdowns look dead. The other
    // dropdown tests run at scrollY 0 and cannot catch this.
    await gotoStory(page, formattedStory);
    await waitForFormatted(page);
    // Create document scroll above the story and bring the toolbar back
    // into view, caret parked in a plain paragraph for the item dispatch.
    await page.evaluate(() => {
      document.body.style.paddingTop = '1200px';
      window.scrollTo(0, 1200);
    });
    await page.locator('.kb-editor p', { hasText: 'inline code' }).click();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    const trigger = page
      .locator('.kb-dropdown__label', { hasText: 'Heading' })
      .first();
    await trigger.click();
    const menu = page.locator('.kb-custom-menu__pinned-dropdown');
    await menu.waitFor({ state: 'visible' });
    // Geometry: the menu sits 4px below the trigger, aligned to its
    // inline-start edge — both boxes measured in the same viewport space.
    const triggerBox = await trigger.boundingBox();
    const menuBox = await menu.boundingBox();
    if (!triggerBox || !menuBox) throw new Error('menu not rendered');
    expect(
      Math.abs(menuBox.y - (triggerBox.y + triggerBox.height + 4))
    ).toBeLessThanOrEqual(1.5);
    expect(Math.abs(menuBox.x - triggerBox.x)).toBeLessThanOrEqual(1.5);
    await expect(page).toHaveScreenshot('richeditor-dropdown-scrolled.png', {
      animations: 'disabled',
    });
    // End-to-end: selecting an item must still change the document.
    await page
      .locator('.kb-custom-menu__overflow-item', { hasText: 'Heading 2' })
      .first()
      .locator('.kb-custom-menu__overflow-item-label')
      .click();
    await expect(page.locator('.kb-editor h2')).toHaveCount(2);
  });
});

test.describe('Visual Regression Tests - EmailEditor', () => {
  const story = 'editors-emaileditor--default';

  async function gotoEditor(page: Page, globals?: string) {
    await gotoStory(page, story, { globals });
    // Text blocks are sanitised after mount, so wait for their content.
    await page.getByText('Here is what shipped').waitFor({ state: 'visible' });
  }

  test('EmailEditor - Desktop (light)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoEditor(page);
    await expect(page).toHaveScreenshot('emaileditor-desktop-light.png');
  });

  test('EmailEditor - Desktop (dark)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoEditor(page, 'theme:dark');
    await expect(page).toHaveScreenshot('emaileditor-desktop-dark.png');
  });

  test('EmailEditor - Selected block settings', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoEditor(page);
    await page.getByRole('heading', { name: 'Faster scheduling' }).click();
    await expect(
      page.getByRole('complementary', { name: 'Block settings' })
    ).toContainText('Heading');
    await expect(page).toHaveScreenshot('emaileditor-selected-block.png');
  });

  test('EmailEditor - Mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoEditor(page);
    await expect(page).toHaveScreenshot('emaileditor-mobile.png');
  });

  test('EmailEditor - Text block rides Kerebron and round-trips merge tags', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoEditor(page);
    await page.getByText('Here is what shipped').click();
    // The Kerebron editor mounts asynchronously.
    const editor = page.locator('.kb-editor');
    await editor
      .locator('p')
      .first()
      .waitFor({ state: 'visible', timeout: 30000 });
    // Merge tags render as atomic chips that keep their braces.
    await expect(editor).toContainText('{{first_name}}');
    await expect(page).toHaveScreenshot('emaileditor-text-block-kerebron.png');
    // Typing round-trips through onChange onto the canvas with tags intact.
    // Collapse the paragraph selection at its end. Coordinate clicks can land
    // outside the text after typography changes or select an atomic merge tag.
    const lastPara = editor.locator('p').last();
    await lastPara.selectText();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type(' Cheers!');
    const canvas = page.getByRole('region', { name: 'Email canvas' });
    await expect(canvas).toContainText('in October. Cheers!');
    await expect(canvas).toContainText('{{company_name}}');
    // In-editor undo reverts the typing and echoes back out.
    await page.keyboard.press('ControlOrMeta+z');
    await expect(canvas).not.toContainText('Cheers!');
  });

  test('EmailEditor - Variables menu inserts a merge tag', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoEditor(page);
    await page.getByText('Here is what shipped').click();
    const editor = page.locator('.kb-editor');
    await editor
      .locator('p')
      .first()
      .waitFor({ state: 'visible', timeout: 30000 });
    await editor.click();
    const direct = page.locator('.kb-custom-menu .tar-menu-variables');
    if (await direct.count()) {
      await direct.first().click();
    } else {
      await page
        .locator('.kb-custom-menu button[aria-label="More tools"]')
        .click();
      await page
        .locator('.kb-custom-menu__overflow-item[aria-label="Insert variable"]')
        .click();
    }
    await page
      .locator('[data-slot="dropdown-menu"]')
      .getByRole('menuitem', { name: 'Sender' })
      .click();
    await expect(editor).toContainText('{{sender_name}}');
    await expect(
      page.getByRole('region', { name: 'Email canvas' })
    ).toContainText('{{sender_name}}');
  });

  test('EmailEditor - Pasted image files route through the host uploader', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoEditor(page);
    await page.getByText('Here is what shipped').click();
    const editor = page.locator('.kb-editor');
    await editor
      .locator('p')
      .first()
      .waitFor({ state: 'visible', timeout: 30000 });
    await editor.locator('p').first().click();
    // Paste a real image file. The story's onUploadImage returns an object
    // URL, so the inserted <img> must be blob: — never the stock pipeline's
    // base64 data: URL, which the email policy would strip on render.
    await page.evaluate(() => {
      const bytes = Uint8Array.from(
        atob(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
        ),
        (c) => c.charCodeAt(0)
      );
      const data = new DataTransfer();
      data.items.add(new File([bytes], 'pixel.png', { type: 'image/png' }));
      // `.kb-editor` IS the ProseMirror editable (createView's attributes).
      document.querySelector('.kb-editor')!.dispatchEvent(
        new ClipboardEvent('paste', {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await expect(
      editor.getByRole('img', { name: 'pixel.png' })
    ).toHaveAttribute('src', /^blob:/);
  });
});

test.describe('Visual Regression Tests - RichTextEditor block gutter', () => {
  const story = 'deprecated-richtexteditor--block-menu';
  const editorSel = '[contenteditable="true"]';
  const gutterSel = '[data-slot="rich-text-editor-block-gutter"]';

  // The gutter is hover-revealed, so it never appears in static snapshots;
  // assert its reveal, row tracking, and inline-start anchoring with
  // geometry in BOTH directions — the 5% screenshot tolerance can swallow
  // a button-sized regression (CONTRIBUTING.md → "Testing in RTL").
  for (const direction of ['ltr', 'rtl'] as const) {
    test(`RichTextEditor - Gutter tracks the hovered row (${direction.toUpperCase()})`, async ({
      page,
    }) => {
      await gotoStory(
        page,
        story,
        direction === 'rtl' ? { globals: 'direction:rtl' } : {}
      );
      await expectDocumentDirection(page, direction);
      // Hover the SECOND block (first <p>; an <h2> precedes it) so the
      // assertions cover row targeting, not the first-block fallback.
      const row = page.locator(`${editorSel} > p`).first();
      await row.hover();
      const button = page.locator(`${gutterSel} button`);
      await expect
        .poll(() => button.evaluate((el) => getComputedStyle(el).opacity))
        .toBe('1');
      const rowBox = await row.boundingBox();
      const gutterBox = await page.locator(gutterSel).boundingBox();
      // The button rides beside the hovered row…
      expect(Math.abs(gutterBox!.y - rowBox!.y)).toBeLessThanOrEqual(4);
      // …in the editor's inline-start gutter (start-1 ≈ 4px; equality, not
      // one-sided, so an end-anchored button cannot pass).
      const editorBox = await page.locator(editorSel).boundingBox();
      const startGap =
        direction === 'rtl'
          ? editorBox!.x + editorBox!.width - (gutterBox!.x + gutterBox!.width)
          : gutterBox!.x - editorBox!.x;
      expect(startGap).toBeGreaterThanOrEqual(0);
      expect(startGap).toBeLessThanOrEqual(12);
      await expect(page).toHaveScreenshot(
        `richtexteditor-block-gutter-${direction}.png`
      );
    });
  }

  test('RichTextEditor - Menu formats the hovered row with visible block styles', async ({
    page,
  }) => {
    await gotoStory(page, story);
    const row = page.locator(`${editorSel} > p`).first();
    const rowText = await row.textContent();
    await row.hover();
    await page.locator(`${gutterSel} button`).click();
    await page.getByRole('menuitem', { name: 'Heading 1' }).click();
    // The hovered row — not the first block — became the heading…
    const h1 = page.locator(`${editorSel} > h1`);
    await expect(h1).toHaveText(rowText!);
    // …and the baseline block styles survive Tailwind preflight (no
    // @tailwindcss/typography in this build).
    const h1Style = await h1.evaluate((el) => {
      const s = getComputedStyle(el);
      return { fontSize: parseFloat(s.fontSize), fontWeight: s.fontWeight };
    });
    expect(h1Style.fontSize).toBeGreaterThanOrEqual(24);
    expect(Number(h1Style.fontWeight)).toBeGreaterThanOrEqual(700);
    // Quote the remaining paragraph: a visible inline-start border.
    const lastRow = page.locator(`${editorSel} > p`).last();
    await lastRow.hover();
    await page.locator(`${gutterSel} button`).click();
    await page.getByRole('menuitem', { name: 'Quote' }).click();
    const quote = page.locator(`${editorSel} > blockquote`);
    await expect(quote).toBeVisible();
    expect(
      await quote.evaluate((el) =>
        parseFloat(getComputedStyle(el).borderInlineStartWidth)
      )
    ).toBeGreaterThan(0);
    await expect(page).toHaveScreenshot('richtexteditor-block-formats.png');
  });
});

test.describe('Visual Regression Tests - TextAreaRich', () => {
  const story = 'deprecated-textarearich--basic';
  const wrapperSel = '[data-slot="rich-text-editor"][data-chromeless]';
  const editorSel = '[contenteditable="true"]';

  for (const direction of ['ltr', 'rtl'] as const) {
    test(`TextAreaRich - Single-line start that auto-grows (${direction.toUpperCase()})`, async ({
      page,
    }) => {
      await gotoStory(
        page,
        story,
        direction === 'rtl' ? { globals: 'direction:rtl' } : {}
      );
      await expectDocumentDirection(page, direction);
      // At rest the surface matches the md Textarea / Input row: 40px
      // (38px editable + the wrapper's 1px borders).
      const wrapper = page.locator(wrapperSel);
      const restBox = await wrapper.boundingBox();
      expect(Math.abs(restBox!.height - 40)).toBeLessThanOrEqual(1);
      await expect(page).toHaveScreenshot(
        `textarearich-single-line-${direction}.png`
      );
      // Typing a markdown shortcut formats without any toolbar, and the
      // surface grows with the content instead of scrolling.
      const editor = page.locator(editorSel);
      await editor.click();
      await page.keyboard.type('## ');
      await page.keyboard.type('Visit summary');
      await page.keyboard.press('Enter');
      await page.keyboard.type('Grows with content.');
      await expect(page.locator(`${editorSel} > h2`)).toHaveText(
        'Visit summary'
      );
      const grownBox = await wrapper.boundingBox();
      expect(grownBox!.height).toBeGreaterThan(restBox!.height + 20);
    });
  }

  test('TextAreaRich - Grown content with the gutter menu available', async ({
    page,
  }) => {
    await gotoStory(page, story);
    const editor = page.locator(editorSel);
    await editor.click();
    await page.keyboard.type('## ');
    await page.keyboard.type('Visit summary');
    await page.keyboard.press('Enter');
    await page.keyboard.type('A plain row under the heading.');
    // The hover gutter stays available on the chromeless surface.
    const row = page.locator(`${editorSel} > div`).last();
    await row.hover();
    const button = page.locator(
      '[data-slot="rich-text-editor-block-gutter"] button'
    );
    await expect
      .poll(() => button.evaluate((el) => getComputedStyle(el).opacity))
      .toBe('1');
    await expect(page).toHaveScreenshot('textarearich-grown.png');
  });

  test('TextAreaRich - Gutter trigger follows the field when content is cleared', async ({
    page,
  }) => {
    // Hovering a lower row parks the trigger beside it; clearing the content
    // shrinks the chromeless field (which no longer clips its wrapper) back
    // to one row, and the trigger must come back inside it.
    await gotoStory(page, story);
    const editor = page.locator(editorSel);
    await editor.click();
    await page.keyboard.type('First row');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Second row');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Third row');
    await page.locator(`${editorSel} > div`).last().hover();
    const button = page.locator(
      '[data-slot="rich-text-editor-block-gutter"] button'
    );
    await expect
      .poll(() => button.evaluate((el) => getComputedStyle(el).opacity))
      .toBe('1');
    const grownButtonBox = (await button.boundingBox())!;
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Delete');
    const wrapper = page.locator(wrapperSel);
    await expect
      .poll(async () => (await wrapper.boundingBox())!.height)
      .toBeLessThanOrEqual(41);
    // Before any corrective hover, the trigger has already been parked back
    // at the rest offset instead of the deleted row's.
    const within = async () => {
      const wrapperBox = (await wrapper.boundingBox())!;
      const box = (await button.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(wrapperBox.y - 0.5);
      expect(box.y + box.height).toBeLessThanOrEqual(
        wrapperBox.y + wrapperBox.height + 0.5
      );
      return box;
    };
    const restBox = await within();
    expect(restBox.y).toBeLessThan(grownButtonBox.y);
    // And the hover reveal shows it in that position.
    await editor.hover();
    await expect
      .poll(() => button.evaluate((el) => getComputedStyle(el).opacity))
      .toBe('1');
    await within();
  });

  test('TextAreaRich - Narrow empty field keeps the placeholder to one line', async ({
    page,
  }) => {
    // Chromeless surfaces have no wrapper clipping; a long hint must
    // truncate instead of wrapping below the one-row field.
    await page.setViewportSize({ width: 320, height: 640 });
    await gotoStory(page, story);
    const wrapper = page.locator(wrapperSel);
    const placeholder = wrapper.locator('div[aria-hidden="true"]');
    const wrapperBox = await wrapper.boundingBox();
    const hintBox = await placeholder.boundingBox();
    expect(hintBox!.y + hintBox!.height).toBeLessThanOrEqual(
      wrapperBox!.y + wrapperBox!.height + 0.5
    );
    expect(
      await placeholder.evaluate((el) => getComputedStyle(el).textOverflow)
    ).toBe('ellipsis');
  });

  test('TextAreaRich - Condensed gutter trigger stays inside the empty field', async ({
    page,
  }) => {
    await gotoStory(page, story, { globals: 'density:condensed' });
    const wrapper = page.locator(wrapperSel);
    // Condensed single-line baseline: 26px editable + the wrapper's borders.
    const wrapperBox = await wrapper.boundingBox();
    expect(Math.abs(wrapperBox!.height - 28)).toBeLessThanOrEqual(1);
    const button = page.locator(
      '[data-slot="rich-text-editor-block-gutter"] button'
    );
    // The trigger must sit inside the one-line field both at rest and once
    // hover repositions it beside the hovered row.
    const within = async () => {
      const box = (await button.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(wrapperBox!.y - 0.5);
      expect(box.y + box.height).toBeLessThanOrEqual(
        wrapperBox!.y + wrapperBox!.height + 0.5
      );
    };
    await within();
    await page.locator(editorSel).hover();
    await expect
      .poll(() => button.evaluate((el) => getComputedStyle(el).opacity))
      .toBe('1');
    await within();
    await expect(page).toHaveScreenshot('textarearich-condensed.png');
  });

  test('TextAreaRich - Condensed macro panel keeps its working height', async ({
    page,
  }) => {
    // The compact condensed minimum must release when the macro panel —
    // absolutely stretched over the editor body — needs md working space.
    await gotoStory(page, 'deprecated-textarearich--with-macros', {
      globals: 'density:condensed',
    });
    const editor = page.locator(editorSel);
    await editor.hover();
    await page
      .locator('[data-slot="rich-text-editor-block-gutter"] button')
      .click();
    await page.getByRole('menuitem', { name: 'Show macro library' }).click();
    await expect(editor).toHaveAttribute('data-macros-open', '');
    const editorBox = await editor.boundingBox();
    expect(editorBox!.height).toBeGreaterThanOrEqual(249);
    await expect(
      page.getByRole('button', { name: 'Cardio — WNL' })
    ).toBeVisible();
    await expect(page).toHaveScreenshot('textarearich-condensed-macros.png');
  });
});

test.describe('Visual Regression Tests - TextAreaRich (Kerebron) variables', () => {
  const story = 'editors-textarearich-kerebron--with-variables';

  test('TextAreaRich (Kerebron) - Variables menu opens from the toolbar and inserts', async ({
    page,
  }) => {
    await gotoStory(page, story);
    // The Kerebron editor mounts asynchronously.
    await page
      .locator('.kb-editor p')
      .first()
      .waitFor({ state: 'visible', timeout: 30000 });
    // The appended menu group may sit behind the “More tools” overflow at
    // this width — reach the Variables button either way.
    const directButton = page.locator('.kb-custom-menu .tar-menu-variables');
    if (await directButton.isVisible()) {
      await directButton.click();
    } else {
      await page.locator('.kb-custom-menu__overflow-toggle').click();
      await page
        .locator('.kb-custom-menu__overflow-item[aria-label="Insert variable"]')
        .click();
    }
    const menu = page.locator('[data-slot="dropdown-menu"]');
    await menu.waitFor({ state: 'visible' });
    await expect(
      menu.getByRole('menuitem', { name: 'Full Name' })
    ).toBeVisible();
    await expect(menu.getByPlaceholder('Search variables…')).toBeFocused();
    await expect(page).toHaveScreenshot(
      'textarearich-kerebron-variables-menu.png',
      { animations: 'disabled' }
    );
    // Picking an entry closes the menu and inserts the token at the caret.
    await menu.getByRole('menuitem', { name: 'Case Number' }).click();
    await expect(menu).toBeHidden();
    await expect(page.locator('.kb-editor p').first()).toContainText(
      'case.caseNumber'
    );
  });

  test('TextAreaRich (Kerebron) - Variables menu survives editable growth but closes on toolbar reflow', async ({
    page,
  }) => {
    await gotoStory(page, story);
    await page
      .locator('.kb-editor p')
      .first()
      .waitFor({ state: 'visible', timeout: 30000 });
    const directButton = page.locator('.kb-custom-menu .tar-menu-variables');
    if (await directButton.isVisible()) {
      await directButton.click();
    } else {
      await page.locator('.kb-custom-menu__overflow-toggle').click();
      await page
        .locator('.kb-custom-menu__overflow-item[aria-label="Insert variable"]')
        .click();
    }
    const menu = page.locator('[data-slot="dropdown-menu"]');
    await menu.waitFor({ state: 'visible' });
    await expect(menu.getByPlaceholder('Search variables…')).toBeFocused();

    // Editable-height churn must NOT dismiss the menu: moving focus into
    // the portaled panel drops the field's :hover/:focus-within gutter
    // padding, which can rewrap text and resize the field mid-pick.
    await page.evaluate(() => {
      const editor = document.querySelector<HTMLElement>('.kb-editor');
      if (editor) editor.style.minHeight = '400px';
    });
    await page.waitForTimeout(400);
    await expect(menu).toBeVisible();

    // A genuine toolbar reflow (container resize) closes the menu and hands
    // focus back to the editor instead of dropping it on <body>.
    await page.evaluate(() => {
      const root = document.getElementById('storybook-root');
      if (root) root.style.width = '420px';
    });
    await expect(menu).toBeHidden();
    await expect(page.locator('[aria-label="Letter body"]')).toBeFocused();
  });
});

test.describe('Visual Regression Tests - ReorderableList', () => {
  for (const [name, options, viewport] of [
    ['', {}, null],
    ['-dark', { globals: 'theme:dark' }, null],
    ['-rtl', { globals: 'direction:rtl' }, null],
    ['-mobile', {}, { width: 390, height: 844 }],
  ] as const) {
    test(`ReorderableList - With move buttons${name}`, async ({ page }) => {
      if (viewport) await page.setViewportSize(viewport);
      await gotoStory(page, 'views-reorderablelist--with-move-buttons', {
        ...options,
      });
      if (name === '-rtl') await expectDocumentDirection(page, 'rtl');
      const list = page.locator("[data-slot='reorderable-list']");
      const row = list.locator("[data-slot='reorderable-list-item']").first();
      await expect(row).toBeVisible();
      // The grip leads the row and the move buttons close it: grip right of
      // the buttons under RTL, left of them otherwise.
      const [grip, buttons] = await Promise.all([
        row.locator("[data-slot='reorderable-list-handle']").boundingBox(),
        row
          .locator("[data-slot='reorderable-list-move-buttons']")
          .boundingBox(),
      ]);
      if (name === '-rtl') {
        expect(grip!.x).toBeGreaterThan(buttons!.x);
      } else {
        expect(grip!.x).toBeLessThan(buttons!.x);
      }
      if (viewport) {
        const box = await list.boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth
          )
        ).toBeLessThanOrEqual(1);
        expect(
          await list.evaluate((element) => {
            const bounds = element.getBoundingClientRect();
            return Array.from(
              element.querySelectorAll(
                '[data-slot="reorderable-list-item"], [data-slot="reorderable-list-move-buttons"] button'
              )
            ).every((item) => {
              const row = item.getBoundingClientRect();
              return row.left >= bounds.left && row.right <= bounds.right;
            });
          })
        ).toBe(true);
      }
      await expect(list).toHaveScreenshot(
        `reorderable-list-with-move-buttons${name}.png`
      );
    });
  }

  test('ReorderableList - Rows slide aside mid-drag', async ({ page }) => {
    await gotoStory(page, 'views-reorderablelist--with-move-buttons');
    const rows = page.locator("[data-slot='reorderable-list-item']");
    const grip = rows.first().locator("[data-slot='reorderable-list-handle']");
    const from = (await grip.boundingBox())!;
    const second = (await rows.nth(1).boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2, second.y + second.height, {
      steps: 8,
    });
    await expect(rows.first()).toHaveAttribute('data-dragging', 'true');
    // The second row has moved up into the dragged row's slot.
    await expect
      .poll(async () => (await rows.nth(1).boundingBox())!.y)
      .toBeLessThan(second.y);
    await page.mouse.up();
  });
});
