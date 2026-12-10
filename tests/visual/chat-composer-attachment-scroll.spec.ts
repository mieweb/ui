import { expect, test } from '@playwright/test';
import { gotoStory } from './helpers';

test('portrait attachments scroll without hiding the input or send button at 320px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await gotoStory(page, 'chat-chatcomposer--capture-menu');
  const composer = page.locator('[data-slot="chat-composer"]');
  await composer.evaluate((el) => {
    const host = el.parentElement!;
    host.style.height = '568px';
    host.style.overflow = 'hidden';
  });
  const files = Array.from({ length: 6 }, (_, index) => ({
    name: `page-${index}.svg`,
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="240"><rect width="160" height="240" fill="blue"/></svg>'
    ),
  }));
  await composer
    .locator('input[type="file"][multiple]')
    .first()
    .setInputFiles(files);
  const attachments = composer.locator(
    '[data-slot="chat-composer-attachments"]'
  );
  await expect(
    attachments.locator('[data-slot="attachment-preview"]')
  ).toHaveCount(6);
  await expect
    .poll(() => attachments.evaluate((el) => el.scrollHeight > el.clientHeight))
    .toBe(true);
  await expect
    .poll(async () => (await attachments.boundingBox())!.height)
    .toBeLessThanOrEqual(226);
  const input = page.getByRole('textbox', { name: 'Message input' });
  await input.fill('Send these pages');
  for (const control of [
    input,
    page.getByRole('button', { name: 'Send message', exact: true }),
  ]) {
    await expect(control).toBeInViewport();
  }
  await attachments.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect
    .poll(() => attachments.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
});
