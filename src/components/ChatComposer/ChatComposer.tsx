import * as React from 'react';
import { flushSync } from 'react-dom';
import type { CoreEditor } from '@kerebron/editor';
import { TextSelection } from 'prosemirror-state';
import { Pin, Type } from 'lucide-react';
import { Button } from '../Button';
import { ButtonGroup } from '../ButtonGroup';
import { focusedChatInput } from './useChatTimelineSwipe';
import { dismissEditorFocus } from '../RichEditor/focusRestoration';
import { cn } from '../../utils/cn';
import { useMessages } from '../../utils/messages';
import { Dropdown, DropdownItem, DropdownSeparator } from '../Dropdown';
import { CaptureRibbon } from '../RichMediaCaptureEditor/CaptureRibbon';
import { AnnotateImageDialog } from '../RichMediaCaptureEditor/AnnotateImageDialog';
import {
  useComposerCapture,
  type ChatComposerCaptureRibbonOptions,
} from './useComposerCapture';
import { ChatComposerEditorDefault } from './editorDefault';
import { useComposerLayoutAnimation } from './useComposerLayoutAnimation';
import {
  ComposerModelSelector,
  type ComposerModelSelectorProps,
} from '../AI/ComposerModelSelector';
import {
  ComposerSelector,
  type ComposerSelectorOption,
} from './ComposerSelector';
import {
  AttachmentPreviewItem,
  DragDropZone,
  validateFile,
} from '../Messaging/AttachmentPicker';
import {
  hasBusyUpload,
  useAttachmentUploads,
  type AttachmentUpload,
  type AttachmentUploadState,
  type DiscardAttachment,
  type UploadAttachment,
  type UploadedAttachment,
} from './useAttachmentUploads';
import { UploadAnnouncer } from './UploadAnnouncer';
import {
  MentionMenu,
  matchMentionTokens,
  useMentionAutocomplete,
  type MentionOption,
  type MentionSearchHandler,
  type MentionSelectHandler,
} from '../Messaging/useMentionAutocomplete';
import type {
  AttachmentState,
  MessageMention,
  NewMessage,
} from '../Messaging/types';
import {
  readMentionContent,
  type ReferenceTrigger,
} from '../ReferenceChip/references';
import type { RichEditorHandle } from '../RichEditor/RichEditor';
import {
  AlertTriangleIcon,
  ArrowUpIcon,
  BotIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  LoaderIcon,
  MicIcon,
  PaperclipIcon,
  PlusIcon,
  StopIcon,
  XIcon,
} from '../Icons';

// ============================================================================
// Types
// ============================================================================

/**
 * What the composer says about uploads (`uploadAttachment`), each overridable
 * through `uploadLabels`.
 */
export interface ChatComposerUploadLabels {
  /** A file uploading: its tile's progress name, and what's announced. */
  uploading: (name: string) => string;
  /** On a tile once the last byte is in and the host is still finishing. */
  processing: string;
  /** Announced when a file has uploaded. */
  uploaded: (name: string) => string;
  /** Announced, and reported through `onError`, when a file didn't upload. */
  failed: (name: string) => string;
  /** The failed tile's button. */
  retry: string;
  /** The remove button while a file is uploading. */
  cancel: (name: string) => string;
  /** The remove button once a file has uploaded or failed. */
  remove: (name: string) => string;
}

/** How each upload state shows on its tile (processing is still a busy tile). */
const TILE_STATE = {
  pending: 'pending',
  uploading: 'uploading',
  processing: 'uploading',
  uploaded: 'uploaded',
  failed: 'failed',
} as const satisfies Record<AttachmentUploadState, AttachmentState>;

const DEFAULT_UPLOAD_LABELS: ChatComposerUploadLabels = {
  uploading: (name) => `Uploading ${name}`,
  processing: 'Processing…',
  uploaded: (name) => `${name} uploaded`,
  failed: (name) => `${name} didn't upload`,
  retry: 'Retry',
  cancel: (name) => `Cancel upload of ${name}`,
  remove: (name) => `Remove ${name}`,
};

/** An entry in the composer's `+` menu. */
export interface ChatComposerMenuItem {
  /** Stable id (used as the React key). */
  id: string;
  /** Display label. */
  label: React.ReactNode;
  /** Optional leading icon. */
  icon?: React.ReactNode;
  /** Whether the item is disabled. */
  disabled?: boolean;
  /**
   * Toggle state. When set (true or false) the item renders as a
   * `menuitemcheckbox` with `aria-checked` and a leading checkbox.
   */
  checked?: boolean;
  /** Danger styling for destructive actions. */
  variant?: 'default' | 'danger';
  /** Called when the item is selected. */
  onSelect?: () => void;
}

/** An alternative way to send, offered in the menu beside the send button. */
export interface ChatComposerSendOption {
  /** Stable id, passed back to `onSend` as `meta.sendOption`. */
  id: string;
  /** Display label, e.g. "Send later…" or "Send without notifying". */
  label: React.ReactNode;
  /** Optional leading icon. */
  icon?: React.ReactNode;
  /** Whether the option is disabled. */
  disabled?: boolean;
}

/** Context for a send, beyond the message itself. */
export interface ChatComposerSendMeta {
  /** Id of the {@link ChatComposerSendOption} chosen; absent for a plain send. */
  sendOption?: string;
}

// An interface (not an alias) so hosts can keep augmenting it via declaration merging.
/** An agent shown in the composer's agent selector (trigger icon defaults to a bot glyph). */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ChatComposerAgentOption extends ComposerSelectorOption {}

/** Imperative handle exposed via `ref` for host-level integrations. */
export interface ChatComposerHandle {
  /**
   * Stage files programmatically (e.g. from a page-level drop zone or a
   * camera capture in `micSlot`). Deliberately NOT gated by
   * `allowAttachments` — that prop only hides the composer's own attach
   * affordances (the + button, paste, internal drop zone). Imperative calls
   * are explicit host actions; validation and `onError` still apply.
   */
  addFiles: (files: File[]) => void;
  /**
   * Stage files that were uploaded already (`uploadAttachment`), without
   * uploading them again: e.g. putting a failed send's attachments back.
   */
  restoreAttachments: (uploads: UploadedAttachment[]) => void;
  /**
   * Put back mentions picked through `onMentionSearch` (a failed send's
   * `NewMessage.mentions`), so sending the restored text reports them again.
   */
  restoreMentions: (mentions: MessageMention[]) => void;
  /**
   * Take off the staged attachments (aborting and discarding uploads, as a
   * user removal would) and forget the mentions picked through
   * `onMentionSearch`. The text is left alone. For hosts that reuse one
   * composer across conversations.
   */
  clearStaged: () => void;
  /** Focus the text input. */
  focus: () => void;
  /**
   * The underlying textarea element, for host integrations that need caret
   * access (e.g. mention insertion via `setSelectionRange`). Null with
   * `editor="rich"`.
   */
  getTextarea: () => HTMLTextAreaElement | null;
}

/** Structured context passed to `onError` so hosts can localize by reason. */
export interface ChatComposerError {
  reason:
    | 'file-type'
    | 'file-size'
    | 'attachment-limit'
    | 'send-failed'
    | 'upload-failed';
  /** The rejected file, when the error concerns a single file. */
  file?: File;
}

export interface ChatComposerProps {
  /**
   * Called when the user sends a message. `meta` is passed only when the
   * send came from one of `sendOptions`.
   */
  onSend?: (
    message: NewMessage,
    meta?: ChatComposerSendMeta
  ) => void | Promise<void>;
  /** Controlled input value. Leave undefined for uncontrolled usage. */
  value?: string;
  /** Called when the input value changes. */
  onValueChange?: (value: string) => void;
  /** Called synchronously on a user edit, before rich content serialization. */
  onEdit?: () => void;
  /** Called after draft validation, before upload waits and the final content read. */
  onSendRequested?: () => void;
  /** Placeholder text for the input. */
  placeholder?: string;
  /**
   * Disables all built-in interaction. Custom content (`micSlot`,
   * `addMenuItems` icons) is rendered as-is — hosts must disable their own
   * controls when they disable the composer.
   */
  disabled?: boolean;
  /** Shows the send button in a busy state and prevents duplicate sends. */
  isSending?: boolean;
  /** Autofocus the input on mount. */
  autoFocus?: boolean;
  /** Maximum message length. Sends are blocked while over the limit. */
  maxLength?: number;
  /** Show a character counter (requires `maxLength`). */
  showCharacterCount?: boolean;
  /**
   * Allow sending while the composer itself is empty (e.g. when the host
   * stages attachments outside the composer). The host receives a message
   * with empty `content` and no attachments and owns any further guarding.
   * @default false
   */
  canSendWhenEmpty?: boolean;
  /**
   * When the Enter key sends. `'desktop'` sends on Enter only on devices
   * with a fine pointer; on touch devices Return inserts a newline and the
   * send button sends (claude.ai / chatgpt.com parity). Shift+Enter always
   * inserts a newline (a plain paragraph in rich mode), and Enter never
   * sends mid IME composition or while editing a rich list item.
   * @default 'desktop'
   */
  submitOnEnter?: 'desktop' | 'always' | 'never';
  /**
   * How the input and its controls are arranged.
   * - `'responsive'`: below `md` the input shows the draft's first line at
   *   rest and expands above the controls on focus. At `md+` everything
   *   shares one row.
   * - `'stacked'`: the input always sits on its own full-width row with the
   *   controls underneath, at every width — for hosts that put labelled
   *   buttons in `leadingSlot`, which need the room.
   * @default 'responsive'
   */
  layout?: 'responsive' | 'stacked';
  /**
   * Maximum height of the auto-growing input: a pixel number or any CSS
   * length. Prefer small-viewport units (e.g. `'30svh'`) over `vh`: on iOS
   * `vh` is the full screen and ignores the on-screen keyboard.
   * @default 160
   */
  maxHeight?: number | string;
  /**
   * Extra props spread onto the underlying textarea. Event handlers run
   * before the composer's built-in handlers; call `event.preventDefault()`
   * in `onKeyDown` / `onPaste` to claim that event (e.g. for a mention
   * menu's arrow/Enter navigation). `className` and `style` are merged
   * with the composer's own.
   */
  textareaProps?: Omit<
    React.TextareaHTMLAttributes<HTMLTextAreaElement>,
    'value' | 'defaultValue'
  >;

