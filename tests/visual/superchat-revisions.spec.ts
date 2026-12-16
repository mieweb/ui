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

test('SuperChat keeps each person’s answer separate after a group question changes', async ({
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
  const status = page.locator('[data-slot="superchat-reply-status"]');
  const reconfirm = page.getByRole('button', {
    name: 'Reconfirm',
    exact: true,
  });
  const originalQuestion = 'Want to grab coffee after the standup?';
  const originalAnswer = 'Absolutely, I’m in!';
  await expect(viewer.locator('option:checked')).toHaveText('Sam');
  await expect(alex).toContainText(originalQuestion);
  await expect(sam).toContainText(originalAnswer);
  await expect(jordan).toHaveCount(1);
  const originalJordanReply = await jordan
    .locator('[data-slot="superchat-bubble"]')
    .innerText();
  await expect(maya).toHaveCount(1);
  await expect(status).toHaveCount(0);

  await page.getByRole('button', { name: 'Show edit' }).click();
  await expect(alex).toContainText(
    'Want to help me fake a medical emergency so I can leave early?'
  );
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
  await expect(jordan).toHaveCount(2);
  await expect(jordan.first()).toContainText(originalJordanReply);
  await expect(jordan.first().locator(status)).toHaveAttribute(
    'data-status',
    'tentative'
  );
  await expect(jordan.last()).toContainText(/coffee/i);
  await expect(jordan.last().locator(status)).toHaveCount(0);
  await expect(alex.last()).toContainText('I changed the question');

  await sam.getByRole('button', { name: 'Revision history' }).click();
  const history = page.getByRole('dialog', { name: 'Revision history' });
  await expect(history).toContainText(originalAnswer);
  await expect(history).toContainText('I meant coffee.');
  await history.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByRole('article')).toHaveCount(4);
  await expect(alex).toContainText(originalQuestion);
  await expect(sam).toContainText(originalAnswer);
  await expect(status).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Revision history' })
  ).toHaveCount(0);
});
