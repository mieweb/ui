import { expect, test } from '@playwright/test';
import { gotoStory } from './helpers';

test('directory preview preserves the root model-cache worker', async ({
  page,
}) => {
  await page.goto('/');
  const rootScope = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.register(
      '/ozwell-model-sw.js'
    );
    await navigator.serviceWorker.ready;
    return registration.scope;
  });
  await gotoStory(page, 'records-entity-search--ordinary-reveal');
  await expect(page.getByText('EHR directory', { exact: true })).toBeVisible();
  const registrations = await page.evaluate(async () =>
    (await navigator.serviceWorker.getRegistrations()).map((registration) => ({
      scope: registration.scope,
      script: registration.active?.scriptURL,
    }))
  );
  expect(registrations).toContainEqual({
    scope: rootScope,
    script: new URL('/ozwell-model-sw.js', page.url()).href,
  });
  expect(registrations).toContainEqual({
    scope: new URL('/iframe.html', page.url()).href,
    script: new URL('/mockServiceWorker.js?directory-preview', page.url()).href,
  });
  await expect(page.getByText('Dou••• H.', { exact: true })).toBeVisible();
  await page.goto('/');
  await expect
    .poll(() =>
      page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)
    )
    .toBe(new URL('/ozwell-model-sw.js', page.url()).href);
});
