import { test, expect, type Page } from '@playwright/test';
import { gotoStory } from './helpers';

// Every Kerebron-backed input must turn Markdown shortcuts into formatting:
// `## ` starts a heading and `* ` starts a bullet list. Stories run with the
// rich composer input so chat surfaces are covered too.
const inputs = [
  ['ChatComposer', 'chat-chatcomposer--capture-menu'],
  ['SuperChat (Panel) Playground', 'superchat-superchat-panel--playground'],
  ['SuperChat Inbox Playground', 'superchat-inbox--playground'],
  ['SuperChat Inbox With Capture Ribbon', 'superchat-inbox--with-capture-ribbon'],
  ['AIChat', 'chat-aichat--empty-chat'],
  ['RichEditor', 'editors-richeditor--basic'],
  ['TextAreaRich (Kerebron)', 'editors-textarearich-kerebron--basic'],
  [
    'TextAreaRich (Kerebron) with media capture',
    'editors-textarearich-kerebron--with-media-capture',
  ],
  ['RichMediaCaptureEditor', 'editors-richmediacaptureeditor--default'],
  ['RichTextEsheet', 'editors-richtextesheet--with-media-capture'],
  ['EncounterVisit', 'encounter-orders-encountervisit--with-media-capture'],
] as const;

const editor = (page: Page) =>
  page.locator('.ProseMirror[contenteditable="true"]').first();

// Type the trigger, wait for the block to convert, then type the text, so a
// slow controlled-value echo cannot interleave with the keystrokes.
async function typeShortcut(
  page: Page,
  trigger: string,
  block: string,
  text: string
) {
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.type(trigger);
  await expect(editor(page).locator(block)).toHaveCount(1);
  await page.keyboard.type(text);
  await expect(editor(page).locator(block, { hasText: text })).toBeVisible();
}

test.describe('Rich inputs - Markdown shortcuts', () => {
  for (const [name, story] of inputs) {
    test(`${name}: "## " makes a heading`, async ({ page }) => {
      await gotoStory(page, story, { globals: 'composerEditor:rich' });
      await typeShortcut(page, '## ', 'h2', 'Shortcut heading');
    });

    test(`${name}: "* " makes a bullet`, async ({ page }) => {
      await gotoStory(page, story, { globals: 'composerEditor:rich' });
      await typeShortcut(page, '* ', 'ul > li', 'Shortcut bullet');
    });
  }
});

// The SuperChat Playgrounds must not pin the plain input: the `+` menu has to
// offer the formatting toolbar.
test.describe('SuperChat - formatting toolbar', () => {
  for (const story of [
    'superchat-superchat-panel--playground',
    'superchat-inbox--playground',
  ]) {
    test(`${story} offers the formatting toolbar`, async ({ page }) => {
      await gotoStory(page, story, { globals: 'composerEditor:rich' });
      await expect(editor(page)).toBeVisible();
      await page.getByRole('button', { name: 'Add to message' }).first().click();
      await page
        .getByRole('menuitem', { name: /show formatting toolbar/i })
        .click();
      await expect(
        page.locator('[data-slot="chat-composer-rich-toolbar"]')
      ).toBeVisible();
    });
  }
});
