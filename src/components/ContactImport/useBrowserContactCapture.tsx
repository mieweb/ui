/* global CanvasRenderingContext2D */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../Button';
import { BrowserCamera, releaseCamera } from './browserCamera';
import {
  browserCameraLabels,
  type BrowserCameraLabels,
} from './browserCameraLabels';
import type {
  ContactCaptureAdapter,
  ScanMode,
  ScanResult,
} from './contactDraft';

interface CameraScan {
  mode: ScanMode;
  locale: string;
  stream: Promise<MediaStream>;
  stopCamera: () => void;
  readCard: (
    canvas: HTMLCanvasElement,
    context: CanvasRenderingContext2D
  ) => Promise<string>;
  cancel: () => void;
  fail: (error: unknown) => void;
  captured: (value: string) => void;
}

function CameraPreview({
  scan,
  labels,
  actionContainer,
}: {
  scan: CameraScan;
  labels?: BrowserCameraLabels;
  actionContainer: HTMLElement;
}) {
  const copy = labels ?? browserCameraLabels(scan.locale);
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [readingCard, setReadingCard] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const isCard = scan.mode === 'businessCard';
  useEffect(() => {
    cancel.current?.focus({ preventScroll: true });
    const preview = video.current!;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function start() {
      const media = await scan.stream;
      if (!active) return;
      preview.srcObject = media;
      await preview.play();
      if (!active) return;
      setReady(true);
      if (scan.mode === 'businessCard') return;
      const { createBarcodeReader } =
        await import('./browserContactRecognition');
      if (!active) return;
      const read = createBarcodeReader(scan.mode);
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('SCAN_UNAVAILABLE');
      const detect = () => {
        if (!active) return;
        try {
          if (drawFrame(preview, canvas, context)) {
            const value = read(
              context.getImageData(0, 0, canvas.width, canvas.height)
            );
            if (value) {
              scan.captured(value);
              return;
            }
          }
          timer = setTimeout(detect, 250);
        } catch (error) {
          scan.fail(error);
        }
      };
      detect();
    }
    void start().catch((error) => {
      if (active) scan.fail(error);
    });
    return () => {
      active = false;
      clearTimeout(timer);
      preview.srcObject = null;
    };
  }, [scan]);

  async function captureCard() {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context || !video.current)
      return scan.fail(new Error('SCAN_UNAVAILABLE'));
    setReadingCard(true);
    try {
      if (!drawFrame(video.current, canvas, context))
        throw new Error('SCAN_EMPTY');
      scan.stopCamera();
      const text = await scan.readCard(canvas, context);
      if (!text) throw new Error('SCAN_EMPTY');
      scan.captured(text);
    } catch (error) {
      scan.fail(error);
    }
  }

  return (
    <section className="grid gap-3" aria-label={copy.cameraPreview}>
      <p role="status">
        {readingCard
          ? copy.readingCard
          : isCard
            ? copy.cameraGuideCard
            : scan.mode === 'qr'
              ? copy.cameraGuideQr
              : copy.cameraGuideLicense}
      </p>
      <video
        ref={video}
        aria-label={copy.cameraPreview}
        autoPlay
        muted
        playsInline
        className="max-h-[38dvh] w-full rounded-lg bg-black object-contain"
      />
      {createPortal(
        <>
          {isCard && (
            <Button
              type="button"
              onClick={captureCard}
              disabled={!ready || readingCard}
            >
              {copy.captureCard}
            </Button>
          )}
          <Button
            ref={cancel}
            type="button"
            variant="outline"
            onClick={scan.cancel}
          >
            {copy.cancelScan}
          </Button>
        </>,
        actionContainer
      )}
    </section>
  );
}

function drawFrame(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D
) {
  if (!video.videoWidth || !video.videoHeight || video.readyState < 2)
    return false;
  const scale = Math.min(
    1,
    1920 / Math.max(video.videoWidth, video.videoHeight)
  );
  const width = Math.round(video.videoWidth * scale);
  const height = Math.round(video.videoHeight * scale);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  context.drawImage(video, 0, 0, width, height);
  return true;
}

/** Browser fallback for ContactImportDialog. Only explicit actions acquire the camera. */
export function useBrowserContactCapture({
  enabled,
  labels,
  actionContainer,
  ocrAssetRoot,
}: {
  enabled: boolean;
  actionContainer: HTMLElement | null;
  ocrAssetRoot?: string;
  labels?: BrowserCameraLabels;
}) {
  const camera = useMemo(() => new BrowserCamera(ocrAssetRoot), [ocrAssetRoot]);
  const [scan, setScan] = useState<CameraScan>();
  const current = useRef<CameraScan | undefined>(undefined);
  const start = useCallback(
    (
      mode: ScanMode,
      locale: string,
      signal?: AbortSignal
    ): Promise<ScanResult> => {
      if (signal?.aborted) return Promise.resolve({ status: 'cancelled' });
      if (camera.capabilities[mode] !== 'available')
        return Promise.reject(new Error('SCAN_UNAVAILABLE'));
      current.current?.cancel();
      return new Promise<ScanResult>((resolve, reject) => {
        const controller = new AbortController();
        let stream: MediaStream | undefined;
        const finish = (result?: ScanResult, error?: unknown) => {
          if (controller.signal.aborted) return;
          controller.abort();
          signal?.removeEventListener('abort', session.cancel);
          stopCamera();
          current.current = undefined;
          setScan(undefined);
          if (result) resolve(result);
          else reject(error);
        };
        const ended = () => finish(undefined, new Error('SCAN_UNAVAILABLE'));
        const stopCamera = () => {
          if (!stream) return;
          stream
            .getTracks()
            .forEach((track) => track.removeEventListener('ended', ended));
          releaseCamera(stream);
          stream = undefined;
        };
        const session: CameraScan = {
          mode,
          readCard: (canvas, context) =>
            camera.readCard(canvas, context, locale, controller.signal),
          stopCamera,
          locale,
          stream: camera.acquire(controller.signal),
          cancel: () => finish({ status: 'cancelled' }),
          fail: (error) => finish(undefined, error),
          captured: (value) =>
            finish({
              status: 'captured',
              kind: mode === 'businessCard' ? 'text' : 'barcode',
              value,
            }),
        };
        current.current = session;
        signal?.addEventListener('abort', session.cancel, { once: true });
        setScan(session);
        void session.stream.then((media) => {
          if (controller.signal.aborted) {
            releaseCamera(media);
            return;
          }
          stream = media;
          const tracks = media.getVideoTracks();
          if (tracks.every((track) => track.readyState !== 'live')) {
            ended();
            return;
          }
          tracks.forEach((track) => track.addEventListener('ended', ended));
        }, session.fail);
      });
    },
    [camera]
  );

  const adapter = useMemo<ContactCaptureAdapter>(
    () => ({
      get capabilities() {
        return camera.capabilities;
      },
      observeCapabilities: camera.observe,
      requestCameraAccess: camera.requestAccess,
      scan: start,
    }),
    [camera, start]
  );
  useEffect(() => {
    if (!enabled) return;
    const stopWatching = camera.watch();
    return () => {
      current.current?.cancel();
      stopWatching();
    };
  }, [camera, enabled]);
  return {
    adapter,
    preview:
      scan && actionContainer ? (
        <CameraPreview
          scan={scan}
          labels={labels}
          actionContainer={actionContainer}
        />
      ) : null,
  };
}
