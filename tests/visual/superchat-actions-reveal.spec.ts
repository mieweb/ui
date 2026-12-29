import { expect, test } from '@playwright/test';
import { gotoStory } from './helpers';

// Which focus counts as the keyboard's is up to the browser, so not in jsdom.
test('SuperChat - message actions fade after a mouse choice, but stay for the keyboard', async ({
  page,
}) => {
  await gotoStory(page, 'superchat-inbox--rich-composer');
  const button = page.locator('[data-slot="superchat-overflow-button"]').last();
  const menu = page.getByRole('menu', { name: 'Message actions' });
  await button.scrollIntoViewIfNeeded();

  await button.hover();
  await button.click();
  await expect(menu).toBeVisible();
  await expect(button).toHaveCSS('opacity', '1');
  await page.getByRole('menuitem', { name: 'Copy as', exact: true }).hover();
  await page.getByRole('menuitem', { name: 'Copy as plain text' }).click();
  await expect(menu).toBeHidden();
  await page.mouse.move(0, 0);
  await expect(button).toHaveCSS('opacity', '0');

  // The mouse's choice put focus back on the button; now the keyboard uses it.
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS('opacity', '1');
});