  /**
   * Custom node rendered at the leading edge, before the `+` menu (e.g. a
   * voice-activation toggle). Wrapped in a 32px-tall (`h-8`) flex row so it
   * aligns with the other controls; taller content overflows and stays
   * vertically centered. Interaction state is not managed: pass your own
   * disabled state when the composer is `disabled`.
   */
  leadingSlot?: React.ReactNode;
  /**
   * Custom node directly above the card, e.g. a toolbar of capture actions
   * pinned to the input. Same `disabled` contract as `micSlot`: pass your own
   * disabled state when the composer is `disabled`.
   */
  headerSlot?: React.ReactNode;
  /** Extra entries for the `+` menu, rendered after the built-in items. */
  addMenuItems?: ChatComposerMenuItem[];
  /** Customize capture actions, or pass false to keep the standard file picker without the ribbon. Defaults to supported actions in the `+` menu. */
  captureRibbon?: ChatComposerCaptureRibbonOptions | false;
  /**
   * Other ways to send the draft (e.g. "Send later…"), shown in a menu on a
   * chevron beside the send button. Choosing one sends exactly like the send
   * button, with the option's id in `onSend`'s `meta.sendOption`; the host
   * decides what it means. Enter always does a plain send.
   */
  sendOptions?: ChatComposerSendOption[];
  /** Enable built-in file attachment controls (picker, capture ribbon, paste, and drop). @default true */
  allowAttachments?: boolean;
  /** Accepted file types for the picker/paste validation (native `accept` tokens). */
  acceptedFileTypes?: string[];
  /**
   * Largest file the composer takes, in bytes; a larger one is refused
   * (`onError`, reason `'file-size'`). A function sets the cap per file, e.g.
   * a higher one for videos than for photos; `undefined` from it means no cap.
   */
  maxFileSize?: number | ((file: File) => number | undefined);
  /** Maximum number of staged attachments. @default 10 */
  maxAttachments?: number;
  /**
   * Decide what stays staged when files arrive (picker, paste, drop or
   * `addFiles`, or image annotation), e.g. "one kind of attachment at a time".
   * Called with the new
   * files that passed the type and size checks and the files already staged;
   * return the files to keep. Staged files left out are removed (an upload
   * in flight is aborted, a finished one discarded); new ones included are
   * added after the staged ones kept. `maxAttachments` applies to the result.
   * Annotation excludes the original from the staged argument; refusing the
   * replacement leaves all staged files unchanged. Omit to append every new file.
   */
  resolveAttachments?: (incoming: File[], staged: File[]) => File[];
  /** Called with the staged files whenever they change. */
  onAttachmentsChange?: (files: File[]) => void;
  /**
   * Upload each file as soon as it's attached, instead of handing the host
   * `File`s at send. The tile shows its progress; removing it aborts
   * `context.signal`; a failure shows Retry. Send stays enabled: pressed
   * while files are uploading, it waits for them, then calls `onSend` with
   * `message.uploads` (each file and what this resolved to). If one failed,
   * nothing is sent and `onError` reports `'upload-failed'`.
   */
  uploadAttachment?: UploadAttachment<unknown>;
  /** Undo a finished upload removed (or abandoned on unmount) before it was sent. */
  discardAttachment?: DiscardAttachment<unknown>;
  /** Overrides for the upload wording (`uploadAttachment`). */
  uploadLabels?: Partial<ChatComposerUploadLabels>;

  /**
   * Candidates for `@mention` autocomplete. When provided (non-empty), typing
   * `@` opens a suggestion listbox (same behavior as `MessageComposer`).
   * Omit to disable mentions entirely (default).
   */
  mentionOptions?: MentionOption[];
  /**
   * Look up candidates for each `@query` instead of filtering
   * `mentionOptions`, e.g. a server search that also finds people outside
   * the conversation. Only the latest query's result is shown, and the query
   * may hold an email address (`@someone@example.com`). The sent message
   * includes directory picks still in the text alongside its linked mentions.
   */
  onMentionSearch?: MentionSearchHandler;
  /**
   * Called when the user picks a mention, before it is inserted. Return or
   * resolve `false` to cancel, e.g. when the host asks for a role or an
   * invitation first and the user backs out.
   */
  onMentionSelect?: MentionSelectHandler;

  /**
   * Message being replied to. When set, a dismissible preview row renders at
   * the top of the card, the input is focused, and the sent `NewMessage`
   * carries `replyToId`. The host owns the state: sending does not clear it
   * (clear it in `onSend`), and the preview's close button only calls
   * `onCancelReply`. Same contract as `MessageComposer`.
   */
  replyTo?: {
    id: string;
    content: string;
    senderName: string;
  } | null;
  /** Called when the reply preview's cancel button is clicked. */
  onCancelReply?: () => void;

  /** Show the built-in mic button. @default false */
  showMic?: boolean;
  /** Called when the built-in mic button is clicked. */
  onMicClick?: () => void;
  /**
   * Custom node rendered in place of the built-in mic button (e.g.
   * `RecordButton`). The slot is wrapped in a 32px-tall (`h-8`) flex row so it
   * aligns with the other composer controls; taller content overflows and
   * stays vertically centered without inflating the row. Interaction state is
   * not managed: pass your own disabled state when the composer is `disabled`.
   */
  micSlot?: React.ReactNode;
  /** When to show the mic: always, or only while the composer is empty. @default 'always' */
  micBehavior?: 'always' | 'whenEmpty';

  /** While true, the send button becomes a stop button (requires `onStop`). */
  isStreaming?: boolean;
  /** Called when the stop button is clicked during streaming. */
  onStop?: () => void;

  /** Show the agent selector in the bottom row. @default false */
  showAgentSelector?: boolean;
  /** Agents available in the agent selector. */
  agents?: ChatComposerAgentOption[];
  /** Selected agent id (controlled). */
  selectedAgent?: string | null;
  /** Called when an agent is selected. */
  onAgentChange?: (agentId: string) => void;

  /** Show the model selector in the bottom row. @default false */
  showModelSelector?: boolean;
  /** Props passed through to the embedded `ComposerModelSelector`. */
  modelSelectorProps?: ComposerModelSelectorProps;
  /**
   * Custom node at the end of the bottom row, after the model selector (e.g.
   * a voice-activation selector). Shows the row even when no built-in
   * selector is enabled. Interaction state is not managed: pass your own
   * disabled state when the composer is `disabled`.
   */
  selectorsEndSlot?: React.ReactNode;

  /** Replaces the composer with a read-only notice. */
  readOnly?: boolean;
  /** Notice text shown when `readOnly` is set. */
  readOnlyMessage?: string;

  /**
   * Called when a file is rejected or a send fails. `message` is a default
   * English string; `context.reason` lets hosts substitute localized copy.
   */
  onError?: (message: string, context?: ChatComposerError) => void;

  /** Message reported when the attachment limit is hit. Overrides the English default. */
  attachmentLimitLabel?: string;
  /** Message reported when an async `onSend` rejects. @default 'Failed to send message' */
  sendFailedLabel?: string;
  /** Accessible label for the send button while `isSending`. @default 'Sending message…' */
  sendingLabel?: string;

  /** Accessible label for the text input. @default 'Message input' */
  inputLabel?: string;
  /** Accessible label for the `+` menu trigger. @default 'Add to message' */
  addMenuLabel?: string;
  /** Label for the built-in attach menu item. @default 'Attach files' */
  attachFilesLabel?: string;
  /** Accessible label for the built-in mic button. @default 'Start voice input' */
  micLabel?: string;
  /** Accessible label for dismissing the software keyboard. @default 'Dismiss keyboard' */
  dismissKeyboardLabel?: string;
  /** Accessible label for the send button. @default 'Send message' */
  sendLabel?: string;
  /** Accessible label for the `sendOptions` menu trigger. @default 'More send options' */
  sendOptionsLabel?: string;
  /** Accessible label for the stop button. @default 'Stop generating' */
  stopLabel?: string;
  /** Accessible label / empty-state text for the agent selector. @default 'Select agent' */
  agentSelectorLabel?: string;
  /** Accessible label for the `@mention` suggestion listbox. @default 'Mention' */
  mentionListLabel?: string;
  /** Overlay text shown while dragging files over the composer. @default 'Drop files here' */
  dropFilesLabel?: string;
  /** Prefix shown before the sender name in the reply preview. @default 'Replying to' */
  replyingToLabel?: string;
  /** Accessible label for the reply preview's cancel button. @default 'Cancel reply' */
  cancelReplyLabel?: string;
  /** Accessible label for a staged attachment's remove button. @default (name) => `Remove ${name}` */
  removeAttachmentLabel?: (fileName: string) => string;

  /**
   * The text input. `'rich'` is a compact Markdown editor (Kerebron, loaded
   * on first use) in which {@link triggers} insert references as chips, with
   * a formatting toolbar the writer shows from the `+` menu;
   * `'plain'` is the textarea. Experimental. @default 'plain'
   */
  editor?: 'plain' | 'rich';
  /**
   * Search records to mention, e.g. `@` people or `#` tickets. A pick is a
   * Markdown link in the textarea and a chip in the rich editor. For `@`,
   * a record and a participant with the same ID share one linked suggestion.
   * Sent messages include these records in `mentions` and its linked subset
   * in `references`.
   */
  triggers?: ReferenceTrigger[];

  className?: string;
}

// The rich input's editor: loaded only when a composer asks for it, so the
// plain composer never downloads Kerebron.
const LazyRichEditor = React.lazy(() =>
  import('../RichEditor/RichEditor').then((m) => ({ default: m.RichEditor }))
);
// Pasted or dropped media would embed in the message (a data: URL, or a
// sender-local blob: URL for video) and skip the attachment checks; until the
// rich input attaches files the way the textarea does, it takes none.
const RICH_OMITTED_EXTENSIONS = ['mediaUpload'] as const;

// ============================================================================
// Styles
// ============================================================================

/** The enabled items of a menu, in order, for keyboard navigation. */
function enabledMenuItems(root: HTMLElement | null): HTMLButtonElement[] {
  return Array.from(
    root?.querySelectorAll<HTMLButtonElement>(
      // Includes menuitemcheckbox (checked host items) and menuitemradio.
      '[role^="menuitem"]:not(:disabled)'
    ) ?? []
  );
}

