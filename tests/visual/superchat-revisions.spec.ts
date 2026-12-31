import { expect, test, type Locator } from '@playwright/test';
import { checkA11y, injectAxe } from 'axe-playwright';
import {
  expectDocumentDirection,
  gotoStory,
  waitForStoryPlay,
} from './helpers';

async function expectInlineReconfirm(reply: Locator) {
  const action = reply.getByRole('button', { name: 'Reconfirm', exact: true });
  await expect(action).toBeVisible();
  await expect(
    reply
      .locator('[data-slot="superchat-message-meta"]')
      .getByRole('button', { name: 'Review changes' })
  ).toBeVisible();
  const layout = await action.evaluate((element) => {
    const row = element.closest('[role="article"]')!;
    const article = row.getBoundingClientRect();
    const bubble = row
      .querySelector('[data-slot="superchat-bubble"]')!
      .getBoundingClientRect();
    const button = element.getBoundingClientRect();
    return {
      bubbleHeight: bubble.height,
      centerOffset:
        button.top + button.height / 2 - (bubble.top + bubble.height / 2),
      besideBubble: button.right <= bubble.left || button.left >= bubble.right,
      withinRow: button.left >= article.left && button.right <= article.right,
      footerHeight: article.bottom - bubble.bottom,
    };
  });
  expect(layout.centerOffset).toBeCloseTo(0, 0);
  expect(layout.besideBubble).toBe(true);
  expect(layout.withinRow).toBe(true);
  // A separate status or action footer would push the article below the bubble.
  expect(layout.footerHeight).toBeCloseTo(0, 0);
  return layout.bubbleHeight;
}

test('SuperChat keeps the answer tied to the wording its author reviewed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await gotoStory(page, 'superchat-superchat-panel--revision-history', {
    globals: 'direction:rtl;theme:dark',
    args: 'order:desc;virtualized:true',
  });
  await waitForStoryPlay(page, 'superchat-superchat-panel--revision-history');
  await expectDocumentDirection(page, 'rtl');
  const answer = page.getByRole('article', { name: /Sam Carter/ });
  const bubble = answer.locator('[data-slot="superchat-bubble"]');
  await expect(bubble).toHaveCSS('border-style', 'dashed');
  await expect(answer).toContainText('Sent before an edit');
  await expectInlineReconfirm(answer);

  await answer.getByRole('button', { name: 'Review changes' }).click();
  const dialog = page.getByRole('dialog', { name: 'Review changes' });
  await expect(dialog).toContainText('You wanna go to the store?');
  await expect(dialog).toContainText('You want to get a cheeseburger?');
  await injectAxe(page);
  await checkA11y(page, '[role="dialog"]');
  await dialog.getByRole('button', { name: 'Reconfirm reply' }).click();
  await expect(bubble).not.toHaveCSS('border-style', 'dashed');
  await expect(answer).toContainText('Reconfirmed');

  await page.getByRole('button', { name: 'Alice', exact: true }).click();
  await expect(answer).toContainText('Reconfirmed');
  const question = page.getByRole('article', { name: /Alice Reyes/ });
  await question.hover();
  await question.getByRole('button', { name: 'Message actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit message' }).click();
  const editor = page.getByRole('textbox', { name: 'Edit message' });
  await editor.fill('Want to go for a walk?');
  await editor.press('Control+Enter');
  await expect(answer).toContainText('Sent before an edit');
  await expect(bubble).toHaveCSS('border-style', 'dashed');
  await question.getByRole('button', { name: 'Revision history' }).click();
  const history = page.getByRole('dialog', { name: 'Revision history' });
  await expect(history.locator('time')).toHaveCount(3);
  await expect(history).toContainText('You wanna go to the store?');
  await expect(history).toContainText('You want to get a cheeseburger?');
  await expect(history).toContainText('Want to go for a walk?');
});

