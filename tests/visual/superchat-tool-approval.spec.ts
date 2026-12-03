import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectDocumentDirection, gotoStory } from './helpers';

// SuperChat's tool approval and reasoning: a thinking pill and a group of
// tool calls inside an agent's width-limited bubble, while the calls wait for
// approval and once they've run. Times are fixed in the fixtures, so the
// locale and zone fix how they print.
test.use({ locale: 'en-US', timezoneId: 'UTC' });

const STORY = 'superchat-inbox--tool-approval-and-thinking';
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 960, height: 860 };

const variants = [
  ['', DESKTOP, ''],
  ['-dark', DESKTOP, 'theme:dark'],
  ['-phone', PHONE, ''],
  ['-phone-dark', PHONE, 'theme:dark'],
  ['-rtl', DESKTOP, 'direction:rtl'],
] as const;

/** Opens the conversation (a phone starts on the list) once its calls wait. */
async function openPendingTurn(page: Page) {
  const conversation = page.getByRole('button', { name: /Jordan Lee/ });
  if (await conversation.isVisible()) await conversation.click();
  const thread = page.getByRole('log', { name: 'Messages' });
  await expect(thread).toBeVisible({ timeout: 15000 });
  await expect(thread.getByRole('button', { name: 'Allow once' })).toHaveCount(
    2
  );
  await page.evaluate(() => document.fonts.ready);
  return thread;
}

/** The group and reasoning pill stay inside their bubble and the page. */
async function expectContained(page: Page, thread: Locator) {
  const group = thread.locator('[data-slot="ai-tool-call-group"]');
  const bubble = group.locator(
    'xpath=ancestor::*[@data-slot="superchat-bubble"][1]'
  );
  const thinking = bubble.locator('[data-slot="ai-message-thinking"]');
  const bubbleBox = (await bubble.boundingBox())!;
  for (const part of [group, thinking]) {
    const box = (await part.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(bubbleBox.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(
      bubbleBox.x + bubbleBox.width + 1
    );
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);
  return { bubble, thinking };
}

test.describe('Visual Regression Tests - SuperChat tool approval', () => {
  for (const [name, viewport, globals] of variants) {
    test(`SuperChat - Tool approval & thinking${name}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await gotoStory(page, STORY, { globals });
      await expectDocumentDirection(page, name === '-rtl' ? 'rtl' : 'ltr');

      const thread = await openPendingTurn(page);
      const { bubble, thinking } = await expectContained(page, thread);
      // Reasoning folds once the calls follow it.
      await expect(
        thinking.getByRole('button', { name: /Thought/ })
      ).toHaveAttribute('aria-expanded', 'false');

      if (name === '-rtl') {
        // The page mirrors: the agent's bubble sits on the thread's right.
        const [bubbleBox, threadBox] = await Promise.all([
          bubble.boundingBox(),
          thread.boundingBox(),
        ]);
        expect(bubbleBox!.x + bubbleBox!.width / 2).toBeGreaterThan(
          threadBox!.x + threadBox!.width / 2
        );
        expect(
          await bubble.evaluate((el) => getComputedStyle(el).direction)
        ).toBe('rtl');
        // The English reasoning keeps its own direction inside it.
        await thinking.getByRole('button', { name: /Thought/ }).click();
        const reasoning = thinking.getByText(/I need the latest lab panel/);
        expect(
          await reasoning.evaluate((el) => getComputedStyle(el).direction)
        ).toBe('ltr');
        await thinking.getByRole('button', { name: /Thought/ }).click();
      }

      await expect(page).toHaveScreenshot(
        `superchat-tool-approval-pending${name}.png`
      );

      // Approve both: the group folds to its summary and the answer follows.
      for (let i = 0; i < 2; i += 1) {
        await thread
          .getByRole('button', { name: 'Allow once' })
          .first()
          .click();
      }
      await expect(
        thread.getByRole('button', { name: /Used 2 tools/ })
      ).toBeVisible();
      await expect(thread.getByText(/Labs are within range/)).toBeVisible();
      await expectContained(page, thread);

      await expect(page).toHaveScreenshot(
        `superchat-tool-approval-settled${name}.png`
      );
    });
  }
});
