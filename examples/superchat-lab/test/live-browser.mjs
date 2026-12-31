import { chromium, expect } from '@playwright/test';
import process from 'node:process';
import { log, error } from 'node:console';

const entry = process.argv[2] ?? 'http://127.0.0.1:8080';
const browser = await chromium.launch();
const button = (page, name) => page.getByRole('button', { name, exact: true });
const actor = (page) => page.getByRole('combobox', { name: 'Act as' });

async function participant(options = {}) {
  const context = await browser.newContext({ locale: 'en-US', ...options });
  context.setDefaultTimeout(10_000);
  return context.newPage();
}

try {
  const sam = await participant();
  const alex = await participant({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await sam.goto(entry);
  await expect(actor(sam)).toHaveValue('sam');
  await button(sam, 'Hono').click();
  await button(sam, 'Share live chat').click();
  const invite = sam.getByRole('dialog');
  await invite
    .getByRole('combobox', { name: 'Invite as' })
    .selectOption('alex');
  const link = await invite
    .getByRole('textbox', { name: 'Invitation link' })
    .inputValue();
  await button(sam, 'Close').click();
  await alex.goto(link);
  await expect(actor(alex)).toHaveValue('alex');
  await expect(button(alex, 'Meteor')).toHaveAttribute('aria-pressed', 'true');

  const draft = sam.getByRole('textbox', { name: 'Message', exact: true });
  await draft.fill('I’m still typing.');
  const question = 'How about a real coffee at 10 tomorrow?';
  await button(alex.getByRole('article').first(), 'Message actions').click();
  await alex.getByRole('menuitem', { name: 'Edit message' }).click();
  await alex.getByRole('textbox', { name: 'Edit message' }).fill(question);
  await button(alex, 'Save').click();
  await expect(sam.getByText(question, { exact: true })).toBeVisible({
    timeout: 10_000,
  });
  await expect(draft).toHaveValue('I’m still typing.');

  await button(sam, 'Fastify').click();
  await expect(button(sam, 'Fastify')).toHaveAttribute('aria-pressed', 'true');
  await button(sam, 'Reconfirm').click();
  const answer = alex
    .getByRole('article')
    .filter({ hasText: 'Absolutely, I’m in!' });
  await expect(answer).toContainText('Reconfirmed', { timeout: 10_000 });
  await expect(draft).toHaveValue('I’m still typing.');
  await alex.reload();
  await expect(actor(alex)).toHaveValue('alex');
  await expect(answer).toContainText('Reconfirmed');
  log(
    'Live invite, remote edit, draft retention, reconfirmation and reload passed.'
  );
} catch (failure) {
  // Playwright navigation errors may include the private invitation fragment.
  error(failure.message.replace(/https?:\/\/\S+/g, '[URL]'));
  process.exitCode = 1;
} finally {
  await browser.close();
}