function focusMenuEdge(
  trigger: HTMLButtonElement | null,
  edge: 'first' | 'last'
) {
  const id = trigger?.getAttribute('aria-controls');
  if (!trigger || !id) return;
  const items = enabledMenuItems(trigger.ownerDocument.getElementById(id));
  (edge === 'first' ? items[0] : items.at(-1))?.focus();
}

function moveMenuFocus(event: React.KeyboardEvent, items: HTMLButtonElement[]) {
  if (!items.length) return;
  const index = items.findIndex(
    (item) => item === item.ownerDocument.activeElement
  );
  let destination: number;
  if (event.key === 'Home') destination = 0;
  else if (event.key === 'End') destination = items.length - 1;
  else if (event.key === 'ArrowDown') destination = (index + 1) % items.length;
  else if (event.key === 'ArrowUp') {
    destination = index <= 0 ? items.length - 1 : index - 1;
  } else return;
  event.preventDefault();
  items[destination].focus();
}

const iconButtonClasses = cn(
  'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
  'text-neutral-500 dark:text-neutral-400',
  'transition-colors duration-150',
  'hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-700 dark:hover:text-white',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
  'disabled:pointer-events-none disabled:opacity-40'
);

const MAX_INPUT_HEIGHT = 160;

/** Touch-first devices (phones, tablets without a trackpad). */
const TOUCH_DEVICE_QUERY = '(hover: none) and (pointer: coarse)';

// Touch detection as an external store: during hydration React renders the
// server snapshot (fine pointer) and then re-renders with the client value,
// so SSR-emitted attributes like `enterkeyhint` never go stale.
const subscribeTouchDevice = (onChange: () => void) => {
  const query = window.matchMedia?.(TOUCH_DEVICE_QUERY);
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
};
const getTouchDeviceSnapshot = () =>
  window.matchMedia?.(TOUCH_DEVICE_QUERY).matches ?? false;
const getServerTouchDeviceSnapshot = () => false;

/**
 * Card descendants that keep their own pointer behavior (and text that
 * stays selectable) instead of forwarding a tap to the textarea.
 */
const CARD_INTERACTIVE_SELECTOR = [
  'button',
  'a',
  'input',
  'textarea',
  'select',
  'label',
  'video',
  '[role="listbox"]',
  // The rich input: the editor and its toolbar take their own clicks.
  '[data-slot="chat-composer-rich-input"]',
  '[data-slot="chat-composer-rich-toolbar"]',
  '[role="menu"]',
  '[data-slot="chat-composer-reply-preview"]',
  '[data-slot="chat-composer-attachments"]',
].join(',');

// ============================================================================
// Component
// ============================================================================

/**
 * Where a send goes, fixed when Send is pressed: the `onSend` and reply
 * target of that moment, and the draft's generation. A host that reuses the
 * composer (SuperChatInbox switching conversations) binds `onSend` to what
 * is on screen, so a send that waits — for uploads or the rich editor —
 * still goes where it was written, and is dropped if the host swapped in
 * another draft meanwhile.
 */
interface SendTarget {
  send: ChatComposerProps['onSend'];
  reply: ChatComposerProps['replyTo'];
  generation: number;
  sendOption?: string;
}

/**
 * Standardized chat input. At `md+` it renders as a single-row pill — `+`
 * menu, text input and actions (mic, send/stop) side by side. Below `md` the
 * input expands above the icon row while composing. The optional selector row
 * hangs below the card on the page background.
 */
export const ChatComposer = React.forwardRef<
  ChatComposerHandle,
  ChatComposerProps
