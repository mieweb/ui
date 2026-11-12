/**
 * SuperChat — a single-conversation chat panel for `@mieweb/ui`.
 *
 * Renders one {@link SuperChatConversation}: header (title + participants +
 * optional close), a `role="log"` message thread, and the compose box. Message
 * text renders through the pluggable Markdown pipeline
 * ({@link createMarkdownRenderer}); rich plugins (code/math/genui/…) are opt-in.
 *
 * For a conversation list use {@link SuperChatConversations}; for the combined
 * inbox (list + panel) use {@link SuperChatInbox}.
 */

import * as React from 'react';
import { cn } from '../../utils/cn';
import { useChatTimelineSwipe } from '../ChatComposer/useChatTimelineSwipe';
import { ArrowLeft, CheckCheck, Reply } from 'lucide-react';
import { Animated, AnimatedPresence } from '../../motion';
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';
import { controlledElements, useFocusTrap } from '../../hooks/useFocusTrap';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import {
  useStickToBottom,
  useStreamEndedBelowFold,
} from '../../hooks/useStickToBottom';
import { CloseIcon } from '../AI/icons';
import { ChatComposer } from '../ChatComposer/ChatComposer';
import type {
  ChatComposerAgentOption,
  ChatComposerError,
  ChatComposerHandle,
  ChatComposerProps,
  ChatComposerSendMeta,
} from '../ChatComposer/ChatComposer';
import type { ComposerModelSelectorProps } from '../AI/ComposerModelSelector';
import type { MCPToolCallGroupOptions } from '../AI/MCPToolCallGroup';
import { notifyComposerMigrationOnce } from '../ChatComposer/migration-notice';
import { JumpToBottomButton } from '../ChatComposer/JumpToBottomButton';
import { DictationButton, type DictationButtonProps } from '../DictationButton';
import { Button } from '../Button';
import { ButtonGroup } from '../ButtonGroup';
import { MediaFeed } from '../MediaFeed';
import { overlayButtonClass } from '../MediaPlayer/overlayButton';
import {
  isInPictureInPicture,
  PIP_EVENTS,
} from '../MediaPlayer/pictureInPicture';
import {
  getConversationMediaItems,
  messagePreview,
  previewOfAttachments,
} from './media';
import { linkifyCaption } from './captionLinks';
import type { MessageMention, NewMessage } from '../Messaging/types';
import { createMarkdownRenderer } from './render/createMarkdownRenderer';
import {
  ParticipantAvatar,
  MessageRow,
  MessageFooterContext,
  byTime,
  filesToComposerAttachments,
  acceptTokensFor,
  DEFAULT_ATTACHMENT_LABELS,
} from './parts';
import { VirtualThread, type VirtualThreadLayout } from './VirtualThread';
import { useTurnLayout } from './useTurnLayout';
import { getReplyContexts, isReplyReconfirmed } from './revisions';
import { useReplyConfirmations } from './useReplyConfirmations';
import {
  DEFAULT_MESSAGE_LABELS,
  RevisionDialog,
  type RevisionView,
} from './RevisionDialog';
import {
  ancestorIds,
  buildThreadTree,
  collapsibleIds,
  EMPTY_THREAD_TREE,
  flattenThreadTree,
  type ThreadNode,
} from './thread-tree';
import type {
  AIRenderTextContent,
  AttachmentKind,
  ComposerAttachment,
  Participant,
  SuperChatConversation,
  SuperChatCopyFormat,
  SuperChatLinkBuilder,
  SuperChatMessage,
  SuperChatMediaFeedProps,
  SuperChatMediaItem,
  SuperChatMediaLabels,
  SuperChatMessageLabels,
  SuperChatRenderMessageMedia,
  SuperChatThreadLabels,
  SuperChatView,
  SuperChatRef,
  SuperChatRenderMessageFooter,
  SuperChatRenderPlugin,
  SuperChatMessageEdits,
  SuperChatReplyReview,
} from './types';

const repliesText = (count: number) =>
  `${count} ${count === 1 ? 'reply' : 'replies'}`;

const DEFAULT_THREAD_LABELS: SuperChatThreadLabels = {
  replyCount: repliesText,
  expandReplies: (count) => `Expand ${repliesText(count)}`,
  collapseReplies: 'Collapse replies',
  replyTo: (author) => `reply to ${author}`,
  newReply: 'New reply',
  showNewReply: 'New reply — show it',
};

// ============================================================================
// SuperChat (single-conversation panel)
// ============================================================================

export interface SuperChatProps {
  /** The conversation to display (host-owned state). */
  conversation: SuperChatConversation;
  /** Controlled conversation view. The host still owns the same messages. */
  view?: SuperChatView;
  /** Initial uncontrolled view; defaults to the existing message thread. */
  defaultView?: SuperChatView;
  /** Fired when the user requests a thread/media view change. */
  onViewChange?: (
    view: SuperChatView,
    meta: { conversation: SuperChatConversation }
  ) => void;
  /**
   * MediaFeed behavior, labels and action/render slots for explicit
   * attachments. With `layout: 'overlay'`, mount `useKeyboardInset()` once in
   * the app shell: on a phone the panel sizes itself from the visible viewport
   * it publishes, so the iOS keyboard doesn't cover the message box. With its
   * `native` source, pad the composer by `--mieweb-keyboard-inset` as for any
   * ChatComposer.
   */
  mediaFeedProps?: SuperChatMediaFeedProps;
  /** Labels for media launches and returning to the conversation. */
  mediaLabels?: Partial<SuperChatMediaLabels>;
  /** Labels for per-message states, e.g. a scheduled message's indicator. */
  messageLabels?: Partial<SuperChatMessageLabels>;
  /**
   * Renders an attachment in the thread in place of the built-in card, e.g. the
   * host's own video card. Its `open` opens the media view at that attachment,
   * and its `maxSize` is the box to fit (`mediaMaxSize`).
   */
  renderMessageMedia?: SuperChatRenderMessageMedia;
  /**
   * The box an attachment card in the thread fits in, both ways: a pixel number
   * or any CSS length. The built-in card is this wide, its picture at most this
   * tall; a host's card gets it as `maxSize`. Cards keep this size however long
   * the message, and shrink to fit a narrower one.
   * @default '18rem'
   */
  mediaMaxSize?: number | string;
  /** The participant id representing the local user (alignment + compose). */
  currentParticipantId?: string;
  /** Opt-in rich render plugins (code/math/genui/…). */
  renderPlugins?: SuperChatRenderPlugin[];
  /** Override the entire text renderer (advanced). */
  renderTextContent?: AIRenderTextContent;
  /** Treat content as trusted and skip sanitization (host-authored only). */
  trustedContent?: boolean;
  /** Disable the composer. */
  readOnly?: boolean;
  /**
   * Props for the message box (`ChatComposer`), applied over SuperChat's own
   * defaults: e.g. `placeholder`, `leadingSlot` for the host's own buttons
   * beside `+`, `layout: 'stacked'`, `maxFileSize`, `canSendWhenEmpty`, or
   * `mentionOptions: []` to omit the built-in participant list. `triggers`
   * can supply linked people and tickets. The send callback includes every
   * record in `mentionRecords` and the IDs addressed by `@` in `mentions`.
   * `onMentionSelect` can confirm a person pick first, and
   * `resolveAttachments` decides what stays staged. `className` is merged.
   */
  composerProps?: SuperChatComposerProps;
  /**
   * Imperative access to the message box: `addFiles`, `appendText`,
   * `setDraft` and `focus`, for host controls outside it (a page-level drop
   * zone, dictation, a screenshot tool).
   */
  composerRef?: React.Ref<SuperChatComposerHandle>;
  /**
   * Called with the draft text whenever it changes, e.g. to hold off a page
   * reload while something is unsent. Staged files are reported through
   * `composerProps.onAttachmentsChange`.
   */
  onDraftChange?: (text: string) => void;
  /**
   * File categories the composer accepts for paste, drag-and-drop, and the
   * file picker in the `+` → “Attach files” menu.
   * Defaults to `['image', 'video', 'audio', 'pdf']`.
   */
  acceptedFileTypes?: AttachmentKind[];
  /**
   * Whether `onMessageSent`'s attachments carry a base64 `dataUrl`. Set
   * `false` when the host uploads each attachment's `file` itself: the read is
   * skipped, so a large video doesn't become a string bigger than a browser —
   * let alone a phone's WebView — can hold. `dataUrl` is then empty.
   * @default true
   */
  attachmentDataUrls?: boolean;
  /**
   * Largest file the composer takes, in bytes; a larger one is refused
   * (reported through `onComposerError`). A function sets the cap per file,
   * e.g. a higher one for videos than photos (with
   * `attachmentDataUrls={false}`, so a large file isn't read as base64).
   * @default 26214400 (25 MB)
   */
  maxFileSize?: ChatComposerProps['maxFileSize'];
  /**
   * Called when the composer refuses a file (too large, a type not accepted,
   * over the attachment limit) or a send fails, so the host can say why.
   * `message` is English; `context.reason` lets hosts word it themselves.
   */
  onComposerError?: (message: string, context?: ChatComposerError) => void;
  /**
   * Thread ordering.
   * - `'asc'` (default): oldest → newest, anchored to the bottom like a
   *   classic messenger (auto-scrolls to the newest message).
   * - `'desc'`: newest → oldest, anchored to the top like a social feed
   *   (auto-scrolls to the top when a new message arrives).
   */
  order?: 'asc' | 'desc';
  /**
   * Virtualize the message thread (windowed rendering). Only the rows near the
   * viewport are mounted, so very long threads (hundreds to thousands of
   * messages) stay responsive. Off by default — enable for long histories.
   */
  virtualized?: boolean;
  /**
   * Render replies (messages carrying a `parentId`) as an indented, collapsible
   * tree instead of a flat list. Siblings stay ordered by `time`; any message
   * with replies can be collapsed. When omitted, threading turns on
   * automatically if the conversation contains at least one reply. Threading is
   * not supported together with `virtualized` (the flat list is used instead).
   */
  threaded?: boolean;
  /** Collapse every thread with replies on first render. Defaults to `false`. */
  defaultCollapsed?: boolean;
  /** Localized reply toggle, replies pill, reply relationship and jump-control text. */
  threadLabels?: Partial<SuperChatThreadLabels>;
  /** Build hrefs for `ref` thread items. */
  linkBuilder?: SuperChatLinkBuilder;
  /**
   * Format for a message's default copy action (Ctrl/Cmd-click on the footer
   * copy button). All formats stay reachable per message via the copy menus.
   * Defaults to `'rich'`.
   */
  defaultCopyFormat?: SuperChatCopyFormat;
  /** Additional class name. */
  className?: string;
  /**
   * Show the conversation header (title + participants). Defaults to `true`.
   * Without it, an `onBack` panel keeps a small-screen bar with just Back.
   */
  showHeader?: boolean;
  /**
   * Host conversation actions (e.g. rename, share, copy link, delete, a files
   * toggle) at the end of the header, beside the title and before Close. They
   * also show in the small-screen header, next to Back. Pass focusable
   * controls with accessible names; hidden with `showHeader={false}`. The
   * actions keep their width while the title truncates, so keep them to a few
   * icon buttons and put the rest in a menu.
   */
  headerActions?: React.ReactNode;
  /** Composer placeholder override. */
  placeholder?: string;
  /** Allow file attachments in the composer. Defaults to `true` unless read-only. */
  allowAttachments?: boolean;
  /** Agents offered by the composer's agent selector (shown when non-empty). */
  agents?: ChatComposerAgentOption[];
  /** Selected agent id for the composer's agent selector. */
  selectedAgent?: string | null;
  onAgentChange?: (agentId: string) => void;
  /** Localized accessible label / empty-state text for the agent selector. */
  agentSelectorLabel?: string;
  /** Props for the composer's model selector (shown when provided). */
  modelSelectorProps?: ComposerModelSelectorProps;
  /** Extra controls at the end of the composer's agent/model row (e.g. a display setting). */
  composerSelectorsEndSlot?: React.ReactNode;
  /** While true, the send button becomes a stop button (requires `onStop`). */
  isStreaming?: boolean;
  onStop?: () => void;
  /** Localized accessible label for the icon-only stop button. */
  stopLabel?: string;
  /**
   * Show a dictation (voice typing) button in the composer. The transcript is
   * appended to the editable draft and never sent automatically. `true` uses
   * on-device Whisper (large first-use download); pass `{ transcribe }` to use
   * a server provider. See the `Dictation` story and `DictationButton`.
   */
  dictation?: boolean | Omit<DictationButtonProps, 'onText'>;
  /**
   * Opt in to grouped tool calls, as in `AIChat`: each run of consecutive
   * `tool_use` blocks in a message renders as one `MCPToolCallGroup` (compact
   * rows under a "Used N tools" header that collapses once every call has
   * settled) with these approve/deny callbacks and labels. Without it, each
   * call renders as its own pill. Callbacks are read at call time, so an
   * inline object does not re-render every message.
   */
  toolCallGroup?: MCPToolCallGroupOptions;
  /**
   * Render host controls under each message (after its attachments and
   * label), from humans and agents alike (e.g. edit with branching, version
   * arrows, feedback, a model badge, "Continue"). SuperChat's counterpart of
   * `AIChat`'s `renderMessageFooter`,
   * with `{ conversation, participant, isSelf, streaming }` as a second
   * argument. The built-in Copy/Edit actions are unaffected. Called on every
   * SuperChat render for each mounted message, without re-rendering the
   * (memoized) message bodies, so keep it cheap; system notices and reference
   * chips get no footer.
   */
  renderMessageFooter?: SuperChatRenderMessageFooter;

