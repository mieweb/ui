import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { act, waitFor } from '@testing-library/react';
import { renderWithTheme } from '../../test/test-utils';
import { RichEditor, type RichEditorHandle } from './RichEditor';
import { CodeEditor } from './CodeEditor';
import { MDY_PROJECTION_META } from './mdyTransaction';
import { dismissEditorFocus } from './focusRestoration';

// The Kerebron editor loads tree-sitter WASM grammars at runtime, which isn't
// available under jsdom. Mock the editor so these stay fast, deterministic
// smoke tests that just verify the wrappers mount/unmount without throwing.
const changeRoom = vi.fn();
const setProps = vi.fn();
// Stands in for the ProseMirror document. Identity is what the component uses
// to tell an edit from a selection change, so tests swap the object to mean
// "the document changed" and leave it alone to mean "only the caret moved".
const docMock = { current: { id: 'doc-0' } as object };
// insertFiles support: node factories and the dispatch sink it writes to.
const imageNodeCreate = vi.fn((attrs: Record<string, unknown>) => ({
  nodeSize: 1,
  attrs,
}));
const videoNodeCreate = vi.fn((attrs: Record<string, unknown>) => ({
  nodeSize: 1,
  attrs,
}));
const dispatch = vi.fn();
const editorMock = {
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  destroy: vi.fn(),
  loadDocumentText: vi.fn().mockResolvedValue(undefined),
  saveDocument: vi
    .fn()
    .mockResolvedValue(new globalThis.TextEncoder().encode('# hello')),
  run: { changeRoom },
  view: {
    setProps,
    hasFocus: () => false,
    focus: vi.fn(),
    dispatch,
    dom: document.createElement('div'),
    get state() {
      // insertFiles clamps against doc.content.size; give every stand-in doc
      // one without disturbing its identity (tests compare references).
      const doc = docMock.current as { content?: { size: number } };
      doc.content ??= { size: 1000 };
      return {
        doc,
        selection: { from: 1 },
        schema: {
          nodes: {
            image: { create: imageNodeCreate },
            video: { create: videoNodeCreate },
          },
        },
        tr: {
          insert: (pos: number, node: unknown) => ({ pos, node }),
        },
      };
    },
  },
};

/** Extension names the kit handed to `CoreEditor.create` produces. */
const extensionNames = () => {
  const { editorKits } = coreEditorCreate.mock.calls[0][0] as {
    editorKits: { getExtensions: () => { name: string }[] }[];
  };
  return editorKits[0].getExtensions().map((extension) => extension.name);
};

/** The `transaction` handler the component registered on mount. */
const transactionHandler = () =>
  editorMock.addEventListener.mock.calls.find(
    ([event]) => event === 'transaction'
  )?.[1] as (event?: Event) => Promise<void>;

const coreEditorCreate = vi.fn((_opts: unknown) => editorMock);
vi.mock('@kerebron/editor', () => ({
  CoreEditor: { create: (opts: unknown) => coreEditorCreate(opts) },
  // Base classes the references kit extends (editorReferences.tsx).
  Extension: class {},
  Node: class {},
}));
// A stand-in for the real kit's extension list: enough of it to observe which
// extensions the wrapper drops and which it replaces.
vi.mock('@kerebron/editor-kits/AdvancedEditorKit', () => ({
  AdvancedEditorKit: vi.fn(() => ({
    getExtensions: () => [
      { name: 'mediaUpload' },
      { name: 'history' },
      { name: 'autocomplete' },
      { name: 'hover' },
      { name: 'bold' },
    ],
  })),
}));
vi.mock('@kerebron/editor-kits/CodeEditorKit', () => ({
  CodeEditorKit: vi.fn(),
}));
// `vi.hoisted` because this module is imported statically by editorKits.ts, so
// the mock factory runs before a plain top-level const would be initialized.
// (The collab kit below escapes this only because it is imported dynamically.)
const { extensionMediaUpload } = vi.hoisted(() => ({
  extensionMediaUpload: vi.fn(function (
    this: Record<string, unknown>,
    config: unknown
  ) {
    this.name = 'mediaUpload';
    this.config = config;
  }),
}));
vi.mock('@kerebron/extension-basic-editor/ExtensionMediaUpload', () => ({
  ExtensionMediaUpload: extensionMediaUpload,
}));
// Imported statically by editorKits.ts for `modifyMenu` support.
const { extensionCustomMenu } = vi.hoisted(() => ({
  extensionCustomMenu: vi.fn(function (
    this: Record<string, unknown>,
    config: unknown
  ) {
    this.name = 'customMenu';
    this.config = config;
  }),
}));
vi.mock('@kerebron/extension-menu', () => ({
  ExtensionCustomMenu: extensionCustomMenu,
  MenuItem: vi.fn(),
}));
vi.mock('@kerebron/wasm/web', () => ({
  createAssetLoad: vi.fn(() => vi.fn()),
}));
// The collab kit is lazy-imported by editorKits.ts only when `collab` is set;
// mock it so the yjs optional peers aren't needed under jsdom.
const huddleYjsKit = vi.fn(
  async (url: string, params: Record<string, string>) => ({
    name: 'yjs-editor',
    url,
    params,
    getExtensions: () => [],
  })
);
// Set to simulate the lazy chunk (or its optional peers, loaded inside
// createHuddleYjsKit) failing to load: reading the export throws where the
// real `await import('./collabKit')` would reject. Cleared between tests by
// `beforeEach`.
let collabKitLoadError: Error | null = null;
vi.mock('./collabKit', () => ({
  get createHuddleYjsKit() {
    if (collabKitLoadError) throw collabKitLoadError;
    return huddleYjsKit;
  },
  defaultWsUrl: () => 'ws://localhost/yjs',
}));

