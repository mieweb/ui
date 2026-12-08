import { setupWorker } from 'msw/browser';
import {
  createDirectoryHandlers,
  type DirectoryMockOptions,
} from './directoryHandlers';

let worker: ReturnType<typeof setupWorker>;
let ready: Promise<unknown>;

// Storybook can reuse a preview document with session replay already running.
// Apply the mask before render, including dialogs portaled outside the canvas.
export function protectContactPreview() {
  document.body.setAttribute('data-clarity-mask', 'true');
  const replay = window as Window & { clarity?: (command: 'stop') => void };
  replay.clarity?.('stop');
  return {};
}

export function directoryMockLoader(options?: DirectoryMockOptions) {
  return async () => {
    if (!worker) {
      worker = setupWorker();
      ready = worker.start({
        serviceWorker: {
          url: new URL('mockServiceWorker.js', document.baseURI).href,
        },
        onUnhandledRequest: 'bypass',
        quiet: true,
      });
    }
    await ready;
    worker.resetHandlers(...createDirectoryHandlers(options));
    return {};
  };
}
