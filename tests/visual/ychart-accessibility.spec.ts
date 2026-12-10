import { expect, test } from '@playwright/test';
import { checkA11y, injectAxe } from 'axe-playwright';

test('YChart editor is accessible after mounting and DOM replacement (#877)', async ({
  page,
}) => {
  for (let run = 0; run < 3; run++) {
    await page.goto(
      '/iframe.html?id=data-display-ychart--default&viewMode=story'
    );
    await expect(
      page.getByRole('textbox', { name: 'YAML source editor' })
    ).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Scrollable YAML editor' })
    ).toHaveAttribute('tabindex', '0');
    await injectAxe(page);
    await checkA11y(page, '.cm-editor');
  }

  // Model an engine rebuild without a click or resize. The wrapper must label
  // new nodes, rather than relying on the previous editor's attributes.
  await page.locator('.cm-scroller').evaluate((scroller) => {
    const replacement = scroller.cloneNode(true) as HTMLElement;
    replacement.removeAttribute('role');
    replacement.removeAttribute('aria-label');
    replacement.setAttribute('tabindex', '-1');
    replacement.querySelector('.cm-content')?.removeAttribute('aria-label');
    scroller.replaceWith(replacement);
  });
  await expect(
    page.getByRole('textbox', { name: 'YAML source editor' })
  ).toBeVisible();
  const region = page.getByRole('region', { name: 'Scrollable YAML editor' });
  await expect(region).toHaveAttribute('tabindex', '0');
  await region.focus();
  await expect(region).toBeFocused();
  await checkA11y(page, '.cm-editor');
});
