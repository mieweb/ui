'use client';

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

import { CoreEditor, type AssetLoad, type EditorKit } from '@kerebron/editor';
import { createAssetLoad } from '@kerebron/wasm/web';

import { useIsDarkMode } from '../../hooks/useIsDarkMode';
import {
  MentionMenu,
  type MentionSelectHandler,
} from '../Messaging/useMentionAutocomplete';
import type { ReferenceTrigger } from '../ReferenceChip/references';
import { useEditorReferences } from './editorReferences';
import { MDY_PROJECTION_META } from './mdyTransaction';
import { focusDismissalVersion } from './focusRestoration';
import {
  insertMediaFiles,
  replaceImageSrc,
  type InsertFilesResult,
} from './insertMediaFiles';
import {
  createEditorKits,
  type CollabConfig,
  type MediaUploadOptions,
  type ModifyMenu,
} from './editorKits';

export type {
  CollabConfig,
  MediaUploadOptions,
  MenuElement,
  ModifyMenu,
} from './editorKits';
export type { InsertFilesResult } from './insertMediaFiles';

const MARKDOWN_TYPE = 'text/x-markdown';
const NO_TRIGGERS: ReferenceTrigger[] = [];

/**
 * The markdown converter's tree-sitter WASM init is not concurrency-safe, so
 * every editor's *first* load queues behind the previous one. Later loads (a
 * `value` change) are free — by then the grammars are warm.
 */
let initialLoadQueue: Promise<unknown> = Promise.resolve();

function queueInitialLoad(load: () => Promise<void>): Promise<void> {
  const queued = initialLoadQueue.catch(() => undefined).then(load);
  initialLoadQueue = queued.catch(() => undefined);
  return queued;
}

