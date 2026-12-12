import { expect, test } from '@playwright/test';
import { gotoStory } from './helpers';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
  await gotoStory(page, 'chat-chatcomposer--rich-references');
  await page.getByRole('textbox', { name: 'Message input' }).click();
});

for (const prefix of ['- ', '1. ']) {
  test(`${prefix}Enter continues a list, exits an empty item, then sends`, async ({
    page,
  }) => {
    const input = page.getByRole('textbox', { name: 'Message input' });
    await page.keyboard.type(`${prefix}first`);
    await input.press('Enter');
    await page.keyboard.type('second');
    await expect(input.locator('li')).toHaveText(['first', 'second']);
    await expect(page.locator('[data-slot="story-sent"]')).toHaveCount(0);
    await input.press('Enter');
    await input.press('Enter');
    await expect(input.locator(':scope > p')).toHaveCount(1);
    await expect(input.locator('li')).toHaveCount(2);
    await expect(page.locator('[data-slot="story-sent"]')).toHaveCount(0);
    await input.press('Enter');
    await expect(page.locator('[data-slot="story-sent"]')).toContainText(
      'second'
    );
    await expect(input).toHaveText('');
  });
}

for (const prefix of ['## ', '- ', '1. ']) {
  test(`${prefix}Shift+Enter exits formatting and clears inline marks`, async ({
    page,
  }) => {
    const input = page.getByRole('textbox', { name: 'Message input' });
    await page.keyboard.type(`${prefix}first`);
    await input.press('ControlOrMeta+b');
    await page.keyboard.type('bold');
    await input.press('Shift+Enter');
    await page.keyboard.type('plain');
    await expect(input.locator(':scope > p')).toHaveText('plain');
    await expect(input.locator(':scope > p strong')).toHaveCount(0);
    await expect(page.locator('[data-slot="story-sent"]')).toHaveCount(0);
    await input.press('Enter');
    await expect(page.locator('[data-slot="story-sent"]')).toContainText(
      'plain'
    );
  });
}

test('Shift+Enter preserves text on both sides of the caret and supports undo', async ({
  page,
}) => {
  const input = page.getByRole('textbox', { name: 'Message input' });
  await page.keyboard.type('## leftright');
  await expect(input.locator('h2')).toHaveText('leftright');
  // Separate the initial typing from the keyboard command's undo group.
  await page.waitForTimeout(600);
  // Publish selection after pending serialization settles, then avoid refocusing it.
  await input.evaluate((el) => {
    el.ownerDocument
      .getSelection()!
      .collapse(el.querySelector('h2')!.firstChild!, 4);
    el.ownerDocument.dispatchEvent(new Event('selectionchange'));
  });
  await expect
    .poll(() =>
      input.evaluate((el) => el.ownerDocument.getSelection()?.anchorOffset)
    )
    .toBe(4);
  await page.keyboard.press('Shift+Enter');
  await expect(input.locator('h2')).toHaveText('left');
  await expect(input.locator(':scope > p')).toHaveText('right');
  await input.press('ControlOrMeta+z');
  await expect(input.locator('h2')).toHaveText('leftright');
  await expect(input.locator(':scope > p')).toHaveCount(0);
});

test('Shift+Enter exits a nested bullet list', async ({ page }) => {
  const input = page.getByRole('textbox', { name: 'Message input' });
  await page.keyboard.type('- parent');
  await input.press('Enter');
  await page.keyboard.type('child');
  await input.press('Tab');
  await expect(input.locator('li li')).toHaveText('child');
  await input.press('Shift+Enter');
  await page.keyboard.type('plain');
  await expect(input.locator(':scope > p')).toHaveText('plain');
  await expect(input.locator('li li')).toHaveText('child');
});

for (const list of [false, true]) {
  test(`Shift+Enter preserves table cells${list ? ' when exiting a list' : ''}`, async ({
    page,
  }) => {
    const input = page.getByRole('textbox', { name: 'Message input' });
    await input.evaluate((el, inList) => {
      const data = new DataTransfer();
      const content = inList
        ? '<ul><li><p>leftright</p></li></ul>'
        : '<p>leftright</p>';
      data.setData(
        'text/html',
        `<table><tbody><tr><td>${content}</td><td><p>neighbor</p></td></tr></tbody></table>`
      );
      data.setData('text/plain', 'leftright\tneighbor');
      el.dispatchEvent(
        new ClipboardEvent('paste', {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        })
      );
    }, list);
    await expect(input.locator('table')).toHaveCount(1);
    const cell = input.locator('td').first();
    await expect(cell).toContainText('leftright');
    await cell.evaluate((el) =>
      el.ownerDocument
        .getSelection()!
        .collapse(el.querySelector('p')!.firstChild!, 4)
    );
    await page.waitForTimeout(600);
    await input.press('Shift+Enter');
    await expect(input.locator('table')).toHaveCount(1);
    await expect(input.locator('td')).toHaveCount(2);
    await expect(cell.locator('p')).toHaveText(['left', 'right']);
    await expect(input.locator(':scope > p')).not.toContainText('right');
    await expect(input.locator('td').nth(1)).toHaveText('neighbor');
    if (list) await expect(cell.locator(':scope > p')).toHaveText('right');
    await expect(page.locator('[data-slot="story-sent"]')).toHaveCount(0);
    await input.press('ControlOrMeta+z');
    await expect(cell.locator('p')).toHaveText('leftright');
  });
}

test('touch Return still does not send outside lists', async ({ page }) => {
  // Override the pointer query, which determines the default send policy.
  await page.addInitScript(() => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      const result = matchMedia(query);
      if (query === '(hover: none) and (pointer: coarse)')
        Object.defineProperty(result, 'matches', { value: true });
      return result;
    };
  });
  await page.reload();
  const input = page.getByRole('textbox', { name: 'Message input' });
  await input.click();
  await page.keyboard.type('first');
  await input.press('Enter');
  await page.keyboard.type('second');
  await expect(input.locator('p')).toHaveText(['first', 'second']);
  await expect(page.locator('[data-slot="story-sent"]')).toHaveCount(0);
});

test('checklist Enter continues, exits an empty item, then sends', async ({
  page,
}) => {
  const input = page.getByRole('textbox', { name: 'Message input' });
  await page.keyboard.type('first');
  await input.press('Control+Shift+9');
  await expect(input.locator('ul[data-type="task_list"]')).toHaveCount(1);
  await input.press('Enter');
  await page.keyboard.type('second');
  await expect(input.locator('li p')).toHaveText(['first', 'second']);
  await input.press('Enter');
  await input.press('Enter');
  await expect(input.locator(':scope > p')).toHaveCount(1);
  await expect(page.locator('[data-slot="story-sent"]')).toHaveCount(0);
  await input.press('Enter');
  await expect(page.locator('[data-slot="story-sent"]')).toContainText(
    'second'
  );
});

test('Shift+Enter exits a checklist without sending', async ({ page }) => {
  const input = page.getByRole('textbox', { name: 'Message input' });
  await page.keyboard.type('task');
  await input.press('Control+Shift+9');
  await input.press('Shift+Enter');
  await page.keyboard.type('plain');
  await expect(input.locator(':scope > p')).toHaveText('plain');
  await expect(page.locator('[data-slot="story-sent"]')).toHaveCount(0);
});
