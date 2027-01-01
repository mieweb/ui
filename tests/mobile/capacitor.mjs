import assert from 'node:assert/strict';

const title = 'input[name="title"]';
const notes = '[contenteditable="true"][aria-label="Notes"]';
const dialog = '[role="dialog"]';

export function capacitorTests({
  browser,
  capacitor,
  typeWithKeyboard,
  assertFitsViewport,
  capture,
  report,
}) {
  async function visible(selector) {
    const element = await browser.$(selector);
    await element.waitForDisplayed({ timeout: 15000 });
    return element;
  }

  async function enter(selector, label, value) {
    const field = await visible(selector);
    await field.scrollIntoView({ block: 'center' });
    await typeWithKeyboard(field, value, label);
    const box = await assertFitsViewport(selector);
    assert.ok(
      Math.abs(box.viewportScale - 1) < 0.05,
      `${label} zoomed on focus.`
    );
    return box;
  }

  async function playground() {
    await visible(title);
    if (capacitor)
      assert.equal(
        await browser.execute(() => location.protocol),
        'capacitor:'
      );
    assert.equal(await (await browser.$('iframe')).isExisting(), false);
    await (await visible('[role="combobox"]')).click();
    report.selectBox = await assertFitsViewport('[role="listbox"]');
    await (
      await visible('//*[@role="option" and normalize-space()="Question"]')
    ).click();
    report.titleBox = await enter(title, 'Title', 'Mobile check');
    report.notesBox = await enter(notes, 'Notes', 'Test note');
    report.keyboard = await capture('capacitor-keyboard');
    await browser.execute(() => document.activeElement.blur());
    await browser.waitUntil(async () => !(await browser.isKeyboardShown()));

    await (await visible('button=Review')).click();
    const review = await visible(dialog);
    await assertFitsViewport(dialog);
    const summary = await review.getText();
    assert.match(summary, /Question/i);
    assert.match(summary, /Mobile check/);
    assert.match(summary, /Test note/);
    report.review = await capture('capacitor-review');
    await (await visible('button=Cancel')).click();
    await browser.waitUntil(() =>
      browser.execute(() => !document.querySelector('[role="dialog"]'))
    );
    await (await visible('button=Review')).click();
    await (await visible('button=Save note')).click();
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          [...document.querySelectorAll('[role="status"]')].some((element) =>
            element.textContent.includes('Note saved')
          )
        ),
      { timeoutMsg: 'Saving the note did not announce success.' }
    );
  }

  async function storybook() {
    await (await visible('a=Storybook')).click();
    // Check the actual story inside the packaged manager, not just the outer frame.
    await browser.waitUntil(
      () =>
        browser.execute((selector) => {
          const manager = document.querySelector('iframe[title="Storybook"]');
          const preview = manager?.contentDocument?.querySelector(
            '#storybook-preview-iframe'
          );
          const canvas = preview?.contentDocument;
          const field = canvas
            ?.querySelector(selector)
            ?.getBoundingClientRect();
          return (
            !!field &&
            field.width > 0 &&
            field.left >= -1 &&
            field.right <= canvas.documentElement.clientWidth + 1
          );
        }, notes),
      {
        timeoutMsg:
          'The packaged Textarea story did not render within its canvas.',
      }
    );
    report.catalog = await capture('capacitor-catalog');
    await (await visible('a=Playground')).click();
    await visible(title);
    assert.equal(await (await browser.$('iframe')).isExisting(), false);
  }

  async function landscape() {
    try {
      await browser.setOrientation('LANDSCAPE');
      await browser.waitUntil(() =>
        browser.execute(() => innerWidth > innerHeight)
      );
      const field = await visible(notes);
      await field.scrollIntoView({ block: 'center' });
      report.landscapeBox = await assertFitsViewport(notes);
      report.landscape = await capture('capacitor-notes-landscape');
      assert.ok(
        report.landscape.scrollWidth <= report.landscape.innerWidth + 1,
        'The playground overflowed the landscape viewport.'
      );
    } finally {
      await browser.setOrientation('PORTRAIT');
      await browser.waitUntil(() =>
        browser.execute(() => innerWidth < innerHeight)
      );
    }
  }

  async function pulse() {
    await (await visible('a=Pulse')).click();
    await visible('h1=Pulse');
    const app = await visible(
      'button[data-capture-action="pulse-app"]:not([inert] *)'
    );
    assert.equal(await app.isEnabled(), true);
    // Only a working native plugin and account should offer embedded recording.
    const record = 'button[data-capture-action="pulse-record"]:not([inert] *)';
    if (capacitor) {
      assert.equal(await (await visible(record)).isEnabled(), true);
    } else {
      assert.equal(await (await browser.$(record)).isExisting(), false);
      await visible('p*=PulseKit needs the iPhone app');
    }
  }

  return [
    ['capacitor-playground', playground],
    ['capacitor-storybook', storybook],
    ['capacitor-landscape', landscape],
    ['capacitor-pulse', pulse],
  ];
}
