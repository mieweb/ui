import { setupWorker } from 'msw/browser';
import {
  createDirectoryHandlers,
  type DirectoryMockOptions,
} from './directoryHandlers';

let worker: ReturnType<typeof setupWorker>;
let ready: Promise<unknown>;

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
