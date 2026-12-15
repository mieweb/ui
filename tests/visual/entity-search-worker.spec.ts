import { createServer, request } from 'node:http';
import type { Duplex } from 'node:stream';
import { expect, test as base, type FrameLocator } from '@playwright/test';
import { gotoStory } from './helpers';

// Only forward an HTTP origin-form path, never a caller-selected destination.
function isPreviewPath(path: string | undefined): path is string {
  return (
    !!path?.startsWith('/') && !path.startsWith('//') && !path.includes('\\')
  );
}

async function waitForPreviewStory(preview: FrameLocator, storyId: string) {
  await expect
    .poll(() =>
      preview.locator('body').evaluate((_body, id) => {
        const host = window as Window & {
          __STORYBOOK_ADDONS_CHANNEL__?: {
            last(
              event: string
            ): { storyId: string; status: string }[] | undefined;
          };
        };
        const finished =
          host.__STORYBOOK_ADDONS_CHANNEL__?.last('storyFinished')?.[0];
        return finished?.storyId === id && finished.status === 'success';
      }, storyId)
    )
    .toBe(true);
}

const test = base.extend<{
  previewServer: { origin: string; missingWorker: boolean };
}>({
  previewServer: async ({ baseURL }, use) => {
    if (!baseURL) throw new Error('Missing Storybook base URL');
    const storybook = new URL(baseURL);
    const preview = { origin: '', missingWorker: false };
    const sockets = new Set<Duplex>();
    // Use a real HTTP redirect: Playwright routes cannot intercept requests
    // handled by the root model-cache worker or service-worker script loading.
    const server = createServer((incoming, outgoing) => {
      const path = incoming.url;
      if (!isPreviewPath(path)) {
        outgoing.writeHead(400).end();
        return;
      }
      const [pathname] = path.split('?', 1);
      const search = path.slice(pathname.length);
      if (pathname === '/iframe.html') {
        outgoing.writeHead(308, { location: `/iframe${search}` });
        outgoing.end();
        return;
      }
      if (preview.missingWorker && pathname === '/mockServiceWorker.js') {
        outgoing.writeHead(404);
        outgoing.end('Missing worker');
        return;
      }
      const forwarded = request(
        storybook,
        {
          path: pathname === '/iframe' ? `/iframe.html${search}` : path,
          method: incoming.method,
          headers: { ...incoming.headers, host: storybook.host },
        },
        (response) => {
          outgoing.writeHead(response.statusCode!, response.headers);
          response.pipe(outgoing);
        }
      );
      forwarded.on('error', (error) => {
        outgoing.writeHead(502);
        outgoing.end(error.message);
      });
      incoming.pipe(forwarded);
    });
    server.on('upgrade', (incoming, socket, head) => {
      const path = incoming.url;
      if (!isPreviewPath(path)) {
        socket.destroy();
        return;
      }
      const forwarded = request(storybook, {
        path,
        headers: { ...incoming.headers, host: storybook.host },
      });
      sockets.add(socket);
      forwarded.on('upgrade', (response, upstream, upstreamHead) => {
        sockets.add(upstream);
        socket.write('HTTP/1.1 101 Switching Protocols\r\n');
        for (let index = 0; index < response.rawHeaders.length; index += 2) {
          socket.write(
            `${response.rawHeaders[index]}: ${response.rawHeaders[index + 1]}\r\n`
          );
        }
        socket.write('\r\n');
        if (head.length) upstream.write(head);
        if (upstreamHead.length) socket.write(upstreamHead);
        socket.pipe(upstream).pipe(socket);
        socket.on('error', () => upstream.destroy());
        upstream.on('error', () => socket.destroy());
      });
      forwarded.on('error', () => socket.destroy());
      forwarded.end();
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve)
    );
    const address = server.address();
    if (!address || typeof address === 'string')
      throw new Error('Missing preview address');
    preview.origin = `http://127.0.0.1:${address.port}`;
    try {
      await use(preview);
    } finally {
      for (const socket of sockets) socket.destroy();
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      );
    }
  },
});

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

