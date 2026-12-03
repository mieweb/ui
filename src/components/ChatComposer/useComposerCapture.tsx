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
  /** Omit to discover a native plugin, or pass null to hide document scan. */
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
  const generation = React.useRef(0);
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
  const actionKey = selected.join(',');
  const getCaptureGuard = (id: string) => {
    const startedIn = generation.current;
    const allowed = selected.some((action) => action === id);
    return () => allowed && startedIn === generation.current;
  };

  function attach(files: File[]) {
    const count = latestAddFiles.current(files);
    setStatus(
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
    onStatus: setStatus,
    scanDocument: selected.includes('document') ? options?.scanDocument : null,
    confirmScreenCapture: options?.confirmScreenCapture,
  });

  const audioFailure = m('Audio recording could not be completed');
  const screenFailure = m('Screen recording could not be completed');
  const audio = useMediaRecording({
    kind: 'audio',
    getStream: () => navigator.mediaDevices.getUserMedia({ audio: true }),
    onFile: (file) => attach([file]),
    onError: () => setStatus(audioFailure),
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
    onError: () => setStatus(screenFailure),
  });

  const cancelAudio = audio.cancel;
  const cancelScreen = screen.cancel;
  const cancel = React.useCallback(() => {
    generation.current += 1;
    cancelAudio();
    cancelScreen();
    setStatus('');
  }, [cancelAudio, cancelScreen]);
  React.useLayoutEffect(() => {
    cancel();
    return () => {
      generation.current += 1;
    };
  }, [actionKey, cancel]);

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
        setStatus('');
        void recorder.toggle().catch((error: unknown) => {
          if (
            current() &&
            !(
              error instanceof globalThis.DOMException &&
              error.name === 'AbortError'
            )
          ) {
            setStatus(failure);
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
