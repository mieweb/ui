import * as React from 'react';
import { useMessages } from '../../utils/messages';
import type {
  CaptureAction,
  ScanDocument,
} from '../RichMediaCaptureEditor/captureCore';
import { useFileCaptures } from '../RichMediaCaptureEditor/useFileCaptures';
import { useRecordingCaptures } from '../RichMediaCaptureEditor/useRecordingCaptures';

export type ChatComposerCaptureAction =
  | 'record-audio'
  | 'record-screen'
  | 'image'
  | 'screenshot'
  | 'file'
  | 'document';

export interface ChatComposerCaptureRibbonOptions {
  /** Initial placement. Users can dock or undock at any time. Defaults to menu. */
  defaultMode?: 'menu' | 'docked';
  /** Which built-in actions to offer. Defaults to all supported actions. */
  actions?: readonly ChatComposerCaptureAction[];
  /** Host actions shared by the + menu and dock. Use unique IDs distinct from the built-ins. */
  extraCaptures?: readonly CaptureAction[];
  /** Omit for native discovery, or pass null to hide. Changing the adapter discards pending scans. */
  scanDocument?: ScanDocument | null;
  /** Return false to decline a screen screenshot or recording before sharing. */
  confirmScreenCapture?: () => boolean | Promise<boolean>;
}

const actionIds = [
  'record-audio',
  'record-screen',
  'image',
  'screenshot',
  'file',
  'document',
] as const satisfies readonly ChatComposerCaptureAction[];

export function useComposerCapture({
  options,
  enabled,
  addFiles,
  openFilePicker,
  fileLabel,
}: {
  options?: ChatComposerCaptureRibbonOptions;
  enabled: boolean;
  addFiles: (files: File[]) => number;
  openFilePicker: (isCurrent: () => boolean) => void;
  fileLabel: string;
}) {
  const m = useMessages();
  const [status, setStatus] = React.useState('');
  const statusTimer = React.useRef<number | undefined>(undefined);
  const announce = React.useCallback((message: string) => {
    window.clearTimeout(statusTimer.current);
    statusTimer.current = undefined;
    setStatus('');
    // Let the live region clear before publishing, even for identical messages.
    if (message) {
      statusTimer.current = window.setTimeout(() => {
        statusTimer.current = undefined;
        setStatus(message);
      }, 50);
    }
  }, []);
  React.useLayoutEffect(
    () => () => window.clearTimeout(statusTimer.current),
    []
  );
  const generation = React.useRef(0);
  const documentGeneration = React.useRef(0);
  const actionGenerations = React.useRef<Record<string, number>>({});
  const latestAddFiles = React.useRef(addFiles);
  React.useLayoutEffect(() => {
    latestAddFiles.current = addFiles;
  }, [addFiles]);

  const selected = enabled
    ? actionIds.filter(
        (id) =>
          (options?.actions?.includes(id) ?? true) &&
          (id !== 'document' || options?.scanDocument !== null)
      )
    : [];
  const actionKey = selected.filter((id) => id !== 'document').join(',');
  const scanDocument = selected.includes('document')
    ? options?.scanDocument
    : null;
  // Changing only the scanner must not stop active recordings.
  React.useLayoutEffect(
    () => () => {
      documentGeneration.current += 1;
    },
    [scanDocument]
  );
  const getCaptureGuard = (id: string) => {
    const startedIn = generation.current;
    const actionStartedIn = actionGenerations.current[id] ?? 0;
    const documentStartedIn = documentGeneration.current;
    const allowed = selected.some((action) => action === id);
    return () =>
      allowed &&
      startedIn === generation.current &&
      actionStartedIn === (actionGenerations.current[id] ?? 0) &&
      (id !== 'document' || documentStartedIn === documentGeneration.current);
  };

  function attach(files: File[]) {
    const count = latestAddFiles.current(files);
    announce(
      count === 0
        ? files.length > 0
          ? m('No capture files attached')
          : ''
        : m('Capture files attached: {count}', { count })
    );
  }

  const { captures, inputs, support } = useFileCaptures({
    enabled: selected.length > 0,
    openFilePicker,
    getCaptureGuard,
    onFiles: attach,
    onStatus: announce,
    scanDocument,
    confirmScreenCapture: options?.confirmScreenCapture,
  });

  const { recordings, cancelAudio, cancelScreen } = useRecordingCaptures({
    support,
    getCaptureGuard,
    onFile: (file) => attach([file]),
    onStatus: announce,
    confirmScreenCapture: options?.confirmScreenCapture,
  });

  const cancel = React.useCallback(() => {
    generation.current += 1;
    cancelAudio();
    cancelScreen();
    announce('');
  }, [announce, cancelAudio, cancelScreen]);
  // Only removed actions are discarded; an unrelated change keeps recordings.
  const previousActions = React.useRef<string[]>([]);
  React.useLayoutEffect(() => {
    const current = actionKey ? actionKey.split(',') : [];
    const removed = previousActions.current.filter(
      (id) => !current.includes(id)
    );
    previousActions.current = current;
    if (removed.length === 0) return;
    for (const id of removed) {
      actionGenerations.current[id] = (actionGenerations.current[id] ?? 0) + 1;
    }
    if (removed.includes('record-audio')) cancelAudio();
    if (removed.includes('record-screen')) cancelScreen();
    announce('');
  }, [actionKey, announce, cancelAudio, cancelScreen]);
  React.useLayoutEffect(
    () => () => {
      generation.current += 1;
    },
    []
  );

  // A host action owns its result (it may outlive this composer). The host
  // must check the originating conversation before staging a returned file.
  const extras = enabled ? (options?.extraCaptures ?? []) : [];
  const ids = new Set<string>(actionIds);
  const hostActions = extras.filter((action) => {
    if (action.available === false || ids.has(action.id)) return false;
    ids.add(action.id);
    return true;
  });

  return {
    actions: [...recordings, ...captures]
      .filter(
        (action) =>
          action.available !== false && selected.some((id) => id === action.id)
      )
      .map((action) =>
        action.id === 'file' ? { ...action, label: fileLabel } : action
      )
      .concat(hostActions),
    inputs,
    status,
    attach,
    cancel,
  };
}
