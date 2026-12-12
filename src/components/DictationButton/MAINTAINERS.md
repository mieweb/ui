# DictationButton maintainer notes

How to change `DictationButton` and `useDictation` safely. Consumer docs live in the story description.

## Recording start callbacks

After `onRecordingStart`, recheck the take's session, recorder identity, and recording
state before opening rolling capture or installing timers. A host may cancel or stop
the take synchronously, including when using a shared stream that must remain live.
Cancellation publishes its idle state before `onRecordingEnd`. That callback may
synchronously start another shared-stream take; no old state resets may follow it.
Completion is owned by the originating session, including after `onText` or
`onError` synchronously starts a new take. Each started take ends at most once;
an old completion must never consume the newer take's lifecycle notification.

## Invariants

- **One session at a time.** Every async step (`getUserMedia`, `recorder.onstop`, `transcribe`) checks `sessionRef`. `cancel()` bumps the session, so late results are dropped. A new async step must check the session too.
- **The mic is always released.** `releaseMic()` runs on stop, cancel, error and unmount. A stream that arrives after cancel (permission prompt still open) is stopped right away.
- **A shared stream is never stopped.** A stream from `getStream` is not stored in `streamRef`, so `releaseMic()` cannot stop the host's tracks. No `ended` listener is added to it either (its tracks outlive a take; `MediaRecorder` stops by itself if they end).
- **`busyRef` blocks a double start** while the permission prompt is open, before `status` changes.
- **`onText` never fires after cancel**, and never for empty or blank results.
- **`disabled` cancels in every state**, including the permission prompt (status is still `idle`) and transcribing.
- **No timeslice.** Unlike `RecordButton` and `AudioRecorder` (which call `start(100)`), `useDictation` calls `recorder.start()` without a timeslice and joins every emitted chunk into the final Blob, so each take is one complete file.
- **`handleRef` only forwards the hook's `start` / `stop` / `cancel`.** It adds no behaviour of its own, except that `start()` does nothing while `disabled`.
- **Escape is document-wide while recording.** Listeners exist only while
  `status` is `recording`, skip already prevented events, and are removed on
  stop, cancel and unmount. Contenteditable surfaces use capture because rich
  editors consume Escape before the document bubble listener receives it;
  ordinary inputs retain bubble-phase handling so their own prevention wins.

## Extension point

`transcribe(audio, signal)` replaces the on-device provider. Providers should honour `signal`. When it is omitted, `whisperTranscribe.ts` is loaded lazily, so server-only hosts never download Whisper.

`onPartialText` opts into provisional updates. Each update is the full preview for
the take, not a delta. `transcribePartial(samples, sampleRate, signal)` handles
mono PCM captured from the same stream with the shared rolling recorder. The
default live provider uses `transcribeSamples` only when no custom final provider
is supplied. A custom final-only provider stays final-only and never silently
loads Whisper. AudioContext failure leaves final transcription available.

Providers may accept a fourth `onPartialText` argument to publish replacing text
for the current window before their promise resolves. The default provider uses
Whisper's word streamer, not a simulated typewriter animation. Repeated decodes
do not replay shorter prefixes of already-visible text. Windows longer than
30 seconds use completed results to avoid duplicating overlapping model chunks.

The live loop polls every 400 ms, allows one request at a time, freezes successful
eight-second tails, and retains uncommitted PCM until recognition succeeds, even
during a slow model download. Committed audio is discarded to free memory;
the configured take duration still applies (`0` allows unlimited recording). Stop,
cancel, failure, and unmount abort previews and close the audio graph without
stopping host-owned tracks. Every result checks its session and live recorder.
The default model starts loading at microphone startup, overlapping permission
and capture. The real SuperChat story also preloads on opening. Model download,
initialization, and audio-window inference still add device-dependent latency.
Custom providers never trigger this preload.
The real story keeps its microphone usable during model loading and displays
model progress separately. Cold loading must not disable capture. Capture/inference
failures report a nonfatal `onError` once per take instead of silently degrading
to final-only transcription; recording and final transcription remain available.

`onRecordingStart` snapshots the host draft after recording starts.
`onRecordingEnd` clears provisional text after final `onText`, cancellation,
an empty take, or failure. Unmount releases resources without notifying the
unmounted host. SuperChat keeps previews separate from its committed draft and
rejects results after a user edit, send, or conversation switch.

## Hidden coupling: shared Whisper worker

The default provider calls `transcribeBlob` from [AI/whisperTranscribe.ts](../AI/whisperTranscribe.ts):

- **Shared model setting.** `ozwellConfig.whisper` / `window.__ozwell.whisper` also changes the Voice components (HandsFreeChat and others).
- **English only.** The worker pins `language: 'english'` for turbo, and the small models are `.en`. Changing this affects every Voice component.
- **No cancel.** The worker cannot stop a running decode. `cancel()` only drops the result, so a quick retry competes with the cancelled decode. To add real cancellation, the worker needs per-request cancel or `resetWhisperWorker()`. Note that a reset rejects every in-flight request.

## Tests

- `useDictation.test.ts` covers the hook with fake `MediaRecorder` and `getUserMedia`, and mocks `whisperTranscribe`.
- `DictationButton.test.tsx` mocks the hook and tests only the UI mapping.
- Visual baselines are in `tests/visual/components.spec.ts` (`media-dictationbutton--*`). They show the idle state only, because a recording state needs a real mic.
- Test a real mic in Chrome, Safari or Firefox. VS Code's integrated browser produces takes that will not decode.