export interface RichEditorProps {
  /** Markdown to load. Changing it reloads the editor unless `collab` is set. */
  value?: string;
  /** Called with the editor's markdown content whenever it changes. */
  onChange?: (value: string) => void;
  /** Called synchronously for document edits, before content serialization. */
  onEdit?: () => void;
  /** Called when editor setup or a Markdown load fails. getContent also rejects. */
  onError?: (error: unknown) => void;
  /** Called after the initial Markdown load completes. */
  onReady?: (editor: CoreEditor) => void;
  /** Whether to render the live markdown output preview. Defaults to `false`. */
  showPreview?: boolean;
  /**
   * Enable live collaborative editing (Yjs) for the given room. When set, the
   * editor connects to the `/yjs` websocket relay and every peer in the same
   * `room` co-edits one shared document. Uncontrolled like `value` — remount via
   * `key` to switch rooms.
   *
   * Best-effort: if the Yjs kit cannot be loaded the editor still mounts, as a
   * local one, and `collab.onUnavailable` is called. Pass that callback if
   * unshared editing is something your users need to be told about.
   */
  collab?: CollabConfig;
  /** Read-only surface: no typing, and the content dims. */
  disabled?: boolean;
  /**
   * Lock edits while keeping the surface focusable and selectable, without
   * the dimmed `disabled` styling. Applied from creation, so the document
   * cannot be edited even while the initial load is still in flight.
   */
  readOnly?: boolean;
  /**
   * Id for the editor host element — an `aria-labelledby`/`aria-describedby`
   * anchor. The host is a `div`, not a labelable control, so a
   * `<label htmlFor>` will not associate; name the editor with `aria-label`
   * or `aria-labelledby` instead.
   */
  id?: string;
  /** Extra classes on the editor surface, beside `kb-component`. */
  className?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  /**
   * Where the tree-sitter WASM grammars load from. Defaults to
   * `createAssetLoad('/kerebron-wasm')`; supply your own when the host serves
   * `@kerebron/wasm`'s `assets/` somewhere else.
   */
  assetLoad?: AssetLoad;
  /**
   * How files pasted or dropped into the editor are handled.
   *
   * **Set `uploadHandler` if your documents are persisted anywhere.** Without
   * it, a pasted image is embedded in the document as a base64 `data:` URL and
   * a video as a blob object URL: a 4 MB screenshot becomes ~5.8 MB of
   * markdown, which most APIs will refuse, and an object URL is dead as soon as
   * the page reloads. `uploadHandler` receives the file and returns the URL to
   * reference it by, so the document carries a link instead of the bytes.
   *
   * ```tsx
   * <RichEditor
   *   mediaUpload={{ uploadHandler: (file) => uploadToMyMediaStore(file) }}
   * />
   * ```
   *
   * Read once, when the editor mounts — like {@link collab}, remount via `key`
   * to change it.
   */
  mediaUpload?: MediaUploadOptions;
  /** Additional editor kits, installed once when the editor mounts. */
  editorKits?: EditorKit[];
  /**
   * Inline references: one trigger per kind, e.g. `@` for people and `#` for
   * tickets. Typing a trigger's character searches its records; a pick is an
   * atomic chip, saved in `value` as a Markdown link (`[label](href)`), and
   * links a trigger claims load back as chips. Whether references are on is
   * read once, when the editor mounts; the triggers themselves (their
   * `search`) are read on every use.
   */
  triggers?: ReferenceTrigger[];
  /** Confirm an `@` mention before inserting its chip. Return false to cancel. */
  onMentionSelect?: MentionSelectHandler;
  /**
   * Reshape the stock toolbar before it renders: receives the menu's item
   * groups and returns the groups to render — append custom controls (a
   * macros toggle, dictation) or drop stock ones. Read once, when the editor
   * mounts — like {@link collab}, remount via `key` to change it.
   */
  modifyMenu?: ModifyMenu;
  /**
   * Schema extensions to remove by name (e.g. `['task_list', 'task_item']`).
   * The toolbar, input rules and paste handling are all schema-driven, so
   * dropping a node here removes the whole feature in one move. Read once,
   * when the editor mounts — like {@link collab}, remount via `key` to
   * change it.
   */
  omitExtensions?: readonly string[];
  /**
   * MIME type of the `value`/`onChange` contract (`'text/x-markdown'` by
   * default; pass `'text/html'` for an HTML-valued surface). Governs both
   * how `value` is parsed and what `onChange`/`getContent()` emit.
   */
  valueType?: string;
  /**
   * Converge the document to `value` on every render, not only when the
   * prop changes — native controlled-input semantics: when a host's
   * `onChange` does not echo an edit back into `value`, the edit reverts.
   * A rejected edit leaves the prop identity unchanged while the document
   * moved on, which a change-gated reload can never see. Off by default,
   * which tolerates read-once hosts that call `getContent()` on submit.
   */
  strictValue?: boolean;
}

export interface RichEditorHandle {
  /**
   * The editor's markdown, awaiting the initial load. `onChange` can lag the
   * last keystroke, so read this on submit rather than trusting mirrored state.
   */
  getContent: () => Promise<string>;
  /** Focus the editor, restoring the caret where the writer left it. */
  focus: () => void;
  /**
   * Insert image/video files at the current selection through the same
   * validation and upload pipeline as paste/drop — honoring the mount-time
   * {@link RichEditorProps.mediaUpload} options, so with an `uploadHandler`
   * the document carries URLs and without one images embed as base64.
   * Files the schema or limits reject come back in `skipped`; nothing throws.
   *
   * Optional so existing implementers of this handle (wrappers exposing
   * `getContent`/`focus` only) keep compiling — call as `insertFiles?.()`.
   */
  insertFiles?: (files: File[]) => Promise<InsertFilesResult>;
  /**
   * Replace the `src` of the image node currently showing `src` with `file`,
   * through the same mount-time {@link RichEditorProps.mediaUpload} pipeline
   * as insertion — the save path of the annotate flow (mieweb/ui#735).
   * `occurrence` disambiguates duplicates: the index of the target among
   * same-src images in document order (defaults to the first).
   * Resolves `false` when the file fails validation, the upload rejects, or
   * the image left the document mid-upload; nothing throws.
   *
   * Optional for the same compatibility reason as `insertFiles`.
   */
  replaceImage?: (
    src: string,
    file: File,
    occurrence?: number
  ) => Promise<boolean>;
}

