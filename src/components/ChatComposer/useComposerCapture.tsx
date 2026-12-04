import * as React from 'react';
import { AudioLines, MonitorPlay, Square } from 'lucide-react';
import { useMessages } from '../../utils/messages';
import type {
  CaptureAction,
  ScanDocument,
} from '../RichMediaCaptureEditor/captureCore';
import { useFileCaptures } from '../RichMediaCaptureEditor/useFileCaptures';
import { useMediaRecording } from '../RichMediaCaptureEditor/useMediaRecording';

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

  const audioFailure = m('Audio recording could not be completed');
  const screenFailure = m('Screen recording could not be completed');
  const audio = useMediaRecording({
    kind: 'audio',
    getStream: () => navigator.mediaDevices.getUserMedia({ audio: true }),
    onFile: (file) => attach([file]),
    onError: () => announce(audioFailure),
  });
  const screen = useMediaRecording({
    kind: 'video',
    getStream: async () => {
      const current = getCaptureGuard('record-screen');
      const confirmation = options?.confirmScreenCapture?.();
      const confirmed =
        typeof confirmation === 'object' ? await confirmation : confirmation;
      if (!current() || confirmed === false)
        throw new globalThis.DOMException('Cancelled', 'AbortError');
      return navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
    },
    onFile: (file) => attach([file]),
    onError: () => announce(screenFailure),
  });

  const cancelAudio = audio.cancel;
  const cancelScreen = screen.cancel;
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

  const iconClass = 'h-4 w-4';
  const recordings: CaptureAction[] = [
    recordingAction(
      'record-audio',
      audio,
      support.audio,
      m('Record audio'),
      m('Stop audio recording ({elapsed})', { elapsed: audio.elapsed }),
      <AudioLines className={iconClass} aria-hidden="true" />,
      audioFailure
    ),
    recordingAction(
      'record-screen',
      screen,
      support.screenRecording,
      m('Record screen'),
      m('Stop screen recording ({elapsed})', { elapsed: screen.elapsed }),
      <MonitorPlay className={iconClass} aria-hidden="true" />,
      screenFailure
    ),
  ];

  function recordingAction(
    id: ChatComposerCaptureAction,
    recorder: typeof audio,
    available: boolean,
    label: string,
    stopLabel: string,
    icon: React.ReactNode,
    failure: string
  ): CaptureAction {
    return {
      id,
      group: 'record',
      available,
      label: recorder.recording ? stopLabel : label,
      active: recorder.recording,
      badge: recorder.recording ? recorder.elapsed : undefined,
      icon: recorder.recording ? (
        <Square className={iconClass} aria-hidden="true" />
      ) : (
        icon
      ),
      run: () => {
        const current = getCaptureGuard(id);
        if (!current()) return;
        announce('');
        void recorder.toggle().catch((error: unknown) => {
          if (
            current() &&
            !(
              error instanceof globalThis.DOMException &&
              error.name === 'AbortError'
            )
          ) {
            announce(failure);
          }
        });
      },
    };
  }

  return {
    actions: [...recordings, ...captures]
      .filter(
        (action) =>
          action.available !== false && selected.some((id) => id === action.id)
      )
      .map((action) =>
        action.id === 'file' ? { ...action, label: fileLabel } : action
      ),
    inputs,
    status,
    attach,
    cancel,
  };
}