for (const staleRegistration of [false, true]) {
  test(`redirected preview loads remote results, reloads, and switches stories with${staleRegistration ? '' : 'out'} an obsolete registration`, async ({
    page,
    previewServer,
  }) => {
    const responses: { status: number; mocked: boolean; url: string }[] = [];
    const errors: string[] = [];
    page.on('response', (response) => {
      if (response.url().includes('/api/entity-search/'))
        responses.push({
          status: response.status(),
          mocked: response.fromServiceWorker(),
          url: response.url(),
        });
    });
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(previewServer.origin);
    await page.evaluate(async (stale) => {
      await navigator.serviceWorker.register('/ozwell-model-sw.js');
      await navigator.serviceWorker.ready;
      if (stale) {
        const registration = await navigator.serviceWorker.register(
          '/mockServiceWorker.js?directory-preview',
          { scope: '/iframe.html' }
        );
        const worker =
          registration.installing ??
          registration.waiting ??
          registration.active;
        if (worker && worker.state !== 'activated') {
          await new Promise<void>((resolve) => {
            worker.addEventListener('statechange', () => {
              if (worker.state === 'activated') resolve();
            });
          });
        }
      }
    }, staleRegistration);
    await page.goto(
      `${previewServer.origin}/?path=/story/records-entity-search--web-ehr`
    );
    const preview = page.frameLocator('#storybook-preview-iframe');
    await expect
      .poll(() =>
        page
          .frames()
          .find((frame) => frame.name() === 'storybook-preview-iframe')
          ?.url()
      )
      .toMatch(/\/iframe\?/);
    await expect(
      preview.getByText('34 results', { exact: true })
    ).toBeVisible();
    await waitForPreviewStory(preview, 'records-entity-search--web-ehr');
    await page.reload();
    await expect(
      preview.getByText('34 results', { exact: true })
    ).toBeVisible();
    await waitForPreviewStory(preview, 'records-entity-search--web-ehr');

    for (const { storyId, name, component } of [
      {
        storyId: 'records-entity-search-device--connected-device',
        name: 'Connected Device',
        component: /^Device contacts/,
      },
      {
        storyId: 'records-contact-import--add-contact',
        name: 'Add contact',
        component: /^ContactImport/,
      },
      {
        storyId: 'records-entity-search--web-ehr',
        name: 'Web EHR',
        component: /^EntitySearch/,
      },
    ]) {
      // Select through the manager, which owns routing. Emitting directly in
      // its iframe races the manager's still-current story selection.
      const story = page.getByRole('link', { name, exact: true });
      if (!(await story.isVisible())) {
        await page.getByRole('button', { name: component }).click();
      }
      await story.click();
      await expect(page).toHaveURL(new RegExp(`/story/${storyId}`));
      await waitForPreviewStory(preview, storyId);
      await expect(
        preview.getByText(
          storyId === 'records-entity-search--web-ehr'
            ? '34 results'
            : '12 results',
          {
            exact: true,
          }
        )
      ).toBeVisible();
    }
    const registrations = await page.evaluate(async () =>
      (await navigator.serviceWorker.getRegistrations()).map(
        (registration) => ({
          scope: registration.scope,
          script: registration.active?.scriptURL,
        })
      )
    );
    expect(registrations).toContainEqual({
      scope: new URL('/iframe', page.url()).href,
      script: new URL('/mockServiceWorker.js?directory-preview', page.url())
        .href,
    });
    expect(registrations).toContainEqual({
      scope: new URL('/', page.url()).href,
      script: new URL('/ozwell-model-sw.js', page.url()).href,
    });
    expect(
      registrations.some(({ scope }) => scope.endsWith('/iframe.html'))
    ).toBe(false);
    expect(responses.some(({ url }) => url.endsWith('/protected/search'))).toBe(
      true
    );
    expect(responses.some(({ url }) => url.endsWith('/corporate/search'))).toBe(
      true
    );
    expect(
      responses.every(({ status, mocked }) => status === 200 && mocked)
    ).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('a missing worker reports an actionable startup error instead of rendering unmocked searches', async ({
  page,
  previewServer,
}) => {
  const searches: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/entity-search/'))
      searches.push(request.url());
  });
  previewServer.missingWorker = true;
  await page.goto(
    `${previewServer.origin}/iframe.html?id=records-entity-search--web-ehr&viewMode=story`
  );
  await expect(page.locator('#error-message')).toContainText(
    'Unable to start the Storybook directory mock',
    { timeout: 15_000 }
  );
  await expect(page.locator('#error-message')).toContainText(
    'Failed to register a Service Worker'
  );
  expect(searches).toEqual([]);
});
