import { expect, test, type Page } from '@playwright/test';
import { gotoStory } from './helpers';

// Where Tab goes after a popup closes, focus rings and scrolling all come from
// the browser, so jsdom can't check them.

const dots = (page: Page, label: string) =>
  page.getByRole('button', { name: `Actions for ${label}` });

test('CountBadge - Tab goes through the list and on through the page', async ({
  page,
}) => {
  await gotoStory(page, 'data-display-countbadge--mixed-row');
  const badge = page.getByRole('button', { name: 'Tasks 3' });
  const list = page.getByRole('dialog', { name: 'Tasks' });
  const next = page.getByRole('button', { name: 'Open Enc 5' });

  await badge.focus();
  await page.keyboard.press('Enter');
  await expect(dots(page, 'Review lab results')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(dots(page, 'Update medication list')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(list).toBeHidden();
  await expect(next).toBeFocused();

  // From a row's menu, Tab carries on from its button.
  await badge.focus();
  await page.keyboard.press('Enter');
  await expect(dots(page, 'Review lab results')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('End');
  await expect(page.getByRole('menuitem', { name: 'Delete' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(dots(page, 'Sign prescription order')).toBeFocused();

  // The last row's menu is the end of the list too.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'View' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(list).toBeHidden();
  await expect(next).toBeFocused();
});

test('CountBadge - the mouse opens the list without a focus ring', async ({
  page,
}) => {
  await gotoStory(page, 'data-display-countbadge--with-hover-menu');
  await page.getByRole('button', { name: 'Tasks 3' }).click();
  await expect(page.getByRole('dialog', { name: 'Tasks' })).toBeFocused();
  await expect(page.locator('button:focus-visible')).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(dots(page, 'Review lab results')).toBeFocused();
});

test('CountBadge - arrow keys scroll a list with no row actions', async ({
  page,
}) => {
  await gotoStory(page, 'data-display-countbadge--list-without-actions');
  await page.getByRole('button', { name: 'Allergies 12' }).focus();
  await page.keyboard.press('Enter');
  const scroller = page.locator('[data-slot="count-badge-menu-scroll"]');
  await expect(scroller).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect
    .poll(() => scroller.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
});

test('returns to the badge after a dialog that only hides', async ({
  page,
}) => {
  await gotoStory(page, 'data-display-countbadge--hover-menu-custom-actions');
  const badge = page.locator('[data-slot="count-badge"]').first();
  // A host dialog that stays on the page, shown by the first action. The page
  // never stops changing, as with an animation.
  await page.evaluate(() => {
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.hidden = true;
    const done = document.createElement('button');
    done.textContent = 'Done';
    done.onclick = () => (dialog.hidden = true);
    dialog.append(done);
    document.body.append(dialog);
    document.addEventListener(
      'click',
      (event) => {
        if (!(event.target as Element).closest('[role="menuitem"]')) return;
        setTimeout(() => {
          dialog.hidden = false;
          done.focus();
        });
      },
      true
    );
    const spinner = document.body.appendChild(document.createElement('i'));
    setInterval(() => (spinner.style.opacity = `${Math.random()}`), 5);
  });

  await badge.click();
  await page
    .getByRole('button', { name: /^Actions for/ })
    .first()
    .click();
  await page.getByRole('menuitem').first().click();
  const done = page.getByRole('button', { name: 'Done' });
  await expect(done).toBeFocused();
  // The click closes the list, and with it the button that had focus.
  await done.click();
  await expect(page.locator('[data-slot="count-badge-menu"]')).toHaveCount(0);
  await expect(badge).toBeFocused();
});