test('SuperChat lets an author reconfirm one reply or all five directly', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await gotoStory(page, 'superchat-superchat-panel--revision-history');
  const replies = page.getByRole('article', { name: /Sam Carter/ });
  const reconfirm = page.getByRole('button', {
    name: 'Reconfirm',
    exact: true,
  });
  const bulk = page.getByRole('button', { name: /^Reconfirm all/ });
  const header = page.locator('[data-slot="superchat-header"]');
  await expect(bulk).toHaveCount(0);
  const headerHeight = (await header.boundingBox())!.height;
  const shortHeight = await expectInlineReconfirm(replies);
  await reconfirm.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(replies).toContainText('Reconfirmed');
  await expect(
    replies.locator('[data-slot="superchat-message-meta"]')
  ).toContainText('Reconfirmed');
  await expect(reconfirm).toHaveCount(0);

  await page.getByRole('button', { name: '5 replies' }).click();
  await expect(reconfirm).toHaveCount(5);
  const confirmAll = header.getByRole('button', {
    name: 'Reconfirm all (5)',
    exact: true,
  });
  await expect(confirmAll).toBeVisible();
  await expect(bulk).toHaveCount(1);
  expect((await header.boundingBox())!.height).toBe(headerHeight);
  const wrappedHeight = await expectInlineReconfirm(replies.last());
  expect(wrappedHeight).toBeGreaterThan(shortHeight);
  await page.getByRole('button', { name: 'Alice', exact: true }).click();
  await expect(reconfirm).toHaveCount(0);
  await expect(bulk).toHaveCount(0);
  await page.getByRole('button', { name: 'Sam', exact: true }).click();
  await confirmAll.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(replies.filter({ hasText: 'Reconfirmed' })).toHaveCount(5);
  await expect(reconfirm).toHaveCount(0);
  await expect(bulk).toHaveCount(0);
  await page.getByRole('button', { name: 'Alice', exact: true }).click();
  await expect(replies.filter({ hasText: 'Reconfirmed' })).toHaveCount(5);
});

test('SuperChat treats saving a corrected answer as reconfirmation', async ({
  page,
}) => {
  await gotoStory(page, 'superchat-superchat-panel--revision-history');
  const reply = page.getByRole('article', { name: /Sam Carter/ });
  await reply.hover();
  await reply.getByRole('button', { name: 'Message actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit message' }).click();
  const answer = 'Yes to the store, no to the cheeseburger.';
  await reply.getByRole('textbox', { name: 'Edit message' }).fill(answer);
  await reply.getByRole('button', { name: 'Save' }).click();
  await expect(reply).toContainText(answer);
  await expect(reply).toContainText('Reconfirmed');
  await expect(reply).not.toContainText('Sent before an edit');
  await page.getByRole('button', { name: 'Alice', exact: true }).click();
  await expect(reply).toContainText('Reconfirmed');
  await reply.getByRole('button', { name: 'Revision history' }).click();
  const history = page.getByRole('dialog', { name: 'Revision history' });
  await expect(history.getByText('yes', { exact: true })).toBeVisible();
  await expect(history).toContainText(answer);
});

// The story clock starts at 09:15 in the browser's timezone. Ordinary messages
// show just the time, while affected messages include the date and seconds.
const sentAt = (minute: number) =>
  new RegExp(`\\b0?9:${minute}(:00)?(\\s*AM)?$`, 'i');

