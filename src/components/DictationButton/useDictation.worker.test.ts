import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { installWhisperWorkerHarness } from '../../test/whisperWorkerHarness';
import { resetWhisperWorker } from '../AI/whisperTranscribe';
import { useDictation } from './useDictation';

vi.mock('../AI/HeyOzwell/audio', () => ({
  openRollingRecorder: () => ({
    sampleRate: 16000,
    totalSamples: () => 16000,
    snapshotFrom: () => new Float32Array(16000),
    discardBefore: vi.fn(),
    close: vi.fn(),
  }),
}));

afterEach(() => {
  resetWhisperWorker();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('stops during default preview, ignores late partials and commits final text once through the real worker', async () => {
  vi.useFakeTimers();
  let finishPreview!: () => void;
  let active = 0;
  let maxActive = 0;
  const harness = installWhisperWorkerHarness(async (_samples, opts) => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    try {
      if (opts.streamer) {
        opts.streamer.callback_function('early preview');
        await new Promise<void>((resolve) => {
          finishPreview = resolve;
        });
        opts.streamer.callback_function(' late preview');
        return { text: 'completed preview' };
      }
      return { text: 'final transcript' };
    } finally {
      active -= 1;
    }
  });
  vi.stubGlobal(
    'MediaRecorder',
    class {
      state = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable?: (event: { data: Blob }) => void;
      onstop?: () => void;
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob(['recording']) });
        this.onstop?.();
      }
    }
  );
  vi.stubGlobal(
    'AudioContext',
    class {
      async decodeAudioData() {
        return {
          numberOfChannels: 1,
          sampleRate: 16000,
          getChannelData: () => new Float32Array(32000),
        };
      }
      close = vi.fn();
    }
  );
  const stream = {
    getAudioTracks: () => [{ readyState: 'live' }],
  } as unknown as MediaStream;
  const onText = vi.fn();
  const onPartialText = vi.fn();
  const onRecordingEnd = vi.fn();
  const onError = vi.fn();
  const { result, unmount } = renderHook(() =>
    useDictation({
      onText,
      onPartialText,
      onRecordingEnd,
      onError,
      getStream: () => stream,
    })
  );
  await act(() => result.current.start());
  await act(() => vi.advanceTimersByTimeAsync(400));
  await act(() =>
    vi.waitFor(() => expect(harness.pipe).toHaveBeenCalledTimes(1))
  );
  expect(onPartialText).toHaveBeenCalledExactlyOnceWith('early preview');

  await act(async () => result.current.stop());
  await act(() =>
    vi.waitFor(() =>
      expect(
        harness.requests
          .filter((m) => m.type === 'transcribe')
          .map((m) => m.want)
      ).toEqual(['preview', 'text'])
    )
  );
  expect(result.current.status).toBe('transcribing');
  expect(harness.pipe).toHaveBeenCalledTimes(1);
  expect(onText).not.toHaveBeenCalled();
  expect(onRecordingEnd).not.toHaveBeenCalled();

  await act(async () => finishPreview());
  await act(() => vi.waitFor(() => expect(result.current.status).toBe('idle')));
  expect(harness.messages).toContainEqual(
    expect.objectContaining({
      type: 'partial',
      text: 'early preview late preview',
    })
  );
  expect(onPartialText).toHaveBeenCalledExactlyOnceWith('early preview');
  expect(onText).toHaveBeenCalledExactlyOnceWith('final transcript');
  expect(onRecordingEnd).toHaveBeenCalledTimes(1);
  expect(onError).not.toHaveBeenCalled();
  expect(maxActive).toBe(1);
  expect(harness.pipe).toHaveBeenCalledTimes(2);
  expect(harness.pipeline).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
  unmount();
  expect(onRecordingEnd).toHaveBeenCalledTimes(1);
});
