import { Blob as NodeBlob } from 'node:buffer';
import { runInNewContext } from 'node:vm';
import { afterEach, expect, it, vi } from 'vitest';
import { resetWhisperWorker, transcribeSamples } from './whisperTranscribe';

afterEach(() => {
  resetWhisperWorker();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([1, 31])(
  'streams single-window previews but not overlapping chunks (%s seconds)',
  async (seconds) => {
    let workerBlob!: NodeBlob;
    type Message = { type: string; id?: number; text?: string; want?: string };
    let instance!: FakeWorker;
    class FakeWorker {
      onmessage?: (event: { data: Message }) => void;
      postMessage = vi.fn<(message: Message) => void>();
      terminate = vi.fn();
    }
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          instance = new FakeWorker();
          return instance;
        }
      }
    );
    vi.stubGlobal('Blob', NodeBlob);
    vi.stubGlobal('URL', {
      createObjectURL: (blob: NodeBlob) => {
        workerBlob = blob;
        return 'blob:whisper';
      },
    });
    const onPartialText = vi.fn();
    const result = transcribeSamples(
      new Float32Array(16000 * seconds),
      16000,
      onPartialText
    );
    const request = instance.postMessage.mock.calls.find(
      ([m]) => m.type === 'transcribe'
    )![0];
    expect(request.want).toBe('preview');

    let finish!: () => void;
    const pipe = Object.assign(
      vi.fn(
        async (
          _samples: Float32Array,
          opts: { streamer?: { callback_function: (text: string) => void } }
        ) => {
          opts.streamer?.callback_function('hello ');
          opts.streamer?.callback_function('world');
          await new Promise<void>((resolve) => {
            finish = resolve;
          });
          return { text: 'hello world.' };
        }
      ),
      { tokenizer: {} }
    );
    const mod = {
      env: { backends: { onnx: { wasm: {} } } },
      pipeline: vi.fn(async () => pipe),
      WhisperTextStreamer: class {
        callback_function: (text: string) => void;
        constructor(
          _tokenizer: unknown,
          opts: {
            callback_function: (text: string) => void;
            skip_prompt: boolean;
          }
        ) {
          expect(opts.skip_prompt).toBe(true);
          this.callback_function = opts.callback_function;
        }
      },
    };
    const self = {
      onmessage: undefined as unknown as (event: {
        data: unknown;
      }) => Promise<void>,
      postMessage: (data: Message) => instance.onmessage?.({ data }),
    };
    // Exercise the shipped inline worker, replacing only the external CDN import.
    runInNewContext(
      (await workerBlob.text()).replace(
        'import(cfg.transformersUrl)',
        'Promise.resolve(testMod)'
      ),
      {
        self,
        navigator: {},
        console: { log: vi.fn() },
        testMod: mod,
      }
    );
    await self.onmessage({
      data: {
        type: 'init',
        cfg: {
          whisperPref: 'base.en',
          smallModels: { 'base.en': 'test-model' },
          whisperDevice: 'wasm',
        },
      },
    });
    const decode = self.onmessage({ data: request });
    await vi.waitFor(() => expect(pipe).toHaveBeenCalledTimes(1));
    expect(onPartialText.mock.calls).toEqual(
      seconds <= 30 ? [['hello'], ['hello world']] : []
    );
    finish();
    await decode;
    await expect(result).resolves.toBe('hello world.');
    self.postMessage({ type: 'partial', id: request.id, text: 'stale' });
    expect(onPartialText).toHaveBeenCalledTimes(seconds <= 30 ? 2 : 0);
  }
);
