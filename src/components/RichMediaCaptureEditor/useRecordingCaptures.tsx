'use client';

/**
 * Record audio / Record screen ribbon actions and their MediaRecorder
 * sessions. Shared by ChatComposer's capture ribbon and CaptureDock, so a
 * recording looks and behaves the same on chat and document surfaces.
 */
import * as React from 'react';
import { AudioLines, MonitorPlay, Square } from 'lucide-react';
import { useMessages } from '../../utils/messages';
import type { CaptureAction } from './captureCore';
import { useMediaRecording } from './useMediaRecording';

const iconClass = 'h-4 w-4';

export function useRecordingCaptures({
  support,
  getCaptureGuard = () => () => true,
  onFile,
  onStatus,
  confirmScreenCapture,
}: {
  /** Which recordings the runtime can make (`useFileCaptures().support`). */
  support: { audio: boolean; screenRecording: boolean };
  /** Snapshot whether a result still belongs to the surface that started it. */
  getCaptureGuard?: (id: string) => () => boolean;
  /** Receives each finished recording. */
  onFile: (file: File) => void;
  /** Failure announcements; `''` clears a previous one. */
  onStatus: (message: string) => void;
  /** Return false to decline a screen recording before sharing. */
  confirmScreenCapture?: () => boolean | Promise<boolean>;
}) {
  const m = useMessages();
  const audioFailure = m('Audio recording could not be completed');
  const screenFailure = m('Screen recording could not be completed');
  const audio = useMediaRecording({
    kind: 'audio',
    getStream: () => navigator.mediaDevices.getUserMedia({ audio: true }),
    onFile,
    onError: () => onStatus(audioFailure),
  });
  const screen = useMediaRecording({
    kind: 'video',
    getStream: async () => {
      const current = getCaptureGuard('record-screen');
      const confirmation = confirmScreenCapture?.();
      const confirmed =
        typeof confirmation === 'object' ? await confirmation : confirmation;
      if (!current() || confirmed === false)
        throw new globalThis.DOMException('Cancelled', 'AbortError');
      return navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
    },
    onFile,
    onError: () => onStatus(screenFailure),
  });

  function recordingAction(
    id: 'record-audio' | 'record-screen',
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
        onStatus('');
        void recorder.toggle().catch((error: unknown) => {
          if (
            current() &&
            !(
              error instanceof globalThis.DOMException &&
              error.name === 'AbortError'
            )
          ) {
            onStatus(failure);
          }
        });
      },
    };
  }

  return {
    recordings: [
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
    ],
    cancelAudio: audio.cancel,
    cancelScreen: screen.cancel,
  };
}
