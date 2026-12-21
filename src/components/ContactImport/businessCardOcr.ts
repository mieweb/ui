/* global ImageData */
// Ambient types for tesseract-wasm, so projects that typecheck this source
// directly (DataVis's local-ui build) see them too. An `import` can't load
// them: the file declares an ambient module rather than being one.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../types/tesseract-wasm.d.ts" />
/** Only advertise local OCR when the host has published its same-origin assets. */
export function canUseBusinessCardOcr(assetRoot?: string): boolean {
  if (
    !assetRoot ||
    typeof Worker === 'undefined' ||
    typeof WebAssembly === 'undefined'
  ) {
    return false;
  }
  try {
    return (
      new URL(assetRoot, document.baseURI).origin === window.location.origin
    );
  } catch {
    return false;
  }
}

/** Read one user-selected frame in a disposable worker. Only static resources are fetched. */
export async function readBusinessCardText(
  image: ImageData,
  locale: string,
  signal: AbortSignal,
  assetRoot: string
): Promise<string> {
  if (!canUseBusinessCardOcr(assetRoot)) throw new Error('SCAN_UNAVAILABLE');
  const root = new URL(assetRoot.replace(/\/?$/, '/'), document.baseURI);
  const language = /^ar(?:-|$)/i.test(locale) ? 'ara' : 'eng';
  const [{ OCRClient }, model] = await Promise.all([
    import('tesseract-wasm'),
    fetch(new URL(language + '.traineddata', root), { signal }).then(
      (response) => {
        if (!response.ok) throw new Error('SCAN_UNAVAILABLE');
        return response.arrayBuffer();
      }
    ),
  ]);
  if (signal.aborted) throw signal.reason ?? new Error('SCAN_CANCELLED');
  const workerURL = new URL('tesseract-worker.js', root).href;
  const worker = new Worker(workerURL);
  const client = new OCRClient({ workerURL, createWorker: () => worker });
  let rejectFailure: (reason: unknown) => void;
  const failed = new Promise<never>((_, reject) => {
    rejectFailure = reject;
  });
  const cancel = () => rejectFailure(signal.reason);
  const unavailable = () => rejectFailure(new Error('SCAN_UNAVAILABLE'));
  signal.addEventListener('abort', cancel, { once: true });
  worker.addEventListener('error', unavailable);
  try {
    const recognize = async () => {
      await client.loadModel(model);
      await client.loadImage(image);
      return (await client.getText()).trim();
    };
    return await Promise.race([recognize(), failed]);
  } finally {
    signal.removeEventListener('abort', cancel);
    worker.removeEventListener('error', unavailable);
    await client.destroy();
  }
}
