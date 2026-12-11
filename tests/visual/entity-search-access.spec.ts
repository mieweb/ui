import { expect, test, type Locator, type Page } from '@playwright/test';
import { gotoStory } from './helpers';

async function expectDecodedPortrait(card: Locator) {
  const photo = card.locator('img');
  await expect(photo).toBeVisible();
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
}

async function confirmBreakGlass(page: Page) {
  await page.getByRole('button', { name: 'Break Glass', exact: true }).click();
  const prompt = page.getByRole('dialog', { name: 'Break Glass' });
  const confirm = prompt.getByRole('button', { name: 'Confirm Break Glass' });
  await expect(confirm).toBeDisabled();
  await prompt
    .getByRole('textbox', { name: 'Reason for access' })
    .fill('Synthetic care coordination');
  await confirm.click();
  await expect(page.getByRole('status', { name: 'Break Glass' })).toBeVisible();
}

for (const { story, width } of [
  { story: 'records-entity-search--ordinary-reveal', width: 1200 },
  { story: 'records-entity-search-device--protected-lookup', width: 390 },
]) {
  test(`${story} withholds identity until the reviewer unmasks and removes it on remask`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await gotoStory(page, story);
    const query = page.getByRole('searchbox', { name: 'Search contacts' });
    await query.fill('Horner');
    const maskedRow = page.getByRole('button', { name: /Dou••• H\./ });
    const maskedCard = page.getByRole('dialog', { name: 'Dou••• H.' });
    const revealedCard = page.getByRole('dialog', { name: 'Doug Horner' });
    const email = 'doug.horner@example.com';
    const protectedValues = /1978|doug\.horner@example\.com|Date of birth/;

    await expect(maskedRow).toContainText(/Age\s*48/);
    await maskedRow.click();
    await expect(maskedCard).toContainText(/Age\s*48/);
    await expect(maskedCard).not.toContainText(protectedValues);
    await expect(maskedCard.locator('img, time')).toHaveCount(0);
    await maskedCard
      .getByRole('button', { name: 'Unmask', exact: true })
      .click();
    await expect(revealedCard.getByText(email)).toBeVisible();
    await expect(revealedCard).toContainText('March 14, 1978');
    await expectDecodedPortrait(revealedCard);
    await expect(
      page.getByRole('button', { name: /Doug Horner/ })
    ).toContainText('Mar 14, 1978');

    await revealedCard.getByRole('button', { name: 'Mask again' }).click();
    await expect(maskedCard).toContainText(/Age\s*48/);
    await expect(maskedCard.locator('img, time')).toHaveCount(0);
    await expect(maskedCard).not.toContainText(protectedValues);
    await maskedCard.getByRole('button', { name: 'Back to results' }).click();
    await expect(maskedRow).toContainText(/Age\s*48/);
    await expect(maskedRow).not.toContainText(protectedValues);
    await expect(page.getByRole('status', { name: 'Break Glass' })).toHaveCount(
      0
    );
  });
}

test('a discovery-only EHR session exposes a masked chart until the reviewer ends access', async ({
  page,
}) => {
  await gotoStory(page, 'records-entity-search--discovery-only-session');
  const query = page.getByRole('searchbox', { name: 'Search contacts' });
  await expect(query).toHaveValue('Patel');
  const empty = page.getByText('No matching contacts', { exact: true });
  await expect(empty).toBeVisible();
  await confirmBreakGlass(page);

  const result = page.getByRole('button', { name: /Ale••• P\./ });
  await expect(result).toContainText(/Age\s*36/);
  await result.click();
  const card = page.getByRole('dialog', { name: 'Ale••• P.' });
  await expect(card).toContainText(/Age\s*36/);
  await expect(card).not.toContainText(/Alex Patel|Date of birth|1990/);
  await expect(card.locator('img')).toHaveCount(0);
  expect(await card.innerHTML()).not.toContain('1990-08-21');
  await expect(
    card.getByRole('button', { name: 'Unmask', exact: true })
  ).toHaveCount(0);
  await card.getByRole('button', { name: 'Back to results' }).click();
  await page.getByRole('button', { name: 'End Break Glass' }).click();
  await expect(empty).toBeVisible();
  await expect(query).toHaveValue('Patel');
  await expect(result).toHaveCount(0);
});

test('the EHR scopes exceptional chart details to the granted partition', async ({
  page,
}) => {
  await gotoStory(page, 'records-entity-search--scoped-session-details');
  const horner = page.getByRole('button', { name: /Dou••• H\./ });
  const patel = page.getByRole('button', { name: /Alex Patel/ });
  await expect(horner).toBeVisible();
  await expect(patel).toHaveCount(0);
  await confirmBreakGlass(page);
  for (const name of ['Doug Horner', 'Alex Patel']) {
    await page.getByRole('button', { name: new RegExp(name) }).click();
    const card = page.getByRole('dialog', { name });
    await expect(
      card.getByText(name.toLowerCase().replace(' ', '.') + '@example.com')
    ).toBeVisible();
    await card.getByRole('button', { name: 'Back to results' }).click();
  }
  await page.getByRole('button', { name: /Ril••• C\./ }).click();
  const outside = page.getByRole('dialog', { name: 'Ril••• C.' });
  await expect(outside).not.toContainText(
    /riley.chen@example.com|Date of birth/
  );
  await outside.getByRole('button', { name: 'Back to results' }).click();
  await page.getByRole('button', { name: 'End Break Glass' }).click();
  await expect(horner).toBeVisible();
  await expect(patel).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Ale••• P\./ })).toHaveCount(0);
});

test('the corporate card opens on request with contact details and a portrait', async ({
  page,
}) => {
  await gotoStory(page, 'records-entity-search--corporate-contact');
  const card = page.getByRole('dialog', { name: 'Darryl Philbin' });
  await expect(card).toHaveCount(0);
  await page.getByRole('button', { name: /Darryl Philbin/ }).click();
  await expect(card.getByText('Dunder Mifflin', { exact: true })).toBeVisible();
  await expect(card.getByText('darryl.philbin@example.com')).toBeVisible();
  await expectDecodedPortrait(card);
});