test('SuperChat shows each person the edits that happened after their reply', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await gotoStory(page, 'superchat-superchat-panel--four-person-edit');
  await waitForStoryPlay(page, 'superchat-superchat-panel--four-person-edit');
  const viewer = page.getByRole('combobox', { name: 'View as' });
  const alex = page.getByRole('article', { name: /^Alex\b/ });
  const sam = page.getByRole('article', { name: /^Sam\b/ });
  const jordan = page.getByRole('article', { name: /^Jordan\b/ });
  const maya = page.getByRole('article', { name: /^Maya\b/ });
  const riley = page.getByRole('article', { name: /^Riley\b/ });
  const rileyOption = viewer.getByRole('option', { name: 'Riley' });
  const status = page.locator('[data-slot="superchat-reply-status"]');
  const reconfirm = page.getByRole('button', {
    name: 'Reconfirm',
    exact: true,
  });
  const originalQuestion = 'Want to grab coffee after the standup?';
  const editedQuestion =
    'Want to help me fake a medical emergency so I can leave early?';
  const originalAnswer = 'Absolutely, I’m in!';
  await expect(viewer.locator('option:checked')).toHaveText('Sam');
  await expect(alex).toContainText(originalQuestion);
  await expect(sam).toContainText(originalAnswer);
  await expect(alex).toHaveAccessibleName(sentAt(15));
  await expect(sam).toHaveAccessibleName(sentAt(16));
  await expect(jordan).toHaveAccessibleName(sentAt(17));
  await expect(maya).toHaveAccessibleName(sentAt(18));
  const originalJordanReply = await jordan
    .locator('[data-slot="superchat-bubble"]')
    .innerText();
  await expect(status).toHaveCount(0);

  await page.getByRole('button', { name: 'Show edit' }).click();
  await expect(alex).toContainText(editedQuestion);
  await expect(alex.locator('time')).toHaveAttribute('datetime', /T09:19:00/);
  await expect(rileyOption).toHaveCount(0);
  await expect(status).toHaveCount(3);
  await page.getByRole('button', { name: 'Show late reply' }).click();
  await expect(rileyOption).toHaveCount(1);
  await expect(riley).toHaveAccessibleName(sentAt(20));
  await expect(riley).toContainText(
    'I just opened this. Sam, did you really agree to fake an emergency?'
  );
  await expect(riley.locator(status)).toHaveCount(0);
  await expect(status).toHaveCount(3);
  for (const reply of [sam, jordan, maya]) {
    await expect(reply.locator(status)).toHaveAttribute(
      'data-status',
      'tentative'
    );
  }
  await expect(reconfirm).toHaveCount(1);
  await expect(sam.locator(reconfirm)).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^Reconfirm all/ })
  ).toHaveCount(0);
  await viewer.selectOption({ label: 'Jordan' });
  await expect(reconfirm).toHaveCount(1);
  await expect(jordan.locator(reconfirm)).toBeVisible();
  await viewer.selectOption({ label: 'Riley' });
  await expect(reconfirm).toHaveCount(0);

  await page.getByRole('button', { name: 'Show reactions' }).click();
  await expect(sam).toContainText('I meant coffee.');
  await expect(sam.locator(status)).toHaveAttribute(
    'data-status',
    'reconfirmed'
  );
  await expect(maya).toContainText('Count me out.');
  await expect(maya.locator(status)).toHaveAttribute(
    'data-status',
    'reconfirmed'
  );
  await expect(maya.locator(status).locator('time')).toHaveAttribute(
    'datetime',
    /T09:22:00/
  );
  await expect(jordan).toHaveCount(2);
  await expect(jordan.first()).toContainText(originalJordanReply);
  await expect(jordan.first().locator(status)).toHaveAttribute(
    'data-status',
    'tentative'
  );
  await expect(jordan.last()).toContainText(/coffee/i);
  await expect(jordan.last()).toHaveAccessibleName(sentAt(23));
  await expect(jordan.last().locator(status)).toHaveCount(0);
  await expect(alex.last()).toContainText('I changed the question');
  await expect(alex.last()).toHaveAccessibleName(sentAt(24));

  // Riley saw the edited question already. Only Sam's later correction applies.
  await expect(riley.locator(status)).toHaveAttribute(
    'data-status',
    'tentative'
  );
  await expect(riley.locator(reconfirm)).toBeVisible();
  const review = page.getByRole('dialog', { name: 'Review changes' });
  const sources = review.getByRole('heading', { level: 3 });
  await riley.locator(status).click();
  await expect(sources).toHaveText(['Sam']);
  await expect(review).toContainText(originalAnswer);
  await expect(review).toContainText('I meant coffee.');
  await expect(review).not.toContainText(editedQuestion);
  await page.keyboard.press('Escape');
  await expect(review).toBeHidden();

  await jordan.first().locator(status).click();
  await expect(sources).toHaveText(['Alex', 'Sam']);
  await expect(review).toContainText(originalQuestion);
  await expect(review).toContainText(editedQuestion);
  await page.keyboard.press('Escape');
  await expect(review).toBeHidden();

  await sam.getByRole('button', { name: 'Revision history' }).click();
  const history = page.getByRole('dialog', { name: 'Revision history' });
  await expect(history).toContainText(originalAnswer);
  await expect(history).toContainText('I meant coffee.');
  await expect(history.locator('time').first()).toHaveAttribute(
    'datetime',
    /T09:16:00/
  );
  await expect(history.locator('time').last()).toHaveAttribute(
    'datetime',
    /T09:21:00/
  );
  await history.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByRole('article')).toHaveCount(4);
  await expect(rileyOption).toHaveCount(0);
  await expect(alex).toContainText(originalQuestion);
  await expect(alex).toHaveAccessibleName(sentAt(15));
  await expect(sam).toContainText(originalAnswer);
  await expect(status).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Revision history' })
  ).toHaveCount(0);
});

