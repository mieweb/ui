import { expect, test } from '@playwright/test';
import { gotoStory } from './helpers';

// usePopoverFocus hands Tab to the browser from the trigger. jsdom has no Tab
// order of its own, so that part is checked here.
test('CollabStatus - Tab goes through the panel and on from the chip', async ({
  page,
}) => {
  await gotoStory(page, 'feedback-collabstatus--live');
  await page.locator('[data-slot="collab-status"]').evaluate((root) => {
    const after = document.createElement('button');
    after.textContent = 'After';
    root.after(after);
  });
  const chip = page.getByRole('button', { name: /Live-sync status/ });
  const panel = page.getByRole('dialog');
  const wrap = panel.getByRole('button', { name: 'Wrap long values' });

  await chip.focus();
  await page.keyboard.press('Enter');
  await expect(wrap).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(
    panel.getByRole('button', { name: 'Close update log' })
  ).toBeFocused();

  await page.keyboard.press('Tab');
  await expect(panel.getByRole('list', { name: /Update log/ })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(panel).toBeHidden();
  await expect(page.getByRole('button', { name: 'After' })).toBeFocused();

  await chip.focus();
  await page.keyboard.press('Enter');
  await expect(wrap).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(panel).toBeHidden();
  await expect(chip).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(wrap).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(chip).toBeFocused();
});
