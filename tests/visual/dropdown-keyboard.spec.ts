import { expect, test, type Page } from '@playwright/test';
import { gotoStory } from './helpers';

// Tab order, focus rings and what a click focuses all come from the browser,
// so jsdom can't check them.

/** Adds a button after the story, for Tab to move on to. */
async function openStory(page: Page) {
  await gotoStory(page, 'choice-inputs-dropdown--default');
  await page.locator('#storybook-root').evaluate((root) => {
    const after = document.createElement('button');
    after.textContent = 'After';
    root.append(after);
  });
  return {
    trigger: page.getByRole('button', { name: 'Open Menu' }),
    menu: page.getByRole('menu', { name: 'Open Menu' }),
    item: (name: string) => page.getByRole('menuitem', { name }),
  };
}

const ring = (page: Page) =>
  page.evaluate(() =>
    document.activeElement?.matches(':focus-visible')
      ? getComputedStyle(document.activeElement).boxShadow
      : 'none'
  );

test('Dropdown - Tab leaves the menu and carries on from the trigger', async ({
  page,
}) => {
  const { trigger, menu, item } = await openStory(page);
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(item('Edit')).toBeFocused();
  expect(await ring(page)).not.toBe('none');
  await page.keyboard.press('ArrowDown');
  await expect(item('Duplicate')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(menu).toBeHidden();
  // Storybook's own docs link can sit between the trigger and the button.
  await expect(trigger).not.toBeFocused();
  await expect(page.locator('#storybook-root :focus')).toHaveCount(1);

  await trigger.focus();
  await page.keyboard.press('Space');
  await expect(item('Edit')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('Dropdown - opening with the mouse leaves focus on the trigger', async ({
  page,
}) => {
  const { trigger, menu, item } = await openStory(page);
  await trigger.click();
  await expect(menu).toBeVisible();
  await expect(trigger).toBeFocused();
  expect(await ring(page)).toBe('none');
  await page.keyboard.press('ArrowDown');
  await expect(item('Edit')).toBeFocused();
});