describe('RichEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    collabKitLoadError = null;
    docMock.current = { id: 'doc-0' };
    // A fresh editable element per test: attribute writes (tabindex
    // ownership) must not leak between cases.
    editorMock.view.dom = document.createElement('div');
  });

  it('renders without throwing', async () => {
    const { container } = renderWithTheme(<RichEditor />);
    expect(container.querySelector('.kb-component')).not.toBeNull();
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
  });

  it('notifies edits synchronously before delayed serialization, but not selection changes', async () => {
    const onEdit = vi.fn();
    const onChange = vi.fn();
    const onReady = vi.fn();
    renderWithTheme(
      <RichEditor onEdit={onEdit} onChange={onChange} onReady={onReady} />
    );
    await waitFor(() => expect(onReady).toHaveBeenCalled());
    await transactionHandler()();
    expect(onEdit).not.toHaveBeenCalled();
    let resolve!: (buffer: Uint8Array) => void;
    editorMock.saveDocument.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        })
    );
    docMock.current = { id: 'edited' };
    const pending = transactionHandler()();
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
    resolve(new globalThis.TextEncoder().encode('Edited'));
    await pending;
    expect(onChange).toHaveBeenCalledWith('Edited');
  });

  it('destroys the editor on unmount', async () => {
    const { unmount } = renderWithTheme(<RichEditor value="# hi" />);
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    unmount();
    expect(editorMock.destroy).toHaveBeenCalled();
  });

  it('plain mode does not load the yjs collab kit', async () => {
    renderWithTheme(<RichEditor />);
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    expect(huddleYjsKit).not.toHaveBeenCalled();
    expect(changeRoom).not.toHaveBeenCalled();
  });

  it('installs additional host editor kits beside the standard kit', async () => {
    const kit = { name: 'host-fields', getExtensions: () => [] };
    renderWithTheme(<RichEditor editorKits={[kit]} />);
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    const kits = (
      coreEditorCreate.mock.calls[0][0] as { editorKits: unknown[] }
    ).editorKits;
    expect(kits).toHaveLength(2);
    expect(kits[1]).toBe(kit);
  });

  it('collab mode includes the yjs kit and joins the room', async () => {
    renderWithTheme(
      <RichEditor
        value="# shared"
        collab={{
          room: 'room-1',
          wsUrl: 'ws://example.test/yjs',
          params: { token: 't' },
        }}
      />
    );
    await waitFor(() => expect(changeRoom).toHaveBeenCalledWith('room-1'));
    // The yjs kit was constructed with the caller's url + auth params …
    expect(huddleYjsKit).toHaveBeenCalledWith(
      'ws://example.test/yjs',
      { token: 't' },
      undefined, // no WebSocketPolyfill override
      undefined // no user — anonymous cursors
    );
    // … and handed to the editor.
    const kits = (
      coreEditorCreate.mock.calls[0][0] as {
        editorKits: { name: string }[];
      }
    ).editorKits;
    expect(kits.map((k) => k.name)).toEqual(['advanced-editor', 'yjs-editor']);
  });

  it('does not join the room when unmounted before content loads', async () => {
    let resolveLoad!: () => void;
    editorMock.loadDocumentText.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveLoad = resolve;
      })
    );
    const { unmount } = renderWithTheme(
      <RichEditor value="# shared" collab={{ room: 'room-1' }} />
    );
    await waitFor(() => expect(editorMock.loadDocumentText).toHaveBeenCalled());
    unmount();
    resolveLoad();
    await Promise.resolve(); // flush the continuation
    expect(changeRoom).not.toHaveBeenCalled();
    expect(editorMock.destroy).toHaveBeenCalled();
  });

  it('mounts into a disposable child div, not the React-owned host', async () => {
    const { container } = renderWithTheme(<RichEditor />);
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    const host = container.querySelector('.kb-component');
    const mounted = (coreEditorCreate.mock.calls[0][0] as { element: Element })
      .element;
    // `CoreEditor.destroy()` replaces its element with a clone — if that were
    // the host, React's ref would be left pointing at a detached node.
    expect(mounted).not.toBe(host);
    expect(host?.contains(mounted)).toBe(true);
  });

  it('exposes the editor content through the imperative handle', async () => {
    const ref = createRef<RichEditorHandle>();
    renderWithTheme(<RichEditor ref={ref} value="# hello" />);
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    await expect(ref.current?.getContent()).resolves.toBe('# hello');
  });

  // insertFiles mirrors the paste/drop pipeline (ExtensionMediaUpload): same
  // validation, upload-or-embed, and node insertion at the selection — so the
  // capture ribbon and pasting produce identical documents (mieweb/ui#733).
  describe('insertFiles', () => {
    const png = (name = 'shot.png', content = 'x') =>
      new File([content], name, { type: 'image/png' });

    it('uploads through mediaUpload.uploadHandler and inserts an image node at the selection', async () => {
      const uploadHandler = vi
        .fn()
        .mockResolvedValue('https://cdn.test/shot.png');
      const ref = createRef<RichEditorHandle>();
      renderWithTheme(<RichEditor ref={ref} mediaUpload={{ uploadHandler }} />);
      await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());

      const file = png();
      const result = await ref.current!.insertFiles!([file]);

      expect(uploadHandler).toHaveBeenCalledWith(file);
      expect(imageNodeCreate).toHaveBeenCalledWith({
        src: 'https://cdn.test/shot.png',
        alt: 'shot.png',
      });
      expect(dispatch).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ inserted: [file], skipped: [] });
    });

    it('embeds images as base64 data URLs without an uploadHandler, like paste does', async () => {
      const ref = createRef<RichEditorHandle>();
      renderWithTheme(<RichEditor ref={ref} />);
      await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());

      const result = await ref.current!.insertFiles!([png()]);

      expect(imageNodeCreate).toHaveBeenCalledWith({
        src: expect.stringMatching(/^data:image\/png;base64,/) as string,
        alt: 'shot.png',
      });
      expect(result.inserted).toHaveLength(1);
    });

    it('skips files the schema or limits reject, without throwing', async () => {
      const uploadHandler = vi.fn();
      const ref = createRef<RichEditorHandle>();
      renderWithTheme(
        <RichEditor ref={ref} mediaUpload={{ uploadHandler, maxFileSize: 1 }} />
      );
      await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());

      const pdf = new File(['x'], 'doc.pdf', { type: 'application/pdf' });
      const oversize = png('big.png', 'xx'); // 2 bytes > maxFileSize: 1
      const result = await ref.current!.insertFiles!([pdf, oversize]);

      expect(result).toEqual({ inserted: [], skipped: [pdf, oversize] });
      expect(dispatch).not.toHaveBeenCalled();
      expect(uploadHandler).not.toHaveBeenCalled();
    });

    it('reports an upload failure as skipped, not thrown', async () => {
      const uploadHandler = vi.fn().mockRejectedValue(new Error('offline'));
      const ref = createRef<RichEditorHandle>();
      renderWithTheme(<RichEditor ref={ref} mediaUpload={{ uploadHandler }} />);
      await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());

      const file = png();
      const result = await ref.current!.insertFiles!([file]);

      expect(result).toEqual({ inserted: [], skipped: [file] });
      expect(dispatch).not.toHaveBeenCalled();
    });
  });

  it('retains the exact loaded Markdown and emits no change on opening or selection', async () => {
    const source = '\n##  Assessment\n\nWeight: [198 lb](mdy:weight).  \n\n';
    const ref = createRef<RichEditorHandle>();
    const onChange = vi.fn();
    renderWithTheme(
      <RichEditor ref={ref} value={source} onChange={onChange} />
    );
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    await expect(ref.current?.getContent()).resolves.toBe(source);
    await transactionHandler()();
    expect(onChange).not.toHaveBeenCalled();
    expect(editorMock.saveDocument).not.toHaveBeenCalled();
  });

  it('preserves the replacement source when an external value reload completes', async () => {
    const ref = createRef<RichEditorHandle>();
    const onChange = vi.fn();
    const { rerender } = renderWithTheme(
      <RichEditor ref={ref} value="# first" onChange={onChange} />
    );
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    await ref.current?.getContent();
    const replacement = '#  New assessment\n\n[198 lb](mdy:weight)  \n';
    rerender(<RichEditor ref={ref} value={replacement} onChange={onChange} />);
    await expect(ref.current?.getContent()).resolves.toBe(replacement);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('serializes edits when reading content for submit', async () => {
    const ref = createRef<RichEditorHandle>();
    renderWithTheme(<RichEditor ref={ref} value="# original" />);
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    await ref.current?.getContent();
    docMock.current = { id: 'edited' };
    await expect(ref.current?.getContent()).resolves.toBe('# hello');
    expect(editorMock.saveDocument).toHaveBeenCalledTimes(1);
  });

  it('accepts a content read as the source for later reads and clinical projections', async () => {
    const ref = createRef<RichEditorHandle>();
    const onChange = vi.fn();
    renderWithTheme(
      <RichEditor ref={ref} value="# original" onChange={onChange} />
    );
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    await ref.current?.getContent();
    docMock.current = { id: 'edited' };
    await expect(ref.current?.getContent()).resolves.toBe('# hello');
    await expect(ref.current?.getContent()).resolves.toBe('# hello');
    const before = docMock.current;
    docMock.current = { id: 'clinical-projection' };
    await transactionHandler()(
      new globalThis.CustomEvent('transaction', {
        detail: {
          transaction: {
            before,
            getMeta: (key: string) => key === MDY_PROJECTION_META,
          },
        },
      })
    );
    await expect(ref.current?.getContent()).resolves.toBe('# hello');
    await transactionHandler()();
    expect(editorMock.saveDocument).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('reports a failed initial load and rejects content reads', async () => {
    const failure = new Error('WASM grammar failed to load');
    editorMock.loadDocumentText.mockRejectedValueOnce(failure);
    const ref = createRef<RichEditorHandle>();
    const onError = vi.fn();
    const onChange = vi.fn();
    renderWithTheme(
      <RichEditor
        ref={ref}
        value="# original"
        onError={onError}
        onChange={onChange}
      />
    );
    await waitFor(() => expect(onError).toHaveBeenCalledWith(failure));
    await expect(ref.current?.getContent()).rejects.toBe(failure);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps the exact source after a clean host projection update', async () => {
    const ref = createRef<RichEditorHandle>();
    const onChange = vi.fn();
    const source = '##  Assessment\n\n[198 lb](mdy:weight)  \n';
    renderWithTheme(
      <RichEditor ref={ref} value={source} onChange={onChange} />
    );
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    await ref.current?.getContent();
    const before = docMock.current;
    docMock.current = { id: 'projection' };
    await transactionHandler()(
      new globalThis.CustomEvent('transaction', {
        detail: {
          transaction: {
            before,
            getMeta: (key: string) => key === MDY_PROJECTION_META,
          },
        },
      })
    );
    await expect(ref.current?.getContent()).resolves.toBe(source);
    expect(onChange).not.toHaveBeenCalled();
    expect(editorMock.saveDocument).not.toHaveBeenCalled();
  });

  it('discards a serialized transaction when a newer edit has arrived', async () => {
    const ref = createRef<RichEditorHandle>();
    const onChange = vi.fn();
    renderWithTheme(
      <RichEditor ref={ref} value="# original" onChange={onChange} />
    );
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    await ref.current?.getContent();
    let finishSave!: (buffer: Uint8Array) => void;
    editorMock.saveDocument.mockReturnValueOnce(
      new Promise<Uint8Array>((resolve) => {
        finishSave = resolve;
      })
    );
    docMock.current = { id: 'first-edit' };
    const first = transactionHandler()();
    docMock.current = { id: 'second-edit' };
    await transactionHandler()();
    finishSave(new TextEncoder().encode('# stale first edit'));
    await first;
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('# hello');
  });

  it('does not return an outdated save when a newer external body is loaded', async () => {
    const ref = createRef<RichEditorHandle>();
    const { rerender } = renderWithTheme(
      <RichEditor ref={ref} value="# original" />
    );
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    await ref.current?.getContent();
    let finishSave!: (buffer: Uint8Array) => void;
    editorMock.saveDocument.mockReturnValueOnce(
      new Promise<Uint8Array>((resolve) => {
        finishSave = resolve;
      })
    );
    docMock.current = { id: 'edited' };
    const pending = ref.current!.getContent();
    await waitFor(() => expect(editorMock.saveDocument).toHaveBeenCalled());
    const replacement = '#  New MCP body\n\n[200 lb](mdy:weight)  \n';
    rerender(<RichEditor ref={ref} value={replacement} />);
    await waitFor(() =>
      expect(editorMock.loadDocumentText).toHaveBeenLastCalledWith(
        'text/x-markdown',
        replacement
      )
    );
    finishSave(new TextEncoder().encode('# stale local body'));
    await expect(pending).resolves.toBe(replacement);
  });

  it('retries a content read after a live projection refresh while retaining free prose', async () => {
    const ref = createRef<RichEditorHandle>();
    const onChange = vi.fn();
    renderWithTheme(
      <RichEditor ref={ref} value="# original" onChange={onChange} />
    );
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    await ref.current?.getContent();
    let finishSave!: (buffer: Uint8Array) => void;
    editorMock.saveDocument.mockReturnValueOnce(
      new Promise<Uint8Array>((resolve) => {
        finishSave = resolve;
      })
    );
    docMock.current = { id: 'authored-edit' };
    const pending = ref.current!.getContent();
    await waitFor(() => expect(editorMock.saveDocument).toHaveBeenCalled());
    const before = docMock.current;
    docMock.current = { id: 'same-prose-new-data' };
    await transactionHandler()(
      new globalThis.CustomEvent('transaction', {
        detail: {
          transaction: {
            before,
            getMeta: (key: string) => key === MDY_PROJECTION_META,
          },
        },
      })
    );
    finishSave(new TextEncoder().encode('# old projected value'));
    await expect(pending).resolves.toBe('# hello');
    expect(onChange).toHaveBeenCalledWith('# hello');
    expect(editorMock.saveDocument).toHaveBeenCalledTimes(2);
  });

  it('publishes the freshest prose after a projection overtakes a pending edit save', async () => {
    const ref = createRef<RichEditorHandle>();
    const onChange = vi.fn();
    renderWithTheme(
      <RichEditor ref={ref} value="# original" onChange={onChange} />
    );
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    await ref.current?.getContent();
    let finishOldSave!: (buffer: Uint8Array) => void;
    editorMock.saveDocument.mockReturnValueOnce(
      new Promise<Uint8Array>((resolve) => {
        finishOldSave = resolve;
      })
    );
    const freshest = '# Authored prose\n\n[200 lb](mdy:weight)';
    editorMock.saveDocument.mockResolvedValueOnce(
      new TextEncoder().encode(freshest)
    );
    docMock.current = { id: 'authored-edit-old-data' };
    const oldSave = transactionHandler()();
    const before = docMock.current;
    docMock.current = { id: 'same-prose-fresh-data' };
    await transactionHandler()(
      new globalThis.CustomEvent('transaction', {
        detail: {
          transaction: {
            before,
            getMeta: (key: string) => key === MDY_PROJECTION_META,
          },
        },
      })
    );
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(freshest));
    finishOldSave(
      new TextEncoder().encode('# Authored prose\n\n[198 lb](mdy:weight)')
    );
    await oldSave;
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(editorMock.saveDocument).toHaveBeenCalledTimes(2);
  });

  it.each(['ordinary reload', 'dismissed reload', 'another control'])(
    'respects focus ownership after a pending %s',
    async (scenario) => {
      const ref = createRef<RichEditorHandle>();
      const { rerender, container } = renderWithTheme(
        <RichEditor ref={ref} value="# one" />
      );
      await ref.current!.getContent();
      const input = editorMock.view.dom;
      input.tabIndex = 0;
      container.appendChild(input);
      input.focus();
      const hasFocus = vi
        .spyOn(editorMock.view, 'hasFocus')
        .mockReturnValue(true);
      editorMock.view.focus.mockClear();
      let finishLoad!: () => void;
      editorMock.loadDocumentText.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishLoad = resolve;
        })
      );
      rerender(<RichEditor ref={ref} value="# two" />);
      await waitFor(() => expect(finishLoad).toBeDefined());
      if (scenario === 'dismissed reload') dismissEditorFocus(input);
      else input.blur();
      const other = document.createElement('button');
      container.appendChild(other);
      if (scenario === 'another control') other.focus();
      finishLoad();
      await ref.current!.getContent();
      expect(editorMock.view.focus).toHaveBeenCalledTimes(
        scenario === 'ordinary reload' ? 1 : 0
      );
      hasFocus.mockRestore();
      input.remove();
    }
  );

  it.each([
    { strict: true, pending: 'Before' },
    { strict: false, pending: 'S' },
  ])(
    'keeps the caret through an intermediate render while typing (strictValue=$strict)',
    async ({ strict, pending }) => {
      const onReady = vi.fn();
      const accepted = vi.fn();
      function Host() {
        const [value, setValue] = useState('Before');
        const [, renderForm] = useState(0);
        return (
          <RichEditor
            strictValue={strict}
            value={value}
            onReady={onReady}
            onChange={(next) => {
              // An unrelated render or a delayed echo of the first letter can
              // land before the host accepts the latest text.
              flushSync(() => {
                setValue(pending);
                renderForm((tick) => tick + 1);
              });
              setValue(next);
              accepted(next);
            }}
          />
        );
      }
      renderWithTheme(<Host />);
      await waitFor(() => expect(onReady).toHaveBeenCalled());
      editorMock.loadDocumentText.mockClear();
      editorMock.saveDocument.mockResolvedValueOnce(
        new globalThis.TextEncoder().encode('Shortcut bullet')
      );
      docMock.current = { id: 'typed' };
      await act(async () => {
        await transactionHandler()();
      });
      expect(accepted).toHaveBeenCalledExactlyOnceWith('Shortcut bullet');
      expect(editorMock.loadDocumentText).not.toHaveBeenCalled();
    }
  );

  it.each([true, false])(
    'handles a host that ignores the edit (strictValue=%s)',
    async (strict) => {
      const onReady = vi.fn();
      const onChange = vi.fn();
      renderWithTheme(
        <RichEditor
          strictValue={strict}
          value="Before"
          onReady={onReady}
          onChange={onChange}
        />
      );
      await waitFor(() => expect(onReady).toHaveBeenCalled());
      editorMock.loadDocumentText.mockClear();
      docMock.current = { id: 'declined' };
      await act(async () => {
        await transactionHandler()();
      });
      expect(onChange).toHaveBeenCalledTimes(1);
      if (strict) {
        expect(editorMock.loadDocumentText).toHaveBeenCalledExactlyOnceWith(
          'text/x-markdown',
          'Before'
        );
      } else {
        expect(editorMock.loadDocumentText).not.toHaveBeenCalled();
      }
    }
  );

  it('reloads when value changes, without echoing the load back', async () => {
    const onChange = vi.fn();
    const { rerender } = renderWithTheme(
      <RichEditor value="# one" onChange={onChange} />
    );
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    onChange.mockClear();

    // Hold the load open: the transactions it dispatches must not be reported
    // as edits, or the caller's own `value` echoes back through `onChange`.
    let finishLoad!: () => void;
    editorMock.loadDocumentText.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishLoad = resolve;
      })
    );

    rerender(<RichEditor value="# two" onChange={onChange} />);
    await waitFor(() =>
      expect(editorMock.loadDocumentText).toHaveBeenLastCalledWith(
        'text/x-markdown',
        '# two'
      )
    );

    await transactionHandler()();
    expect(onChange).not.toHaveBeenCalled();

    finishLoad();
  });

  // The Yjs kit is an optional peer behind a dynamic import, so it can be
  // absent, stale or unreachable at runtime. It must not take the editor with
  // it: before this was handled, a failed load rejected `setup()` and the
  // consumer was left with an empty container — no editor, no error it could
  // see, and no way to edit the document at all.
  describe('when the collab kit fails to load', () => {
    it('still mounts an editor, as a local one', async () => {
      collabKitLoadError = new Error(
        'Failed to fetch dynamically imported module'
      );

      const { container } = renderWithTheme(
        <RichEditor value="# shared" collab={{ room: 'room-1' }} />
      );

      await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
      expect(container.querySelector('.kb-component')).not.toBeNull();
      const kits = (
        coreEditorCreate.mock.calls[0][0] as { editorKits: { name: string }[] }
      ).editorKits;
      expect(kits.map((k) => k.name)).toEqual(['advanced-editor']);
    });

    it('does not try to join a room it has no kit for', async () => {
      collabKitLoadError = new Error(
        'Failed to fetch dynamically imported module'
      );

      renderWithTheme(
        <RichEditor value="# shared" collab={{ room: 'room-1' }} />
      );

      await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
      await waitFor(() =>
        expect(editorMock.loadDocumentText).toHaveBeenCalled()
      );
      expect(changeRoom).not.toHaveBeenCalled();
    });

    // The fallback builds a second, local kit. Handing it `mediaUpload` is
    // easy to forget, and forgetting is silent: the stock extension returns
    // and pasted images go back to being embedded as base64.
    it('keeps the configured media upload when it degrades to local', async () => {
      collabKitLoadError = new Error(
        'Failed to fetch dynamically imported module'
      );
      const uploadHandler = vi.fn().mockResolvedValue('https://cdn.test/a.png');

      renderWithTheme(
        <RichEditor
          value="# shared"
          collab={{ room: 'room-1' }}
          mediaUpload={{ uploadHandler }}
        />
      );

      await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
      // `getExtensions` is lazy, so read the names first — that is what
      // constructs the extensions this asserts on.
      const names = extensionNames();
      expect(extensionMediaUpload).toHaveBeenCalledWith({ uploadHandler });
      expect(names.filter((name) => name === 'mediaUpload')).toHaveLength(1);
    });

    it('tells the host through onUnavailable', async () => {
      const failure = new Error('Failed to fetch dynamically imported module');
      collabKitLoadError = failure;
      const onUnavailable = vi.fn();

      renderWithTheme(
        <RichEditor
          value="# shared"
          collab={{ room: 'room-1', onUnavailable }}
        />
      );

      await waitFor(() => expect(onUnavailable).toHaveBeenCalledWith(failure));
    });

    it('leaves onUnavailable alone when collaboration starts normally', async () => {
      const onUnavailable = vi.fn();

      renderWithTheme(
        <RichEditor
          value="# shared"
          collab={{ room: 'room-1', onUnavailable }}
        />
      );

      await waitFor(() => expect(changeRoom).toHaveBeenCalledWith('room-1'));
      expect(onUnavailable).not.toHaveBeenCalled();
    });
  });

  it('collab mode ignores value changes so the CRDT stays authoritative', async () => {
    const { rerender } = renderWithTheme(
      <RichEditor value="# one" collab={{ room: 'room-1' }} />
    );
    await waitFor(() => expect(changeRoom).toHaveBeenCalled());
    editorMock.loadDocumentText.mockClear();
    rerender(<RichEditor value="# two" collab={{ room: 'room-1' }} />);
    expect(editorMock.loadDocumentText).not.toHaveBeenCalled();
  });

  it('skips re-serializing when only the selection changed', async () => {
    // ProseMirror fires a transaction for arrow keys, clicks and blurs too.
    // Serializing the document for those costs a tree-sitter pass and a React
    // render per caret move.
    const onChange = vi.fn();
    renderWithTheme(<RichEditor onChange={onChange} />);
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    editorMock.saveDocument.mockClear();
    onChange.mockClear();

    await transactionHandler()();
    await transactionHandler()();

    expect(editorMock.saveDocument).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('re-serializes when the document actually changed', async () => {
    const onChange = vi.fn();
    renderWithTheme(<RichEditor onChange={onChange} />);
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    editorMock.saveDocument.mockClear();
    onChange.mockClear();

    docMock.current = { id: 'doc-1' };
    await transactionHandler()();

    expect(editorMock.saveDocument).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('# hello');
  });

  it('replaces the media-upload extension with a configured one', async () => {
    // Without an uploadHandler the extension embeds pasted images in the
    // document as base64 `data:` URLs, so a host that persists its documents
    // has to be able to configure it. The kit builds its extensions with no
    // options, and options are fixed at construction, so the stock instance has
    // to be dropped rather than adjusted.
    const uploadHandler = vi.fn().mockResolvedValue('https://cdn.test/a.png');
    renderWithTheme(<RichEditor mediaUpload={{ uploadHandler }} />);
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());

    const names = extensionNames();
    expect(extensionMediaUpload).toHaveBeenCalledWith({ uploadHandler });
    // Exactly one — the stock instance is gone, not shadowed by a second.
    expect(names.filter((name) => name === 'mediaUpload')).toHaveLength(1);
  });

  it('leaves the default media-upload extension alone when unconfigured', async () => {
    renderWithTheme(<RichEditor />);
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());

    expect(extensionMediaUpload).not.toHaveBeenCalled();
    expect(extensionNames()).toContain('mediaUpload');
  });

  it('drops the teardown-unsafe extensions, and keeps history in plain mode', async () => {
    renderWithTheme(<RichEditor />);
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());

    const names = extensionNames();
    // `autocomplete`/`hover` fire debounced callbacks at a destroyed view.
    expect(names).not.toContain('autocomplete');
    expect(names).not.toContain('hover');
    // `history` only conflicts with the Yjs CRDT, so plain mode keeps undo.
    expect(names).toContain('history');
    expect(names).toContain('bold');
  });

  // The textbox-surface attributes from the most recent `setProps` call.
  const lastSurfaceAttributes = () =>
    setProps.mock.calls
      .map(
        ([props]) =>
          (props as { attributes?: Record<string, string> }).attributes
      )
      .filter(Boolean)
      .pop();

  it('disabled makes the surface read-only and labelled', async () => {
    const { container } = renderWithTheme(
      <RichEditor disabled id="note-body" aria-labelledby="note-label" />
    );
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    const host = container.querySelector('#note-body');
    expect(host).toHaveAttribute('aria-disabled', 'true');
    expect(host).not.toHaveAttribute('aria-labelledby');
    expect(lastSurfaceAttributes()).toMatchObject({
      role: 'textbox',
      'aria-labelledby': 'note-label',
    });
    expect(
      (coreEditorCreate.mock.calls[0][0] as { readOnly?: boolean }).readOnly
    ).toBe(true);
    const editable = setProps.mock.calls
      .map(([props]) => (props as { editable?: () => boolean }).editable)
      .filter(Boolean)
      .pop();
    expect(editable?.()).toBe(false);
    expect(editorMock.view.dom.hasAttribute('tabindex')).toBe(false);
  });

  it('readOnly announces aria-readonly on the textbox surface, not the host', async () => {
    const { container } = renderWithTheme(
      <RichEditor readOnly id="note-body" aria-label="Note body" />
    );
    await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
    // `aria-readonly` is only valid alongside a role that supports it; the
    // host div is roleless, so it belongs on the textbox surface instead.
    expect(container.querySelector('#note-body')).not.toHaveAttribute(
      'aria-readonly'
    );
    expect(lastSurfaceAttributes()).toMatchObject({
      role: 'textbox',
      'aria-readonly': 'true',
    });
    const editable = setProps.mock.calls
      .map(([props]) => (props as { editable?: () => boolean }).editable)
      .filter(Boolean)
      .pop();
    expect(editable?.()).toBe(false);
    // Losing contenteditable costs keyboard focusability; the surface gets
    // it back with an owned tabindex (disabled surfaces must not).
    expect(editorMock.view.dom.getAttribute('tabindex')).toBe('0');
  });

  it.each([
    { label: 'aria-label', props: { 'aria-label': 'Note body' } },
    { label: 'aria-labelledby', props: { 'aria-labelledby': 'note-label' } },
  ])(
    'restates kb-editor in the surface attributes set for $label',
    async ({ props }) => {
      // `setProps({ attributes })` REPLACES the attributes createView
      // installed — including Kerebron's own `class: 'kb-editor'`, which every
      // kerebron.css rule is scoped to. Dropping it leaves headings/lists
      // rendering as plain text (mieweb/ui#796), so the class must survive
      // both the initial labelling pass and later read-state updates.
      const { container, rerender } = renderWithTheme(
        <RichEditor {...props} />
      );
      const host = container.querySelector('.kb-component');
      // Naming a roleless wrapper is invalid, even before setup completes.
      expect(host).not.toHaveAttribute('aria-label');
      expect(host).not.toHaveAttribute('aria-labelledby');
      await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
      expect(lastSurfaceAttributes()).toMatchObject({
        class: 'kb-editor',
        role: 'textbox',
        ...props,
      });

      setProps.mockClear();
      rerender(<RichEditor {...props} readOnly />);
      await waitFor(() => expect(setProps).toHaveBeenCalled());
      expect(host).not.toHaveAttribute('aria-label');
      expect(host).not.toHaveAttribute('aria-labelledby');
      expect(lastSurfaceAttributes()).toMatchObject({
        class: 'kb-editor',
        'aria-readonly': 'true',
        ...props,
      });
    }
  );

  it('follows dark mode changes without remounting the editor', async () => {
    const root = document.documentElement;
    const initialClassName = root.className;
    const initialTheme = root.getAttribute('data-theme');
    root.classList.remove('dark');
    root.removeAttribute('data-theme');

    try {
      const { container } = renderWithTheme(<RichEditor id="note-body" />);
      await waitFor(() => expect(coreEditorCreate).toHaveBeenCalled());
      const host = container.querySelector('#note-body');
      expect(host?.classList.contains('kb-component--dark')).toBe(false);

      root.classList.add('dark');
      await waitFor(() =>
        expect(host?.classList.contains('kb-component--dark')).toBe(true)
      );

      root.classList.remove('dark');
      root.dataset.theme = 'dark';
      await waitFor(() =>
        expect(host?.classList.contains('kb-component--dark')).toBe(true)
      );

      root.removeAttribute('data-theme');
      await waitFor(() =>
        expect(host?.classList.contains('kb-component--dark')).toBe(false)
      );
      // A theme swap is a class swap: the editor was created exactly once.
      expect(coreEditorCreate).toHaveBeenCalledTimes(1);
    } finally {
      root.className = initialClassName;
      if (initialTheme === null) {
        root.removeAttribute('data-theme');
      } else {
        root.setAttribute('data-theme', initialTheme);
      }
    }
  });
});

describe('CodeEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    collabKitLoadError = null;
  });

  it('renders without throwing', () => {
    const { container } = renderWithTheme(<CodeEditor lang="javascript" />);
    expect(container.querySelector('.kb-component')).not.toBeNull();
  });

  it('destroys the editor on unmount', () => {
    const { unmount } = renderWithTheme(
      <CodeEditor value="const a = 1;" lang="javascript" />
    );
    unmount();
    expect(editorMock.destroy).toHaveBeenCalled();
  });
});