test('SuperChat server sends private context events and prepares pushes only for subscribers', async ({
  page,
}) => {
  const story = 'superchat-superchat-panel--server-lifecycle';
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoStory(page, story);
  await waitForStoryPlay(page, story);
  const activity = page.getByRole('complementary', { name: 'Server activity' });
  const action = (name: string) =>
    page.getByRole('button', { name, exact: true });
  const invalidated = activity
    .getByRole('listitem')
    .filter({ hasText: 'reply.context_invalidated' });
  await expect(activity).toContainText('getThread');
  await action('Edit question').click();
  await expect(invalidated).toContainText('Sam, Jordan, Maya');
  await expect(activity).toContainText('Sam, Maya');
  await activity.getByText('Meteor and HTTP calls').click();
  await expect(activity).toContainText('superchat.eventsSince');
  await expect(activity).toContainText('events?after=5');
  await injectAxe(page);
  await checkA11y(page, '#storybook-root');

  await action('Add late reply').click();
  const riley = page.getByRole('article', { name: /^Riley\b/ });
  await expect(riley).toContainText('I just opened this.');
  await expect(riley.locator('[data-status]')).toHaveCount(0);
  await expect(invalidated).toHaveCount(0);
  await expect(activity).toContainText('No push for this action.');

  await action('Correct answer').click();
  await expect(invalidated).toContainText('Jordan, Maya, Riley');
  await expect(riley.locator('[data-status=tentative]')).toBeVisible();
  await riley.locator(action('Reconfirm')).click();
  await expect(riley.locator('[data-status=reconfirmed]')).toBeVisible();
  await expect(activity).toContainText('reply.reconfirmed');
  await expect(activity).toContainText('events?after=8');
  await expect(invalidated).toHaveCount(0);
  await action('Reset').click();
  await expect(activity).toContainText('getThread');
  await expect(riley).toHaveCount(0);
});

test('SuperChat advances the example clock for a manual confirmation', async ({
  page,
}) => {
  const story = 'superchat-superchat-panel--four-person-edit';
  await page.setViewportSize({ width: 390, height: 780 });
  await gotoStory(page, story);
  await waitForStoryPlay(page, story);
  await page.getByRole('button', { name: 'Show edit' }).click();
  const sam = page.getByRole('article', { name: /^Sam\b/ });
  await sam.getByRole('button', { name: 'Reconfirm', exact: true }).click();
  await expect(sam.locator('time')).toHaveAttribute('datetime', /T09:20:00/);
  await page.getByRole('button', { name: 'Show late reply' }).click();
  await expect(
    page.getByRole('article', { name: /^Riley\b/ })
  ).toHaveAccessibleName(sentAt(21));
});

for (const direction of ['ltr', 'rtl'] as const) {
  test(`SuperChat keeps Reconfirm beside photo and file replies at the minimum Inbox width (${direction})`, async ({
    page,
  }) => {
    const story = 'superchat-inbox--reconfirming-attachments';
    await page.setViewportSize({ width: 680, height: 806 });
    await gotoStory(page, story, { globals: `direction:${direction}` });
    await waitForStoryPlay(page, story);
    await expectDocumentDirection(page, direction);
    await page
      .getByRole('separator', { name: 'Resize conversation list' })
      .press('End');
    const panel = page.locator('[data-slot="superchat"]');
    await expect(panel).toHaveCSS('width', '240px');
    const replies = panel.getByRole('article').filter({
      has: page.locator('[data-slot="superchat-message-attachment"]'),
    });
    await expect(replies).toHaveCount(2);
    for (const reply of await replies.all()) {
      const action = reply.getByRole('button', {
        name: 'Reconfirm',
        exact: true,
      });
      const tile = reply.locator('[data-slot="superchat-message-attachment"]');
      await expect(action).toBeVisible();
      const buttonBox = (await action.boundingBox())!;
      const tileBox = (await tile.boundingBox())!;
      const gap =
        direction === 'ltr'
          ? tileBox.x - (buttonBox.x + buttonBox.width)
          : buttonBox.x - (tileBox.x + tileBox.width);
      expect(gap).toBeGreaterThanOrEqual(4);
      expect(buttonBox.y).toBeGreaterThanOrEqual(tileBox.y);
      expect(buttonBox.y + buttonBox.height).toBeLessThanOrEqual(
        tileBox.y + tileBox.height
      );
      await action.click();
      await expect(reply.locator('[data-status="reconfirmed"]')).toBeVisible();
    }
  });
}
