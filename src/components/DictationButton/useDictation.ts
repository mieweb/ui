import * as React from 'react';
import {
  openRollingRecorder,
  type RollingRecorder,
} from '../AI/HeyOzwell/audio';

export type DictationStatus = 'idle' | 'recording' | 'transcribing' | 'error';

/** Turns recorded audio into text. Reject to report an error; honor `signal` to support cancel. */
export type DictationTranscribe = (
  audio: Blob,
  signal: AbortSignal
) => Promise<string>;

/** Transcribe a provisional mono PCM window, without committing it to the draft. */
export type DictationTranscribePartial = (
  samples: Float32Array,
  sampleRate: number,
  signal: AbortSignal,
  /** Optional replacing text for this window, emitted before the promise resolves. */
  onPartialText?: (text: string) => void
) => Promise<string>;

export interface UseDictationOptions {
  /** Called with the final, trimmed transcript. Not called for empty results or after cancel. */
  onText: (text: string) => void;
  /** Transcription provider. Defaults to on-device Whisper (audio never leaves the browser). */
  transcribe?: DictationTranscribe;
  /** Full provisional transcript for this take, replacing the previous preview. */
  onPartialText?: (text: string) => void;
  /** Optional live provider. Custom final-only providers do not implicitly load Whisper. */
  transcribePartial?: DictationTranscribePartial;
  /** Called after microphone access succeeds and recording starts. */
  onRecordingStart?: () => void;
  /** Called after final text, or when a take is discarded, empty, or fails. */
  onRecordingEnd?: () => void;
  /** Reports errors, including nonfatal preview failures that leave final transcription available. */
  onError?: (error: Error) => void;
  /** Auto-stop after this many seconds. `0` disables the limit. Default 300. */
  maxDurationSeconds?: number;
  /**
   * Reuse a mic stream the host already holds (e.g. a wake-word listener) instead of opening one.
   * Its tracks are never stopped by the hook. Falls back to `getUserMedia` when it returns no live audio.
   */
  getStream?: () => MediaStream | null | undefined;
}

export interface UseDictationResult {
  status: DictationStatus;
  error: Error | null;
  /** Milliseconds recorded so far in the current session. */
  elapsedMs: number;
  start: () => Promise<void>;
  /** Stop recording and transcribe. */
  stop: () => void;
  /** Discard the recording or in-flight transcription. `onText` will not fire. */
  cancel: () => void;
}

const onDeviceTranscribe: DictationTranscribe = async (audio, signal) => {
  // Loaded lazily so hosts using a server provider never pull in Whisper.
  const { transcribeBlob } = await import('../AI/whisperTranscribe');
  // The shared worker cannot stop a running decode, so cancel only discards its result.
  if (signal.aborted) throw new Error('Dictation cancelled');
  return transcribeBlob(audio);
};

function toError(value: unknown): Error {
  if (value instanceof Error) return value;
  // DOMException (e.g. NotAllowedError) is not an Error subclass in every runtime; keep its `name`.
  if (
    value &&
    typeof value === 'object' &&
    'name' in value &&
    'message' in value
  )
    return value as Error;
  return new Error(String(value));
}

function liveAudio(stream: MediaStream | null | undefined) {
  return stream?.getAudioTracks().some((track) => track.readyState === 'live')
    ? stream
    : null;
}

/**
 * Headless speech-to-text for a single speaker: record, then transcribe to editable text.
 * Owns the mic lifecycle; every async step is tied to a session id so stale results are dropped.
 */
