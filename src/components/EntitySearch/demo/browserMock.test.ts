import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  resetHandlers: vi.fn(),
  setupWorker: vi.fn(),
  createDirectoryHandlers: vi.fn(() => []),
}));
vi.mock('msw/browser', () => ({ setupWorker: mocks.setupWorker }));
vi.mock('./directoryHandlers', () => ({
  createDirectoryHandlers: mocks.createDirectoryHandlers,
}));

const workerUrl = new URL(
  '/mockServiceWorker.js?directory-preview',
  window.location.href
).href;
const serviceWorkers = Object.assign(new globalThis.EventTarget(), {
  controller: null as { scriptURL: string } | null,
  getRegistrations: vi.fn(),
});

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  window.history.replaceState({}, '', '/iframe.html?id=example');
  serviceWorkers.controller = null;
  serviceWorkers.getRegistrations.mockResolvedValue([]);
  mocks.setupWorker.mockReturnValue(mocks);
  mocks.start.mockImplementation(async () => {
    serviceWorkers.controller = {
      scriptURL: new URL(
        'mockServiceWorker.js?directory-preview',
        document.baseURI
      ).href,
    };
  });
  vi.stubGlobal('navigator', { serviceWorker: serviceWorkers });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
});

it.each(['/iframe.html', '/iframe', '/storybook/iframe'])(
  'scopes the mock to the actual preview path %s without query or hash',
  async (path) => {
    window.history.replaceState({}, '', `${path}?id=example#preview`);
    const { directoryMockLoader } = await import('./browserMock');
    await directoryMockLoader()();
    expect(mocks.start).toHaveBeenCalledWith({
      serviceWorker: {
        url: new URL('mockServiceWorker.js?directory-preview', document.baseURI)
          .href,
        options: { scope: new URL(path, window.location.href).href },
      },
      onUnhandledRequest: 'bypass',
      quiet: true,
    });
    expect(mocks.resetHandlers).toHaveBeenCalledOnce();
  }
);

it('retires only obsolete registrations for the directory worker', async () => {
  window.history.replaceState({}, '', '/iframe?id=example');
  const stale = {
    scope: new URL('/iframe.html', window.location.href).href,
    active: { scriptURL: workerUrl },
    unregister: vi.fn().mockResolvedValue(true),
  };
  const current = {
    ...stale,
    scope: new URL('/iframe', window.location.href).href,
    unregister: vi.fn(),
  };
  const root = {
    ...stale,
    scope: new URL('/', window.location.href).href,
    active: { scriptURL: new URL('/ozwell-model-sw.js', workerUrl).href },
    unregister: vi.fn(),
  };
  serviceWorkers.getRegistrations.mockResolvedValue([stale, current, root]);
  const { directoryMockLoader } = await import('./browserMock');
  await directoryMockLoader()();
  expect(stale.unregister).toHaveBeenCalledOnce();
  expect(current.unregister).not.toHaveBeenCalled();
  expect(root.unregister).not.toHaveBeenCalled();
});

it('shares startup and waits for preview control before installing handlers', async () => {
  mocks.start.mockResolvedValue(undefined);
  const { directoryMockLoader } = await import('./browserMock');
  const first = directoryMockLoader()();
  const second = directoryMockLoader()();
  await vi.waitFor(() => expect(mocks.start).toHaveBeenCalledOnce());
  expect(mocks.resetHandlers).not.toHaveBeenCalled();
  serviceWorkers.controller = { scriptURL: workerUrl };
  serviceWorkers.dispatchEvent(new Event('controllerchange'));
  await Promise.all([first, second]);
  expect(mocks.setupWorker).toHaveBeenCalledOnce();
  expect(mocks.resetHandlers).toHaveBeenCalledTimes(2);
});

it('waits for MSW fallback startup when the service-worker API is absent', async () => {
  vi.stubGlobal('navigator', {});
  let finish!: () => void;
  mocks.start.mockReturnValue(
    new Promise<void>((resolve) => (finish = resolve))
  );
  const { directoryMockLoader } = await import('./browserMock');
  const ready = directoryMockLoader()();
  await vi.waitFor(() => expect(mocks.start).toHaveBeenCalledOnce());
  expect(mocks.resetHandlers).not.toHaveBeenCalled();
  finish();
  await ready;
  expect(mocks.resetHandlers).toHaveBeenCalledOnce();
  expect(serviceWorkers.getRegistrations).not.toHaveBeenCalled();
});

it('reports registration failures and retains the failure until reload', async () => {
  const cause = new Error('Registration denied');
  mocks.start.mockRejectedValue(cause);
  const { directoryMockLoader } = await import('./browserMock');
  await expect(directoryMockLoader()()).rejects.toMatchObject({
    message: expect.stringContaining('Registration denied'),
    cause,
  });
  await expect(directoryMockLoader()()).rejects.toThrow('directory mock');
  expect(mocks.start).toHaveBeenCalledOnce();
  expect(mocks.stop).toHaveBeenCalledOnce();
  expect(mocks.resetHandlers).not.toHaveBeenCalled();
});

it.each(['registrations', 'startup', 'control'])(
  'bounds a pending %s and stops the worker',
  async (stage) => {
    vi.useFakeTimers();
    let finish!: () => void;
    mocks.start.mockImplementation(
      () => new Promise<void>((resolve) => (finish = resolve))
    );
    if (stage === 'registrations')
      serviceWorkers.getRegistrations.mockReturnValue(new Promise(() => {}));
    const phase =
      stage === 'registrations'
        ? 'reading service-worker registrations'
        : stage === 'startup'
          ? 'waiting for MSW registration, activation and handshake'
          : 'waiting for the directory worker to control the preview';
    const { directoryMockLoader } = await import('./browserMock');
    const failure = expect(directoryMockLoader()()).rejects.toMatchObject({
      message: expect.stringContaining(
        `while ${phase}. Preview controller: none.`
      ),
      cause: expect.objectContaining({
        message: `Timed out after 10 seconds while ${phase}.`,
      }),
    });
    await vi.advanceTimersByTimeAsync(0);
    if (stage === 'control') {
      finish();
      await vi.advanceTimersByTimeAsync(0);
    }
    await vi.advanceTimersByTimeAsync(10_000);
    await failure;
    expect(mocks.stop).toHaveBeenCalledOnce();
    expect(mocks.resetHandlers).not.toHaveBeenCalled();
    if (stage === 'startup') {
      finish();
      await vi.advanceTimersByTimeAsync(0);
      expect(mocks.stop).toHaveBeenCalledTimes(2);
    }
    expect(vi.getTimerCount()).toBe(0);
  }
);

it('never registers a directory worker at the origin root', async () => {
  window.history.replaceState({}, '', '/');
  const { directoryMockLoader } = await import('./browserMock');
  await expect(directoryMockLoader()()).rejects.toThrow('Storybook preview');
  expect(mocks.start).not.toHaveBeenCalled();
});
