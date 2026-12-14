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

for (const direction of ['ltr', 'rtl']) {
  test(`preview click controls resize without dragging in ${direction}`, async ({
    page,
  }) => {
    await gotoStory(page, 'chat-chatcomposer--capture-document', {
      globals: `direction:${direction}`,
    });
    await page
      .getByRole('button', { name: 'Scan document', exact: true })
      .click();
    const preview = page.locator('[data-slot="attachment-preview"]');
    await expect(preview).toBeVisible();
    const smaller = preview.getByRole('button', {
      name: /Make preview smaller/,
    });
    const larger = preview.getByRole('button', { name: /Make preview larger/ });
    expect((await smaller.boundingBox())!.width).toBeGreaterThanOrEqual(24);
    expect((await smaller.boundingBox())!.height).toBeGreaterThanOrEqual(24);
    await larger.click();
    await expect
      .poll(async () => (await preview.boundingBox())!.width)
      .toBe(176);
    await smaller.click();
    await expect
      .poll(async () => (await preview.boundingBox())!.width)
      .toBe(160);
    for (let index = 0; index < 8; index++) await smaller.click();
    await expect
      .poll(async () => (await preview.boundingBox())!.width)
      .toBe(64);
    await larger.click();
    await expect
      .poll(async () => (await preview.boundingBox())!.width)
      .toBe(80);
    await preview.getByRole('button', { name: /\(bottom-end\)/ }).press('End');
    const maximum = (await preview.boundingBox())!.width;
    await larger.click();
    await expect
      .poll(async () => (await preview.boundingBox())!.width)
      .toBe(maximum);
    await smaller.click();
    await expect
      .poll(async () => (await preview.boundingBox())!.width)
      .toBe(maximum - 16);
    const handle = preview.getByRole('button', { name: /\(bottom-end\)/ });
    await handle.press('End');
    await handle.press(direction === 'rtl' ? 'ArrowRight' : 'ArrowLeft');
    await expect
      .poll(async () => (await preview.boundingBox())!.width)
      .toBe(maximum - 16);
  });
}
