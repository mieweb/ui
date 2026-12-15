import { expect, test } from '@playwright/test';

for (const story of ['playground', 'rich-composer']) {
  test(`${story} supports people and ticket references`, async ({ page }) => {
    await page.goto(
      `/iframe.html?id=superchat-superchat-panel--${story}&viewMode=story`
    );
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.fill('@');
    const people = page.getByRole('listbox', { name: 'People' });
    await expect(
      people.getByRole('option', { name: '@Triage Agent', exact: true })
    ).toBeVisible();
    await expect(
      people.getByRole('option', { name: '@Ann Lee', exact: true })
    ).toBeVisible();
    await people.getByRole('option', { name: '@Ann Lee', exact: true }).click();
    await input.pressSequentially(' #login');
    const tickets = page.getByRole('listbox', { name: 'Tickets' });
    await expect(tickets.getByRole('option', { name: /TH-12/ })).toBeVisible();
    await tickets.getByRole('option', { name: /TH-12/ }).click();
    await page
      .getByRole('button', { name: 'Send message', exact: true })
      .click();
    const thread = page.getByRole('log', { name: 'Messages' });
    await expect(
      thread.getByRole('link', { name: '@Ann Lee', exact: true })
    ).toHaveAttribute('data-reference-kind', 'person');
    await expect(
      thread.getByRole('link', {
        name: 'TH-12: Fix login on phones',
        exact: true,
      })
    ).toHaveAttribute('data-reference-kind', 'ticket');
  });
}

test('Playground participant picks use the same chip design as directory references', async ({
  page,
}) => {
  await page.goto(
    '/iframe.html?id=superchat-superchat-panel--playground&viewMode=story'
  );
  const input = page.getByRole('textbox', { name: 'Message', exact: true });
  await input.fill('@');
  await page
    .getByRole('option', { name: '@Triage Agent', exact: true })
    .click();
  await expect(input.locator('[data-reference-kind="person"]')).toBeVisible();
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  const sent = page
    .getByRole('log', { name: 'Messages' })
    .getByRole('link', { name: '@Triage Agent', exact: true });
  await expect(sent).toHaveAttribute('data-slot', 'reference-chip');
  await expect(sent).toHaveAttribute('href', '/people/a1');
  await expect(sent.locator('span').first()).toBeVisible();
});