  // --- callbacks (chat-component-compatible) ---
  /**
   * Fired when the local user sends a message. If the callback returns a
   * promise it is awaited, the send button shows it's sending meanwhile, and
   * a rejected send puts the typed text and the attachments back in the
   * composer to try again (the declared `void` return keeps every previously
   * valid callback assignable). `sendOption` is the id of the
   * `composerProps.sendOptions` entry the user sent with, if any.
   */
  onMessageSent?: (
    text: string,
    meta: {
      conversation: SuperChatConversation;
      /** IDs of the people and agents addressed by ordinary or linked @mentions. */
      mentions: string[];
      /** All mentions in the sent message, including linked tickets and other records. */
      mentionRecords: MessageMention[];
      attachments: ComposerAttachment[];
      sendOption?: string;
    }
  ) => void | Promise<void>;
  /**
   * Fired when the local user saves an edit to one of their own messages.
   * Providing this enables the inline "Edit" affordance on self-authored
   * messages. Use `applyMessageEdit` to retain previous wording and apply
   * the edit to host state. The editor lists the message's attachments
   * too: `removedMedia` / `removedFiles` are the ones the author took off.
   * Saving an affected reply also acknowledges the versions in `reconfirmEdits`.
   */
  onMessageEdited?: (
    messageId: string,
    text: string,
    meta: { conversation: SuperChatConversation } & SuperChatMessageEdits
  ) => void;
  /**
   * Enables individual and bulk reconfirmation of the author's affected replies.
   * Reconfirm all invokes this once per reply, with the same conversation snapshot.
   * Persist the versions reviewed and confirmation time on the reply. The
   * warning remains until the host supplies that record. Reject to retry.
   */
  onMessageReconfirmed?: (
    messageId: string,
    meta: { conversation: SuperChatConversation } & SuperChatReplyReview
  ) => void | Promise<void>;
  onConversationClosed?: (conversation: SuperChatConversation) => void;
  onReferenceClick?: (ref: SuperChatRef) => void;
  /**
   * Show a "back" affordance in the header (used by {@link SuperChatInbox} on
   * small screens to return from the chat panel to the conversation list).
   */
  onBack?: () => void;
}

/**
 * Message box props a host may set through `composerProps`. SuperChat owns the
 * draft and the send path, so `value`, `onValueChange`, `onSend` and
 * `isSending` stay its.
 * `replyTo` / `onCancelReply` are left out: SuperChat's send path doesn't pass
 * a reply target on to `onMessageSent` yet.
 */
export type SuperChatComposerProps = Omit<
  ChatComposerProps,
  | 'value'
  | 'onValueChange'
  | 'onSend'
  | 'isSending'
  | 'replyTo'
  | 'onCancelReply'
>;

/**
 * Imperative access to the panel's message box (`composerRef`), for host
 * controls outside it: a page-level drop zone, dictation, a screenshot tool,
 * or a prompt the host fills in.
 */
export interface SuperChatComposerHandle {
  /** Stage files, with the same checks as the picker. */
  addFiles: (files: File[]) => void;
  /** Append text to the draft, separated by a space. Never sends. */
  appendText: (text: string) => void;
  /** Replace the draft text. */
  setDraft: (text: string) => void;
  /** Focus the text input. */
  focus: () => void;
}

/**
 * Phone-sized screens, upright (under 40rem wide) or sideways (under 30rem
 * tall): with the `overlay` media view open, the panel covers the screen
 * there, the media above the message box.
 * The query matches the classes below; `useMediaQuery` reads it for the modal
 * behaviour.
 */
const PHONE_QUERY =
  '(width < 40rem), (max-height: 30rem) and (orientation: landscape)';
const PHONE_FULLSCREEN = [
  // The visible viewport, not the layout one: iOS doesn't shrink the page for
  // the keyboard. These are useKeyboardInset()'s variables; without them (no
  // hook, or its native source, where the host pads the composer) it's the
  // full screen.
  'max-sm:fixed max-sm:inset-x-0 max-sm:z-50 max-sm:h-[var(--mieweb-visual-viewport-height,100dvh)] max-sm:top-[var(--mieweb-visual-viewport-offset-top,0px)]',
  '[@media(max-height:30rem)_and_(orientation:landscape)]:fixed [@media(max-height:30rem)_and_(orientation:landscape)]:inset-x-0 [@media(max-height:30rem)_and_(orientation:landscape)]:z-50 [@media(max-height:30rem)_and_(orientation:landscape)]:h-[var(--mieweb-visual-viewport-height,100dvh)] [@media(max-height:30rem)_and_(orientation:landscape)]:top-[var(--mieweb-visual-viewport-offset-top,0px)]',
  // Clear the notch and home bar on every side; native shells can override
  // the insets with the --mieweb-safe-area-* variables (Modal's top and
  // bottom ones, plus left and right for a sideways phone).
  'max-sm:pt-[var(--mieweb-safe-area-top,env(safe-area-inset-top))] max-sm:pb-[var(--mieweb-safe-area-bottom,env(safe-area-inset-bottom))]',
  // rtl-ignore -- safe-area insets are physical screen edges
  'max-sm:pr-[var(--mieweb-safe-area-right,env(safe-area-inset-right))] max-sm:pl-[var(--mieweb-safe-area-left,env(safe-area-inset-left))]',
  '[@media(max-height:30rem)_and_(orientation:landscape)]:pt-[var(--mieweb-safe-area-top,env(safe-area-inset-top))] [@media(max-height:30rem)_and_(orientation:landscape)]:pb-[var(--mieweb-safe-area-bottom,env(safe-area-inset-bottom))]',
  // rtl-ignore -- safe-area insets are physical screen edges
  '[@media(max-height:30rem)_and_(orientation:landscape)]:pr-[var(--mieweb-safe-area-right,env(safe-area-inset-right))] [@media(max-height:30rem)_and_(orientation:landscape)]:pl-[var(--mieweb-safe-area-left,env(safe-area-inset-left))]',
].join(' ');
const isShown = (element: Element | null): element is HTMLElement =>
  !!element &&
  ((element as HTMLElement).checkVisibility?.({ visibilityProperty: true }) ??
    !element.closest('[hidden]'));

/**
 * Whether a layer of the panel's own is open, which Escape closes first: a
 * dialog inside it (the feed's viewer), or a popup one of its controls opened
 * (a composer menu, portaled to the body). Widgets elsewhere on the page don't
 * count.
 */
const POPUP_TRIGGERS = [
  '[aria-expanded="true"][aria-controls][aria-haspopup]:not([aria-haspopup="false"])',
  '[aria-expanded="true"][aria-controls][role="combobox"]',
].join(', ');

function hasOpenLayer(panel: HTMLElement): boolean {
  if (Array.from(panel.querySelectorAll('[role="dialog"]')).some(isShown))
    return true;
  return Array.from(panel.querySelectorAll(POPUP_TRIGGERS)).some((control) =>
    controlledElements(control).some(isShown)
  );
}

/**
 * The last `value` while each of its keys holds the same thing as before, so
 * an object a host writes inline (a new one every render) isn't a change.
 */
function useShallowStable<T extends object | undefined>(value: T): T {
  const ref = React.useRef(value);
  const last = ref.current;
  const same =
    last === value ||
    (!!last &&
      !!value &&
      Object.keys(last).length === Object.keys(value).length &&
      Object.entries(value).every(([key, item]) =>
        Object.is(item, (last as Record<string, unknown>)[key])
      ));
  if (!same) ref.current = value;
  return same ? last : value;
}

/** The header gives its room to the clip on the same screens. */
const PHONE_HIDDEN =
  'max-sm:hidden [@media(max-height:30rem)_and_(orientation:landscape)]:hidden';

/**
 * How long a freshly opened virtualized thread is held at its end while its
 * rows are measured (see the anchoring effect).
 */
