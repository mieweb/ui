import { expect, test } from '@playwright/test';
import { gotoStory } from './helpers';

test('a keyboard user can dismiss a notification, open the next one, then reach history', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await gotoStory(page, 'feedback-notificationcenter--keyboard-actions');
  const dismiss = page.getByRole('button', { name: /Dismiss/ });
  await expect(dismiss).toHaveCount(2);
  await dismiss.first().press('Enter');
  await expect(dismiss).toHaveCount(1);
  await expect(dismiss).toBeFocused();
  await expect(page.locator('output')).toBeEmpty();
  await expect(dismiss).toHaveAccessibleDescription('Invoice Paid');
  await page.getByRole('button', { name: 'Invoice Paid' }).press('Space');
  await expect(page.locator('output')).toHaveText('Invoice Paid');
  await expect(page.getByRole('button', { name: /Mark all read/ })).toHaveCount(
    0
  );
  await dismiss.press('Space');
  const history = page.getByRole('button', { name: 'See all notifications' });
  await expect(history).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('output')).toHaveText('History');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(360);
});