/**
 * Markdown editor over Kerebron's `CoreEditor`.
 *
 * The editor mounts into a **disposable child div**: `CoreEditor.destroy()`
 * replaces its host element with a clone, which would strand React's ref (and,
 * under StrictMode's double-mount, leave the live editor detached behind a
 * dead clone).
 */
const RichEditor = forwardRef<RichEditorHandle, RichEditorProps>(
  function RichEditor(
    {
      value = '',
      onChange,
      onEdit,
      onError,
      onReady,
      showPreview = false,
      collab,
      disabled = false,
      readOnly = false,
      id,
      className,
      'aria-label': ariaLabel,
      'aria-labelledby': ariaLabelledBy,
      assetLoad,
      mediaUpload,
      editorKits: additionalEditorKits,
      triggers,
      onMentionSelect,
      modifyMenu,
      omitExtensions,
      valueType = MARKDOWN_TYPE,
      strictValue = false,
    },
    ref
  ) {
    const isDark = useIsDarkMode();
    const references = useEditorReferences(
      triggers ?? NO_TRIGGERS,
      onMentionSelect
    );
    // Installed once, with the editor, like the other kits.
    const referencesKitRef = useRef(triggers?.length ? references.kit : null);
    const hostRef = useRef<HTMLDivElement>(null);
    const editorInstance = useRef<CoreEditor | null>(null);
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const onEditRef = useRef(onEdit);
    onEditRef.current = onEdit;
    const onErrorRef = useRef(onError);
    onErrorRef.current = onError;
    const onReadyRef = useRef(onReady);
    onReadyRef.current = onReady;
    // Mirrors what the editor last held, so an echo of our own `onChange`
    // doesn't reload the document out from under the caret.
    const valueRef = useRef(value);
    const readyRef = useRef<Promise<void> | null>(null);
    const loadingRef = useRef(false);
    const loadVersionRef = useRef(0);
    // Return the exact source until a writer changes the loaded document.
    // Running the Markdown converter alone can normalize whitespace or links.
    const loadedDocRef = useRef<unknown>(null);
    const disabledRef = useRef(disabled);
    const readOnlyRef = useRef(readOnly);
    // `mediaUpload` is read once, on mount (see the prop docs); the handle's
    // `insertFiles` must honor those same options, so hold the mount value.
    const mediaUploadRef = useRef(mediaUpload);

    const [md, setMd] = useState<string>('');
    // A host may echo a previous keystroke after a new edit. Tag each
    // publication so only a render that includes it can reload the document.
    // A strict editor also needs this render when the host rejects the edit
    // by leaving its value unchanged.
    const latestEdit = useRef(0);
    const [renderedEdit, setRenderedEdit] = useState(0);
    const strictValueRef = useRef(strictValue);
    strictValueRef.current = strictValue;
    // Serializing the document is the expensive part of a transaction, so the
    // last doc that was serialized is kept to recognise the transactions that
    // did not change it. ProseMirror documents are immutable, so identity is an
    // exact test.
    const lastSerializedDoc = useRef<unknown>(null);
    // Read inside effects created once on mount.
    const showPreviewRef = useRef(showPreview);
    showPreviewRef.current = showPreview;
    const valueTypeRef = useRef(valueType);
    valueTypeRef.current = valueType;

    // The contenteditable surface has no implicit ARIA role, so labeling
    // attributes are only permitted alongside an explicit textbox role — and
    // `aria-readonly` is only valid on such a role, not on the host div.
    const surfaceAttributes = useCallback(
      () =>
        ariaLabel || ariaLabelledBy
          ? {
              // setProps REPLACES the attributes createView installed, so
              // Kerebron's own `class: 'kb-editor'` must be restated or the
              // surface loses every `.kb-editor` rule — kerebron.css restores
              // the heading/list styles Tailwind preflight strips, so without
              // this, "## " and the Heading menu still convert blocks but
              // h1–h6 render identically to body text (mieweb/ui#796). Same
              // move as the TextAreaRich adapter's own setProps.
              class: 'kb-editor',
              role: 'textbox',
              'aria-multiline': 'true',
              ...(ariaLabel ? { 'aria-label': ariaLabel } : {}),
              ...(ariaLabelledBy ? { 'aria-labelledby': ariaLabelledBy } : {}),
              ...(readOnlyRef.current ? { 'aria-readonly': 'true' } : {}),
            }
          : null,
      [ariaLabel, ariaLabelledBy]
    );

    // Applies the read state everywhere it matters: the view's `editable`
    // prop, the surface's ARIA attributes, and the stock toolbar — whose
    // buttons dispatch commands regardless of `editable`, so disabled and
    // readOnly must neutralize it with `inert` (blocks pointer and keyboard
    // access while the document's text stays selectable).
    // ProseMirror drops natural tabbability once `editable` is false, so a
    // read-only (not disabled) surface restores it with a direct tabindex —
    // tracked by ownership so a host-supplied tabindex (the TextAreaRich
    // adapter sets its own through `setProps`) is never touched.
    const ownsTabindexRef = useRef(false);
    const syncReadState = useCallback(() => {
      const editor = editorInstance.current;
      if (editor) {
        const attributes = surfaceAttributes();
        editor.view.setProps({
          editable: () => !disabledRef.current && !readOnlyRef.current,
          ...(attributes ? { attributes } : {}),
        });
        const dom = editor.view.dom as HTMLElement;
        if (readOnlyRef.current && !disabledRef.current) {
          if (!dom.hasAttribute('tabindex')) {
            dom.setAttribute('tabindex', '0');
            ownsTabindexRef.current = true;
          }
        } else if (ownsTabindexRef.current) {
          if (dom.getAttribute('tabindex') === '0')
            dom.removeAttribute('tabindex');
          ownsTabindexRef.current = false;
        }
      }
      const inert = disabledRef.current || readOnlyRef.current;
      for (const toolbar of hostRef.current?.querySelectorAll<HTMLElement>(
        '.kb-custom-menu, .kb-custom-menu__overflow-menu'
      ) ?? []) {
        toolbar.inert = inert;
      }
    }, [surfaceAttributes]);

    useEffect(() => {
      disabledRef.current = disabled;
      readOnlyRef.current = readOnly;
      syncReadState();
    }, [disabled, readOnly, syncReadState]);

    // Runs after every render (no dependency array): a `strictValue` surface
    // must converge even when the prop identity never changed — a rejected
    // edit keeps `value` as-is while the document moved on. The
    // `value === valueRef` guard keeps the common case free; non-strict
    // hosts additionally require the prop itself to have changed (tracked
    // manually below), preserving tolerance for read-once hosts.
    const lastValuePropRef = useRef(value);
    useEffect(() => {
      // A previous effect can run after the next keystroke but before the
      // host echoes it. Reloading stale text resets the caret mid-word.
      if (renderedEdit !== latestEdit.current) return;
      const propChanged = lastValuePropRef.current !== value;
      lastValuePropRef.current = value;
      // In collab mode the CRDT owns the content; reloading would fight it.
      if (collab || value === valueRef.current) return;
      if (!strictValue && !propChanged) return;
      valueRef.current = value;
      const editor = editorInstance.current;
      if (!editor) return;

      loadingRef.current = true;
      const loadVersion = ++loadVersionRef.current;
      const previousReady = readyRef.current;
      // Serialize reloads behind setup and one another. Saving while a reload
      // is pending awaits that same promise rather than reading stale prose.
      const pending = (previousReady ?? Promise.resolve())
        .catch(() => undefined)
        .then(async () => {
          if (editorInstance.current !== editor) return;
          // Reloading the document must not cost the writer their caret: a
          // host-composed update (macro pick, finding) lands mid-flow and
          // the next keystroke should keep going into the editable.
          const hadFocus = editor.view.hasFocus();
          const input = editor.view.dom as HTMLElement;
          const dismissalVersion = focusDismissalVersion(input);
          await editor.loadDocumentText(valueTypeRef.current, value);
          if (editorInstance.current !== editor) return;
          loadedDocRef.current = editor.view.state.doc;
          lastSerializedDoc.current = editor.view.state.doc;
          if (hadFocus && dismissalVersion === focusDismissalVersion(input)) {
            // The load can take long enough for the writer to move on —
            // only reclaim the caret when no other control has taken it.
            const active = input.ownerDocument.activeElement;
            if (
              !active ||
              active === input.ownerDocument.body ||
              input.contains(active)
            ) {
              editor.view.focus();
            }
          }
          if (showPreviewRef.current) setMd(value);
        })
        .finally(() => {
          if (
            editorInstance.current === editor &&
            loadVersion === loadVersionRef.current
          ) {
            loadingRef.current = false;
          }
        });
      readyRef.current = pending;
      void pending.catch((error) => {
        if (editorInstance.current !== editor) return;
        console.error('Failed to load markdown:', error);
        onErrorRef.current?.(error);
      });
    });

    useEffect(() => {
      if (!hostRef.current) return;
      const host = hostRef.current;

      // Set on cleanup so async continuations (kit loading and the
      // `loadDocumentText` chain) don't touch the editor after `destroy()`.
      let disposed = false;
      let editor: CoreEditor | null = null;

      const mount = document.createElement('div');
      host.appendChild(mount);

      // Listen to transactions and update markdown preview
      const onTransaction = async (event?: Event) => {
        const transaction = (
          event as
            | globalThis.CustomEvent<{
                transaction?: {
                  getMeta: (key: string) => unknown;
                  before: unknown;
                };
              }>
            | undefined
        )?.detail?.transaction;
        if (transaction?.getMeta(MDY_PROJECTION_META) === true) {
          const doc = editorInstance.current?.view.state.doc;
          if (transaction.before === loadedDocRef.current) {
            loadedDocRef.current = doc;
            lastSerializedDoc.current = doc;
          } else {
            lastSerializedDoc.current = null;
            // A host projection can overtake a pending user-edit save. That
            // older result is discarded below, so publish the newest composed
            // document even if the writer does not make another transaction.
            // A microtask coalesces a burst of clinical updates into one save.
            void Promise.resolve().then(() => {
              if (!disposed) return onTransaction();
            });
          }
          return;
        }
        // Programmatic loads are not edits — reporting them would echo the
        // caller's own `value` back through `onChange`.
        if (loadingRef.current || !editorInstance.current) return;

        // ProseMirror fires a transaction for every selection change too —
        // arrow keys, clicks, a blur. Serializing the whole document to
        // markdown for those costs a full tree-sitter pass and two React
        // renders for a caret move, so only a changed document is re-read.
        const { doc } = editorInstance.current.view.state;
        if (doc === lastSerializedDoc.current) return;
        lastSerializedDoc.current = doc;
        const loadVersion = loadVersionRef.current;
        onEditRef.current?.();

        try {
          const buffer = await editorInstance.current.saveDocument(
            valueTypeRef.current
          );
          const markdown = new globalThis.TextDecoder().decode(buffer);
          if (
            disposed ||
            loadingRef.current ||
            loadVersion !== loadVersionRef.current ||
            doc !== editorInstance.current?.view.state.doc
          ) {
            return;
          }
          valueRef.current = markdown;
          // A host can flush an unrelated render inside onChange. Only
          // reconcile once it has had a chance to accept or reject the edit.
          const trackEdit = strictValueRef.current || !!onChangeRef.current;
          if (trackEdit) latestEdit.current += 1;
          try {
            if (showPreviewRef.current) setMd(markdown);
            onChangeRef.current?.(markdown);
          } finally {
            if (trackEdit) setRenderedEdit(latestEdit.current);
          }
          // This source is now published. Future clinical-only projections
          // preserve it without starting another authored-prose write.
          loadedDocRef.current = doc;
        } catch (err) {
          // The document was marked as serialized before the attempt, to keep
          // selection-only transactions arriving mid-save from re-entering.
          // A failure has to undo that, or this document is never retried.
          lastSerializedDoc.current = null;
          console.error('Failed to save markdown:', err);
        }
      };

      // Initialize the editor. Both modes drop the teardown-unsafe extensions;
      // collaborative mode additionally swaps `history` for the Yjs CRDT sync
      // and lazy-loads the Yjs kit (see `editorKits.ts` for why).
      const setup = async () => {
        loadingRef.current = true;
        const loadVersion = ++loadVersionRef.current;
        // `collaborative` is false when a room was asked for but the Yjs kit
        // could not be loaded — the editor is still created, just a local one,
        // so there is no room to join below.
        const { kits: editorKits, collaborative } = await createEditorKits(
          collab,
          mediaUpload,
          modifyMenu,
          omitExtensions
        );
        if (disposed) return;

        editor = CoreEditor.create({
          element: mount,
          uri: 'file:///untitled.md',
          assetLoad: assetLoad ?? createAssetLoad('/kerebron-wasm'),
          editorKits: [
            ...editorKits,
            ...(referencesKitRef.current ? [referencesKitRef.current] : []),
            ...(additionalEditorKits ?? []),
          ],
          readOnly: disabledRef.current || readOnlyRef.current,
        });

        editorInstance.current = editor;
        syncReadState();
        editor.addEventListener('transaction', onTransaction);

        // Seed initial content, then populate the preview once on mount.
        //
        // In collaborative mode we still load the local markdown first, then
        // join the room: the Yjs binding seeds an *empty* shared document from
        // this content on the first join, and overwrites the editor with the
        // shared content when the room already has edits — so the stored
        // markdown is the starting point without ever double-inserting.
        const joinRoom = () => {
          if (collaborative && collab && editor && !disposed) {
            (
              editor.run as Record<string, (...args: unknown[]) => boolean>
            ).changeRoom?.(collab.room);
            reseedWhenRoomStaysEmpty();
          }
        };

        // The Yjs binding is supposed to seed an empty room from the local
        // content, but the sync import can land as an overwrite that blanks
        // the just-loaded seed (observed with extension-yjs 0.8.x). Heal it:
        // once the join settles, an empty document with a non-empty seed
        // means nobody's content won — reload the seed, which the binding
        // then pushes into the room. Joiners pass no value, so exactly one
        // participant ever does this.
        const seed = valueRef.current;
        const reseedWhenRoomStaysEmpty = () => {
          if (!seed) return;
          const check = async (attempt: number) => {
            if (disposed || !editorInstance.current) return;
            try {
              const buffer =
                await editorInstance.current.saveDocument(MARKDOWN_TYPE);
              const current = new globalThis.TextDecoder()
                .decode(buffer)
                .trim();
              if (disposed || !editorInstance.current) return;
              if (current) return; // somebody's content arrived — done
              if (attempt >= 2) {
                await editorInstance.current.loadDocumentText(
                  valueTypeRef.current,
                  seed
                );
                return;
              }
              setTimeout(() => void check(attempt + 1), 300);
            } catch {
              // A failed probe must not break the editor; the room stays as-is.
            }
          };
          setTimeout(() => void check(0), 300);
        };

        if (valueRef.current) {
          await queueInitialLoad(() =>
            editor!.loadDocumentText(valueTypeRef.current, valueRef.current)
          );
        }
        if (disposed) return;
        loadedDocRef.current = editor.view.state.doc;
        lastSerializedDoc.current = editor.view.state.doc;
        if (showPreviewRef.current) setMd(valueRef.current);
        if (loadVersion === loadVersionRef.current) loadingRef.current = false;
        onReadyRef.current?.(editor);
        joinRoom();
      };

      const pending = setup();
      readyRef.current = pending;
      // Observe the rejection without replacing the readiness promise: callers
      // must be able to detect a failed load instead of saving stale content.
      void pending.catch((error) => {
        if (disposed) return;
        loadingRef.current = false;
        console.error('Failed to set up editor:', error);
        onErrorRef.current?.(error);
      });

      // Cleanup on unmount
      return () => {
        disposed = true;
        editorInstance.current = null; // makes onTransaction's guard effective
        editor?.removeEventListener('transaction', onTransaction);
        editor?.destroy();
        readyRef.current = null;
        host.replaceChildren();
      };
      // Initial `value`/`collab` are intentionally only applied on mount
      // (uncontrolled). Remount via `key` to switch rooms.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        getContent: async (): Promise<string> => {
          while (true) {
            await readyRef.current;
            const editor = editorInstance.current;
            if (!editor) return valueRef.current;
            const doc = editor.view.state.doc;
            const loadVersion = loadVersionRef.current;
            if (doc === loadedDocRef.current) return valueRef.current;
            const buffer = await editor.saveDocument(valueTypeRef.current);
            if (
              editorInstance.current !== editor ||
              loadVersion !== loadVersionRef.current ||
              doc !== editor.view.state.doc
            )
              continue;
            const markdown = new globalThis.TextDecoder().decode(buffer);
            valueRef.current = markdown;
            loadedDocRef.current = doc;
            lastSerializedDoc.current = doc;
            return markdown;
          }
        },
        focus: (): void => {
          const apply = (): void => {
            const view = editorInstance.current?.view as
              | { focus?: () => void }
              | undefined;
            if (view?.focus) {
              view.focus();
              return;
            }
            hostRef.current
              ?.querySelector<HTMLElement>('[contenteditable="true"], textarea')
              ?.focus();
          };
          // Callers focus on mount; the editor may still be loading its kits.
          if (editorInstance.current) apply();
          else void readyRef.current?.then(apply, () => undefined);
        },
        insertFiles: async (files: File[]): Promise<InsertFilesResult> => {
          // Setup failures surface through `onError`; here they just mean
          // there is no document to insert into, so everything is skipped.
          await readyRef.current?.catch(() => undefined);
          const editor = editorInstance.current;
          if (!editor || !files.length)
            return { inserted: [], skipped: [...files] };
          return insertMediaFiles(
            editor.view,
            files,
            mediaUploadRef.current ?? {}
          );
        },
        replaceImage: async (
          src: string,
          file: File,
          occurrence?: number
        ): Promise<boolean> => {
          await readyRef.current?.catch(() => undefined);
          const editor = editorInstance.current;
          if (!editor) return false;
          return replaceImageSrc(
            editor.view,
            src,
            file,
            mediaUploadRef.current ?? {},
            occurrence
          );
        },
      }),
      []
    );

    return (
      <div>
        <div>
          <div
            ref={hostRef}
            id={id}
            className={[
              'kb-component',
              isDark ? 'kb-component--dark' : '',
              className ?? '',
            ]
              .filter(Boolean)
              .join(' ')}
            aria-disabled={disabled || undefined}
            style={{
              isolation: 'isolate',
              opacity: disabled ? 0.65 : undefined,
              pointerEvents: disabled ? 'none' : undefined,
            }}
          />
        </div>

        <MentionMenu
          mention={references.menu}
          label={references.activeTrigger?.label}
          dataSlot="rich-editor-reference-list"
        />

        {showPreview && (
          <div>
            <div>
              <h5>Markdown Output</h5>
              <pre>{md}</pre>
            </div>
          </div>
        )}
      </div>
    );
  }
);

RichEditor.displayName = 'RichEditor';

export { RichEditor };
