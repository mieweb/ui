import { expect, test, type Page } from '@playwright/test';
import { expectDocumentDirection, gotoStory } from './helpers';

// SuperChat's references plugin: links to people and tickets drawn as
// ReferenceChips inside message bubbles. Times are fixed in the fixtures, so
// the locale and zone fix how they print.
test.use({ locale: 'en-US', timezoneId: 'UTC' });

const STORY = 'superchat-superchat-panel--references';
const PHONE = { width: 390, height: 844 };

const variants = [
  ['', ''],
  ['-dark', 'theme:dark'],
  ['-rtl', 'direction:rtl'],
] as const;

/** The thread once its chips have rendered and fonts settled. */
async function openThread(page: Page, name: string, globals: string) {
  await gotoStory(page, STORY, { globals });
  await expectDocumentDirection(page, name === '-rtl' ? 'rtl' : 'ltr');
  const thread = page.getByRole('log', { name: 'Messages' });
  await expect(thread).toBeVisible({ timeout: 15000 });
  // Each sample person and ticket appears as a chip; "the wiki" is an ordinary link.
  await expect(thread.locator("[data-reference-kind='person']")).toHaveCount(4);
  await expect(thread.locator("[data-reference-kind='ticket']")).toHaveCount(3);
  await expect(
    thread.getByRole('link', { name: 'the wiki' })
  ).not.toHaveAttribute('data-slot', 'reference-chip');
  await page.evaluate(() => document.fonts.ready);
  return thread;
}

const chip = (page: Page, label: string) =>
  page.locator("[data-slot='reference-chip']", { hasText: label });

test.describe('Visual Regression Tests - SuperChat references', () => {
  test('sends each linked mention once and addresses both people', async ({
    page,
  }) => {
    await gotoStory(page, STORY);
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.fill('Please review @');
    const people = page.getByRole('listbox', { name: 'People' });
    const names = ['Ann Lee', 'Ann-Marie Jones', 'Raj Patel', 'Sofía Martínez'];
    await expect(people.getByRole('option')).toHaveCount(names.length);
    for (const name of names) {
      await expect(
        people.getByRole('option', { name: `@${name}`, exact: true })
      ).toBeVisible();
    }
    await people.getByRole('option', { name: /Ann Lee/ }).click();
    const personDraft = 'Please review [@Ann Lee](/people/u-ann) ';
    await expect(input).toHaveValue(personDraft);

    await input.pressSequentially('with @Mart');
    await people.getByRole('option', { name: '@Sofía Martínez' }).click();
    const peopleDraft = `${personDraft}with [@Sofía Martínez](/people/u-sofia) `;
    await expect(input).toHaveValue(peopleDraft);

    await input.pressSequentially('#');
    const tickets = page.getByRole('listbox', { name: 'Tickets' });
    const keys = ['TH-12', 'TH-15', 'TH-21'];
    await expect(tickets.getByRole('option')).toHaveCount(keys.length);
    for (const key of keys) {
      await expect(
        tickets.getByRole('option', { name: new RegExp(key) })
      ).toBeVisible();
    }
    await input.pressSequentially('login');
    const ticketLabel = 'TH-12: Fix login on phones';
    await expect(tickets.getByRole('option')).toHaveCount(1);
    await expect(tickets.getByRole('option', { name: /TH-12/ })).toBeVisible();
    await input.press('Enter');
    await expect(input).toHaveValue(
      `${peopleDraft}[${ticketLabel}](/tickets/t-12) `
    );

    await page
      .getByRole('button', { name: 'Send message', exact: true })
      .click();
    const sent = page
      .getByRole('log', { name: 'Messages' })
      .getByRole('article')
      .filter({ hasText: 'Please review' });
    const personChip = sent.getByRole('link', { name: '@Ann Lee' });
    await expect(personChip).toHaveAttribute('data-reference-kind', 'person');
    await expect(personChip).toHaveAttribute('href', '/people/u-ann');
    await expect(
      sent.getByRole('link', { name: '@Sofía Martínez' })
    ).toHaveAttribute('href', '/people/u-sofia');
    const ticketChip = sent.getByRole('link', { name: ticketLabel });
    await expect(ticketChip).toHaveAttribute('data-reference-kind', 'ticket');
    await expect(ticketChip).toHaveAttribute('href', '/tickets/t-12');
    await expect(
      sent.locator('[data-slot="superchat-message-label"]')
    ).toHaveText(
      /Mentions\s+@Ann Lee, @Sofía Martínez, TH-12: Fix login on phones\s*Recipients\s+Ann Lee, Sofía Martínez$/
    );
  });

  for (const [name, globals] of variants) {
    test(`SuperChat - References${name}`, async ({ page }) => {
      await openThread(page, name, globals);

      // A person chip: its label keeps its own direction ("@Ann Lee" stays
      // LTR), and its avatar leads it in the direction of the text around it.
      // Message bodies are dir="auto", so this English message stays LTR even
      // in an RTL page: the bubble mirrors, the sentence and chip don't.
      const ann = chip(page, '@Ann Lee');
      const label = ann.locator('span[dir="auto"]');
      expect(await label.evaluate((el) => getComputedStyle(el).direction)).toBe(
        'ltr'
      );
      const textDirection = await ann.evaluate(
        (el) => getComputedStyle(el.parentElement!).direction
      );
      expect(textDirection).toBe('ltr');
      const [iconBox, labelBox] = await Promise.all([
        ann.locator('span').first().boundingBox(),
        label.boundingBox(),
      ]);
      expect(iconBox!.x).toBeLessThan(labelBox!.x);
      if (name === '-rtl') {
        // The page is mirrored: Ann's own message sits on the left.
        const bubble = ann.locator(
          'xpath=ancestor::*[@data-slot="superchat-bubble"][1]'
        );
        expect(
          await bubble.evaluate((el) => getComputedStyle(el).direction)
        ).toBe('rtl');
      }

      // Chips sit on the text's baseline, level with the words around them.
      expect(
        await ann.evaluate((el) => getComputedStyle(el).verticalAlign)
      ).toBe('baseline');

      // The chip's text and fill differ, so it reads in every theme.
      const { color, background } = await ann.evaluate((el) => ({
        color: getComputedStyle(el).color,
        background: getComputedStyle(el).backgroundColor,
      }));
      expect(color).not.toBe(background);

      await expect(page).toHaveScreenshot(`superchat-references${name}.png`);
    });
  }

  test('SuperChat - References long label on a phone', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await openThread(page, '', '');

    // The long ticket's chip stays inside its message bubble and the label
    // ellipsises instead of widening the bubble or the page.
    const ticket = chip(page, 'TH-21');
    await ticket.scrollIntoViewIfNeeded();
    const bubble = ticket.locator(
      'xpath=ancestor::*[@data-slot="superchat-bubble"][1]'
    );
    const [ticketBox, bubbleBox] = await Promise.all([
      ticket.boundingBox(),
      bubble.boundingBox(),
    ]);
    expect(ticketBox!.x).toBeGreaterThanOrEqual(bubbleBox!.x - 1);
    expect(ticketBox!.x + ticketBox!.width).toBeLessThanOrEqual(
      bubbleBox!.x + bubbleBox!.width + 1
    );
    const { textOverflow, clipped } = await ticket
      .locator('span[dir="auto"]')
      .evaluate((el) => ({
        textOverflow: getComputedStyle(el).textOverflow,
        clipped: el.scrollWidth > el.clientWidth,
      }));
    expect(textOverflow).toBe('ellipsis');
    expect(clipped).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true);

    await expect(page).toHaveScreenshot('superchat-references-phone.png');
  });
});