export function useDictation({
  onText,
  transcribe,
  onPartialText,
  transcribePartial,
  onRecordingStart,
  onRecordingEnd,
  onError,
  maxDurationSeconds = 300,
  getStream,
}: UseDictationOptions): UseDictationResult {
  const [status, setStatus] = React.useState<DictationStatus>('idle');
  const [error, setError] = React.useState<Error | null>(null);
  const [elapsedMs, setElapsedMs] = React.useState(0);

  const callbacksRef = React.useRef({
    onText,
    onError,
    transcribe,
    getStream,
    onPartialText,
    transcribePartial,
    onRecordingStart,
    onRecordingEnd,
  });
  callbacksRef.current = {
    onText,
    onError,
    transcribe,
    getStream,
    onPartialText,
    transcribePartial,
    onRecordingStart,
    onRecordingEnd,
  };
  const maxMsRef = React.useRef(maxDurationSeconds * 1000);
  maxMsRef.current = maxDurationSeconds * 1000;

  const sessionRef = React.useRef(0);
  const busyRef = React.useRef(false);
  const mountedRef = React.useRef(true);
  // Only streams the hook opened; a host-shared stream is never stored here, so it is never stopped.
  const streamRef = React.useRef<MediaStream | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const timerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  const liveRef = React.useRef<RollingRecorder | null>(null);
  const liveTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(
    null
  );
  const liveAbortRef = React.useRef<AbortController | null>(null);
  const startedTakesRef = React.useRef(new Set<number>());

  const endTake = React.useCallback((session: number) => {
    // Callbacks can start another take before this one's completion resumes.
    if (!startedTakesRef.current.delete(session)) return;
    if (mountedRef.current) callbacksRef.current.onRecordingEnd?.();
  }, []);

  const releaseLive = React.useCallback(() => {
    if (liveTimerRef.current) clearInterval(liveTimerRef.current);
    liveTimerRef.current = null;
    liveAbortRef.current?.abort();
    liveAbortRef.current = null;
    liveRef.current?.close();
    liveRef.current = null;
  }, []);

  const releaseMic = React.useCallback(() => {
    releaseLive();
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, [releaseLive]);

  const fail = React.useCallback(
    (session: number, err: unknown) => {
      releaseMic();
      recorderRef.current = null;
      busyRef.current = false;
      const e = toError(err);
      if (mountedRef.current) {
        setError(e);
        setStatus('error');
      }
      callbacksRef.current.onError?.(e);
      endTake(session);
    },
    [releaseMic, endTake]
  );

  const finish = React.useCallback(
    async (session: number, chunks: Blob[], mimeType: string) => {
      // A stale session must not touch refs that may already belong to a new one.
      if (session !== sessionRef.current) return;
      releaseMic();
      recorderRef.current = null;

      const audio = new Blob(chunks, { type: mimeType });
      if (audio.size === 0) {
        busyRef.current = false;
        if (mountedRef.current) setStatus('idle');
        endTake(session);
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      if (mountedRef.current) setStatus('transcribing');
      try {
        const run = callbacksRef.current.transcribe ?? onDeviceTranscribe;
        const text = (await run(audio, controller.signal)).trim();
        if (session !== sessionRef.current || controller.signal.aborted) return;
        busyRef.current = false;
        abortRef.current = null;
        if (mountedRef.current) setStatus('idle');
        if (text) callbacksRef.current.onText(text);
        endTake(session);
      } catch (err) {
        if (session !== sessionRef.current || controller.signal.aborted) return;
        abortRef.current = null;
        fail(session, err);
      }
    },
    [releaseMic, fail, endTake]
  );

  const cancel = React.useCallback(() => {
    const session = sessionRef.current;
    sessionRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    releaseMic();
    busyRef.current = false;
    if (mountedRef.current) {
      setStatus('idle');
      setError(null);
      setElapsedMs(0);
    }
    endTake(session);
  }, [releaseMic, endTake]);

  const stop = React.useCallback(() => {
    releaseLive();
    const recorder = recorderRef.current;
    if (recorder) {
      // Already inactive means onstop is queued; cancelling here would drop the take.
      if (recorder.state !== 'inactive') recorder.stop();
    } else if (busyRef.current && !abortRef.current) {
      // Still waiting on the permission prompt: nothing recorded yet.
      cancel();
    }
  }, [cancel, releaseLive]);

  const start = React.useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    const session = ++sessionRef.current;
    setStatus('idle');
    setError(null);
    setElapsedMs(0);

    let shared: MediaStream | null;
    try {
      shared = liveAudio(callbacksRef.current.getStream?.());
    } catch (err) {
      fail(session, err);
      return;
    }
    if (
      typeof MediaRecorder === 'undefined' ||
      (!shared &&
        (typeof navigator === 'undefined' ||
          !navigator.mediaDevices?.getUserMedia))
    ) {
      fail(session, new Error('Microphone is not available in this context'));
      return;
    }

    if (
      !callbacksRef.current.transcribe &&
      !callbacksRef.current.transcribePartial
    ) {
      // Overlap model initialization with permission and audio capture, not the first poll.
      void import('../AI/whisperTranscribe')
        .then(({ warmWhisper }) => warmWhisper())
        .catch(() => {
          // Final transcription reports load failures through the existing error path.
        });
    }

    let stream: MediaStream;
    if (shared) {
      stream = shared;
    } else {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        if (session === sessionRef.current) fail(session, err);
        return;
      }
      if (session !== sessionRef.current) {
        // Cancelled or unmounted while the permission prompt was open.
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
    }

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream);
    } catch (err) {
      fail(session, err);
      return;
    }

    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      void finish(session, chunks, recorder.mimeType || 'audio/webm');
    };
    recorder.onerror = (e) => {
      if (session !== sessionRef.current) return;
      sessionRef.current += 1;
      recorderRef.current = null;
      fail(session, (e as Event & { error?: unknown }).error ?? e);
    };
    // Shared tracks live longer than one take; MediaRecorder stops by itself if they end.
    if (!shared) {
      stream.getAudioTracks().forEach((track) => {
        track.addEventListener('ended', () => {
          if (recorderRef.current === recorder && recorder.state !== 'inactive')
            recorder.stop();
        });
      });
    }

    recorderRef.current = recorder;
    try {
      recorder.start();
    } catch (err) {
      recorderRef.current = null;
      fail(session, err);
      return;
    }
    setStatus('recording');
    startedTakesRef.current.add(session);
    callbacksRef.current.onRecordingStart?.();
    if (
      session !== sessionRef.current ||
      recorderRef.current !== recorder ||
      recorder.state !== 'recording'
    )
      return;

    const liveProvider = callbacksRef.current.transcribePartial;
    let previewErrorReported = false;
    const reportPreviewError = (err: unknown) => {
      if (previewErrorReported || session !== sessionRef.current) return;
      previewErrorReported = true;
      callbacksRef.current.onError?.(
        new Error(
          `Live dictation preview is unavailable: ${toError(err).message}. Recording continues; final transcription will run when stopped.`
        )
      );
    };
    if (
      callbacksRef.current.onPartialText &&
      (liveProvider || !callbacksRef.current.transcribe)
    ) {
      try {
        // Retain unrecognized audio during slow inference or first-use model loading.
        // Committed windows are discarded below; the take's duration limit still applies.
        const live = openRollingRecorder(stream, Infinity);
        liveRef.current = live;
        const controller = new AbortController();
        liveAbortRef.current = controller;
        let inFlight = false;
        let cursor = 0;
        let lastEnd = 0;
        let committed = '';
        let previousTail = '';
        liveTimerRef.current = setInterval(async () => {
          if (inFlight || controller.signal.aborted || liveRef.current !== live)
            return;
          const end = live.totalSamples();
          if (end - lastEnd < live.sampleRate * 0.4) return;
          lastEnd = end;
          const samples = live.snapshotFrom(cursor);
          inFlight = true;
          const publish = (value: string, complete = false) => {
            if (
              controller.signal.aborted ||
              session !== sessionRef.current ||
              liveRef.current !== live
            )
              return;
            const text = value.trim();
            // A repeated decode starts at the beginning of the same window. Do not
            // erase the prior preview while its already-visible words stream again.
            if (!complete && (!text || previousTail.startsWith(text))) return;
            callbacksRef.current.onPartialText?.(
              committed && text ? `${committed} ${text}` : committed || text
            );
            previousTail = text;
          };
          try {
            const run =
              liveProvider ??
              (async (
                pcm: Float32Array,
                rate: number,
                _signal: AbortSignal,
                onPartial?: (text: string) => void
              ) => {
                const { transcribeSamples } =
                  await import('../AI/whisperTranscribe');
                if (controller.signal.aborted) return '';
                return transcribeSamples(pcm, rate, onPartial);
              });
            const text = (
              await run(samples, live.sampleRate, controller.signal, publish)
            ).trim();
            if (
              controller.signal.aborted ||
              session !== sessionRef.current ||
              liveRef.current !== live
            )
              return;
            publish(text, true);
            if (samples.length >= live.sampleRate * 8 && text) {
              committed = committed ? `${committed} ${text}` : text;
              previousTail = '';
              cursor = end;
              live.discardBefore(cursor);
            }
          } catch (err) {
            // A provisional failure must not discard the take; final transcription can still succeed.
            if (!controller.signal.aborted) reportPreviewError(err);
          } finally {
            inFlight = false;
          }
        }, 400);
      } catch (err) {
        // AudioContext may be unavailable. Preserve the existing final-only recording path.
        reportPreviewError(err);
      }
    }

    // Error callbacks may synchronously cancel or stop, just like recording-start callbacks.
    if (
      session !== sessionRef.current ||
      recorderRef.current !== recorder ||
      recorder.state !== 'recording'
    )
      return;
    const startedAt = Date.now();
    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      setElapsedMs(elapsed);
      if (maxMsRef.current > 0 && elapsed >= maxMsRef.current) {
        if (recorder.state !== 'inactive') recorder.stop();
      }
    }, 250);
  }, [fail, finish]);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancel();
    };
  }, [cancel]);

  return { status, error, elapsedMs, start, stop, cancel };
}