>(function ChatComposer(
  {
    onSend,
    onEdit,
    onSendRequested,
    value: controlledValue,
    onValueChange,
    placeholder = 'Type a message…',
    disabled = false,
    isSending = false,
    autoFocus = false,
    maxLength,
    showCharacterCount = false,
    canSendWhenEmpty = false,
    submitOnEnter = 'desktop',
    layout = 'responsive',
    maxHeight = MAX_INPUT_HEIGHT,
    textareaProps,
    leadingSlot,
    headerSlot,
    addMenuItems,
    captureRibbon,
    sendOptions,
    allowAttachments = true,
    acceptedFileTypes,
    maxFileSize,
    maxAttachments = 10,
    resolveAttachments,
    onAttachmentsChange,
    uploadAttachment,
    discardAttachment,
    uploadLabels,
    mentionOptions,
    onMentionSearch,
    onMentionSelect,
    replyTo = null,
    onCancelReply,
    showMic = false,
    onMicClick,
    micSlot,
    micBehavior = 'always',
    isStreaming = false,
    onStop,
    showAgentSelector = false,
    agents = [],
    selectedAgent = null,
    onAgentChange,
    showModelSelector = false,
    modelSelectorProps,
    selectorsEndSlot,
    readOnly = false,
    readOnlyMessage = 'You have read-only access and cannot send messages.',
    onError,
    attachmentLimitLabel,
    sendFailedLabel = 'Failed to send message',
    sendingLabel = 'Sending message…',
    inputLabel = 'Message input',
    addMenuLabel = 'Add to message',
    attachFilesLabel,
    micLabel = 'Start voice input',
    dismissKeyboardLabel = 'Dismiss keyboard',
    sendLabel = 'Send message',
    sendOptionsLabel = 'More send options',
    stopLabel = 'Stop generating',
    agentSelectorLabel = 'Select agent',
    mentionListLabel = 'Mention',
    dropFilesLabel = 'Drop files here',
    replyingToLabel = 'Replying to',
    cancelReplyLabel = 'Cancel reply',
    removeAttachmentLabel,
    editor,
    triggers,
    className,
  },
  ref
) {
  const richEditorRef = React.useRef<RichEditorHandle | null>(null);
  const richCoreRef = React.useRef<CoreEditor | null>(null);
  const editorDefault = React.useContext(ChatComposerEditorDefault);
  const rich = (editor ?? editorDefault) === 'rich';
  // A focus asked for before the lazy rich editor is ready, replayed from its
  // `onReady`: its `focus()` is a no-op until its setup has started, which is
  // after the ref attaches.
  // Ready is kept across ref re-attachment (a rebuilt handle detaches and
  // re-attaches the ref on a re-render) and dropped only with the editor.
  const richReadyRef = React.useRef(false);
  const pendingRichFocusRef = React.useRef(false);
  React.useEffect(() => {
    if (!rich) richReadyRef.current = false;
  }, [rich]);
  const handleRichReady = React.useCallback((core: CoreEditor) => {
    richCoreRef.current = core;
    richReadyRef.current = true;
    if (!pendingRichFocusRef.current) return;
    pendingRichFocusRef.current = false;
    richEditorRef.current?.focus();
  }, []);
  const focusInput = React.useCallback(() => {
    if (!rich) {
      textareaRef.current?.focus();
      return;
    }
    if (richEditorRef.current && richReadyRef.current) {
      richEditorRef.current.focus();
    } else {
      pendingRichFocusRef.current = true;
    }
  }, [rich]);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const [internalValue, setInternalValue] = React.useState('');
  const isControlled = controlledValue !== undefined;
  const value = isControlled ? controlledValue : internalValue;

  // The staged files, each uploading as soon as it's added when the host
  // gives `uploadAttachment` (useAttachmentUploads).
  const uploads = useAttachmentUploads<unknown>({
    upload: uploadAttachment,
    discard: discardAttachment,
  });
  const attachments = uploads.items;
  const [editingImage, setEditingImage] = React.useState<string | null>(null);
  const imageEditGeneration = React.useRef(0);
  const editGeneration = imageEditGeneration.current;
  const editingAttachment = attachments.find(
    (item) => item.id === editingImage
  );
  const labels = React.useMemo(
    () => ({ ...DEFAULT_UPLOAD_LABELS, ...uploadLabels }),
    [uploadLabels]
  );
  // A send waiting for its files to finish uploading.
  const [awaitingUploads, setAwaitingUploads] = React.useState(false);
  const showSending = isSending || awaitingUploads;
  const imageEditGuard = React.useRef({ id: editingImage, blocked: false });
  imageEditGuard.current = {
    id: editingImage,
    blocked: disabled || readOnly || showSending || isStreaming,
  };
  React.useEffect(() => {
    if (
      !editingAttachment ||
      disabled ||
      readOnly ||
      showSending ||
      isStreaming
    ) {
      imageEditGeneration.current += 1;
      setEditingImage(null);
    }
  }, [editingAttachment, disabled, readOnly, showSending, isStreaming]);

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const fileCaptureGuard = React.useRef<(() => boolean) | null>(null);
  const addButtonRef = React.useRef<HTMLButtonElement>(null);
  const ribbonRef = React.useRef<HTMLDivElement>(null);
  const focusAfterDock = React.useRef(false);
  const [captureDocked, setCaptureDocked] = React.useState<boolean>();
  const m = useMessages();
  const captureEnabled = captureRibbon !== false;
  const fileLabel =
    attachFilesLabel ?? (captureEnabled ? m('Attach files') : 'Attach files');

  const [addMenuOpen, setAddMenuOpen] = React.useState(false);
  const [inputFocused, setInputFocused] = React.useState(false);
  // The rich input's formatting toolbar: chrome the writer shows from `+`.
  // Kerebron mounts it inside the editor; it moves up to its own row across
  // the top of the card (below a docked ribbon), so the input keeps its place
  // between `+` and the actions.
  const [richToolbar, setRichToolbar] = React.useState(false);
  const toolbarShown = rich && richToolbar && !disabled;
  const richInputRef = React.useRef<HTMLDivElement>(null);
  const richToolbarRef = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const slot = richToolbarRef.current;
    const field = richInputRef.current;
    if (!toolbarShown || !slot || !field) return;
    const relocate = () => {
      const menu = field.querySelector('.kb-custom-menu');
      if (!menu) return false;
      // The "…" overflow popup positions against the toolbar's container.
      const overflow = field.querySelector('.kb-custom-menu__overflow-menu');
      slot.replaceChildren(menu, ...(overflow ? [overflow] : []));
      return true;
    };
    if (relocate() || slot.querySelector('.kb-custom-menu')) return;
    // Shown before the lazy editor mounted its toolbar: move it once it does.
    const observer = new MutationObserver(() => {
      if (relocate()) observer.disconnect();
    });
    observer.observe(field, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [toolbarShown, readOnly, allowAttachments]);
  const [sendMenuOpen, setSendMenuOpen] = React.useState(false);
  const expanded =
    layout === 'stacked' || inputFocused || addMenuOpen || sendMenuOpen;
  const sendMenuRef = React.useRef<HTMLDivElement>(null);
  const sendMenuTriggerRef = React.useRef<HTMLButtonElement>(null);
  // The send options act as a menu: the first option takes focus on open (the
  // menu is portaled, so Tab alone would wander elsewhere first).
  React.useEffect(() => {
    if (!sendMenuOpen) return;
    const frame = requestAnimationFrame(() =>
      enabledMenuItems(sendMenuRef.current)[0]?.focus()
    );
    return () => cancelAnimationFrame(frame);
  }, [sendMenuOpen]);
  const hasEnabledSendOption = !!sendOptions?.some((o) => !o.disabled);
  const handleSendMenuKeyDown = (event: React.KeyboardEvent) => {
    // Escape and Tab both leave the menu for its trigger. The menu is portaled
    // to <body>, so a Tab left to the browser would follow body order — out of
    // the composer and past a surrounding Modal's focus trap. Tab resumes from
    // the trigger, in the composer's own tab order.
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      // Keep Escape from also reaching a surrounding Modal's document listener.
      event.stopPropagation();
      setSendMenuOpen(false);
      sendMenuTriggerRef.current?.focus();
      return;
    }
    const items = enabledMenuItems(sendMenuRef.current);
    if (!items.length) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = {
      ArrowDown: (current + 1) % items.length,
      ArrowUp: (current - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items[next].focus();
  };

  const isTouchDevice = React.useSyncExternalStore(
    subscribeTouchDevice,
    getTouchDeviceSnapshot,
    getServerTouchDeviceSnapshot
  );
  const sendsOnEnter =
    submitOnEnter === 'always' ||
    (submitOnEnter === 'desktop' && !isTouchDevice);

  // Focus the input when a reply target is set (MessageComposer parity).
  // Keyed on the id, not the object: hosts often build `replyTo` inline, so
  // an object dependency would re-steal focus (and reset the caret) on every
  // parent render while the user is typing.
  const replyToId = replyTo?.id;
  React.useEffect(() => {
    if (replyToId !== undefined) focusInput();
    // Keyed on the reply target alone; `focusInput` changes only with `editor`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replyToId]);

  // Host-opt-in autofocus, applied on the client only after confirming a
  // fine pointer. A rendered `autofocus` attribute would ship in SSR markup
  // (where the touch check can't run) and pop the on-screen keyboard over
  // the page the user just navigated to.
  React.useEffect(() => {
    if (!autoFocus) return;
    if (window.matchMedia?.(TOUCH_DEVICE_QUERY).matches) return;
    focusInput();
    // Mount-only, matching native `autofocus` semantics.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasText = value.trim().length > 0;
  const hasContent = hasText || attachments.length > 0;
  const isOverLimit = maxLength !== undefined && value.length > maxLength;
  // Without an onSend handler, sending would silently discard the draft.
  const readyToSend =
    onSend !== undefined &&
    !disabled &&
    !readOnly &&
    !editingAttachment &&
    !isSending &&
    !isStreaming;
  /** Whether `text` (with `staged` attachments) is a sendable message. */
  const isSendable = (text: string, staged: readonly unknown[] = attachments) =>
    (text.trim().length > 0 || staged.length > 0 || canSendWhenEmpty) &&
    !(maxLength !== undefined && text.length > maxLength);
  // Pressed while files upload, Send waits for them (see handleSend).
  const canSend = readyToSend && !awaitingUploads && isSendable(value);

  // --------------------------------------------------------------------
  // Input handling
  // --------------------------------------------------------------------

  // The draft's generation: bumped when `value` is replaced from outside
  // (a host swapping in another conversation's draft), not by the
  // composer's own edits. A pending rich send belongs to one generation.
  const emittedValueRef = React.useRef(value);
  const draftGenerationRef = React.useRef(0);
  const seenValueRef = React.useRef(value);
  if (value !== seenValueRef.current) {
    seenValueRef.current = value;
    if (value !== emittedValueRef.current) draftGenerationRef.current += 1;
  }

  const setValue = React.useCallback(
    (next: string) => {
      emittedValueRef.current = next;
      if (!isControlled) setInternalValue(next);
      onValueChange?.(next);
    },
    [isControlled, onValueChange]
  );

  // Options picked through `onMentionSearch`, by id: the host has no full
  // list to detect mentions from, so the send reports the ones still typed.
  const pickedMentionsRef = React.useRef(new Map<string, MentionOption>());

  // @mention autocomplete (opt-in via `mentionOptions` or `onMentionSearch`)
  // — shared with MessageComposer so both composers behave identically.
  const mention = useMentionAutocomplete({
    // Off while disabled: a list left open, or a search answering late,
    // must not write into a draft the host has locked.
    options: disabled ? undefined : mentionOptions,
    search: disabled ? undefined : onMentionSearch,
    onSelect: onMentionSelect,
    onPlainInsert: onMentionSearch
      ? (option) => pickedMentionsRef.current.set(option.id, option)
      : undefined,
    // The rich editor handles its own triggers.
    triggers: rich || disabled ? undefined : triggers,
    value,
    setValue,
    textareaRef,
  });

  // Auto-grow the textarea. The cap is enforced with CSS max-height so it
  // can be any CSS length (e.g. '40vh'), not just a pixel number.
  const resizeTextarea = React.useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    // While the textarea is not laid out (hidden container, e.g. a
    // just-mounted Storybook story or a closed panel) scrollHeight is 0 —
    // keep height auto and let the ResizeObserver below re-measure once
    // the element becomes visible.
    if (textarea.scrollHeight === 0) return;
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, []);

  // Measure at the new column width before the focus animation takes its
  // destination measurements. A draft can wrap differently in the two rows.
  React.useLayoutEffect(resizeTextarea, [resizeTextarea, value, expanded]);
  const layoutAnimation = useComposerLayoutAnimation(expanded);

  // Re-measure when the textarea's box changes for reasons other than
  // typing: the container becoming visible, width changes, font loading,
  // or crossing the md breakpoint (different paddings).
  React.useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea || typeof ResizeObserver === 'undefined') return;
    // Defer the re-measure to the next frame: mutating the observed
    // element's height synchronously inside the observer callback triggers
    // the browser's "ResizeObserver loop completed with undelivered
    // notifications" error, which dev overlays surface as a runtime error.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(resizeTextarea);
    });
    observer.observe(textarea);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [resizeTextarea]);

  // --------------------------------------------------------------------
  // Attachments
  // --------------------------------------------------------------------

  // Type and size checks for one file, reporting a refusal through onError.
  const acceptsFile = React.useCallback(
    (file: File) => {
      const typeCheck = validateFile(file, acceptedFileTypes, undefined);
      if (!typeCheck.valid) {
        onError?.(`${file.name}: ${typeCheck.error}`, {
          reason: 'file-type',
          file,
        });
        return false;
      }
      const sizeCheck = validateFile(
        file,
        undefined,
        typeof maxFileSize === 'function' ? maxFileSize(file) : maxFileSize
      );
      if (!sizeCheck.valid) {
        onError?.(`${file.name}: ${sizeCheck.error}`, {
          reason: 'file-size',
          file,
        });
        return false;
      }
      return true;
    },
    [acceptedFileTypes, maxFileSize, onError]
  );

  const addFiles = React.useCallback(
    (files: File[]) => {
      // No `allowAttachments` gate here: every user-facing entry point
      // (paste handler, + button, internal drop zone) is gated separately,
      // so this only opens the imperative `ref.addFiles()` path for hosts
      // (e.g. MessageThread's camera capture with the picker disabled).
      if (files.length === 0) return 0;
      // Staging happens outside the state updater so object-URL creation,
      // id generation and onError stay out of a function React may re-invoke.
      const limitMessage =
        attachmentLimitLabel ??
        `Attachment limit reached (max ${maxAttachments})`;

      if (resolveAttachments) {
        const accepted = files.filter(acceptsFile);
        if (accepted.length === 0) return 0;
        const staged = uploads.current();
        let keep = Array.from(
          new Set(
            resolveAttachments(
              accepted,
              staged.map((item) => item.file)
            )
          )
        );
        if (keep.length > maxAttachments) {
          onError?.(limitMessage, { reason: 'attachment-limit' });
          keep = keep.slice(0, maxAttachments);
        }
        // Left out: removed as a user removal would (abort or discard).
        for (const item of staged) {
          if (!keep.includes(item.file)) uploads.remove(item.id);
        }
        const stagedFiles = new Set(staged.map((item) => item.file));
        const additions = keep.filter((file) => !stagedFiles.has(file));
        uploads.add(additions);
        return additions.filter((file) => accepted.includes(file)).length;
      }

      const room = maxAttachments - uploads.current().length;
      if (files.length > room) {
        onError?.(limitMessage, { reason: 'attachment-limit' });
        if (room <= 0) return 0;
      }
      const accepted = files.slice(0, Math.max(room, 0)).filter(acceptsFile);
      // Staged synchronously (uploads.current() sees them at once), so a
      // second addFiles call in the same React batch can't overshoot the cap.
      uploads.add(accepted);
      return accepted.length;
    },
    [
      maxAttachments,
      acceptsFile,
      resolveAttachments,
      onError,
      attachmentLimitLabel,
      uploads,
    ]
  );

  const capture = useComposerCapture({
    options: captureRibbon || undefined,
    enabled: captureEnabled && allowAttachments && !disabled && !readOnly,
    addFiles,
    fileLabel,
    openFilePicker: (isCurrent) => {
      fileCaptureGuard.current = isCurrent;
      fileInputRef.current?.click();
    },
  });
  const cancelCapture = capture.cancel;
  const legacyAttach = allowAttachments && !captureEnabled;
  const showFilePicker =
    legacyAttach || capture.actions.some((action) => action.id === 'file');
  const docked =
    (captureDocked ??
      (captureRibbon && captureRibbon.defaultMode === 'docked')) &&
    capture.actions.length > 0;
  const menuCaptures = docked ? [] : capture.actions;
  const disabledFileMenu =
    disabled &&
    allowAttachments &&
    (!captureRibbon || (captureRibbon.actions?.includes('file') ?? true));
  const showAddMenu =
    rich ||
    legacyAttach ||
    disabledFileMenu ||
    menuCaptures.length > 0 ||
    !!addMenuItems?.length;

  React.useEffect(() => {
    if (!showAddMenu || disabled || readOnly) setAddMenuOpen(false);
    if (!captureEnabled) setCaptureDocked(undefined);
  }, [showAddMenu, disabled, readOnly, captureEnabled]);

  React.useLayoutEffect(() => {
    if (!focusAfterDock.current) return;
    focusAfterDock.current = false;
    if (!docked) {
      addButtonRef.current?.focus();
      return;
    }
    // Let the ribbon's measured compact layout settle before choosing an action.
    const frame = requestAnimationFrame(() => {
      Array.from(ribbonRef.current?.querySelectorAll('button') ?? [])
        .find((button) => !button.disabled && !button.closest('[inert]'))
        ?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [docked]);

  const changeCaptureDock = (next: boolean) => {
    focusAfterDock.current = true;
    setAddMenuOpen(false);
    setCaptureDocked(next);
  };

  const captureMenuKeyboard = React.useRef<'first' | 'last' | null>(null);
  React.useEffect(() => {
    const edge = captureMenuKeyboard.current;
    if (!addMenuOpen || !edge) return;
    captureMenuKeyboard.current = null;
    const frame = requestAnimationFrame(() =>
      focusMenuEdge(addButtonRef.current, edge)
    );
    return () => cancelAnimationFrame(frame);
  }, [addMenuOpen]);

  const handleCaptureMenuKeys = (event: React.KeyboardEvent) => {
    const trigger = addButtonRef.current;
    if (event.target === trigger) {
      if (!['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) return;
      const edge = event.key === 'ArrowUp' ? 'last' : 'first';
      if (addMenuOpen) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          focusMenuEdge(trigger, edge);
        }
        return;
      }
      event.preventDefault();
      captureMenuKeyboard.current = edge;
      setAddMenuOpen(true);
      return;
    }
    const menu = (event.target as HTMLElement).closest<HTMLElement>(
      '[role="menu"]'
    );
    if (
      !addMenuOpen ||
      !menu ||
      menu.id !== trigger?.getAttribute('aria-controls')
    )
      return;
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      event.stopPropagation();
      setAddMenuOpen(false);
      trigger?.focus();
      return;
    }
    moveMenuFocus(event, enabledMenuItems(menu));
  };

  // Reported when the staged files change, not on upload progress; the
  // initial empty list isn't a change.
  const onAttachmentsChangeRef = React.useRef(onAttachmentsChange);
  onAttachmentsChangeRef.current = onAttachmentsChange;
  const reportedFilesRef = React.useRef<File[]>([]);
  React.useEffect(() => {
    const files = attachments.map((attachment) => attachment.file);
    const reported = reportedFilesRef.current;
    if (
      files.length === reported.length &&
      files.every((file, index) => file === reported[index])
    ) {
      return;
    }
    reportedFilesRef.current = files;
    onAttachmentsChangeRef.current?.(files);
  }, [attachments]);

  // Preview URLs are revoked, uploads aborted and unsent ones discarded by
  // useAttachmentUploads, on removal and on unmount.

  const handleFileInputChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    const isCurrent = fileCaptureGuard.current;
    fileCaptureGuard.current = null;
    if (isCurrent) {
      if (isCurrent() && files.length) capture.attach(files);
    } else if (showFilePicker && !disabled) addFiles(files);
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (!allowAttachments) return;
    const files = Array.from(event.clipboardData.files);
    if (files.length > 0) {
      event.preventDefault();
      addFiles(files);
    }
  };

  const clearUploads = uploads.clear;
  React.useImperativeHandle(
    ref,
    () => ({
      addFiles: (files) => {
        addFiles(files);
      },
      restoreAttachments: uploads.restore,
      restoreMentions: (mentions) => {
        for (const option of mentions) {
          if (option.href === undefined) {
            pickedMentionsRef.current.set(option.id, option);
          } else if (option.value !== undefined) {
            // This person was also named in plain text. Their URL may be
            // edited away before retrying, while that picked handle survives.
            const { id, label, value } = option;
            pickedMentionsRef.current.set(id, { id, label, value });
          }
        }
      },
      clearStaged: () => {
        cancelCapture();
        clearUploads();
        pickedMentionsRef.current.clear();
      },
      focus: focusInput,
      getTextarea: () => textareaRef.current,
    }),
    [addFiles, focusInput, uploads.restore, clearUploads, cancelCapture]
  );

  // --------------------------------------------------------------------
  // Sending
  // --------------------------------------------------------------------

  // A send that waits for its uploads goes out with the text as it is when
  // they finish (the user may keep typing), read here.
  const valueRef = React.useRef(value);
  valueRef.current = value;
  const alive = React.useRef(true);
  React.useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reportFailedUpload = (failed: AttachmentUpload) =>
    onError?.(labels.failed(failed.file.name), {
      reason: 'upload-failed',
      file: failed.file,
    });

  // The rich editor publishes `onChange` after an async serialization, so
  // `value` can lag the last keystroke or chip: a rich send reads the
  // editor's own content first. One read at a time, so a second Enter or
  // click while it is pending can't send the draft twice.
  const readingDraftRef = React.useRef(false);
  // Whether the composer can send *now*, for a read that settles after the
  // host disabled it, made it read-only or removed `onSend`.
  const readyToSendRef = React.useRef(readyToSend);
  readyToSendRef.current = readyToSend;
  const handleSend = (sendOption?: string) => {
    if (!readyToSend || awaitingUploads || readingDraftRef.current) return;
    const target: SendTarget = {
      send: onSend,
      reply: replyTo,
      generation: draftGenerationRef.current,
      sendOption,
    };
    const begin = () => {
      flushSync(() => onSendRequested?.());
      sendWhenUploaded({ ...target, generation: draftGenerationRef.current });
    };
    if (!rich) {
      if (isSendable(valueRef.current, uploads.current())) begin();
      return;
    }
    // Validate the actual rich document before notifying the host. A rejected
    // Enter must not invalidate dictation. Keep generation checks during this
    // preflight so an intervening replacement cannot send or clear stale text.
    const editor = richEditorRef.current;
    if (!editor) return;
    readingDraftRef.current = true;
    void editor.getContent().then(
      (text) => {
        readingDraftRef.current = false;
        if (
          !alive.current ||
          !readyToSendRef.current ||
          !richEditorRef.current ||
          draftGenerationRef.current !== target.generation ||
          !isSendable(text, uploads.current())
        )
          return;
        // getContent updates the editor's internal snapshot without publishing
        // onChange. Reconcile before an upload-wait render can reload old prose,
        // and before the host freezes its controlled draft for this send.
        if (text !== valueRef.current) flushSync(() => setValue(text));
        begin();
      },
      () => {
        readingDraftRef.current = false;
        if (alive.current)
          onError?.(sendFailedLabel, { reason: 'send-failed' });
      }
    );
  };

  // Send stays pressable while files upload: wait for them, keeping the
  // draft and tiles in place, then send — or stop, keeping the draft, if one
  // didn't make it. Checked again after every wait and every rich read, so a
  // file added meanwhile is waited for too.
  const sendWhenUploaded = (target: SendTarget) => {
    if (draftGenerationRef.current !== target.generation) return;
    const staged = uploads.current();
    const failed = staged.find((item) => item.state === 'failed');
    if (failed) {
      reportFailedUpload(failed);
      focusInput();
      return;
    }
    if (!hasBusyUpload(staged)) {
      sendDraft(target);
      return;
    }
    focusInput();
    setAwaitingUploads(true);
    void uploads.settle().then(() => {
      if (!alive.current) return;
      setAwaitingUploads(false);
      if (!readyToSendRef.current) return;
      sendWhenUploaded(target);
    });
  };

  const sendDraft = (target: SendTarget) => {
    const editorHandle = rich ? richEditorRef.current : null;
    if (!editorHandle) {
      sendText(valueRef.current, target);
      return;
    }
    readingDraftRef.current = true;
    editorHandle
      .getContent()
      .then(
        (text) => {
          // Dropped if, meanwhile, the composer can no longer send (disabled,
          // read-only, no `onSend`) or its editor unmounted: the draft stays
          // as it is. (The handle itself may be rebuilt on any re-render.)
          if (!readyToSendRef.current || !richEditorRef.current) return;
          // Dropped too if the host replaced the draft meanwhile: the editor
          // now holds that other draft, which is not this send's to send or
          // clear.
          if (draftGenerationRef.current !== target.generation) return;
          // Publish the read draft first, so clearing it below is a change
          // the editor sees even while `value` still lagged at ''.
          if (text !== valueRef.current) flushSync(() => setValue(text));
          // A file added during the read is still uploading (or has failed):
          // back through the upload check, which waits and reads again.
          const staged = uploads.current();
          if (
            hasBusyUpload(staged) ||
            staged.some((item) => item.state === 'failed')
          ) {
            sendWhenUploaded(target);
            return;
          }
          sendText(text, target);
        },
        () => onError?.(sendFailedLabel, { reason: 'send-failed' })
      )
      .finally(() => {
        readingDraftRef.current = false;
      });
  };

  const sendText = (text: string, { send, reply, sendOption }: SendTarget) => {
    // The attachments staged now, not when the send began: a file added or
    // removed meanwhile is sent or left out as it shows. Every tile taken off
    // while Send waited, and no text: nothing to send.
    if (!send || !isSendable(text, uploads.current())) return;
    const content = text.trim();
    const staged = uploads.take();
    const candidates = onMentionSearch
      ? Array.from(pickedMentionsRef.current.values())
      : (mentionOptions ?? []);
    // Match ordinary mentions only in prose, even without any record triggers.
    const { plainText, references } =
      candidates.length || triggers?.length
        ? readMentionContent(content, triggers ?? [], candidates)
        : { plainText: '', references: [] };
    const plainMentions = matchMentionTokens(plainText, candidates);
    const peopleKind = triggers?.find((trigger) => trigger.char === '@')?.kind;
    const linkedMentions = references.map((record) => {
      const plain = record.kind === peopleKind && plainMentions.get(record.id);
      if (!plain) return record;
      // Merge both forms of the same @mention. Other kinds can share this ID.
      plainMentions.delete(record.id);
      return { ...record, value: plain.value ?? plain.label };
    });
    const mentions = [...plainMentions.values(), ...linkedMentions];
    pickedMentionsRef.current.clear();
    const message: NewMessage = {
      content,
      attachments: staged.map((attachment) => attachment.file),
      // Only with uploadAttachment: what each file's upload resolved to.
      ...(uploadAttachment
        ? {
            uploads: staged.map(({ file, result }) => ({ file, result })),
          }
        : {}),
      // Only add the key when replying — hosts may key-check the payload.
      ...(reply ? { replyToId: reply.id } : {}),
      ...(mentions.length > 0 ? { mentions } : {}),
      // Read from the text actually sent, so the two always agree.
      ...(triggers?.length ? { references } : {}),
    };
    setValue('');
    // The draft is cleared optimistically; hosts own retry/restore. Both a
    // synchronous throw and a rejected promise surface through onError
    // instead of being swallowed.
    try {
      // `meta` only for an option send, so plain-send payloads stay unchanged.
      const sent =
        sendOption === undefined
          ? send(message)
          : send(message, { sendOption });
      Promise.resolve(sent).catch(() => {
        onError?.(sendFailedLabel, { reason: 'send-failed' });
      });
    } catch {
      onError?.(sendFailedLabel, { reason: 'send-failed' });
    }
    focusInput();
  };

  // Pressing a button moves focus off the textarea, which on mobile starts
  // dismissing the keyboard before `handleSend` refocuses it (a visible
  // close/reopen bounce). Cancelling mousedown keeps focus where it is; the
  // click still fires, and keyboard users can still tab to the button.
  const keepInputFocus = (event: React.MouseEvent) => {
    event.preventDefault();
  };

  const dismissKeyboard = (event: React.SyntheticEvent<HTMLButtonElement>) => {
    // The control disappears on blur. Suppress the synthesized touch click
    // so it cannot land on the moving card and focus the input again.
    if (event.type === 'touchend') event.preventDefault();
    const composer = event.currentTarget.closest('[data-slot="chat-composer"]');
    const input = composer && focusedChatInput(composer);
    if (input) dismissEditorFocus(input);
  };

  // Tapping the card's padding or empty toolbar space focuses the input
  // (claude.ai / chatgpt.com parity) instead of doing nothing — or, with the
  // keyboard open, blurring the input and dismissing it.
  const focusInputFromCard = (event: React.MouseEvent<HTMLDivElement>) => {
    if (disabled) return;
    const target = event.target as HTMLElement;
    if (target.closest(CARD_INTERACTIVE_SELECTOR)) return;
    event.preventDefault();
    focusInput();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // @mention menu navigation takes priority over send.
    if (mention.handleKeyDown(event)) return;
    // Enter confirms an IME candidate (CJK input) rather than sending.
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && !event.shiftKey && sendsOnEnter) {
      event.preventDefault();
      handleSend();
    }
  };

  // --------------------------------------------------------------------
  // Render
  // --------------------------------------------------------------------

  if (readOnly) {
    return (
      <div
        data-slot="chat-composer"
        // A live status region (implicit aria-live="polite"): readOnly can
        // flip at runtime (e.g. after permissions resolve), and screen-reader
        // users must be told the input became read-only.
        role="status"
        className={cn(
          'flex items-center gap-2 rounded-xl border px-4 py-3 text-sm',
          'border-amber-300 bg-amber-50 text-amber-900',
          'dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200',
          className
        )}
      >
        <AlertTriangleIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span data-slot="chat-composer-readonly">{readOnlyMessage}</span>
      </div>
    );
  }

  const micVisible =
    (showMic || onMicClick !== undefined || micSlot !== undefined) &&
    (micBehavior === 'always' || !hasContent);
  const showModel = showModelSelector && modelSelectorProps != null;
  const showSelectorsEnd = showModel || selectorsEndSlot != null;
  const showSelectorRow =
    showAgentSelector || showModelSelector || selectorsEndSlot != null;

  // Mobile rests in one row and expands while composing. Keep it expanded
  // through menu interactions so controls do not move away from a tap.
  // Desktop stays in one row; explicitly stacked hosts always keep two rows.
  const stacked = layout === 'stacked';
  const cells = {
    // Keep one small inset around the input without doubling the row gap.
    input: cn(
      'row-start-1 px-1',
      expanded
        ? 'col-span-3 col-start-1 py-1'
        : 'col-span-1 col-start-2 self-center py-1',
      !stacked && 'md:col-span-1 md:col-start-2 md:self-center md:px-0 md:py-1'
    ),
    textarea: 'px-2 py-1',
    // min-w-0 + flex-wrap: a `leadingSlot` with several buttons (e.g. Huddle's
    // Pulse/Ticket chips) must wrap onto its own lines instead of forcing this
    // auto-sized grid column — and the whole composer — wider than its container.
    add: cn(
      'col-start-1 flex min-w-0 flex-wrap items-center',
      expanded ? 'row-start-2 pb-1 ps-1' : 'row-start-1 self-center p-1 pe-0.5',
      !stacked && 'md:row-start-1 md:self-center md:p-1 md:pe-0.5'
    ),
    actions: cn(
      'col-start-3 flex items-center gap-1',
      expanded ? 'row-start-2 pb-1 pe-1' : 'row-start-1 self-center p-1 ps-0.5',
      !stacked && 'md:row-start-1 md:self-center md:gap-0.5 md:p-1 md:ps-0.5'
    ),
  };

  const composerCard = (
    <>
      {rich && (
        // Filled with Kerebron's toolbar when first shown (see richToolbarRef).
        <div
          ref={richToolbarRef}
          data-slot="chat-composer-rich-toolbar"
          hidden={!toolbarShown}
          className="relative"
        />
      )}
      {replyTo && (
        <div
          data-slot="chat-composer-reply-preview"
          className={cn(
            'flex items-center gap-2 rounded-t-lg px-4 py-2',
            'bg-neutral-50 dark:bg-neutral-800/50',
            'border-b border-neutral-200 dark:border-neutral-700',
            'border-s-primary-500 border-s-4'
          )}
        >
          {/* role="status" politely announces the reply target to screen readers
              when the row is inserted (focus jumps to the textarea, so the text
              would otherwise be skipped). The cancel button stays outside it. */}
          <div role="status" className="min-w-0 flex-1">
            <span className="text-primary-800 dark:text-primary-400 block text-xs font-medium">
              {replyingToLabel} {replyTo.senderName}
            </span>
            <p className="truncate text-sm text-neutral-600 dark:text-neutral-300">
              {replyTo.content}
            </p>
          </div>
          <button
            type="button"
            data-slot="chat-composer-cancel-reply"
            aria-label={cancelReplyLabel}
            disabled={disabled}
            onClick={onCancelReply}
            className={iconButtonClasses}
          >
            <XIcon className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {attachments.length > 0 && (
        <div
          data-slot="chat-composer-attachments"
          className="flex flex-wrap gap-2 overflow-y-auto px-3 pt-3 pb-3"
          // Include vertical padding and the preview border so one image at
          // its own height limit remains fully visible inside the scroll area.
          style={{ maxHeight: 'calc(min(16rem, 35dvh) + 26px)' }}
        >
          {attachments.map((attachment) => {
            const busy =
              attachment.state === 'uploading' ||
              attachment.state === 'processing';
            const name = attachment.file.name;
            return (
              <AttachmentPreviewItem
                key={attachment.id}
                attachment={{
                  ...attachment,
                  state: TILE_STATE[attachment.state],
                  // Processing is the state's, not a rounded 100%.
                  progress:
                    attachment.state === 'processing'
                      ? 100
                      : busy
                        ? Math.min(99, Math.round(attachment.progress * 100))
                        : undefined,
                }}
                // The button goes with the tile (or the retry): focus back to the
                // input, the rich editor or the textarea.
                onRemove={() => {
                  uploads.remove(attachment.id);
                  focusInput();
                }}
                onRetry={
                  uploadAttachment
                    ? () => {
                        uploads.retry(attachment.id);
                        focusInput();
                      }
                    : undefined
                }
                disabled={disabled}
                onEdit={
                  attachment.type === 'image' &&
                  !disabled &&
                  !readOnly &&
                  !showSending &&
                  !isStreaming
                    ? () => {
                        imageEditGeneration.current += 1;
                        setEditingImage(attachment.id);
                      }
                    : undefined
                }
                editLabel={m('Edit image {name}', { name })}
                resizable={attachment.type === 'image'}
                progressLabel={labels.uploading(name)}
                processingLabel={labels.processing}
                retryLabel={labels.retry}
                removeLabel={
                  busy
                    ? labels.cancel(name)
                    : (removeAttachmentLabel?.(name) ??
                      (uploadAttachment ? labels.remove(name) : undefined))
                }
              />
            );
          })}
        </div>
      )}

      {uploadAttachment && (
        <UploadAnnouncer items={attachments} labels={labels} />
      )}

      <div
        ref={layoutAnimation.ref}
        data-slot="chat-composer-grid"
        className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)_auto]"
      >
        {/* Inset cell: the textarea sits inside the card with a matching
            inner radius so focus outlines / a11y highlights render as a
            clean nested rounded rect instead of stacking on the card's
            border. The padding split (cell + textarea) keeps the text in
            place using only standard utilities. */}
        <div className={cells.input} ref={mention.anchorRef}>
          <MentionMenu
            mention={mention}
            label={mention.activeTrigger?.label ?? mentionListLabel}
            dataSlot="chat-composer-mention-list"
          />
          {rich ? (
            <div
              ref={richInputRef}
              data-mieweb-chat-input=""
              data-slot="chat-composer-rich-input"
              className={cn(
                'relative min-w-0',
                cells.textarea,
                // Clip at the field so its scroll position returns on focus.
                // The editor supplies its own line height and overflows the row.
                expanded
                  ? 'overflow-auto'
                  : 'overflow-clip md:overflow-auto max-md:[&_.ProseMirror]:h-[1lh] max-md:[&_.ProseMirror]:!overflow-visible'
              )}
              style={{
                maxHeight:
                  typeof maxHeight === 'number' ? `${maxHeight}px` : maxHeight,
              }}
              // Lists keep native Enter behavior. Shift+Enter exits the current
              // formatted block into a plain paragraph; ordinary Enter sends.
              onKeyDownCapture={(event) => {
                if (
                  event.key !== 'Enter' ||
                  event.nativeEvent.isComposing ||
                  (event.target as HTMLElement).hasAttribute?.('aria-controls')
                )
                  return;
                const core = richCoreRef.current;
                if (!core || core.view.dom !== event.target) return;
                const view = core.view;
                const { $from } = view.state.selection;
                if (event.shiftKey) {
                  if (
                    disabled ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.altKey
                  )
                    return;
                  const paragraph = view.state.schema.nodes.paragraph;
                  if (!paragraph || !$from.depth || !$from.parent.isTextblock)
                    return;
                  const tr = view.state.tr;
                  tr.deleteSelection().split(tr.selection.from, 1, [
                    { type: paragraph },
                  ]);
                  let listTarget: number | undefined;
                  for (
                    let depth = tr.selection.$from.depth - 1;
                    depth > 0;
                    depth--
                  ) {
                    const node = tr.selection.$from.node(depth);
                    if (node.type.spec.isolating) break;
                    if (
                      ['bullet_list', 'ordered_list', 'task_list'].includes(
                        node.type.name
                      )
                    )
                      listTarget = depth - 1;
                  }
                  if (listTarget !== undefined) {
                    const range = tr.selection.$from.blockRange();
                    if (range) tr.lift(range, listTarget);
                  }
                  // Kerebron's pairing plugin reads step ranges against the
                  // original document. Combine split/lift into one replacement
                  // so ranges from intermediate documents cannot exceed it.
                  const original = view.state.doc;
                  const start = original.content.findDiffStart(tr.doc.content);
                  const end = original.content.findDiffEnd(tr.doc.content);
                  if (start == null || !end) return;
                  const combined = view.state.tr.replace(
                    start,
                    Math.max(start, end.a),
                    tr.doc.slice(start, Math.max(start, end.b))
                  );
                  combined.setSelection(
                    TextSelection.create(combined.doc, tr.selection.from)
                  );
                  view.dispatch(combined.setStoredMarks([]).scrollIntoView());
                  event.preventDefault();
                  event.stopPropagation();
                  return;
                }
                for (let depth = $from.depth; depth > 0; depth--) {
                  const name = $from.node(depth).type.name;
                  if (name === 'list_item' || name === 'task_item') return;
                }
                if (!sendsOnEnter) return;
                event.preventDefault();
                event.stopPropagation();
                handleSend();
              }}
            >
              <React.Suspense
                fallback={
                  // Real text (not a ::placeholder), so it must meet AA
                  // contrast: the theme's muted-text token does.
                  <div className="text-muted-foreground text-sm">
                    {placeholder}
                  </div>
                }
              >
                <LazyRichEditor
                  ref={richEditorRef}
                  onReady={handleRichReady}
                  omitExtensions={RICH_OMITTED_EXTENSIONS}
                  value={value}
                  onChange={setValue}
                  onEdit={onEdit}
                  // A controlled composer keeps native controlled-input
                  // semantics: an edit the host rejects reverts on screen too.
                  strictValue={isControlled}
                  triggers={triggers}
                  onMentionSelect={onMentionSelect}
                  disabled={disabled}
                  aria-label={inputLabel}
                />
                {!value && placeholder && (
                  // Laid over the editor's first line, in its padding box.
                  <div
                    aria-hidden="true"
                    data-slot="chat-composer-rich-placeholder"
                    className={cn(
                      'text-muted-foreground pointer-events-none absolute inset-0 truncate text-base leading-[1.6]',
                      cells.textarea
                    )}
                  >
                    {placeholder}
                  </div>
                )}
              </React.Suspense>
            </div>
          ) : (
            <textarea
              // Mobile keyboard hints; overridable via `textareaProps`.
              enterKeyHint={sendsOnEnter ? 'send' : 'enter'}
              inputMode="text"
              autoCapitalize="sentences"
              autoCorrect="on"
              spellCheck
              // Follows the typed script, so RTL text aligns correctly.
              dir="auto"
              {...textareaProps}
              ref={textareaRef}
              data-mieweb-chat-input=""
              data-slot="chat-composer-input"
              value={value}
              onChange={(event) => {
                onEdit?.();
                textareaProps?.onChange?.(event);
                setValue(event.target.value);
                mention.sync(
                  event.target.value,
                  event.target.selectionStart ?? event.target.value.length
                );
              }}
              // Host handlers run first; preventDefault() opts out of the
              // built-in behavior (mention menu, Enter-to-send,
              // paste-to-attach).
              onKeyDown={(event) => {
                textareaProps?.onKeyDown?.(event);
                if (event.defaultPrevented) return;
                handleKeyDown(event);
              }}
              onClick={(event) => {
                textareaProps?.onClick?.(event);
                if (event.defaultPrevented) return;
                const el = event.currentTarget;
                mention.sync(el.value, el.selectionStart ?? el.value.length);
              }}
              onPaste={(event) => {
                textareaProps?.onPaste?.(event);
                if (event.defaultPrevented) return;
                handlePaste(event);
              }}
              placeholder={placeholder}
              disabled={disabled}
              rows={1}
              aria-label={inputLabel}
              {...mention.inputProps}
              style={{
                ...textareaProps?.style,
                maxHeight:
                  typeof maxHeight === 'number' ? `${maxHeight}px` : maxHeight,
              }}
              className={cn(
                'block w-full resize-none bg-transparent',
                // Keep touch-device text readable even above the sm breakpoint.
                'rounded-lg text-base sm:text-sm [@media(any-pointer:coarse)]:text-[max(16px,1rem)] sm:[@media(any-pointer:coarse)]:text-[max(16px,0.875rem)]',
                cells.textarea,
                // rows={1} supplies the resting height at either text density.
                !expanded && 'max-md:!h-auto max-md:overflow-clip',
                'text-neutral-900 placeholder:text-neutral-400 dark:text-white dark:placeholder:text-neutral-500',
                // Ring the input itself on focus rather than the whole shell.
                'focus:ring-primary-500 focus:ring-1 focus:outline-none',
                'disabled:cursor-not-allowed',
                textareaProps?.className
              )}
            />
          )}
        </div>

        {(showAddMenu || leadingSlot != null) && (
          // Keyboard events bubble here from the Dropdown's portaled items.
          // eslint-disable-next-line jsx-a11y/no-static-element-interactions
          <div
            className={cn(
              cells.add,
              leadingSlot != null && 'flex items-center gap-0.5'
            )}
            onKeyDown={menuCaptures.length ? handleCaptureMenuKeys : undefined}
          >
            {leadingSlot != null && (
              <div
                data-slot="chat-composer-leading-slot"
                // min-w-0 + min-h (not a fixed h/shrink-0) so a crowded slot wraps
                // onto more lines instead of running under the send button.
                className="flex min-h-8 min-w-0 flex-wrap items-center"
              >
                {leadingSlot}
              </div>
            )}

            {showAddMenu && (
              <Dropdown
                placement="top-start"
                open={addMenuOpen}
                onOpenChange={setAddMenuOpen}
                trigger={
                  <button
                    ref={addButtonRef}
                    type="button"
                    data-slot="chat-composer-add-button"
                    aria-label={addMenuLabel}
                    disabled={disabled}
                    className={iconButtonClasses}
                  >
                    <PlusIcon className="h-4 w-4" aria-hidden="true" />
                  </button>
                }
              >
                {legacyAttach && (
                  <DropdownItem
                    icon={
                      <PaperclipIcon className="h-4 w-4" aria-hidden="true" />
                    }
                    onClick={() => {
                      setAddMenuOpen(false);
                      fileCaptureGuard.current = null;
                      fileInputRef.current?.click();
                    }}
                  >
                    {fileLabel}
                  </DropdownItem>
                )}
                {menuCaptures.map((action) => (
                  <DropdownItem
                    key={`capture:${action.id}`}
                    icon={action.icon}
                    disabled={action.disabled}
                    onClick={() => {
                      setAddMenuOpen(false);
                      addButtonRef.current?.focus();
                      action.run();
                    }}
                  >
                    {action.label}
                  </DropdownItem>
                ))}
                {menuCaptures.length > 0 && (
                  <DropdownItem
                    icon={<Pin className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => changeCaptureDock(true)}
                  >
                    {m('Dock capture ribbon')}
                  </DropdownItem>
                )}
                {rich && (
                  <DropdownItem
                    icon={<Type className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => {
                      setAddMenuOpen(false);
                      setRichToolbar((shown) => !shown);
                      focusInput();
                    }}
                  >
                    {richToolbar
                      ? m('Hide formatting toolbar')
                      : m('Show formatting toolbar')}
                  </DropdownItem>
                )}
                {(rich || legacyAttach || menuCaptures.length > 0) &&
                  addMenuItems &&
                  addMenuItems.length > 0 && <DropdownSeparator />}
                {addMenuItems?.map((item) => (
                  <DropdownItem
                    key={item.id}
                    icon={item.icon}
                    disabled={item.disabled}
                    variant={item.variant}
                    checked={item.checked}
                    onClick={() => {
                      setAddMenuOpen(false);
                      if (menuCaptures.length > 0)
                        addButtonRef.current?.focus();
                      item.onSelect?.();
                    }}
                  >
                    <span className="min-w-0 truncate">{item.label}</span>
                  </DropdownItem>
                ))}
              </Dropdown>
            )}
          </div>
        )}

        {showFilePicker && (
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={acceptedFileTypes?.join(',')}
            onChange={handleFileInputChange}
            className="hidden"
            aria-hidden="true"
            tabIndex={-1}
          />
        )}

        <ButtonGroup orientation="horizontal" className={cells.actions}>
          {showCharacterCount && maxLength !== undefined && (
            <span
              data-slot="chat-composer-char-count"
              aria-live="polite"
              className={cn(
                'pe-1 text-xs tabular-nums',
                isOverLimit
                  ? 'font-medium text-red-700 dark:text-red-400'
                  : 'text-neutral-500 dark:text-neutral-400'
              )}
            >
              {value.length}/{maxLength}
            </span>
          )}

          {micVisible &&
            (micSlot != null ? (
              // Normalize slot content (e.g. a RecordButton) to the 32px
              // control row: taller content overflow-centers instead of
              // inflating the pill and pushing the other cells apart. A div
              // so block-level slot content stays valid HTML.
              <div
                data-slot="chat-composer-mic-slot"
                className="flex h-8 shrink-0 items-center"
              >
                {micSlot}
              </div>
            ) : (
              <button
                type="button"
                data-slot="chat-composer-mic-button"
                aria-label={micLabel}
                disabled={disabled}
                onClick={onMicClick}
                className={iconButtonClasses}
              >
                <MicIcon className="h-4 w-4" aria-hidden="true" />
              </button>
            ))}

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            data-slot="chat-composer-dismiss-keyboard"
            aria-label={dismissKeyboardLabel}
            title={dismissKeyboardLabel}
            className="hidden [[data-keyboard-open]_[data-slot=chat-composer]:focus-within_&]:inline-flex"
            onMouseDown={keepInputFocus}
            // A tap following a timeline pan may not synthesize a click.
            onTouchEnd={dismissKeyboard}
            onClick={dismissKeyboard}
          >
            <ChevronDownIcon className="h-4 w-4" aria-hidden="true" />
          </Button>

          {isStreaming && onStop ? (
            <button
              type="button"
              data-slot="chat-composer-stop-button"
              aria-label={stopLabel}
              disabled={disabled}
              onMouseDown={keepInputFocus}
              onClick={onStop}
              className={cn(
                iconButtonClasses,
                'text-neutral-700 dark:text-neutral-200'
              )}
            >
              <StopIcon
                className="h-3.5 w-3.5 fill-current"
                aria-hidden="true"
              />
            </button>
          ) : (
            <button
              type="button"
              data-slot="chat-composer-send-button"
              aria-label={showSending ? sendingLabel : sendLabel}
              aria-busy={showSending || undefined}
              disabled={!canSend}
              onMouseDown={keepInputFocus}
              onClick={() => handleSend()}
              className={cn(
                iconButtonClasses,
                canSend &&
                  'bg-primary-800 hover:bg-primary-700 dark:bg-primary-600 dark:hover:bg-primary-500 text-white hover:text-white dark:hover:text-white'
              )}
            >
              {showSending ? (
                <LoaderIcon
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <ArrowUpIcon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}

          {!(isStreaming && onStop) &&
            sendOptions &&
            sendOptions.length > 0 && (
              <Dropdown
                placement="top-end"
                open={sendMenuOpen}
                onOpenChange={setSendMenuOpen}
                trigger={
                  <button
                    ref={sendMenuTriggerRef}
                    type="button"
                    data-slot="chat-composer-send-options"
                    aria-label={sendOptionsLabel}
                    // With every option disabled the menu would open with
                    // nothing to focus, so Escape couldn't reach its handler.
                    disabled={!canSend || !hasEnabledSendOption}
                    onMouseDown={keepInputFocus}
                    className={cn(iconButtonClasses, 'w-6')}
                  >
                    <ChevronUpIcon className="h-4 w-4" aria-hidden="true" />
                  </button>
                }
              >
                <div
                  ref={sendMenuRef}
                  role="none"
                  onKeyDown={handleSendMenuKeyDown}
                >
                  {sendOptions.map((option) => (
                    <DropdownItem
                      key={option.id}
                      icon={option.icon}
                      disabled={option.disabled}
                      onClick={() => {
                        setSendMenuOpen(false);
                        handleSend(option.id);
                      }}
                    >
                      <span className="min-w-0 truncate">{option.label}</span>
                    </DropdownItem>
                  ))}
                </div>
              </Dropdown>
            )}
        </ButtonGroup>
      </div>
    </>
  );

  const selectorsRow = showSelectorRow && (
    <div
      data-slot="chat-composer-selectors"
      className="flex items-center justify-between gap-2 px-2 pt-1"
    >
      {showAgentSelector ? (
        <ComposerSelector
          options={agents}
          value={selectedAgent}
          onChange={onAgentChange}
          label={agentSelectorLabel}
          icon={<BotIcon className="h-3.5 w-3.5" aria-hidden="true" />}
          disabled={disabled}
          triggerSlot="chat-composer-agent-trigger"
        />
      ) : (
        <span aria-hidden="true" />
      )}

      {showSelectorsEnd && (
        <div
          data-slot="chat-composer-selectors-end"
          className="flex min-w-0 items-center gap-1"
        >
          {showModel && (
            <ComposerModelSelector
              variant="ghost"
              {...modelSelectorProps}
              disabled={disabled || modelSelectorProps.disabled}
            />
          )}
          {selectorsEndSlot}
        </div>
      )}
    </div>
  );

  // The bordered card holds only the input row(s); the selector row hangs
  // below it on the page background. When attachments are enabled the card
  // doubles as a drop target; all dropped files run through `addFiles` so
  // validation and structured `onError` reporting stay in one place (the
  // zone itself does not validate).
  const card = (
    // Pointer-only convenience: the textarea stays the keyboard/AT target.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      data-slot="chat-composer-card"
      onMouseDown={focusInputFromCard}
      className={cn(
        'cursor-text rounded-lg border border-neutral-200 bg-white shadow-sm',
        'dark:border-[#2e2e30] dark:bg-[#1c1c1e]'
      )}
    >
      {docked && (
        <div ref={ribbonRef}>
          <CaptureRibbon
            data-slot="chat-composer-capture-ribbon"
            className="mx-0 mb-0 rounded-t-lg border-0 border-b"
            captures={capture.actions}
            onMouseDown={keepInputFocus}
            onUndock={() => changeCaptureDock(false)}
          />
        </div>
      )}
      {composerCard}
    </div>
  );

  return (
    <div
      data-slot="chat-composer"
      onFocusCapture={(event) => {
        if (focusedChatInput(event.currentTarget)) {
          layoutAnimation.capture();
          setInputFocused(true);
        }
      }}
      onBlurCapture={(event) => {
        // Moving into controls keeps the composing layout until focus leaves
        // the composer, including owned portaled menus and model provider filters.
        const target = event.relatedTarget;
        const modelMenu =
          target instanceof Element
            ? target.closest('[data-slot="composer-model-selector-menu"]')
            : null;
        const ownsPortal =
          target instanceof Node &&
          Array.from(
            event.currentTarget.querySelectorAll('[aria-controls]')
          ).some((trigger) => {
            return trigger
              .getAttribute('aria-controls')
              ?.split(/\s+/)
              .some((id) => {
                const panel = trigger.ownerDocument.getElementById(id);
                return (
                  !!panel &&
                  (panel.contains(target) ||
                    (trigger.matches(
                      '[data-slot="composer-model-selector-trigger"]'
                    ) &&
                      !!modelMenu?.contains(panel)))
                );
              });
          });
        if (!event.currentTarget.contains(target) && !ownsPortal) {
          layoutAnimation.capture();
          setInputFocused(false);
        }
      }}
      className={cn(
        'flex w-full flex-col',
        disabled && 'opacity-60',
        className
      )}
    >
      {headerSlot != null && (
        <div data-slot="chat-composer-header-slot">{headerSlot}</div>
      )}
      {allowAttachments ? (
        <DragDropZone
          onFilesDropped={addFiles}
          maxFiles={Number.MAX_SAFE_INTEGER}
          disabled={disabled}
          overlayLabel={dropFilesLabel}
        >
          {card}
        </DragDropZone>
      ) : (
        card
      )}
      {selectorsRow}
      {editingAttachment?.previewUrl &&
        !disabled &&
        !readOnly &&
        !isSending &&
        !isStreaming && (
          <AnnotateImageDialog
            src={editingAttachment.previewUrl}
            onClose={() => {
              if (
                imageEditGeneration.current !== editGeneration ||
                imageEditGuard.current.blocked ||
                imageEditGuard.current.id !== editingAttachment.id
              )
                return;
              imageEditGeneration.current += 1;
              setEditingImage(null);
              focusInput();
            }}
            onSave={(file) => {
              if (
                imageEditGeneration.current !== editGeneration ||
                imageEditGuard.current.blocked ||
                imageEditGuard.current.id !== editingAttachment.id
              )
                return;
              // Validate before replacing so a rejected PNG leaves the original intact.
              const replacement = new File(
                [file],
                `${editingAttachment.file.name.replace(/\.[^.]+$/, '')}.png`,
                { type: 'image/png' }
              );
              if (!acceptsFile(replacement))
                throw new Error('Image validation failed');
              const staged = uploads.current();
              if (!staged.some((item) => item.id === editingAttachment.id))
                return;
              if (resolveAttachments) {
                const others = staged.filter(
                  (item) => item.id !== editingAttachment.id
                );
                let keep = Array.from(
                  new Set(
                    resolveAttachments(
                      [replacement],
                      others.map((item) => item.file)
                    )
                  )
                );
                if (keep.length > maxAttachments) {
                  onError?.(
                    attachmentLimitLabel ??
                      `Attachment limit reached (max ${maxAttachments})`,
                    {
                      reason: 'attachment-limit',
                    }
                  );
                  keep = keep.slice(0, maxAttachments);
                }
                // A refusal must not discard the original or any other upload.
                if (!keep.includes(replacement))
                  throw new Error('Image replacement rejected');
                for (const item of others) {
                  if (!keep.includes(item.file)) uploads.remove(item.id);
                }
                uploads.replace(editingAttachment.id, replacement);
                const stagedFiles = new Set(staged.map((item) => item.file));
                uploads.add(
                  keep.filter(
                    (file) => file !== replacement && !stagedFiles.has(file)
                  )
                );
                return;
              }
              uploads.replace(editingAttachment.id, replacement);
            }}
          />
        )}
      {capture.inputs}
      {captureEnabled && allowAttachments && (
        <div
          aria-live="polite"
          aria-atomic="true"
          className={cn(
            capture.status ? 'text-muted-foreground mt-1 text-xs' : 'sr-only'
          )}
        >
          {capture.status}
        </div>
      )}
    </div>
  );
});

ChatComposer.displayName = 'ChatComposer';
