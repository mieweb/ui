import { expect, test, type Locator } from '@playwright/test';
import { checkA11y, injectAxe } from 'axe-playwright';
import { expectDocumentDirection, gotoStory } from './helpers';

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
