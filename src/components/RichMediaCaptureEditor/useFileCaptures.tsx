'use client';

/**
 * The four standard file captures — Capture image, Capture screen (still),
 * Attach files, Scan document — plus the hidden file inputs they drive.
 * Shared by CaptureDock and ChatComposer's capture ribbon (mieweb/ui#733).
 * Record audio/screen live in useRecordingCaptures: each caller decides
 * which recordings its destination can accept (a document has no audio
 * node).
 */
import * as React from 'react';
import { Camera, File as FileGlyph, MonitorUp, ScanText } from 'lucide-react';
import { useMessages } from '../../utils/messages';
import {
  captureScreenFrame,
  detectNativeDocumentScanner,
  detectSupport,
  type CaptureAction,
  type ScanDocument,
} from './captureCore';

const iconClass = 'h-4 w-4';

export interface FileCapturesOptions {
  /** Skip runtime detection and hidden inputs while the surface is inactive. */
  enabled?: boolean;
  /** Reuse a surface's existing general-purpose file picker. */
  openFilePicker?: (isCurrent: () => boolean) => void;
  /** Snapshot whether a result still belongs to the surface that started it. */
  getCaptureGuard?: (id: string) => () => boolean;
  /**
   * Receives each capture's files with a ready-to-announce status message
   * ("Attached", "Screenshot attached", "Scanned 2 page(s)").
   */
  onFiles: (files: File[], message: string) => void;
  /** Failure/cancellation announcements ("Screen capture cancelled", …). */
  onStatus: (message: string) => void;
  /**
   * Native document camera. Omit to auto-detect a Capacitor/Cordova plugin;
   * pass `null` to disable. Scan document is hidden when none is available.
   */
  scanDocument?: ScanDocument | null;
  /**
   * Called before a screen capture starts; resolve `false` to cancel. Lets
   * clinical hosts interpose a PHI notice — a shared screen can show other
   * patients' data — before the browser's picker opens (mieweb/ui#736).
   */
  confirmScreenCapture?: () => boolean | Promise<boolean>;
}

export function useFileCaptures({
  enabled = true,
  openFilePicker,
  getCaptureGuard = () => () => true,
  onFiles,
  onStatus,
  scanDocument,
  confirmScreenCapture,
}: FileCapturesOptions): {
  /** Unavailable entries keep `available: false`; filter before rendering. */
  captures: CaptureAction[];
  /** Hidden `<input type="file">` elements — render them once, anywhere. */
  inputs: React.ReactNode;
  support: ReturnType<typeof detectSupport>;
} {
  const m = useMessages();
  const imageInputRef = React.useRef<HTMLInputElement>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const imageGuard = React.useRef<() => boolean>(null);
  const fileGuard = React.useRef<() => boolean>(null);
  // Capabilities are detected after hydration: reading `navigator` in the
  // initial render would make server and client markup disagree (the server
  // sees no getDisplayMedia, a desktop browser does).
  const [support, setSupport] = React.useState<
    ReturnType<typeof detectSupport>
  >({ audio: false, screenRecording: false, screenshot: false });
  const [documentScanner, setDocumentScanner] =
    React.useState<ScanDocument | null>(null);
  React.useEffect(() => {
    if (enabled) setSupport(detectSupport());
  }, [enabled]);
  // Keep the scanner behind the action current before the user can launch it.
  React.useLayoutEffect(() => {
    setDocumentScanner(() =>
      !enabled
        ? null
        : scanDocument === undefined
          ? detectNativeDocumentScanner()
          : scanDocument
    );
  }, [enabled, scanDocument]);

  const runSafely =
    (
      id: string,
      task: (isCurrent: () => boolean) => Promise<void>,
      failure: string
    ) =>
    () => {
      const isCurrent = getCaptureGuard(id);
      if (!isCurrent()) return;
      void task(isCurrent).catch(() => {
        if (isCurrent()) onStatus(failure);
      });
    };

  const stageFiles = (
    e: React.ChangeEvent<HTMLInputElement>,
    isCurrent?: () => boolean
  ) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length && (isCurrent?.() ?? true)) onFiles(files, m('Attached'));
  };

  // Consume the guard stored when the input's capture opened the picker.
  const stageGuarded =
    (guardRef: React.RefObject<(() => boolean) | null>) =>
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const guard = guardRef.current ?? undefined;
      guardRef.current = null;
      stageFiles(event, guard);
    };

  const captures: CaptureAction[] = [
    {
      id: 'image',
      label: m('Capture image'),
      icon: <Camera className={iconClass} aria-hidden="true" />,
      run: () => {
        const isCurrent = getCaptureGuard('image');
        if (!isCurrent()) return;
        imageGuard.current = isCurrent;
        imageInputRef.current?.click();
      },
    },
    {
      id: 'screenshot',
      label: m('Capture screen'),
      icon: <MonitorUp className={iconClass} aria-hidden="true" />,
      run: runSafely(
        'screenshot',
        async (isCurrent) => {
          const confirmation = confirmScreenCapture?.();
          const confirmed =
            typeof confirmation === 'object'
              ? await confirmation
              : confirmation;
          if (!isCurrent()) return;
          if (confirmed === false) {
            onStatus(m('Screen capture cancelled'));
            return;
          }
          const file = await captureScreenFrame(isCurrent);
          if (isCurrent()) onFiles([file], m('Screenshot attached'));
        },
        m('Screen capture cancelled')
      ),
      available: support.screenshot,
    },
    {
      id: 'file',
      label: m('Attach files'),
      icon: <FileGlyph className={iconClass} aria-hidden="true" />,
      run: () => {
        const isCurrent = getCaptureGuard('file');
        if (!isCurrent()) return;
        if (openFilePicker) openFilePicker(isCurrent);
        else {
          fileGuard.current = isCurrent;
          fileInputRef.current?.click();
        }
      },
    },
    {
      id: 'document',
      label: m('Scan document'),
      icon: <ScanText className={iconClass} aria-hidden="true" />,
      run: runSafely(
        'document',
        async (isCurrent) => {
          const pages = (await documentScanner?.()) ?? [];
          if (isCurrent())
            onFiles(
              pages,
              m('Scanned {count} page(s)', { count: pages.length })
            );
        },
        m('Document scan cancelled')
      ),
      available: documentScanner != null,
    },
  ];

  const inputs = (
    <>
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={stageGuarded(imageGuard)}
      />
      {!openFilePicker && (
        <input
          ref={fileInputRef}
          type="file"
          multiple
          hidden
          onChange={stageGuarded(fileGuard)}
        />
      )}
    </>
  );

  return {
    captures: enabled ? captures : [],
    inputs: enabled ? inputs : null,
    support,
  };
}
