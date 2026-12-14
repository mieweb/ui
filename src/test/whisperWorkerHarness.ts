import { Blob as NodeBlob } from 'node:buffer';
import { runInNewContext } from 'node:vm';
import { vi } from 'vitest';

export type WhisperStreamOptions = {
  streamer?: { callback_function: (text: string) => void };
};

type Message = {
  type: string;
  id?: number;
  want?: string;
  text?: string;
};

/** Execute the shipped worker, substituting only the external Transformers module. */
export function installWhisperWorkerHarness(
  decode: (
    samples: Float32Array,
    opts: WhisperStreamOptions
  ) => Promise<{ text: string }>
) {
  const requests: Message[] = [];
  const messages: Message[] = [];
  const pipe = Object.assign(vi.fn(decode), { tokenizer: {} });
  const pipeline = vi.fn(async () => pipe);
  let source!: NodeBlob;
  vi.stubGlobal('Blob', NodeBlob);
  vi.stubGlobal('URL', {
    createObjectURL: (blob: NodeBlob) => {
      source = blob;
      return 'blob:whisper';
    },
  });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) =>
      key === 'ozwellConfig'
        ? JSON.stringify({ whisper: 'base.en', whisperDevice: 'wasm' })
        : null,
  });
  vi.stubGlobal(
    'Worker',
    class {
      onmessage?: (event: { data: Message }) => void;
      terminate = vi.fn();
      private self = {
        onmessage: undefined as unknown as (event: {
          data: Message;
        }) => Promise<void>,
        postMessage: (data: Message) => {
          messages.push(data);
          this.onmessage?.({ data });
        },
      };
      private ready = source.text().then((script) => {
        runInNewContext(
          script.replace(
            'import(cfg.transformersUrl)',
            'Promise.resolve(testMod)'
          ),
          {
            self: this.self,
            navigator: {},
            console: { log: vi.fn() },
            testMod: {
              env: { backends: { onnx: { wasm: {} } } },
              pipeline,
              WhisperTextStreamer: class {
                callback_function: (text: string) => void;
                constructor(
                  _tokenizer: unknown,
                  opts: WhisperStreamOptions['streamer']
                ) {
                  this.callback_function = opts!.callback_function;
                }
              },
            },
          }
        );
      });
      postMessage(message: Message) {
        requests.push(message);
        // Dispatch independently, like browser worker events. Do not serialize in the harness.
        void this.ready.then(() => this.self.onmessage({ data: message }));
      }
    }
  );
  return { pipe, pipeline, requests, messages };
}