const SETTLE_MS = 1500;
/**
 * A jump up by more than this share of the viewport while settling is the
 * reader's (to a linked post, say), not the virtualizer correcting its
 * estimates, so it ends the settling.
 */
const READER_JUMP_SHARE = 0.5;
/**
 * How many frames Back looks for the launching tile in a virtualized thread,
 * which mounts its rows a frame or two after the thread itself.
 */
const LAUNCHER_SEARCH_FRAMES = 10;

/**
 * Single-conversation chat panel. See the module `MAINTAINERS.md` for the
 * participant model and render-plugin architecture.
 */
export function SuperChat({
  conversation,
  view,
  defaultView = 'thread',
  onViewChange,
  mediaFeedProps,
  mediaLabels,
  messageLabels,
  renderMessageMedia,
  mediaMaxSize = '18rem',
  currentParticipantId,
  renderPlugins,
  renderTextContent,
  trustedContent,
  readOnly,
  composerProps,
  composerRef: hostComposerRef,
  onDraftChange,
  acceptedFileTypes,
  attachmentDataUrls = true,
  maxFileSize = 25 * 1024 * 1024,
  onComposerError,
  order = 'asc',
  virtualized = false,
  threaded,
  defaultCollapsed = false,
  threadLabels,
  linkBuilder,
  defaultCopyFormat,
  className,
  showHeader = true,
  headerActions,
  placeholder,
  allowAttachments,
  agents,
  selectedAgent,
  onAgentChange,
  agentSelectorLabel,
  modelSelectorProps,
  composerSelectorsEndSlot,
  isStreaming,
  onStop,
  stopLabel,
  dictation,
  toolCallGroup,
  renderMessageFooter,
  onMessageSent,
  onMessageEdited,
  onMessageReconfirmed,
  onConversationClosed,
  onReferenceClick,
  onBack,
}: SuperChatProps) {
  const headingId = React.useId();
  const [internalView, setInternalView] = React.useState({
    conversationId: conversation.id,
    view: defaultView,
  });
  const timelineSwipe = useChatTimelineSwipe();
  // A different uncontrolled conversation begins on its thread immediately,
  // before child effects can start a player from a previous media selection.
  const activeView =
    view ??
    (internalView.conversationId === conversation.id
      ? internalView.view
      : 'thread');
  // Every message row takes these, so they keep their identity while the
  // host's words stay the same, even passed as a new object each render.
  const hostLabels = useShallowStable(mediaLabels);
  const labels = React.useMemo<SuperChatMediaLabels>(() => {
    const openMedia = hostLabels?.openMedia ?? 'Open in media feed';
    const playMedia = hostLabels?.playMedia ?? 'Play';
    return {
      backToConversation: 'Back to conversation',
      ...DEFAULT_ATTACHMENT_LABELS,
      // The named forms build on `openMedia` / `playMedia` unless given, so a
      // host that translated those keeps its words on titled tiles.
      openMediaNamed: (name) => `${openMedia}, ${name}`,
      playMediaNamed: (title) => `${playMedia} ${title}`,
      attachmentsPreview: previewOfAttachments,
      unknownAuthor: 'Unknown',
      ...hostLabels,
      openMedia,
      playMedia,
    };
  }, [hostLabels]);
  const hostMessageLabels = useShallowStable(messageLabels);
  const rowLabels = React.useMemo(
    () => ({ ...DEFAULT_MESSAGE_LABELS, ...hostMessageLabels }),
    [hostMessageLabels]
  );
  const threadText: SuperChatThreadLabels = {
    ...DEFAULT_THREAD_LABELS,
    ...threadLabels,
  };
  const mediaItems = React.useMemo(() => {
    const items = getConversationMediaItems(conversation);
    return order === 'desc' ? items.reverse() : items;
  }, [conversation, order]);
  const [mediaSelection, setMediaSelection] = React.useState<{
    conversationId: string;
    itemId: string;
  }>();
  const [manualPlaybackRequest, setManualPlaybackRequest] = React.useState<{
    conversationId: string;
    itemId: string;
    requestId: number;
  }>();
  const playbackRequestCounter = React.useRef(0);
  const mediaFeedRef = React.useRef<HTMLDivElement>(null);
  const overlay = mediaFeedProps?.layout === 'overlay';
  const mediaBox =
    typeof mediaMaxSize === 'number' ? `${mediaMaxSize}px` : mediaMaxSize;
  const isPhone = useMediaQuery(PHONE_QUERY);
  // With the overlay media view open on a phone, the panel covers the
  // screen (media above, message box below), so it acts as a modal there:
  // focus stays inside and Escape goes back. SuperChat focuses the chosen
  // item itself, so the trap doesn't.
  const mediaOpen = overlay && activeView === 'media';
  const covering = mediaOpen && isPhone;
  const panelRef = useFocusTrap<HTMLElement>(covering, {
    initialFocus: false,
  });
  const mediaViewRef = React.useRef<HTMLDivElement>(null);
  // A clip floating in picture in picture: the media view stays mounted
  // (hidden) after Back, since a browser closes the floating window when its
  // video leaves the page, and the viewer floated it to keep watching while
  // they reply. PiP events are heard on the document, which the hidden
  // view's events still reach.
  const [floating, setFloating] = React.useState(false);
  // Ask the browser rather than trusting the last event: a floating video
  // that leaves the page (a conversation change, a removed message) takes its
  // window with it, and its own events no longer reach the document.
  const checkFloating = React.useCallback(() => {
    const view = mediaViewRef.current;
    const floatingNow =
      !!view &&
      Array.from(view.querySelectorAll('video')).some(isInPictureInPicture);
    setFloating(floatingNow);
  }, []);
  React.useEffect(() => {
    if (typeof document === 'undefined') return;
    for (const name of PIP_EVENTS)
      document.addEventListener(name, checkFloating, true);
    return () => {
      for (const name of PIP_EVENTS)
        document.removeEventListener(name, checkFloating, true);
    };
  }, [checkFloating]);
  // Whatever re-renders the panel may have taken the floating video away.
  React.useEffect(() => {
    if (floating) checkFloating();
  });
  const backToConversationRef = React.useRef<HTMLButtonElement>(null);
  const focusMediaOnOpenRef = React.useRef(false);
  const focusThreadOnBackRef = React.useRef(false);
  const mediaReturnTargetRef = React.useRef<
    | {
        conversationId: string;
        messageId: string;
        attachmentId: string;
      }
    | undefined
  >(undefined);
  // Stable callbacks keep existing memoized thread rows from re-rendering on
  // every streamed update just because the feed's conversation changed.
  const mediaContextRef = React.useRef({
    conversation,
    view,
    onViewChange,
    mediaFeedProps,
    mediaItems,
  });
  mediaContextRef.current = {
    conversation,
    view,
    onViewChange,
    mediaFeedProps,
    mediaItems,
  };
  const setView = React.useCallback((next: SuperChatView) => {
    const context = mediaContextRef.current;
    if (context.view === undefined)
      setInternalView({ conversationId: context.conversation.id, view: next });
    context.onViewChange?.(next, { conversation: context.conversation });
  }, []);
  const handleMediaSelection = React.useCallback((item: SuperChatMediaItem) => {
    setMediaSelection({ conversationId: item.conversationId, itemId: item.id });
    mediaContextRef.current.mediaFeedProps?.onActiveItemChange?.(item);
  }, []);
  const handleOpenMedia = React.useCallback(
    (messageId: string, attachmentId: string, play = false) => {
      const item = mediaContextRef.current.mediaItems.find(
        (candidate) =>
          candidate.message.id === messageId &&
          candidate.attachment.id === attachmentId
      );
      if (!item) return;
      handleMediaSelection(item);
      mediaReturnTargetRef.current = {
        conversationId: item.conversationId,
        messageId,
        attachmentId,
      };
      focusMediaOnOpenRef.current = true;
      setManualPlaybackRequest(
        play
          ? {
              conversationId: item.conversationId,
              itemId: item.id,
              requestId: ++playbackRequestCounter.current,
            }
          : undefined
      );
      setView('media');
    },
    [handleMediaSelection, setView]
  );
  const handleBackToConversation = React.useCallback(() => {
    focusMediaOnOpenRef.current = false;
    focusThreadOnBackRef.current = true;
    setManualPlaybackRequest(undefined);
    setView('thread');
  }, [setView]);
  // While the media view is open, Escape goes back to the conversation
  // unless another layer (the feed's viewer, a host menu) is open. A key from
  // inside the panel is heard on its way out of it, after the panel's own
  // layers, and goes no further: a Modal or Sheet around the panel would
  // otherwise close too (they listen on the document).
  const mediaViewOpen = activeView === 'media';
  const handlePanelKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const panel = panelRef.current;
    if (!mediaViewOpen || !panel || event.key !== 'Escape') return;
    if (event.nativeEvent.defaultPrevented) return;
    // Not a key from something portaled out of the panel, such as a dialog
    // a host card opened: that one is its own.
    if (!panel.contains(event.target as Node) || hasOpenLayer(panel)) return;
    event.preventDefault();
    event.stopPropagation();
    handleBackToConversation();
  };
  // With focus nowhere (on the body), the key never passes through the panel.
  React.useEffect(() => {
    const panel = panelRef.current;
    if (!mediaViewOpen || !panel) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (event.target !== document.body || hasOpenLayer(panel)) return;
      handleBackToConversation();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mediaViewOpen, handleBackToConversation, panelRef]);

  // A fresh host playback request supersedes a consumed inline Play launch, so
  // `mediaFeedProps.playbackRequest` keeps working while the media view is open.
  const hostPlaybackRequest = mediaFeedProps?.playbackRequest;
  const hostPlaybackKey = hostPlaybackRequest
    ? `${hostPlaybackRequest.itemId}\u0000${hostPlaybackRequest.requestId}`
    : undefined;
  React.useEffect(() => {
    if (hostPlaybackKey === undefined) return;
    setManualPlaybackRequest(undefined);
  }, [hostPlaybackKey]);

  React.useEffect(() => {
    if (internalView.conversationId !== conversation.id) {
      setInternalView({ conversationId: conversation.id, view: 'thread' });
    }
    if (mediaReturnTargetRef.current?.conversationId !== conversation.id) {
      mediaReturnTargetRef.current = undefined;
      focusMediaOnOpenRef.current = false;
      focusThreadOnBackRef.current = false;
      setManualPlaybackRequest(undefined);
    }
  }, [conversation.id, internalView.conversationId]);

  React.useEffect(() => {
    if (activeView !== 'media') return;
    // A phone panel that turns modal with focus behind it (defaultView
    // "media", a host's switch) takes focus in, like an inline launch.
    const focusBehind =
      covering && !panelRef.current?.contains(document.activeElement);
    if (!focusMediaOnOpenRef.current && !focusBehind) return;
    // The inline action is unmounted by the view switch. Move its focus to the
    // selected media item, or the Back control while data is unavailable.
    const target =
      mediaFeedRef.current?.querySelector<HTMLElement>(
        'article[tabindex="0"]'
      ) ?? mediaFeedRef.current?.querySelector<HTMLElement>('[role="feed"]');
    if (target) focusMediaOnOpenRef.current = false;
    (target ?? backToConversationRef.current)?.focus({ preventScroll: true });
    // className too: a host (SuperChatInbox on a phone) can reveal a panel it
    // had hidden, where focus couldn't land, by changing only that.
  }, [
    activeView,
    covering,
    className,
    panelRef,
    mediaFeedProps?.loading,
    mediaFeedProps?.error,
    mediaItems.length,
  ]);

  React.useEffect(() => {
    notifyComposerMigrationOnce('SuperChat');
  }, []);

  const renderText = React.useMemo<AIRenderTextContent>(
    () =>
      renderTextContent ??
      createMarkdownRenderer({
        plugins: renderPlugins,
        trusted: trustedContent,
      }),
    [renderTextContent, renderPlugins, trustedContent]
  );

  // --- Scroll anchoring -----------------------------------------------------
  // The thread pins to the newest message only while the user is at the
  // bottom. Once they scroll up to read, streaming growth and appended
  // messages leave their position alone; a floating "jump to bottom" button
  // offers the way back (and flags unseen messages). `desc` (feed-style)
  // threads keep their top anchor and skip the affordance.
  const prefersReducedMotion = usePrefersReducedMotion();
  const {
    containerRef: threadRef,
    contentRef: threadContentRef,
    isAtBottom,
    scrollToBottom,
    anchorToTurnStart,
    followIfPinned,
    stopFollowing,
  } = useStickToBottom({
    disabled: order === 'desc' || activeView === 'media',
  });
  React.useEffect(() => {
    if (activeView !== 'thread') return;
    setManualPlaybackRequest(undefined);
    if (!focusThreadOnBackRef.current) return;
    focusThreadOnBackRef.current = false;
    const source = mediaReturnTargetRef.current;
    const launchId = source
      ? JSON.stringify([source.messageId, source.attachmentId])
      : undefined;
    const findLauncher = () =>
      source?.conversationId === conversation.id
        ? Array.from(
            threadRef.current?.querySelectorAll<HTMLElement>(
              '[data-media-launch-id]'
            ) ?? []
          ).find((button) => button.dataset.mediaLaunchId === launchId)
        : undefined;
    // A virtualized thread mounts its rows a frame or two after the thread
    // itself, so look again for a few frames before settling on the thread.
    let frame = 0;
    let framesLeft = virtualized ? LAUNCHER_SEARCH_FRAMES : 0;
    const focusLauncher = () => {
      const launcher = findLauncher();
      if (!launcher && framesLeft-- > 0) {
        frame = requestAnimationFrame(focusLauncher);
        return;
      }
      // The tile or card it was opened from, in view if the restored
      // position left it just outside.
      launcher?.scrollIntoView?.({ block: 'nearest' });
      (launcher ?? threadRef.current)?.focus({ preventScroll: true });
    };
    focusLauncher();
    return () => cancelAnimationFrame(frame);
  }, [activeView, conversation.id, threadRef, virtualized]);
  const [hasNewBelow, setHasNewBelow] = React.useState(false);
  // Threaded mode: the newest incoming reply that landed mid-thread (under an
  // older root, or inside a collapsed branch) rather than at the bottom.
  const [unseenReplyId, setUnseenReplyId] = React.useState<string | null>(null);
  // Own-send turn anchoring (ChatGPT/Claude-style): the freshly sent message
  // opens a "turn" that reserves a viewport of space, anchored so the bubble
  // sits at the top and replies stream into the space below. Plain thread
  // only — the virtualizer owns row layout, so virtualized mode keeps the
  // pin-to-bottom behavior for own sends. In threaded mode there is no turn
  // wrapper; the id is just the message to bring into view (an own send, or
  // an unseen reply opened from the jump control).
  const [turnStartId, setTurnStartId] = React.useState<string | null>(null);
  const anchoredTurnRef = React.useRef<string | null>(null);
  const threadSnapshotRef = React.useRef<
    | {
        conversationId: string;
        order: 'asc' | 'desc';
        scrollTop: number;
        atBottom: boolean;
      }
    | undefined
  >(undefined);
  // The virtualized thread's rows, kept while the media view is open, under
  // the conversation's key so another conversation doesn't open on them.
  const threadLayoutRef = React.useRef<VirtualThreadLayout | undefined>(
    undefined
  );
  const atBottomRef = React.useRef(isAtBottom);
  atBottomRef.current = isAtBottom;
  const pendingMediaOwnSendRef = React.useRef(false);
  const pendingMediaAppendRef = React.useRef(false);
  const newestMessage = React.useMemo(
    () => [...conversation.thread].sort(byTime).at(-1),
    [conversation]
  );
  // Read by the settling observer below, which outlives the render it was
  // set up in.
  const newestStreamingRef = React.useRef(false);
  newestStreamingRef.current = newestMessage?.status === 'streaming';

  // Anchor to the newest message on mount and when switching conversations:
  // bottom for ascending order, top for descending (feed-style) order.
  React.useEffect(() => {
    threadSnapshotRef.current = undefined;
    pendingMediaOwnSendRef.current = false;
    pendingMediaAppendRef.current = false;
    setTurnStartId(null);
    anchoredTurnRef.current = null;
    setHasNewBelow(false);
    setUnseenReplyId(null);
    const el = threadRef.current;
    if (order === 'desc') {
      if (el) el.scrollTop = 0;
      return;
    }
    scrollToBottom('auto');
    // A virtualized thread opens on rows it has only estimated, and measures
    // them over the next moments: a day of photos and videos comes out far
    // taller than guessed, and the virtualizer's corrections on the way can
    // stop short of the end and read as the reader scrolling away. So for a
    // moment after opening it's kept at its end as it grows, until the reader
    // takes over (any input, or a jump up such as to a linked post) or it
    // settles. A streaming newest message ends it too: the new-message policy
    // holds the thread there while it streams, and pinning would undo that.
    const content = threadContentRef.current;
    if (
      !virtualized ||
      !el ||
      !content ||
      typeof globalThis.ResizeObserver === 'undefined'
    )
      return;
    let settling = true;
    const stop = () => {
      settling = false;
    };
    let lastTop = el.scrollTop;
    const onScroll = () => {
      if (lastTop - el.scrollTop > el.clientHeight * READER_JUMP_SHARE) stop();
      lastTop = el.scrollTop;
    };
    const observer = new globalThis.ResizeObserver(() => {
      if (newestStreamingRef.current) stop();
      if (!settling) return;
      scrollToBottom('auto');
      lastTop = el.scrollTop;
    });
    observer.observe(content);
    const timer = setTimeout(stop, SETTLE_MS);
    const inputs = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    for (const type of inputs)
      el.addEventListener(type, stop, { passive: true });
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      stop();
      observer.disconnect();
      clearTimeout(timer);
      for (const type of inputs) el.removeEventListener(type, stop);
      el.removeEventListener('scroll', onScroll);
    };
    // `threadRef`/`scrollToBottom` are stable for the hook instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.id, order]);

  // --- Threading (reply tree) ----------------------------------------------
  // Threading applies to the plain (non-virtualized) path. When `threaded` is
  // omitted it auto-enables as soon as any message carries a parent. The tree
  // is only built when threading can apply, so the flat and virtualized paths
  // skip that work on every thread update (e.g. streamed tokens).
  const threadingPossible = !virtualized && threaded !== false;
  const threadTree = React.useMemo(
    () =>
      threadingPossible
        ? buildThreadTree(conversation.thread)
        : EMPTY_THREAD_TREE,
    [threadingPossible, conversation.thread]
  );
  const useThreaded =
    threadingPossible && (threaded === true || threadTree.hasThreading);
  // Only the threaded layout can reveal a reply target (e.g. after switching
  // to `virtualized`), so the jump control falls back to its flat behavior.
  if (!useThreaded && unseenReplyId !== null) setUnseenReplyId(null);

  // Collapse state is the user's per-message choices layered over
  // `defaultCollapsed`: thread updates (appends, edits, streaming) keep the
  // choices, and branches that appear later follow `defaultCollapsed`. The
  // choices reset when the conversation or `defaultCollapsed` changes.
  const collapseScope = JSON.stringify([conversation.id, defaultCollapsed]);
  const [collapseChoices, setCollapseChoices] = React.useState(() => ({
    scope: collapseScope,
    byId: new Map<string, boolean>(),
  }));
  if (collapseChoices.scope !== collapseScope) {
    setCollapseChoices({ scope: collapseScope, byId: new Map() });
  }
  const collapsedIds = React.useMemo(() => {
    const ids = new Set<string>();
    for (const id of collapsibleIds(threadTree.roots)) {
      if (collapseChoices.byId.get(id) ?? defaultCollapsed) ids.add(id);
    }
    return ids;
  }, [threadTree, collapseChoices, defaultCollapsed]);

  const defaultCollapsedRef = React.useRef(defaultCollapsed);
  defaultCollapsedRef.current = defaultCollapsed;
  const toggleReplies = React.useCallback((id: string) => {
    setCollapseChoices((prev) => {
      const byId = new Map(prev.byId);
      byId.set(id, !(prev.byId.get(id) ?? defaultCollapsedRef.current));
      return { ...prev, byId };
    });
  }, []);

  // Expand every collapsed ancestor of a message so it becomes visible.
  const revealMessage = React.useCallback(
    (id: string) => {
      const ancestors = ancestorIds(threadTree.roots, id);
      if (ancestors.length === 0) return;
      setCollapseChoices((prev) => {
        const byId = new Map(prev.byId);
        for (const ancestor of ancestors) byId.set(ancestor, false);
        return { ...prev, byId };
      });
    },
    [threadTree]
  );

  const visibleThreadNodes = React.useMemo(
    () => flattenThreadTree(threadTree.roots, collapsedIds, order === 'desc'),
    [threadTree, collapsedIds, order]
  );

  // Stable per-id toggle handlers keep MessageRow's memoization intact (a fresh
  // closure each render would re-run the Markdown pipeline for every row).
  const toggleHandlersRef = React.useRef(new Map<string, () => void>());
  const getToggleHandler = React.useCallback(
    (id: string) => {
      const cache = toggleHandlersRef.current;
      let handler = cache.get(id);
      if (!handler) {
        handler = () => toggleReplies(id);
        cache.set(id, handler);
      }
      return handler;
    },
    [toggleReplies]
  );

  const threadLength = conversation.thread.length;

  // New-message policy: follow while pinned, always follow the local user's
  // own sends, otherwise flag that unseen content arrived below. Own sends
  // are detected by diffing message ids: a batch update can append the local
  // user's message together with someone else's (or a placeholder), and
  // timestamps can reorder the batch, so the newest message alone is not a
  // reliable signal.
  const prevThreadLengthRef = React.useRef(threadLength);
  const prevMessageIdsRef = React.useRef<Set<string>>(
    new Set(conversation.thread.map((message) => message.id))
  );
  const policyConversationRef = React.useRef(conversation.id);
  const policyBaselinedRef = React.useRef(false);
  React.useEffect(() => {
    // A conversation switch replaces the thread wholesale: the reset effect
    // above owns the scroll, so rebase the diff baselines instead of
    // mistaking the replacement's own messages for a fresh send. The first
    // run baselines the mount the same way.
    if (
      !policyBaselinedRef.current ||
      policyConversationRef.current !== conversation.id
    ) {
      policyBaselinedRef.current = true;
      policyConversationRef.current = conversation.id;
      prevThreadLengthRef.current = threadLength;
      prevMessageIdsRef.current = new Set(
        conversation.thread.map((message) => message.id)
      );
      // A thread that arrives mid-stream must hold like an appended stream:
      // the reset effect revealed the newest message, so hold there and let
      // useStreamEndedBelowFold release the hold on completion.
      if (
        order !== 'desc' &&
        [...conversation.thread].sort(byTime).at(-1)?.status === 'streaming'
      ) {
        stopFollowing();
      }
      return;
    }
    if (threadLength === prevThreadLengthRef.current) return;
    const grew = threadLength > prevThreadLengthRef.current;
    prevThreadLengthRef.current = threadLength;
    if (grew && activeView === 'media') pendingMediaAppendRef.current = true;
    const prevIds = prevMessageIdsRef.current;
    const sortedThread = [...conversation.thread].sort(byTime);
    // Threaded: a reply that lands away from the newest edge (under an older
    // root, or inside a collapsed branch) shows nothing new where the reader
    // is, so incoming ones point the jump control at themselves, in either
    // order and whether or not an own message arrived in the same update.
    let addedAllAwayFromEdge = false;
    if (grew && useThreaded) {
      const added = sortedThread.filter((message) => !prevIds.has(message.id));
      const addedIds = new Set(added.map((message) => message.id));
      // The run of new visible rows at the newest edge is what the reader sees.
      const atEdge = new Set<string>();
      const count = visibleThreadNodes.length;
      for (let i = 0; i < count; i++) {
        const id =
          visibleThreadNodes[order === 'desc' ? i : count - 1 - i].message.id;
        if (!addedIds.has(id)) break;
        atEdge.add(id);
      }
      const away = added.filter((message) => !atEdge.has(message.id));
      addedAllAwayFromEdge = away.length === added.length;
      const incomingAway = away.filter(
        (message) => message.participantId !== currentParticipantId
      );
      if (incomingAway.length > 0) setUnseenReplyId(incomingAway.at(-1)!.id);
    }
    // The latest newly appended own message (in thread order) starts a turn.
    let turnStart: string | undefined;
    if (grew && currentParticipantId) {
      for (const message of sortedThread) {
        if (
          !prevIds.has(message.id) &&
          message.participantId === currentParticipantId
        ) {
          turnStart = message.id;
        }
      }
    }
    // A threaded own reply can land inside a collapsed branch: open it, in
    // either order.
    if (turnStart && useThreaded) revealMessage(turnStart);
    if (order === 'desc') {
      if (turnStart && useThreaded) {
        // The reply can sit far down the feed under an older root; the
        // branch-targeting layout effect brings it into view.
        if (activeView === 'media') pendingMediaOwnSendRef.current = true;
        setTurnStartId(turnStart);
        return;
      }
      const el = threadRef.current;
      if (el) el.scrollTop = 0;
      return;
    }
    if (turnStart) {
      if (activeView === 'media') pendingMediaOwnSendRef.current = true;
      if (virtualized) {
        // No turn reserve under the virtualizer — pin the own send instead.
        scrollToBottom('auto');
      } else {
        // Own send: open a new anchored turn (the layout effect below scrolls
        // it to the top of the viewport once the reserve is in place).
        setTurnStartId(turnStart);
      }
    } else if (grew) {
      // Following the bottom would show nothing new; the jump control has it.
      if (addedAllAwayFromEdge) return;
      const newest = sortedThread.at(-1);
      if (newest?.status === 'streaming') {
        // An incoming stream fills below the fold instead of pushing the
        // view: reveal its first line if we were following, then hold
        // position. On completion useStreamEndedBelowFold raises the hint
        // (below the fold) or resumes following (the reply never outgrew
        // the viewport).
        followIfPinned('auto');
        stopFollowing();
      } else if (!followIfPinned('auto')) {
        setHasNewBelow(true);
      }
    } else {
      followIfPinned('auto');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadLength, order, isAtBottom, conversation.id, activeView]);

  // The media view unmounts the thread's players, so keep its position while
  // it's shown and restore it before the scroll hook re-attaches.
  // Appends still follow the usual policy: a reader keeps their position; a
  // pinned thread follows incoming messages; an own send opens its fresh turn.
  React.useLayoutEffect(() => {
    if (activeView !== 'thread') return;
    const container = threadRef.current;
    if (!container) return;
    const snapshot = threadSnapshotRef.current;
    const sameThread =
      snapshot?.conversationId === conversation.id && snapshot.order === order;
    const ownSend = pendingMediaOwnSendRef.current;
    const appended = pendingMediaAppendRef.current;
    pendingMediaOwnSendRef.current = false;
    pendingMediaAppendRef.current = false;

    if (order === 'desc') {
      container.scrollTop = sameThread && !appended ? snapshot.scrollTop : 0;
    } else if (ownSend && !virtualized) {
      // The turn layout effect below measures and anchors the newly mounted
      // thread. Do not clear the turn or override that position with bottom.
    } else if (sameThread && !ownSend && !snapshot.atBottom) {
      // A reader mid-thread comes back where they were.
      container.scrollTop = snapshot.scrollTop;
      stopFollowing();
    } else {
      // At the bottom (or on a fresh thread) it's the bottom again, followed
      // as rows mount: a virtualized thread measures them a frame or two
      // after remounting, so the old pixel offset would land short of it.
      scrollToBottom('auto');
      if ([...conversation.thread].sort(byTime).at(-1)?.status === 'streaming')
        stopFollowing();
    }

    // Kept as the reader scrolls: by the time this effect is cleaned up the
    // media view has already taken the thread out of the page, where its
    // scrollTop reads 0.
    let scrollTop = container.scrollTop;
    const record = () => {
      scrollTop = container.scrollTop;
    };
    container.addEventListener('scroll', record, { passive: true });
    return () => {
      container.removeEventListener('scroll', record);
      threadSnapshotRef.current = {
        conversationId: conversation.id,
        order,
        scrollTop,
        atBottom: atBottomRef.current,
      };
    };
    // Record only actual thread/view changes, never restore during an append.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.id, order, activeView, virtualized]);

  // Snapshot the ids after the policy effect above so it always diffs against
  // the pre-render thread.
  React.useEffect(() => {
    prevMessageIdsRef.current = new Set(
      conversation.thread.map((message) => message.id)
    );
  });

  // The hint clears once the user reaches the bottom again.
  React.useEffect(() => {
    if (isAtBottom) setHasNewBelow(false);
  }, [isAtBottom]);

  // A reply that finishes streaming below the fold upgrades the jump button
  // to the "New messages" hint — the reader hasn't seen the end of it.
  const raiseNewBelow = React.useCallback(() => {
    if (order !== 'desc') setHasNewBelow(true);
  }, [order]);
  const resumeFollowing = React.useCallback(() => {
    if (order !== 'desc') scrollToBottom('auto');
  }, [order, scrollToBottom]);
  useStreamEndedBelowFold(
    newestMessage,
    isAtBottom,
    raiseNewBelow,
    resumeFollowing
  );

  const handleJumpToBottom = React.useCallback(() => {
    scrollToBottom(prefersReducedMotion ? 'auto' : 'smooth');
  }, [scrollToBottom, prefersReducedMotion]);

  // Open the unseen reply's branch and bring it into view through the same
  // branch-targeting layout effect an own threaded send uses.
  const handleJumpToReply = React.useCallback(() => {
    if (!unseenReplyId) return;
    // The control can unmount once the target clears; keep focus in the thread.
    threadRef.current?.focus({ preventScroll: true });
    revealMessage(unseenReplyId);
    anchoredTurnRef.current = null;
    setTurnStartId(unseenReplyId);
    setUnseenReplyId(null);
  }, [unseenReplyId, revealMessage, threadRef]);

  const participantById = React.useMemo(() => {
    const map = new Map<string, Participant>();
    conversation.participants.forEach((p) => map.set(p.id, p));
    return map;
  }, [conversation]);

  // A streamed token replaces the thread, but normally leaves earlier edits
  // intact. Reuse each unchanged source list so memoized rows can skip it.
  const previousContexts = React.useRef(new Map<string, SuperChatMessage[]>());
  const { orderedThread, replyContexts } = React.useMemo(() => {
    const sorted = [...conversation.thread].sort(byTime);
    const replyContexts = getReplyContexts(sorted, previousContexts.current);
    return {
      orderedThread: order === 'desc' ? sorted.reverse() : sorted,
      replyContexts,
    };
  }, [conversation.thread, order]);
  React.useLayoutEffect(() => {
    previousContexts.current = replyContexts;
  }, [replyContexts]);

  const confirmations = useReplyConfirmations(
    { conversation, currentParticipantId, readOnly, onMessageReconfirmed },
    replyContexts
  );

  // Keep the dialog outside the virtualizer. A row can scroll out of view
  // while its author is reviewing the conversation.
  const [revisionView, setRevisionView] = React.useState<RevisionView>();
  React.useEffect(() => {
    if (!revisionView) return;
    const thread = threadRef.current;
    return () => {
      const { trigger } = revisionView;
      (trigger.isConnected ? trigger : thread)?.focus({
        preventScroll: true,
      });
    };
  }, [revisionView, threadRef]);
  const revisionMessage =
    revisionView &&
    orderedThread.find((message) => message.id === revisionView.messageId);
  const reviewSources =
    revisionView?.mode === 'review'
      ? replyContexts.get(revisionView.messageId)
      : undefined;
  React.useEffect(() => {
    setRevisionView(undefined);
  }, [conversation.id, activeView, currentParticipantId]);

  const turnIndex = React.useMemo(
    () =>
      turnStartId && order !== 'desc'
        ? orderedThread.findIndex((message) => message.id === turnStartId)
        : -1,
    [orderedThread, turnStartId, order]
  );

  // Threaded rows have no turn wrapper to size.
  const { viewportRef, turnLayout } = useTurnLayout(
    activeView === 'thread' && !virtualized && !useThreaded && turnIndex !== -1
      ? turnStartId
      : null
  );

  // Scroll once, after the space for replies is in place. Later keyboard
  // movements resize the log without taking control back from the reader.
  React.useLayoutEffect(() => {
    if (!turnLayout || anchoredTurnRef.current === turnLayout.id) return;
    const target = threadRef.current?.querySelector<HTMLElement>(
      '[data-slot="superchat-turn"]'
    );
    if (target) {
      anchorToTurnStart(target, prefersReducedMotion ? 'auto' : 'smooth');
      anchoredTurnRef.current = turnLayout.id;
    }
  }, [turnLayout, anchorToTurnStart, prefersReducedMotion, threadRef]);

  // Threaded rows have no turn wrapper (a reply can land mid-tree), so bring
  // the sent message itself into view: stay at the newest edge when it is the
  // newest visible row (bottom, or top for a feed), otherwise anchor it to the
  // top of the viewport.
  React.useLayoutEffect(() => {
    if (!useThreaded || !turnStartId) return;
    if (anchoredTurnRef.current === turnStartId) return;
    const container = threadRef.current;
    if (!container) return;
    const behavior = prefersReducedMotion ? 'auto' : 'smooth';
    const target = Array.from(
      container.querySelectorAll<HTMLElement>(
        '[data-slot="superchat-thread-branch"]'
      )
    ).find((el) => el.dataset.messageId === turnStartId);
    if (!target) return;
    const newestVisible =
      order === 'desc' ? visibleThreadNodes[0] : visibleThreadNodes.at(-1);
    if (newestVisible?.message.id !== turnStartId) {
      anchorToTurnStart(target, behavior);
    } else if (order === 'desc') {
      container.scrollTop = 0;
    } else {
      scrollToBottom(behavior);
    }
    anchoredTurnRef.current = turnStartId;
  }, [
    useThreaded,
    turnStartId,
    anchorToTurnStart,
    scrollToBottom,
    prefersReducedMotion,
    threadRef,
    activeView,
    visibleThreadNodes,
    order,
  ]);

  const rowKey = (m: SuperChatMessage) =>
    JSON.stringify([conversation.id, currentParticipantId, m.id]);

  // Shared by flat and threaded rows so threading never changes how a message
  // itself renders.
  const messageRowProps = (
    m: SuperChatMessage
  ): React.ComponentProps<typeof MessageRow> => {
    const sources = replyContexts.get(m.id);
    const isSelf =
      !!currentParticipantId && m.participantId === currentParticipantId;
    return {
      message: m,
      participant: participantById.get(m.participantId),
      isSelf,
      renderText,
      linkBuilder,
      onReferenceClick,
      editable,
      onMessageEdited: handleMessageEdited,
      defaultCopyFormat,
      onOpenMedia: handleOpenMedia,
      openMediaLabel: labels.openMedia,
      playMediaLabel: labels.playMedia,
      attachmentLabels: labels,
      mediaErrorLabel: mediaFeedProps?.labels?.mediaError,
      mediaRetryLabel: mediaFeedProps?.labels?.retry,
      messageLabels: rowLabels,
      onShowRevisions: setRevisionView,
      replySources: editable && isSelf ? sources : undefined,
      confirmation: confirmations.byId.get(m.id),
      onEditingChange: confirmations.onEditingChange,
      replyStatus: sources
        ? isReplyReconfirmed(m, sources)
          ? 'reconfirmed'
          : 'tentative'
        : undefined,
      renderMessageMedia,
      mediaMaxSize: mediaBox,
      toolCallGroup: stableToolCallGroup,
    };
  };

  const renderMessageRow = (m: SuperChatMessage) => (
    <MessageRow key={rowKey(m)} {...messageRowProps(m)} />
  );

  // A single threaded row: indentation + a thread guide for nested replies,
  // with the collapse control wired through MessageRow.
  const renderThreadNode = (node: ThreadNode) => {
    const m = node.message;
    const hasReplies = node.children.length > 0;
    return (
      <div
        key={rowKey(m)}
        data-slot="superchat-thread-branch"
        data-message-id={m.id}
        // Capped so deep chains stay readable on narrow screens; the logical
        // depth is unchanged and each reply names its parent for AT.
        style={
          node.depth > 0
            ? { marginInlineStart: `min(${node.depth * 20}px, 30%)` }
            : undefined
        }
        className={cn(
          node.depth > 0 &&
            'border-s border-neutral-200 ps-3 dark:border-neutral-700'
        )}
      >
        <MessageRow
          {...messageRowProps(m)}
          threaded
          replyToLabel={
            node.parent
              ? threadText.replyTo(
                  participantById.get(node.parent.message.participantId)
                    ?.name ?? labels.unknownAuthor
                )
              : undefined
          }
          replyCount={node.descendantCount}
          repliesLabel={
            hasReplies ? threadText.replyCount(node.descendantCount) : undefined
          }
          expandRepliesLabel={
            hasReplies
              ? threadText.expandReplies(node.descendantCount)
              : undefined
          }
          collapseRepliesLabel={threadText.collapseReplies}
          collapsed={collapsedIds.has(m.id)}
          onToggleReplies={hasReplies ? getToggleHandler(m.id) : undefined}
        />
      </div>
    );
  };

  // Stable edit handler so memoized rows don't re-render when the conversation
  // changes. Latest `onMessageEdited`/`conversation` are read from refs.
  const onMessageEditedRef = React.useRef(onMessageEdited);
  onMessageEditedRef.current = onMessageEdited;
  const conversationRef = React.useRef(conversation);
  conversationRef.current = conversation;
  const handleMessageEdited = React.useCallback(
    (messageId: string, text: string, edits: SuperChatMessageEdits) => {
      onMessageEditedRef.current?.(messageId, text, {
        conversation: conversationRef.current,
        ...edits,
      });
    },
    []
  );
  const editable = !readOnly && !!onMessageEdited;

  // Stable tool-group options so memoized rows don't re-render when the host
  // passes an inline object: the callbacks read the latest options from a
  // ref, and only a change in which callbacks exist (or in the labels)
  // produces a new object.
  const toolCallGroupRef = React.useRef(toolCallGroup);
  toolCallGroupRef.current = toolCallGroup;
  const hasToolCallGroup = !!toolCallGroup;
  const hasApprove = !!toolCallGroup?.onApprove;
  const hasApproveAll = !!toolCallGroup?.onApproveAll;
  const hasDeny = !!toolCallGroup?.onDeny;
  const toolCallGroupLabels = toolCallGroup?.labels;
  const stableToolCallGroup = React.useMemo<
    MCPToolCallGroupOptions | undefined
  >(
    () =>
      hasToolCallGroup
        ? {
            onApprove: hasApprove
              ? (toolCall, options) =>
                  toolCallGroupRef.current?.onApprove?.(toolCall, options)
              : undefined,
            onApproveAll: hasApproveAll
              ? (toolCall) => toolCallGroupRef.current?.onApproveAll?.(toolCall)
              : undefined,
            onDeny: hasDeny
              ? (toolCall) => toolCallGroupRef.current?.onDeny?.(toolCall)
              : undefined,
            labels: toolCallGroupLabels,
          }
        : undefined,
    [hasToolCallGroup, hasApprove, hasApproveAll, hasDeny, toolCallGroupLabels]
  );

  // Footer renderer for the rows, through context so memoized rows stay put
  // (see MessageFooterContext).
  const messageFooterSource = React.useMemo(
    () =>
      renderMessageFooter
        ? { render: renderMessageFooter, conversation }
        : null,
    [renderMessageFooter, conversation]
  );

  // Agents/humans addressable via `@` (exclude the system participant).
  const participantMentionOptions = React.useMemo(
    () =>
      conversation.participants
        .filter((p) => p.kind !== 'system')
        .map((p) => ({
          id: p.id,
          label: p.name,
          description: p.role,
          meta: p.kind,
          icon: <ParticipantAvatar participant={p} />,
        })),
    [conversation.participants]
  );
  const mentionOptions =
    composerProps?.mentionOptions ?? participantMentionOptions;

  const composerAccept = React.useMemo(
    () => acceptTokensFor(acceptedFileTypes),
    [acceptedFileTypes]
  );

  // Controlled composer draft so a failed send can restore the typed text
  // (ChatComposer clears optimistically and delegates restore to the host).
  const [draft, setDraft] = React.useState('');
  const [dictationPreview, setDictationPreview] = React.useState('');
  const dictationPreviewRef = React.useRef(dictationPreview);
  dictationPreviewRef.current = dictationPreview;
  const [dictationActive, setDictationActive] = React.useState(false);
  const dictationTakeRef = React.useRef<{
    conversationId: string;
    epoch: number;
    waitingForBase: boolean;
    finalText?: string;
  } | null>(null);
  const draftRef = React.useRef(draft);
  draftRef.current = draft;
  const dictationConversationRef = React.useRef(conversation.id);
  dictationConversationRef.current = conversation.id;
  const joinDictation = (base: string, text: string) =>
    !text ? base : !base || /\s$/.test(base) ? base + text : `${base} ${text}`;
  // Bumped on every user edit (including the optimistic clear that precedes
  // a send), so a stale failed send never overwrites newer typed input.
  const draftEpochRef = React.useRef(0);
  const pendingComposerEditRef = React.useRef(false);
  const handleDraftChange = React.useCallback((value: string) => {
    pendingComposerEditRef.current = false;
    const take = dictationTakeRef.current;
    if (
      take?.waitingForBase &&
      take.conversationId === dictationConversationRef.current &&
      take.epoch === draftEpochRef.current
    ) {
      take.waitingForBase = false;
      if (take.finalText !== undefined) {
        const text = take.finalText;
        setDraft(
          !value || /\s$/.test(value) ? value + text : `${value} ${text}`
        );
        dictationTakeRef.current = null;
        setDictationPreview('');
        draftEpochRef.current += 1;
      } else setDraft(value);
      return;
    }
    dictationTakeRef.current = null;
    setDictationPreview('');
    draftEpochRef.current += 1;
    setDraft(value);
  }, []);
  const appendDictation = React.useCallback((text: string) => {
    dictationTakeRef.current = null;
    setDictationPreview('');
    draftEpochRef.current += 1;
    setDraft((current) =>
      !current || /\s$/.test(current) ? current + text : `${current} ${text}`
    );
  }, []);
  const dictationProps = typeof dictation === 'object' ? dictation : undefined;
  const dictationAvailable =
    !!dictation && !readOnly && !composerProps?.readOnly;
  React.useEffect(() => {
    if (dictationAvailable) return;
    dictationTakeRef.current = null;
    setDictationPreview('');
    setDictationActive(false);
  }, [dictationAvailable]);
  const validDictationTake = () => {
    const take = dictationTakeRef.current;
    return (
      take?.conversationId === dictationConversationRef.current &&
      take.epoch === draftEpochRef.current
    );
  };
  const visibleDraft =
    dictationAvailable &&
    !dictationTakeRef.current?.waitingForBase &&
    dictationTakeRef.current?.conversationId === conversation.id
      ? joinDictation(draft, dictationPreview)
      : draft;

  // Reports only real changes, not the initial empty draft.
  const onDraftChangeRef = React.useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;
  const reportedDraftRef = React.useRef(draft);
  React.useEffect(() => {
    if (reportedDraftRef.current === visibleDraft) return;
    reportedDraftRef.current = visibleDraft;
    onDraftChangeRef.current?.(visibleDraft);
  }, [visibleDraft]);

  // Bridge the shared composer's `NewMessage` (File[] attachments) to
  // SuperChat's host callback (mentions + attachments: each one's File, and
  // its base64 `data:` URL unless `attachmentDataUrls` is off).
  const composerRef = React.useRef<ChatComposerHandle>(null);
  React.useImperativeHandle(
    hostComposerRef,
    () => ({
      addFiles: (files) => composerRef.current?.addFiles(files),
      appendText: appendDictation,
      setDraft: handleDraftChange,
      focus: () => composerRef.current?.focus(),
    }),
    [appendDictation, handleDraftChange]
  );
  // SuperChatInbox reuses this panel for every conversation, so a switch takes
  // off the files and mentions staged for the previous one; otherwise the
  // next send would carry them into this one. The typed text stays.
  const stagedForRef = React.useRef(conversation.id);
  React.useEffect(() => {
    if (stagedForRef.current === conversation.id) return;
    stagedForRef.current = conversation.id;
    pendingComposerEditRef.current = false;
    dictationTakeRef.current = null;
    setDictationPreview('');
    setDictationActive(false);
    composerRef.current?.clearStaged();
  }, [conversation.id]);
  // The conversations a send is pending in: SuperChatInbox reuses this panel
  // (and its composer) for every conversation, and only those are busy. Each
  // send takes its own off when it settles, so sends can overlap.
  const [sendingIn, setSendingIn] = React.useState<ReadonlySet<string>>(
    () => new Set()
  );
  const handleComposerSend = React.useCallback(
    async (message: NewMessage, sendMeta?: ChatComposerSendMeta) => {
      if (readOnly) return;
      const epoch = draftEpochRef.current;
      const conversationId = conversation.id;
      setSendingIn((current) => new Set(current).add(conversationId));
      try {
        const text = message.content;
        const mentionRecords = message.mentions ?? [];
        const recipientKind = composerProps?.triggers?.find(
          (trigger) => trigger.char === '@'
        )?.kind;
        const mentions = mentionRecords
          .filter(
            (record) =>
              record.href === undefined || record.kind === recipientKind
          )
          .map((record) => record.id);
        const converted = await filesToComposerAttachments(
          message.attachments ?? [],
          { dataUrls: attachmentDataUrls }
        );
        // Uploaded on attach (composerProps.uploadAttachment): each file
        // carries what its upload resolved to, in the same order.
        const attachments = message.uploads
          ? converted.map((attachment, index) => ({
              ...attachment,
              result: message.uploads?.[index]?.result,
            }))
          : converted;
        // The declared type is `void` for backward compatibility, but a
        // returned promise (e.g. an async host callback) is awaited so its
        // rejection follows the same restore path as a synchronous throw.
        await Promise.resolve(
          onMessageSent?.(text, {
            conversation,
            mentions,
            mentionRecords,
            attachments,
            ...(sendMeta?.sendOption !== undefined
              ? { sendOption: sendMeta.sendOption }
              : {}),
          })
        );
      } catch (error) {
        // Put the message back to try again, text and files, when file
        // conversion or the host callback fails — only while its conversation
        // is still the one shown, and the text unless the user has typed a
        // newer draft while this send was pending.
        if (conversationRef.current.id === conversationId) {
          if (draftEpochRef.current === epoch) {
            setDraft(message.content);
            // With the text, the people picked for it (`onMentionSearch`).
            if (message.mentions) {
              composerRef.current?.restoreMentions(message.mentions);
            }
          }
          // Files uploaded on attach go back as uploaded, not to upload again.
          if (message.uploads) {
            composerRef.current?.restoreAttachments(message.uploads);
          } else {
            composerRef.current?.addFiles(message.attachments ?? []);
          }
        }
        // Rethrown so the composer reports it (`onComposerError`, reason
        // 'send-failed'); it has nothing of its own to restore.
        throw error;
      } finally {
        setSendingIn((current) => {
          const next = new Set(current);
          next.delete(conversationId);
          return next;
        });
      }
    },
    [
      conversation,
      onMessageSent,
      composerProps?.triggers,
      readOnly,
      attachmentDataUrls,
    ]
  );

  const hasHeaderActions = headerActions != null && headerActions !== false;
  const count = confirmations.byId.size;
  const compactBulk = !showHeader || hasHeaderActions;
  const bulkLabel =
    count === 1 ? rowLabels.retryReconfirm : rowLabels.reconfirmAll(count);
  const bulkButton = activeView !== 'media' &&
    (count > 1 || confirmations.bulkFailed) && (
      <>
        <span className="sr-only" role="status">
          {confirmations.bulkFailed
            ? rowLabels.bulkReconfirmFailed
            : rowLabels.yourEarlierReplies}
        </span>
        <Button
          type="button"
          size="sm"
          variant={confirmations.bulkFailed ? 'primary' : 'secondary'}
          className="max-w-[42vw] gap-1 px-2 text-xs"
          aria-label={bulkLabel}
          title={
            confirmations.bulkFailed
              ? `${rowLabels.bulkReconfirmFailed} ${bulkLabel}`
              : bulkLabel
          }
          leftIcon={<CheckCheck size={16} aria-hidden="true" />}
          isLoading={confirmations.saving}
          onClick={(event) => {
            if (event.detail === 0)
              threadRef.current?.focus({ preventScroll: true });
            void confirmations.confirmAll();
          }}
        >
          {compactBulk && count > 1 ? count.toLocaleString() : bulkLabel}
        </Button>
      </>
    );
  const closeButton = onConversationClosed && (
    <button
      type="button"
      onClick={() => onConversationClosed(conversation)}
      aria-label="Close conversation"
      className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
    >
      <CloseIcon />
    </button>
  );
  const backButton = onBack && (
    <button
      type="button"
      onClick={onBack}
      aria-label="Back to conversations"
      className="-ms-1 shrink-0 rounded-md p-1 text-neutral-500 hover:bg-neutral-100 sm:hidden dark:text-neutral-300 dark:hover:bg-neutral-800"
    >
      <svg
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m15 18-6-6 6-6" />
      </svg>
    </button>
  );

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape out of the media view, heard from the controls inside (the dialog pattern on a phone); the panel itself takes no focus
    <section
      ref={panelRef}
      onKeyDown={handlePanelKeyDown}
      data-mieweb-chat=""
      data-slot="superchat"
      role={covering ? 'dialog' : 'group'}
      aria-modal={covering || undefined}
      aria-labelledby={headingId}
      className={cn(
        'flex min-h-0 min-w-0 flex-1 flex-col bg-white dark:bg-neutral-900',
        // Mobile first: on a phone, upright or sideways, the overlay media
        // view takes the whole screen above the message box.
        mediaOpen && PHONE_FULLSCREEN,
        className
      )}
    >
      {showHeader ? (
        <header
          data-slot="superchat-header"
          className={cn(
            'flex items-center justify-between gap-2 border-b border-neutral-200 p-3 dark:border-neutral-700',
            // Its room goes to the clip; Back sits over the clip's corner.
            mediaOpen && PHONE_HIDDEN
          )}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {backButton}
            <div className="min-w-0">
              <h2
                id={headingId}
                className="truncate text-sm font-semibold text-neutral-800 dark:text-neutral-100"
              >
                {conversation.title}
              </h2>
              <div
                data-slot="superchat-participants"
                role="group"
                aria-label="Participants"
                className={cn(
                  'mt-0.5 flex items-center gap-1',
                  // Only clip when actions share the row's space; without
                  // them the avatars may use the gap before Close, as before.
                  (hasHeaderActions || bulkButton) && 'overflow-hidden'
                )}
              >
                {conversation.participants.slice(0, 6).map((p) => (
                  <span key={p.id} role="img" aria-label={p.name}>
                    <ParticipantAvatar participant={p} />
                  </span>
                ))}
              </div>
            </div>
          </div>
          {(hasHeaderActions || bulkButton || closeButton) && (
            // Close keeps the same parent whether or not actions are shown, so
            // it never remounts (and drops focus) when they load or go away.
            <div
              data-slot="superchat-header-end"
              className="flex shrink-0 items-center gap-1"
            >
              {bulkButton}
              {hasHeaderActions && (
                // Host actions sit before Close, so the tab order runs
                // Back → actions → Close on every screen size.
                <div
                  data-slot="superchat-header-actions"
                  className="flex items-center gap-1"
                >
                  {headerActions}
                </div>
              )}
              {closeButton}
            </div>
          )}
        </header>
      ) : (
        <>
          {/* Keeps the panel's aria-labelledby reference valid without a visible header. */}
          <h2 id={headingId} className="sr-only">
            {conversation.title}
          </h2>
          {backButton && (
            // Without the header a phone still needs a way back to the list.
            <div
              data-slot="superchat-back-bar"
              className={cn(
                'flex border-b border-neutral-200 px-3 py-1.5 sm:hidden dark:border-neutral-700',
                mediaOpen && PHONE_HIDDEN
              )}
            >
              {backButton}
            </div>
          )}
        </>
      )}

      {(activeView === 'media' || floating) && (
        <div
          ref={mediaViewRef}
          data-slot="superchat-media-view"
          data-theme={overlay ? 'dark' : undefined}
          className={cn(
            'flex min-h-0 flex-1 flex-col',
            overlay && 'bg-background relative',
            // A clip floating in picture in picture keeps the view mounted
            // after Back (its window closes if its video leaves the page).
            activeView !== 'media' && 'hidden'
          )}
        >
          {!overlay && (
            <div data-slot="superchat-media-back" className="px-4 pt-2">
              <ButtonGroup className="justify-start">
                <Button
                  ref={backToConversationRef}
                  variant="ghost"
                  size="sm"
                  leftIcon={
                    <ArrowLeft
                      className="size-4 rtl:-scale-x-100"
                      aria-hidden="true"
                    />
                  }
                  onClick={handleBackToConversation}
                >
                  {labels.backToConversation}
                </Button>
              </ButtonGroup>
            </div>
          )}
          {/* One tree for both layouts, so switching keeps the feed (and its
              playback) mounted. In the overlay it sits inside the safe-area
              padding, so Back clears the notch. */}
          <div
            data-slot="superchat-media-stage"
            className="relative flex min-h-0 flex-1 flex-col"
          >
            {overlay && (
              // Over the clip's top corner, so the clip keeps the whole view.
              <Button
                ref={backToConversationRef}
                variant="ghost"
                size="icon"
                aria-label={labels.backToConversation}
                title={labels.backToConversation}
                className={cn(
                  overlayButtonClass,
                  'absolute start-2 top-2 z-20'
                )}
                onClick={handleBackToConversation}
              >
                <ArrowLeft
                  className="size-5 rtl:-scale-x-100"
                  aria-hidden="true"
                />
              </Button>
            )}
            <MediaFeed
              {...mediaFeedProps}
              // In the overlay layout the media view is already the full view
              // (the whole screen on a phone), and the player's own controls
              // go full screen: no viewer on top unless the host asks.
              allowFullscreen={mediaFeedProps?.allowFullscreen ?? !overlay}
              ref={mediaFeedRef}
              key={conversation.id}
              items={mediaItems}
              getId={(item) => item.id}
              getMedia={(item) => item.attachment}
              getTitle={(item) => item.attachment.title ?? ''}
              // Its links tappable, as in the thread.
              getCaption={(item) => {
                const caption = item.attachment.caption ?? item.message.text;
                return caption ? linkifyCaption(caption) : caption;
              }}
              getAuthor={(item) => ({
                name: item.participant?.name ?? labels.unknownAuthor,
                avatar: item.participant?.avatar,
              })}
              activeItemId={
                mediaFeedProps?.activeItemId ??
                (mediaSelection?.conversationId === conversation.id
                  ? mediaSelection.itemId
                  : undefined)
              }
              onActiveItemChange={handleMediaSelection}
              playbackRequest={
                manualPlaybackRequest?.conversationId === conversation.id
                  ? manualPlaybackRequest
                  : mediaFeedProps?.playbackRequest
              }
              className={cn('min-h-0 flex-1', mediaFeedProps?.className)}
            />
          </div>
        </div>
      )}
      {activeView !== 'media' && (
        <div
          {...timelineSwipe}
          ref={viewportRef}
          data-slot="superchat-thread-viewport"
          className="relative flex min-h-0 flex-1 flex-col"
        >
          <MessageFooterContext.Provider value={messageFooterSource}>
            {virtualized ? (
              <VirtualThread
                items={orderedThread}
                renderMessageRow={renderMessageRow}
                scrollRef={threadRef}
                contentRef={threadContentRef}
                layoutRef={threadLayoutRef}
                layoutKey={JSON.stringify([conversation.id, order])}
                containerProps={{
                  'data-slot': 'superchat-thread',
                  role: 'log',
                  'aria-label': 'Messages',
                  'aria-live': 'polite',
                  // Focusable so keyboard-only users can scroll the message history.
                  tabIndex: 0,
                  className: 'flex-1 overflow-y-auto p-4',
                }}
              />
            ) : (
              <div
                data-slot="superchat-thread"
                ref={threadRef}
                role="log"
                aria-label="Messages"
                aria-live="polite"
                // Focusable so keyboard-only users can scroll the message history.
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                tabIndex={0}
                // The log and the turn must resize in the same frame, even
                // with the global reduced-motion transition duration.
                className="flex-1 overflow-y-auto p-4 motion-reduce:transition-none"
                style={{ marginBlockStart: turnLayout?.inset || undefined }}
              >
                <div ref={threadContentRef} className="space-y-4">
                  {useThreaded ? (
                    visibleThreadNodes.map(renderThreadNode)
                  ) : (
                    <>
                      {(turnIndex === -1
                        ? orderedThread
                        : orderedThread.slice(0, turnIndex)
                      ).map(renderMessageRow)}
                      {turnIndex !== -1 && (
                        <div
                          data-slot="superchat-turn"
                          className="space-y-4 motion-reduce:transition-none"
                          style={{ minHeight: turnLayout?.minHeight }}
                        >
                          {orderedThread.slice(turnIndex).map(renderMessageRow)}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </MessageFooterContext.Provider>
          {/* The wrapper is a zero-height strip pinned to the viewport bottom:
            the button keeps its own absolute placement (now relative to the
            strip, which lands it in the same spot) and the strip carries the
            fade, so the button's `-translate-x-1/2` never meets a motion
            transform. */}
          <AnimatedPresence>
            {((order !== 'desc' && !isAtBottom) || unseenReplyId) && (
              <Animated
                key="jump-to-bottom"
                preset="fade"
                mode="presence"
                className="absolute inset-x-0 bottom-0 z-20"
              >
                <JumpToBottomButton
                  dataSlot="superchat-jump-to-bottom"
                  hasNewMessages={hasNewBelow}
                  onClick={
                    unseenReplyId ? handleJumpToReply : handleJumpToBottom
                  }
                  target={
                    unseenReplyId
                      ? {
                          hint: threadText.newReply,
                          ariaLabel: threadText.showNewReply,
                          icon: (
                            <Reply
                              size={16}
                              aria-hidden="true"
                              className="rtl:-scale-x-100"
                            />
                          ),
                        }
                      : undefined
                  }
                />
              </Animated>
            )}
          </AnimatedPresence>
        </div>
      )}

      {revisionView &&
        revisionMessage &&
        (reviewSources || revisionView.mode === 'history') && (
          <RevisionDialog
            message={revisionMessage}
            sources={reviewSources}
            replyPreview={
              reviewSources && !revisionMessage.text
                ? messagePreview(revisionMessage, labels.attachmentsPreview)
                : undefined
            }
            participants={participantById}
            labels={rowLabels}
            onClose={() =>
              setRevisionView((view) =>
                view === revisionView ? undefined : view
              )
            }
            confirmation={
              reviewSources
                ? confirmations.byId.get(revisionMessage.id)
                : undefined
            }
          />
        )}

      <ChatComposer
        ref={composerRef}
        onError={onComposerError}
        placeholder={
          readOnly
            ? 'Read-only conversation'
            : (placeholder ?? 'Type a message… use @ to address an agent')
        }
        allowAttachments={!readOnly && (allowAttachments ?? true)}
        acceptedFileTypes={composerAccept}
        maxFileSize={maxFileSize}
        maxLength={100000}
        inputLabel="Message"
        showAgentSelector={!!agents?.length}
        agents={agents}
        selectedAgent={selectedAgent}
        onAgentChange={onAgentChange}
        agentSelectorLabel={agentSelectorLabel}
        showModelSelector={!!modelSelectorProps}
        modelSelectorProps={modelSelectorProps}
        selectorsEndSlot={readOnly ? undefined : composerSelectorsEndSlot}
        isStreaming={isStreaming}
        onStop={onStop}
        stopLabel={stopLabel}
        micSlot={
          dictation && !readOnly ? (
            // Keyed by conversation so switching drops any in-flight take.
            <DictationButton
              key={conversation.id}
              showWaveform
              showPulse
              {...dictationProps}
              disabled={
                dictationProps?.disabled ||
                composerProps?.disabled ||
                sendingIn.has(conversation.id)
              }
              onRecordingStart={() => {
                setDictationActive(true);
                dictationTakeRef.current = {
                  conversationId: conversation.id,
                  epoch: draftEpochRef.current,
                  waitingForBase: pendingComposerEditRef.current,
                };
                setDictationPreview('');
                dictationProps?.onRecordingStart?.();
              }}
              onPartialText={(text) => {
                if (!validDictationTake()) return;
                setDictationPreview(text);
                dictationProps?.onPartialText?.(text);
              }}
              onText={(text) => {
                if (!validDictationTake()) return;
                if (dictationTakeRef.current?.waitingForBase) {
                  dictationTakeRef.current.finalText = text;
                  return;
                }
                draftEpochRef.current += 1;
                setDraft((current) => joinDictation(current, text));
                setDictationPreview('');
              }}
              onRecordingEnd={() => {
                if (conversation.id !== dictationConversationRef.current)
                  return;
                setDictationActive(false);
                if (pendingComposerEditRef.current) {
                  if (
                    dictationTakeRef.current?.waitingForBase &&
                    dictationTakeRef.current.finalText === undefined
                  ) {
                    dictationTakeRef.current = null;
                    setDictationPreview('');
                  }
                  dictationProps?.onRecordingEnd?.();
                  return;
                }
                dictationTakeRef.current = null;
                setDictationPreview('');
                dictationProps?.onRecordingEnd?.();
              }}
            />
          ) : undefined
        }
        {...composerProps}
        leadingSlot={
          !showHeader && bulkButton ? (
            <>
              {bulkButton}
              {composerProps?.leadingSlot}
            </>
          ) : (
            composerProps?.leadingSlot
          )
        }
        micBehavior={dictationActive ? 'always' : composerProps?.micBehavior}
        mentionOptions={mentionOptions}
        // A host may disable a writable composer, never enable a read-only one.
        disabled={readOnly || composerProps?.disabled}
        // Matches the thread's p-4 gutter so the composer card lines up with
        // the messages instead of running flush against the panel edges.
        className={cn('px-4 pb-4', composerProps?.className)}
        value={visibleDraft}
        isSending={sendingIn.has(conversation.id)}
        onValueChange={handleDraftChange}
        onEdit={() => {
          // Invalidate without replacing the document while rich serialization is pending.
          pendingComposerEditRef.current = true;
          draftEpochRef.current += 1;
          composerProps?.onEdit?.();
        }}
        onSendRequested={() => {
          // Keep the visible draft stable throughout attachment waits and rich reads.
          draftEpochRef.current += 1;
          if (!pendingComposerEditRef.current) {
            const preview =
              dictationAvailable &&
              !dictationTakeRef.current?.waitingForBase &&
              dictationTakeRef.current?.conversationId ===
                dictationConversationRef.current
                ? dictationPreviewRef.current
                : '';
            dictationTakeRef.current = null;
            // Preflight may retain this callback across a serialization render.
            // Freeze the current base, never the draft captured before the read.
            setDraft((current) => joinDictation(current, preview));
            setDictationPreview('');
          }
          composerProps?.onSendRequested?.();
        }}
        onSend={handleComposerSend}
      />
    </section>
  );
}
