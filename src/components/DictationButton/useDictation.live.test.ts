import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDictation } from './useDictation';

const audio = vi.hoisted(() => ({
  count: 16000,
  close: vi.fn(),
  open: vi.fn(),
  transcribeSamples: vi.fn(async () => 'default preview'),
  warmWhisper: vi.fn(),
}));
vi.mock('../AI/HeyOzwell/audio', () => ({
  openRollingRecorder: audio.open,
}));
vi.mock('../AI/whisperTranscribe', () => ({
  transcribeSamples: audio.transcribeSamples,
  warmWhisper: audio.warmWhisper,
  transcribeBlob: vi.fn(async () => 'final text'),
}));

class Recorder {
  static instances: Recorder[] = [];
  state = 'inactive';
  mimeType = 'audio/webm';
  ondataavailable?: (e: { data: Blob }) => void;
  onstop?: () => void;
  onerror?: (e: { error: Error }) => void;
  constructor() {
    Recorder.instances.push(this);
  }
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['audio']) });
    this.onstop?.();
  }
}

const trackStop = vi.fn();
const stream = {
  getTracks: () => [{ stop: trackStop }],
  getAudioTracks: () => [{ readyState: 'live', addEventListener: vi.fn() }],
} as unknown as MediaStream;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  Recorder.instances = [];
  audio.count = 16000;
  audio.open.mockImplementation(() => ({
    sampleRate: 16000,
    totalSamples: () => audio.count,
    snapshotFrom: () => new Float32Array(audio.count),
    discardBefore: vi.fn(),
    close: audio.close,
  }));
  vi.stubGlobal('MediaRecorder', Recorder);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => stream) },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('live dictation', () => {
  it.each([false, true])(
    'ends each take once when onText synchronously restarts (cancel first: %s)',
    async (cancelFirst) => {
      let restart!: () => void;
      const order: string[] = [];
      const onText = vi.fn((text: string) => {
        order.push(text);
        if (text === 'first') restart();
      });
      const onRecordingEnd = vi.fn(() => order.push('end'));
      const transcribe = vi
        .fn()
        .mockResolvedValueOnce('first')
        .mockResolvedValueOnce('second');
      const { result, unmount } = renderHook(() =>
        useDictation({
          onText,
          transcribe,
          getStream: () => stream,
          onPartialText: vi.fn(),
          transcribePartial: async () => 'preview',
          onRecordingStart: () => order.push('start'),
          onRecordingEnd,
        })
      );
      restart = () => {
        expect(onRecordingEnd).not.toHaveBeenCalled();
        if (cancelFirst) result.current.cancel();
        void result.current.start();
      };

      await act(() => result.current.start());
      await act(async () => result.current.stop());
      expect(result.current.status).toBe('recording');
      expect(onRecordingEnd).toHaveBeenCalledTimes(1);
      expect(order).toEqual(
        cancelFirst
          ? ['start', 'first', 'end', 'start']
          : ['start', 'first', 'start', 'end']
      );
      expect(Recorder.instances[1].state).toBe('recording');
      expect(vi.getTimerCount()).toBe(2);
      expect(audio.close).toHaveBeenCalledTimes(1);
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(result.current.elapsedMs).toBe(1000);
      expect(onRecordingEnd).toHaveBeenCalledTimes(1);

      await act(async () => result.current.stop());
      expect(onText.mock.calls).toEqual([['first'], ['second']]);
      expect(order.slice(-2)).toEqual(['second', 'end']);
      expect(onRecordingEnd).toHaveBeenCalledTimes(2);
      expect(result.current.status).toBe('idle');
      expect(audio.close).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(0);
      unmount();
      expect(onRecordingEnd).toHaveBeenCalledTimes(2);
      expect(trackStop).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    }
  );

  it.each([
    ['transcribe', false],
    ['transcribe', true],
    ['recorder', false],
    ['recorder', true],
  ] as const)(
    'ends each take once when onError synchronously restarts after %s failure (cancel first: %s)',
    async (source, cancelFirst) => {
      let restart!: () => void;
      const failure = new Error('take failed');
      const order: string[] = [];
      const onText = vi.fn((text: string) => order.push(text));
      const onRecordingEnd = vi.fn(() => order.push('end'));
      const onError = vi.fn(() => {
        order.push('error');
        restart();
      });
      const transcribe = vi.fn().mockResolvedValue('second');
      if (source === 'transcribe') transcribe.mockRejectedValueOnce(failure);
      const { result, unmount } = renderHook(() =>
        useDictation({
          onText,
          onError,
          transcribe,
          getStream: () => stream,
          onPartialText: vi.fn(),
          transcribePartial: async () => 'preview',
          onRecordingStart: () => order.push('start'),
          onRecordingEnd,
        })
      );
      restart = () => {
        if (cancelFirst) result.current.cancel();
        void result.current.start();
      };

      await act(() => result.current.start());
      await act(async () => {
        if (source === 'recorder')
          Recorder.instances[0].onerror?.({ error: failure });
        else result.current.stop();
      });
      expect(onError).toHaveBeenCalledExactlyOnceWith(failure);
      expect(result.current.status).toBe('recording');
      expect(result.current.error).toBeNull();
      expect(onRecordingEnd).toHaveBeenCalledTimes(1);
      expect(Recorder.instances[1].state).toBe('recording');
      expect(vi.getTimerCount()).toBe(2);
      expect(audio.close).toHaveBeenCalledTimes(1);
      // The failed recorder may still deliver its queued data/stop events.
      if (source === 'recorder') act(() => Recorder.instances[0].stop());
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(result.current.elapsedMs).toBe(1000);
      expect(onRecordingEnd).toHaveBeenCalledTimes(1);
      expect(onText).not.toHaveBeenCalled();

      await act(async () => result.current.stop());
      expect(order).toEqual(
        cancelFirst && source === 'transcribe'
          ? ['start', 'error', 'end', 'start', 'second', 'end']
          : ['start', 'error', 'start', 'end', 'second', 'end']
      );
      expect(onText).toHaveBeenCalledExactlyOnceWith('second');
      expect(onRecordingEnd).toHaveBeenCalledTimes(2);
      expect(onError).toHaveBeenCalledTimes(1);
      expect(result.current.status).toBe('idle');
      expect(audio.close).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(0);
      unmount();
      expect(onRecordingEnd).toHaveBeenCalledTimes(2);
      expect(trackStop).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    }
  );

  it('keeps a callback-started shared-stream recording active after cancellation', async () => {
    let restart!: () => void;
    const onRecordingEnd = vi.fn(() => restart());
    const { result, unmount } = renderHook(() =>
      useDictation({
        onText: vi.fn(),
        transcribe: async () => 'final',
        getStream: () => stream,
        onRecordingEnd,
      })
    );
    restart = () => {
      void result.current.start();
    };
    await act(() => result.current.start());
    act(() => result.current.cancel());
    expect(onRecordingEnd).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('recording');
    expect(trackStop).not.toHaveBeenCalled();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('streams words before decode resolves and ignores prefix replay and cancelled updates', async () => {
    let emit!: (text: string) => void;
    let resolve!: (text: string) => void;
    const transcribePartial = vi.fn(
      (
        _samples: Float32Array,
        _rate: number,
        _signal: AbortSignal,
        onPartial?: (text: string) => void
      ) => {
        emit = onPartial!;
        return new Promise<string>((r) => {
          resolve = r;
        });
      }
    );
    const onPartialText = vi.fn();
    const { result } = renderHook(() =>
      useDictation({ onText: vi.fn(), onPartialText, transcribePartial })
    );
    await act(() => result.current.start());
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(transcribePartial).toHaveBeenCalledTimes(1);
    act(() => emit('hello'));
    act(() => emit('hello world'));
    expect(onPartialText.mock.calls).toEqual([['hello'], ['hello world']]);
    await act(async () => resolve('hello world'));
    audio.count = 32000;
    await act(() => vi.advanceTimersByTimeAsync(400));
    onPartialText.mockClear();
    act(() => emit('hello'));
    expect(onPartialText).not.toHaveBeenCalled();
    act(() => emit('hello world again'));
    expect(onPartialText).toHaveBeenLastCalledWith('hello world again');
    act(() => result.current.cancel());
    act(() => emit('stale words'));
    expect(onPartialText).toHaveBeenCalledTimes(1);
    await act(async () => resolve('stale final'));
  });

  it('warms the default model before the first preview poll', async () => {
    const { result } = renderHook(() =>
      useDictation({ onText: vi.fn(), onPartialText: vi.fn() })
    );
    await act(() => result.current.start());
    expect(audio.warmWhisper).toHaveBeenCalledTimes(1);
    expect(audio.transcribeSamples).not.toHaveBeenCalled();
    act(() => result.current.cancel());
  });
  it.each(['cancel', 'stop'] as const)(
    'does not set up capture after synchronous %s in onRecordingStart',
    async (action) => {
      let endTake!: () => void;
      const onPartialText = vi.fn();
      const onError = vi.fn();
      const { result } = renderHook(() =>
        useDictation({
          onText: vi.fn(),
          onError,
          onPartialText,
          transcribe: async () => 'final text',
          transcribePartial: async () => 'preview',
          getStream: () => stream,
          onRecordingStart: () => endTake(),
        })
      );
      endTake = () => result.current[action]();
      await act(() => result.current.start());
      await act(() => vi.advanceTimersByTimeAsync(1600));
      await act(() => vi.dynamicImportSettled());
      expect(audio.open).not.toHaveBeenCalled();
      expect(onPartialText).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
      expect(onError).not.toHaveBeenCalled();
      expect(result.current.status).toBe('idle');
      expect(trackStop).not.toHaveBeenCalled();
    }
  );
  it('retains uncommitted audio across a provider delay longer than twelve seconds', async () => {
    let resolve!: (text: string) => void;
    const transcribePartial = vi
      .fn<
        (
          samples: Float32Array,
          rate: number,
          signal: AbortSignal
        ) => Promise<string>
      >()
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            resolve = r;
          })
      )
      .mockResolvedValue('all words');
    const onPartialText = vi.fn();
    const { result } = renderHook(() =>
      useDictation({ onText: vi.fn(), onPartialText, transcribePartial })
    );
    await act(() => result.current.start());
    expect(audio.open).toHaveBeenCalledWith(stream, Infinity);
    await act(() => vi.advanceTimersByTimeAsync(800));
    audio.count = 16000 * 15;
    await act(() => vi.advanceTimersByTimeAsync(15000));
    expect(transcribePartial).toHaveBeenCalledTimes(1);
    await act(async () => resolve('first words'));
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(transcribePartial.mock.calls[1][0]).toHaveLength(16000 * 15);
    expect(onPartialText).toHaveBeenLastCalledWith('all words');
    act(() => result.current.cancel());
  });
  it('reports replacing previews while recording, then final text before end', async () => {
    const order: string[] = [];
    const partial = vi.fn(async () => ' hello ');
    const onPartialText = vi.fn();
    const { result } = renderHook(() =>
      useDictation({
        onText: (text) => order.push(text),
        onPartialText,
        transcribePartial: partial,
        onRecordingStart: () => order.push('start'),
        onRecordingEnd: () => order.push('end'),
      })
    );
    await act(() => result.current.start());
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(result.current.status).toBe('recording');
    expect(onPartialText).toHaveBeenLastCalledWith('hello');
    partial.mockResolvedValue('hello world');
    audio.count = 32000;
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(onPartialText).toHaveBeenLastCalledWith('hello world');
    await act(async () => result.current.stop());
    expect(order).toEqual(['start', 'final text', 'end']);
    expect(audio.close).toHaveBeenCalledTimes(1);
    expect(trackStop).toHaveBeenCalledTimes(1);
  });

  it.each(['stop', 'cancel', 'unmount'] as const)(
    'drops an in-flight preview after %s and allows no parallel request',
    async (action) => {
      let resolve!: (text: string) => void;
      const transcribePartial = vi.fn(
        () =>
          new Promise<string>((r) => {
            resolve = r;
          })
      );
      const onPartialText = vi.fn();
      const onRecordingEnd = vi.fn();
      const { result, unmount } = renderHook(() =>
        useDictation({
          onText: vi.fn(),
          onPartialText,
          transcribePartial,
          onRecordingEnd,
        })
      );
      await act(() => result.current.start());
      await act(() => vi.advanceTimersByTimeAsync(2400));
      expect(transcribePartial).toHaveBeenCalledTimes(1);
      const signal = transcribePartial.mock.calls[0] as unknown as [
        Float32Array,
        number,
        AbortSignal,
      ];
      await act(async () => {
        if (action === 'unmount') unmount();
        else result.current[action]();
      });
      expect(signal[2].aborted).toBe(true);
      await act(async () => resolve('stale'));
      expect(onPartialText).not.toHaveBeenCalled();
      expect(audio.close).toHaveBeenCalledTimes(1);
      expect(onRecordingEnd).toHaveBeenCalledTimes(
        action === 'unmount' ? 0 : 1
      );
    }
  );

  it('never loads the default preview for a custom final-only provider', async () => {
    const { result } = renderHook(() =>
      useDictation({
        onText: vi.fn(),
        onPartialText: vi.fn(),
        transcribe: async () => 'custom',
      })
    );
    await act(() => result.current.start());
    await act(() => vi.advanceTimersByTimeAsync(1600));
    expect(audio.open).not.toHaveBeenCalled();
    expect(audio.transcribeSamples).not.toHaveBeenCalled();
  });

  it('uses default live transcription and never stops shared tracks', async () => {
    const onPartialText = vi.fn();
    const { result } = renderHook(() =>
      useDictation({ onText: vi.fn(), onPartialText, getStream: () => stream })
    );
    await act(() => result.current.start());
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(onPartialText).toHaveBeenCalledWith('default preview');
    act(() => result.current.cancel());
    expect(trackStop).not.toHaveBeenCalled();
  });

  it('keeps final transcription when live capture or preview fails', async () => {
    audio.open.mockImplementation(() => {
      throw new Error('no AudioContext');
    });
    const onText = vi.fn();
    const onError = vi.fn();
    const { result } = renderHook(() =>
      useDictation({ onText, onPartialText: vi.fn(), onError })
    );
    await act(() => result.current.start());
    expect(result.current.status).toBe('recording');
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining(
          'Live dictation preview is unavailable: no AudioContext'
        ),
      })
    );
    await act(async () => result.current.stop());
    expect(onText).toHaveBeenCalledWith('final text');
  });
  it('reports preview inference failure once without stopping capture or final transcription', async () => {
    const onError = vi.fn();
    const onText = vi.fn();
    const transcribePartial = vi.fn(async () => {
      throw new Error('decode failed');
    });
    const { result } = renderHook(() =>
      useDictation({
        onText,
        onError,
        onPartialText: vi.fn(),
        transcribePartial,
      })
    );
    await act(() => result.current.start());
    await act(() => vi.advanceTimersByTimeAsync(400));
    audio.count = 32000;
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(transcribePartial).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('recording');
    await act(async () => result.current.stop());
    expect(onText).toHaveBeenCalledWith('final text');
  });
  it('does not install timers if a preview-error callback cancels capture setup', async () => {
    audio.open.mockImplementation(() => {
      throw new Error('no AudioContext');
    });
    let cancel!: () => void;
    const { result } = renderHook(() =>
      useDictation({
        onText: vi.fn(),
        onPartialText: vi.fn(),
        onError: () => cancel(),
      })
    );
    cancel = () => result.current.cancel();
    await act(() => result.current.start());
    expect(result.current.status).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
    expect(trackStop).toHaveBeenCalledTimes(1);
  });
});
