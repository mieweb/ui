import { expect, test } from '@playwright/test';
import { checkA11y, injectAxe } from 'axe-playwright';
import { expectDocumentDirection, gotoStory } from './helpers';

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
