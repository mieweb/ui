import type { HttpHandler } from 'msw';
import { setupWorker } from 'msw/browser';
import {
  createDirectoryHandlers,
  type DirectoryMockOptions,
} from './directoryHandlers';

let worker: ReturnType<typeof setupWorker>;
let ready: Promise<unknown>;

async function startDirectoryWorker() {
  const url = new URL(
    'mockServiceWorker.js?directory-preview',
    document.baseURI
  ).href;
  const scope = new URL(window.location.href);
  scope.search = '';
  scope.hash = '';
  if (scope.pathname === '/') {
    throw new Error(
      'The directory mock must run inside the Storybook preview.'
    );
  }

  const controller = new AbortController();
  const instance = worker;
  let phase = 'reading service-worker registrations';
  const startup = async () => {
    // MSW intercepts fetch/XHR directly when service workers are unavailable.
    const serviceWorkers =
      scope.protocol === 'file:' ? undefined : navigator.serviceWorker;
    const registrations = (await serviceWorkers?.getRegistrations()) ?? [];
    for (const registration of registrations) {
      const directoryWorker = [
        registration.active,
        registration.waiting,
        registration.installing,
      ].some((candidate) => candidate?.scriptURL === url);
      // MSW can reload an uncontrolled document when it finds an old worker.
      // Retire only this demo's obsolete scope, never another application worker.
      if (directoryWorker && registration.scope !== scope.href) {
        phase = 'retiring the obsolete directory worker';
        await registration.unregister();
      }
    }
    controller.signal.throwIfAborted();
    phase = serviceWorkers
      ? 'waiting for MSW registration, activation and handshake'
      : 'waiting for MSW browser fallback startup';
    await instance.start({
      serviceWorker: { url, options: { scope: scope.href } },
      onUnhandledRequest: 'bypass',
      quiet: true,
    });
    if (controller.signal.aborted) instance.stop();
    controller.signal.throwIfAborted();
    // An activated registration alone does not prove this preview is controlled.
    if (serviceWorkers && serviceWorkers.controller?.scriptURL !== url) {
      phase = 'waiting for the directory worker to control the preview';
      await new Promise<void>((resolve, reject) => {
        const check = () => {
          if (serviceWorkers.controller?.scriptURL === url) resolve();
        };
        serviceWorkers.addEventListener('controllerchange', check, {
          signal: controller.signal,
        });
        controller.signal.addEventListener(
          'abort',
          () => reject(controller.signal.reason),
          { once: true }
        );
        check();
      });
    }
  };
  let timeout: number | undefined;
  try {
    await Promise.race([
      startup(),
      new Promise<never>((_, reject) => {
        timeout = window.setTimeout(
          () => reject(new Error(`Timed out after 10 seconds while ${phase}.`)),
          10_000
        );
      }),
    ]);
  } catch (cause) {
    instance.stop();
    const detail = cause instanceof Error ? cause.message : String(cause);
    const controllingScript = navigator.serviceWorker?.controller?.scriptURL;
    throw new Error(
      `Unable to start the Storybook directory mock for ${scope.href}. ${detail} ` +
        `Preview controller: ${controllingScript ?? 'none'}. ` +
        'Check the directory worker in this origin’s browser DevTools, then reload normally.',
      { cause }
    );
  } finally {
    window.clearTimeout(timeout);
    controller.abort(new Error('Directory mock startup has ended.'));
  }
}

// Storybook can reuse a preview document with session replay already running.
// Apply the mask before render, including dialogs portaled outside the canvas.
export function protectContactPreview() {
  document.body.setAttribute('data-clarity-mask', 'true');
  const replay = window as Window & { clarity?: (command: 'stop') => void };
  replay.clarity?.('stop');
  return {};
}

export function directoryMockLoader(
  options?: DirectoryMockOptions,
  registrationHandler?: () => HttpHandler
) {
  return async () => {
    if (!worker) {
      worker = setupWorker();
      // Keep a failed readiness promise until reload, rather than starting
      // competing workers when another story uses the same preview document.
      ready = startDirectoryWorker();
    }
    await ready;
    const handlers = createDirectoryHandlers(options);
    if (registrationHandler) handlers.push(registrationHandler());
    worker.resetHandlers(...handlers);
    return {};
  };
}
