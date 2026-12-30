/**
 * SuperChat — shared internal building blocks.
 *
 * Pure helpers + presentational pieces used by the three public components
 * ({@link SuperChat}, {@link SuperChatConversations}, {@link SuperChatInbox}).
 * Not part of the public API — import the components from `index.ts` instead.
 */

import * as React from 'react';
import { cva } from 'class-variance-authority';
import {
  Check as CheckIcon,
  ChevronDown as ChevronDownIcon,
  ChevronRight as ChevronRightIcon,
  CircleCheck,
  Clipboard as ClipboardIcon,
  Clock as ClockIcon,
  Ellipsis as EllipsisIcon,
  History,
  Loader2,
  Pencil as PencilIcon,
  X as XIcon,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { Avatar } from '../Avatar';
import { Badge } from '../Badge';
import { Dropdown, DropdownItem, DropdownSubmenu } from '../Dropdown';
import { MCPToolCallDisplay } from '../AI/MCPToolCall';
import {
  MCPToolCallGroup,
  type MCPToolCallGroupOptions,
} from '../AI/MCPToolCallGroup';
import { ChatBubble, AITypingIndicator, ThinkingBlock } from '../AI/AIMessage';
import type { MCPToolCall } from '../AI/types';
import { SparklesIcon } from '../AI/icons';
import { MessageFiles } from './MessageFiles';
import { messageSource } from './messageSource';
import { RevisionTime, type RevisionView } from './RevisionDialog';
import { getReviewedEdit } from './revisions';
import type { ReplyConfirmation } from './useReplyConfirmations';
import {
  MessageGallery,
  MessageMedia,
  isVisualMedia,
  type MessageMediaEntry,
} from './MessageMedia';
import type {
  AIRenderTextContent,
  AttachmentKind,
  ComposerAttachment,
  Participant,
  SuperChatConversation,
  SuperChatCopyFormat,
  SuperChatLinkBuilder,
  SuperChatMessage,
  SuperChatAttachmentLabels,
  SuperChatMessageEdits,
  SuperChatMessageLabels,
  SuperChatRef,
  SuperChatRenderMessageMedia,
  SuperChatRenderMessageFooter,
} from './types';

// ============================================================================
// Helpers
// ============================================================================

export function formatTime(time: Date | string): string {
  return new Date(time).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** "Thu, Oct 1, 9:00 AM" in the user's locale — for times that may not be today. */
export function formatDateTime(time: Date | string): string {
  return new Date(time).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function byTime(a: SuperChatMessage, b: SuperChatMessage): number {
  return new Date(a.time).getTime() - new Date(b.time).getTime();
}

export function lastActivityOf(c: SuperChatConversation): number {
  if (c.lastActivity) return new Date(c.lastActivity).getTime();
  const last = lastMessageByTime(c.thread);
  return last ? new Date(last.time).getTime() : 0;
}

/**
 * Find a conversation by id among top-level conversations and their nested
 * `children`, returning it with its parent (if nested).
 */
export function findConversation(
  conversations: SuperChatConversation[],
  id: string | undefined
):
  | { conversation: SuperChatConversation; parent?: SuperChatConversation }
  | undefined {
  if (id === undefined) return undefined;
  for (const conversation of conversations) {
    if (conversation.id === id) return { conversation };
    const child = conversation.children?.find((c) => c.id === id);
    if (child) return { conversation: child, parent: conversation };
  }
  return undefined;
}

export function lastMessageByTime(
  thread: SuperChatMessage[]
): SuperChatMessage | undefined {
  let latest: SuperChatMessage | undefined;
  let latestTime = -Infinity;
  for (const message of thread) {
    const t = new Date(message.time).getTime();
    if (t >= latestTime) {
      latest = message;
      latestTime = t;
    }
  }
  return latest;
}

function parseHexColor(value: string): [number, number, number] | null {
  const hex = value.trim();
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return null;
  const normalized =
    hex.length === 4
      ? '#' + [...hex.slice(1)].map((char) => char + char).join('')
      : hex;
  return [1, 3, 5].map((start) =>
    parseInt(normalized.slice(start, start + 2), 16)
  ) as [number, number, number];
}

function relativeLuminanceChannel(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.03928
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(value: string): number | null {
  const rgb = parseHexColor(value);
  if (!rgb) return null;
  const [red, green, blue] = rgb;
  return (
    0.2126 * relativeLuminanceChannel(red) +
    0.7152 * relativeLuminanceChannel(green) +
    0.0722 * relativeLuminanceChannel(blue)
  );
}

function contrastRatio(foreground: string, background: string): number | null {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  if (foregroundLuminance === null || backgroundLuminance === null) return null;
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

function minimumContrastRatio(
  value: string,
  backgrounds: string[]
): number | null {
  const contrasts = backgrounds
    .map((background) => contrastRatio(value, background))
    .filter((contrast): contrast is number => contrast !== null);
  if (contrasts.length !== backgrounds.length) return null;
  return Math.min(...contrasts);
}

function accessibleAccentTextColor(value?: string): string | undefined {
  if (!value) return undefined;
  const contrast = minimumContrastRatio(value, ['#f5f5f5', '#262626']);
  if (contrast === null) return value;
  return contrast < 4.5 ? undefined : value;
}

// ============================================================================
// Avatar
// ============================================================================

export function ParticipantAvatar({
  participant,
}: {
  participant?: Participant;
}) {
  const isAgent = participant?.kind === 'agent';
  const backgroundColor =
    participant?.color ??
    (isAgent ? 'var(--mieweb-primary-700, #1f2937)' : '#64748b');
  return (
    <Avatar
      size="xs"
      src={participant?.avatar}
      alt=""
      name={participant?.name ?? '?'}
      fallback={isAgent ? <SparklesIcon size="sm" /> : undefined}
      // Per-participant color (or agent/default) disambiguates concurrent
      // speakers; overrides Avatar's default primary background.
      style={{ backgroundColor }}
      aria-hidden="true"
      className="shrink-0"
    />
  );
}

// ============================================================================
// Ref item card (chat-component `ref` thread items) — a whole-message card for
// an attached record; not the inline `ReferenceChip` from ../ReferenceChip.
// ============================================================================

export function RefItemCard({
  reference,
  linkBuilder,
  onReferenceClick,
}: {
  reference: SuperChatRef;
  linkBuilder?: SuperChatLinkBuilder;
  onReferenceClick?: (ref: SuperChatRef) => void;
}) {
  const href = linkBuilder?.(reference);
  const content = (
    <>
      <Badge
        variant="default"
        size="sm"
        className="rounded px-1.5 text-[10px] font-semibold tracking-wide uppercase"
      >
        {reference.refType}
      </Badge>
      <span className="truncate">{reference.title}</span>
    </>
  );
  const className =
    'inline-flex max-w-full items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-sm text-neutral-700 hover:border-primary-300 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200';
  if (href) {
    return (
      <a
        href={href}
        className={className}
        onClick={() => onReferenceClick?.(reference)}
      >
        {content}
      </a>
    );
  }
  return (
    <button
      type="button"
      className={className}
      onClick={() => onReferenceClick?.(reference)}
    >
      {content}
    </button>
  );
}

// ============================================================================
// Message row
// ============================================================================

/**
 * Supported attachment categories: their `<input accept>` tokens, which the
 * composer also checks pasted and dropped files against.
 */
const ATTACHMENT_KIND_ACCEPT: Record<AttachmentKind, string[]> = {
  // Listed formats rather than image/*: a HEIC photo is refused instead of
  // arriving where most browsers can't show it, and an iPhone's picker
  // converts one to JPEG when HEIC isn't listed.
  image: ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif'],
  video: ['video/*'],
  audio: ['audio/*'],
  pdf: ['application/pdf'],
  // MIME types, and extensions for browsers that report none for a file.
  document: [
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    'text/csv',
    '.doc',
    '.docx',
    '.xls',
    '.xlsx',
    '.txt',
    '.csv',
  ],
};

const DEFAULT_ACCEPTED_FILE_TYPES: AttachmentKind[] = [
  'image',
  'video',
  'audio',
  'pdf',
];

/**
 * Map SuperChat's high-level {@link AttachmentKind} categories to the
 * `<input accept>` tokens consumed by the shared `ChatComposer`.
 */
export function acceptTokensFor(
  kinds: AttachmentKind[] = DEFAULT_ACCEPTED_FILE_TYPES
): string[] {
  const source = kinds.length > 0 ? kinds : DEFAULT_ACCEPTED_FILE_TYPES;
  return Array.from(new Set(source.flatMap((k) => ATTACHMENT_KIND_ACCEPT[k])));
}

/**
 * Turn the `File` objects emitted by the shared `ChatComposer` into the
 * {@link ComposerAttachment}s SuperChat hosts expect: each keeps its `file`,
 * and its base64 `data:` URL unless `dataUrls` is `false`, which skips the
 * read (a large video's base64 is more than a browser string can hold).
 */
export function filesToComposerAttachments(
  files: File[],
  { dataUrls = true }: { dataUrls?: boolean } = {}
): Promise<ComposerAttachment[]> {
  const toAttachment = (
    file: File,
    i: number,
    dataUrl: string
  ): ComposerAttachment => ({
    id: `att-${Date.now()}-${i}`,
    name: file.name || `attachment-${i}`,
    type: file.type || 'application/octet-stream',
    dataUrl,
    file,
  });
  return Promise.all(
    files.map((file, i) =>
      dataUrls
        ? new Promise<ComposerAttachment>((resolve, reject) => {
            const reader = new window.FileReader();
            reader.onload = () =>
              resolve(
                toAttachment(
                  file,
                  i,
                  typeof reader.result === 'string' ? reader.result : ''
                )
              );
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
          })
        : Promise.resolve(toAttachment(file, i, ''))
    )
  );
}

// ============================================================================
// Message actions (footer bar + sticky overflow menu)
// ============================================================================

/**
 * Reveal-on-hover/focus for message action affordances. Hover doesn't exist on
 * touch devices, so coarse pointers always show the actions. Keyboard focus
 * only, or an open menu: a menu gives focus back to its button when it closes,
 * which must not keep the actions showing after a mouse has left.
 */
const actionRevealClass =
  'opacity-0 transition-opacity group-has-[:is(:focus-visible,[aria-haspopup=menu][aria-expanded=true])]:opacity-100 group-hover:opacity-100 focus-visible:opacity-100 [@media(pointer:coarse)]:opacity-100';

const actionButtonClass =
  'rounded p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200';

interface MessageActionItem {
  id: string;
  label: string;
  /** Secondary line shown under the label in the overflow menu. */
  description?: string;
  onSelect: () => void;
}

/**
 * One per-message action, rendered twice from the same definition: as an icon
 * button in the footer bar and as an item in the sticky overflow (⋯) menu.
 */
interface MessageAction {
  id: string;
  /** Accessible name (footer button) and menu label. */
  label: string;
  icon: React.ReactNode;
  /** Footer-button tooltip — e.g. to hint modifier behavior. Defaults to `label`. */
  title?: string;
  /** Default behavior (footer click / top-level menu item). */
  onSelect: () => void;
  /** Explicit variants, rendered as a flyout submenu in the overflow menu. */
  submenu?: { label: string; items: MessageActionItem[] };
}

/**
 * The text a reader sees in `element`: its `textContent` without what is
 * hidden from assistive tech, so a decorative node (a reference chip's
 * initials avatar, KaTeX's visual copy of a formula) stays out of a plain
 * copy — `@Ann Lee`, not `AL@Ann Lee`. A formula copies once, as its TeX
 * source (as the references plugin's `textOf` reads it): MathML's own text
 * drops what its structure says, so `$x^2$` would copy as `x2`.
 */
function readableText(element: HTMLElement | null): string {
  if (!element) return '';
  const clone = element.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('math').forEach((math) => {
    const tex = math.querySelector('annotation')?.textContent;
    if (tex) math.replaceWith(tex);
  });
  clone.querySelectorAll('[aria-hidden="true"], annotation').forEach((node) => {
    node.remove();
  });
  return clone.textContent ?? '';
}

interface UseMessageCopyOptions {
  /** Markdown source for this message (plain-text / Markdown copy). */
  markdown: string;
  /** Read the rendered bubble HTML at copy time (rich-text copy). */
  getHtml: () => string;
  /** Read the rendered bubble plain text at copy time. */
  getText: () => string;
  /** One-click format for the default copy action. */
  defaultFormat: SuperChatCopyFormat;
}

/**
 * Per-message clipboard writes. The **rich** format writes *both* a rich-text
 * (`text/html`) and a Markdown (`text/plain`) representation in a single
 * clipboard write, so the paste target decides: rich editors get formatting,
 * plain editors get Markdown. Explicit "as Markdown" / "as plain text"
 * variants are also exposed, and `copyDefault` honors the host-configured
 * {@link SuperChatCopyFormat}.
 */
function useMessageCopy({
  markdown,
  getHtml,
  getText,
  defaultFormat,
}: UseMessageCopyOptions) {
  const [copied, setCopied] = React.useState(false);
  const copiedTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );

  React.useEffect(() => () => window.clearTimeout(copiedTimer.current), []);

  const flash = () => {
    setCopied(true);
    window.clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 1200);
  };

  const writeText = async (value: string) => {
    if (!navigator.clipboard?.writeText) {
      // Insecure context / unsupported browser: reject so the caller doesn't
      // flash a misleading "Copied" success.
      throw new Error('Clipboard API unavailable');
    }
    await navigator.clipboard.writeText(value);
  };

  const writeBoth = async () => {
    const html = getHtml();
    const text = markdown || getText();
    try {
      if (
        typeof window !== 'undefined' &&
        'ClipboardItem' in window &&
        navigator.clipboard?.write
      ) {
        await navigator.clipboard.write([
          new window.ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }),
            'text/plain': new Blob([text], { type: 'text/plain' }),
          }),
        ]);
      } else {
        await writeText(text);
      }
    } catch {
      await writeText(text);
    }
  };

  const run = (fn: () => Promise<void>) => {
    // Only flash "Copied" when the write actually succeeds; swallow failures
    // (insecure context / denied permission) instead of leaking an unhandled
    // rejection or showing a false success.
    void fn().then(flash, () => {});
  };

  const copyRich = () => run(writeBoth);
  const copyMarkdown = () => run(() => writeText(markdown || getText()));
  const copyPlain = () => run(() => writeText(getText()));
  const copyDefault =
    defaultFormat === 'markdown'
      ? copyMarkdown
      : defaultFormat === 'plain'
        ? copyPlain
        : copyRich;

  return { copied, copyDefault, copyRich, copyMarkdown, copyPlain };
}

interface MessageActionsBarProps {
  actions: MessageAction[];
  isSelf: boolean;
}

/** A submenu item as a Dropdown row, with an optional secondary line. */
function ActionMenuItem({
  item,
  onSelect,
}: {
  item: MessageActionItem;
  onSelect: (fn: () => void) => void;
}) {
  return (
    <DropdownItem onClick={() => onSelect(item.onSelect)}>
      {item.description ? (
        <span className="flex flex-col items-start">
          <span>{item.label}</span>
          <span className="text-[10px] font-normal text-neutral-400">
            {item.description}
          </span>
        </span>
      ) : (
        item.label
      )}
    </DropdownItem>
  );
}

/**
 * One footer-bar affordance. Plain actions run their default on click; actions
 * with variants (e.g. copy formats) open a small menu of those variants, like
 * the original per-message copy menu. Ctrl/Cmd-click skips the menu and runs
 * the action's default (e.g. the host-configured {@link SuperChatCopyFormat}).
 */
function FooterActionButton({
  action,
  isSelf,
}: {
  action: MessageAction;
  isSelf: boolean;
}) {
  const [open, setOpen] = React.useState(false);

  // Capture-phase so it runs before the Dropdown's trigger onClick: a
  // modifier click fires the default action instead of opening the menu.
  const onClickCapture = action.submenu
    ? (e: React.MouseEvent) => {
        if (e.metaKey || e.ctrlKey) {
          e.preventDefault();
          e.stopPropagation();
          action.onSelect();
        }
      }
    : undefined;

  const button = (
    <button
      type="button"
      data-slot={`superchat-action-${action.id}`}
      aria-label={action.label}
      title={action.title ?? action.label}
      onClick={action.submenu ? undefined : action.onSelect}
      onClickCapture={onClickCapture}
      className={actionButtonClass}
    >
      {action.icon}
    </button>
  );

  if (!action.submenu) return button;

  return (
    <Dropdown
      open={open}
      onOpenChange={setOpen}
      placement={isSelf ? 'top-end' : 'top-start'}
      trigger={button}
    >
      {action.submenu.items.map((item) => (
        <ActionMenuItem
          key={item.id}
          item={item}
          onSelect={(fn) => {
            setOpen(false);
            fn();
          }}
        />
      ))}
    </Dropdown>
  );
}

/**
 * The hover-revealed action icon button beside a message's bubble, at its
 * end. Rendered only when a message has a single action — multiple actions
 * collapse into the sticky overflow menu ({@link MessageOverflowMenu}), which
 * also hosts each action's explicit variants.
 */
const MessageActionsBar = React.forwardRef<
  HTMLDivElement,
  MessageActionsBarProps
>(function MessageActionsBar({ actions, isSelf }, ref) {
  return (
    <div
      ref={ref}
      data-slot="superchat-message-actions"
      className={cn('flex flex-col items-center gap-0.5', actionRevealClass)}
    >
      {actions.map((action) => (
        <FooterActionButton key={action.id} action={action} isSelf={isSelf} />
      ))}
    </div>
  );
});

interface MessageOverflowMenuProps {
  /** Aligns the popover to the outer margin (right for self, left otherwise). */
  isSelf: boolean;
  actions: MessageAction[];
  /**
   * Whether the footer action bar is currently in view. While it is, the
   * overflow trigger hides (the footer already offers the actions); it
   * reappears — floating — once the footer scrolls out of view mid-message.
   */
  footerVisible: boolean;
}

/**
 * The sticky overflow (⋯) control in the avatar gutter. On long messages it
 * follows the scroll (sticky within the thread) so actions stay reachable, and
 * hands off to the actions bar once the message end scrolls into view.
 */
function MessageOverflowMenu({
  isSelf,
  actions,
  footerVisible,
}: MessageOverflowMenuProps) {
  const [open, setOpen] = React.useState(false);

  const select = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <div
      // Push to the bottom of the (possibly tall) bubble's side and stick to
      // the viewport bottom: on long messages the control follows the scroll
      // and settles at the message's end once it is fully in view. Raise the
      // whole (sticky) stacking context above the sibling bubble while open so
      // the menu sits over rich content like tables.
      className={cn(
        'sticky bottom-2 mt-auto shrink-0 transition-opacity',
        // Rich content (e.g. NITRO tables) layers internals up to z-50, so the
        // open menu's stacking context must clear that.
        open ? 'z-[60]' : 'z-10',
        // Hand off to the footer bar when it's visible. `invisible` (not
        // just opacity) drops the hidden button from the tab order so
        // keyboard users can't focus an unseen control.
        footerVisible && !open && 'pointer-events-none invisible opacity-0'
      )}
    >
      <Dropdown
        open={open}
        onOpenChange={setOpen}
        placement={isSelf ? 'top-end' : 'top-start'}
        trigger={
          <button
            type="button"
            data-slot="superchat-overflow-button"
            aria-label="Message actions"
            className={cn(actionButtonClass, actionRevealClass)}
          >
            <EllipsisIcon size={14} aria-hidden="true" />
          </button>
        }
      >
        {actions.map((action) =>
          action.submenu ? (
            // Actions with variants collapse to just their submenu — a
            // top-level default item would duplicate the flyout's options.
            <DropdownSubmenu key={action.id} label={action.submenu.label}>
              {action.submenu.items.map((item) => (
                <ActionMenuItem key={item.id} item={item} onSelect={select} />
              ))}
            </DropdownSubmenu>
          ) : (
            <DropdownItem
              key={action.id}
              onClick={() => select(action.onSelect)}
            >
              {action.label}
            </DropdownItem>
          )
        )}
      </Dropdown>
    </div>
  );
}

// ============================================================================
// Message footer (host render-prop)
// ============================================================================

interface MessageFooterSource {
  render: SuperChatRenderMessageFooter;
  conversation: SuperChatConversation;
}

/**
 * Carries the host's `renderMessageFooter` (and the conversation it reads) to
 * every row. A context, not a row prop: a fresh inline renderer or a streamed
 * update re-renders only each row's small {@link MessageFooter} consumer, never
 * the memoized {@link MessageRow} (and its Markdown) around it.
 */
export const MessageFooterContext =
  React.createContext<MessageFooterSource | null>(null);

function MessageFooter({
  message,
  participant,
  isSelf,
  streaming,
}: {
  message: SuperChatMessage;
  participant?: Participant;
  isSelf: boolean;
  streaming: boolean;
}) {
  const source = React.useContext(MessageFooterContext);
  if (!source) return null;
  const footer = source.render(message, {
    conversation: source.conversation,
    participant,
    isSelf,
    streaming,
  });
  if (footer == null || footer === false) return null;
  return (
    <div data-slot="superchat-message-footer" className="w-fit max-w-[85%]">
      {footer}
    </div>
  );
}

// ============================================================================
// Message content blocks (tool calls / thinking / text / code)
// ============================================================================

/**
 * The bubble as it should be copied: reasoning (`thinking`) is not part of
 * the answer, so a detached clone without it is read instead.
 */
function copyableBubble(el: HTMLElement | null): HTMLElement | null {
  if (!el) return null;
  if (!el.querySelector('[data-slot="ai-message-thinking"]')) return el;
  const clone = el.cloneNode(true) as HTMLElement;
  clone
    .querySelectorAll('[data-slot="ai-message-thinking"]')
    .forEach((node) => node.remove());
  return clone;
}

const proseClass =
  'prose prose-sm dark:prose-invert max-w-none **:wrap-break-word';

interface MessageContentBlocksProps {
  message: SuperChatMessage;
  streaming: boolean;
  role: 'user' | 'assistant';
  renderText: AIRenderTextContent;
  toolCallGroup?: MCPToolCallGroupOptions;
}

/**
 * Renders a message's rich `content` blocks in order, reusing the AI module's
 * pieces. With `toolCallGroup`, each run of consecutive `tool_use` blocks
 * becomes one {@link MCPToolCallGroup} keyed by its first call (so it keeps
 * its state as later calls join), as in `AIMessage`. `thinking` blocks render
 * as the AI module's collapsible reasoning pill: open while the model is
 * still thinking, collapsed once the answer (or any later block) arrives.
 */
function MessageContentBlocks({
  message,
  streaming,
  role,
  renderText,
  toolCallGroup,
}: MessageContentBlocksProps) {
  const blocks = message.content ?? [];
  const textContext = { messageId: message.id, streaming, role };
  // The last block that renders anything: a thinking block is still "live"
  // only while nothing renders after it.
  let lastRendered = -1;
  blocks.forEach((block, i) => {
    if (
      (block.type === 'tool_use' && block.toolCall) ||
      ((block.type === 'text' ||
        block.type === 'thinking' ||
        block.type === 'code') &&
        block.text)
    ) {
      lastRendered = i;
    }
  });
  const answerStarted =
    !!message.text ||
    (message.media?.length ?? 0) > 0 ||
    (message.files?.length ?? 0) > 0;

  const nodes: React.ReactNode[] = [];
  let run: MCPToolCall[] = [];
  const flushRun = () => {
    if (run.length === 0) return;
    nodes.push(
      <MCPToolCallGroup
        key={`tool-call-group-${run[0].id}`}
        toolCalls={run}
        className="my-1"
        {...toolCallGroup}
      />
    );
    run = [];
  };

  blocks.forEach((block, i) => {
    if (toolCallGroup && block.type === 'tool_use' && block.toolCall) {
      run.push(block.toolCall);
      return;
    }
    flushRun();
    if (block.type === 'tool_use' && block.toolCall) {
      nodes.push(
        <MCPToolCallDisplay
          key={i}
          toolCall={block.toolCall}
          // Once the answer is in, tool calls fold away; an explicit block.collapsed wins.
          defaultCollapsed={block.collapsed ?? (streaming ? undefined : true)}
        />
      );
    } else if (block.type === 'thinking' && block.text) {
      const thinking = streaming && i === lastRendered && !answerStarted;
      nodes.push(
        <div key={i} className="my-1">
          <ThinkingBlock
            text={block.text}
            streaming={thinking}
            defaultCollapsed={block.collapsed ?? !thinking}
          />
        </div>
      );
    } else if (block.type === 'text' && block.text) {
      nodes.push(
        // The writer's own direction, not the page's: English in an RTL page
        // keeps its full stop at the end.
        <div key={i} dir="auto" className={proseClass}>
          {renderText(block.text, textContext)}
        </div>
      );
    } else if (block.type === 'code' && block.text) {
      const fenced = `\`\`\`${block.language ?? ''}\n${block.text}\n\`\`\``;
      nodes.push(
        <div key={i} className={proseClass}>
          {renderText(fenced, textContext)}
        </div>
      );
    }
  });
  flushRun();

  return <>{nodes}</>;
}

interface MessageRowProps {
  message: SuperChatMessage;
  participant?: Participant;
  isSelf: boolean;
  renderText: AIRenderTextContent;
  linkBuilder?: SuperChatLinkBuilder;
  onReferenceClick?: (ref: SuperChatRef) => void;
  /** Whether self-authored text messages expose an inline "Edit" affordance. */
  editable?: boolean;
  /** Save handler for an inline message edit (bound to this message's id). */
  onMessageEdited?: (
    messageId: string,
    text: string,
    edits: SuperChatMessageEdits
  ) => void;
  /** Format for the default copy action — Ctrl/Cmd-click on the footer copy
   * button (defaults to `'rich'`). */
  defaultCopyFormat?: SuperChatCopyFormat;
  /** Open an explicit attachment in the conversation media view. */
  onOpenMedia?: (
    messageId: string,
    attachmentId: string,
    play?: boolean
  ) => void;
  openMediaLabel?: string;
  playMediaLabel?: string;
  /**
   * Words on attachment tiles and in the editor: a gallery's "3 more",
   * "Sending…", "Couldn't load", "Remove Whiteboard".
   */
  attachmentLabels?: SuperChatAttachmentLabels;
  /** Localized preview load-error text (falls back to the player default). */
  mediaErrorLabel?: string;
  /** Localized preview retry text (falls back to the player default). */
  mediaRetryLabel?: string;
  messageLabels: Required<SuperChatMessageLabels>;
  onShowRevisions: (view: RevisionView) => void;
  replyStatus?: 'tentative' | 'reconfirmed';
  replySources?: SuperChatMessage[];
  confirmation?: ReplyConfirmation;
  onEditingChange?: (id: string, open: boolean) => void;
  /** The host's card for an attachment, in place of the built-in one. */
  renderMessageMedia?: SuperChatRenderMessageMedia;
  /** The box an attachment card fits in, a CSS length (SuperChat's `mediaMaxSize`). */
  mediaMaxSize?: string;
  /**
   * Group each run of consecutive `tool_use` blocks into one
   * `MCPToolCallGroup` with these callbacks and labels (as `AIChat` does).
   * Without it, each call renders as its own pill.
   */
  toolCallGroup?: MCPToolCallGroupOptions;
  /**
   * Threaded rendering. Forces left alignment (so indentation reads as a tree)
   * and enables the reply-collapse control. Bubble colors still reflect `isSelf`.
   */
  threaded?: boolean;
  /**
   * Reply depth in threaded rendering (0 = root). Replies indent toward the
   * inline end, capped so deep chains stay readable, behind a thread guide.
   */
  threadDepth?: number;
  /**
   * Names the message this one replies to (e.g. "reply to Alice"). Added to the
   * row's accessible name so the relationship is not conveyed by indentation alone.
   */
  replyToLabel?: string;
  /** Number of nested replies under this message; shows the collapse toggle when > 0. */
  replyCount?: number;
  /** Collapsed-replies pill text. */
  repliesLabel?: string;
  /** Accessible name of the reply toggle while collapsed. */
  expandRepliesLabel?: string;
  /** Accessible name of the reply toggle while expanded. */
  collapseRepliesLabel?: string;
  /** Whether this message's replies are currently collapsed. */
  collapsed?: boolean;
  /** Toggle this message's collapsed state. */
  onToggleReplies?: () => void;
}

/** English defaults for {@link SuperChatAttachmentLabels}. */
export const DEFAULT_ATTACHMENT_LABELS: SuperChatAttachmentLabels = {
  openMediaNamed: (name) => `Open in media feed, ${name}`,
  playMediaNamed: (title) => `Play ${title}`,
  moreMedia: (count, name) => `${name}, ${count} more`,
  gallery: (count) => `Gallery, ${count} items`,
  sending: 'Sending…',
  sendingProgress: (percent) => `${percent}%`,
  mediaUnavailable: "Couldn't load",
  editAttachments: 'Attachments',
  removeAttachment: (name) => `Remove ${name}`,
  attachmentName: (kind) =>
    ({ image: 'Photo', video: 'Video', audio: 'Audio', youtube: 'Video' })[
      kind
    ],
};

const tentativeOutline =
  'border-2 border-dashed border-amber-600 dark:border-amber-400';

/** One attachment tile beside a message: the bubble's cap and corners. */
function AttachmentTile({
  tentative,
  failed,
  sending,
  children,
}: {
  tentative: boolean;
  failed: boolean;
  /** Still uploading: its pictures dimmed until it's sent (not its text,
   * which has to stay readable). */
  sending: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      data-slot="superchat-message-attachment"
      className={cn(
        'max-w-[85%] min-w-0 overflow-hidden rounded-2xl',
        tentative && tentativeOutline,
        failed && 'border border-red-300 dark:border-red-700',
        sending && '[&_img]:opacity-60 [&_video]:opacity-60'
      )}
    >
      {children}
    </div>
  );
}

/**
 * A single thread row (message / system notice / reference chip).
 *
 * Wrapped in {@link React.memo}: in long threads the parent re-renders on every
 * new message, but each existing row's props are stable (the host owns the
 * message objects), so memoization skips re-rendering — and, crucially,
 * re-running the Markdown pipeline — for the hundreds of rows that did not
 * change. Keep the props referentially stable from the host for this to help.
 */
export const MessageRow = React.memo(function MessageRow({
  message,
  participant,
  isSelf,
  renderText,
  linkBuilder,
  onReferenceClick,
  editable,
  onMessageEdited,
  defaultCopyFormat = 'rich',
  onOpenMedia,
  openMediaLabel = 'Open in media feed',
  playMediaLabel = 'Play',
  attachmentLabels = DEFAULT_ATTACHMENT_LABELS,
  mediaErrorLabel,
  mediaRetryLabel,
  messageLabels,
  onShowRevisions,
  replyStatus,
  replySources,
  confirmation,
  onEditingChange,
  renderMessageMedia,
  mediaMaxSize = '18rem',
  toolCallGroup,
  threaded = false,
  threadDepth = 0,
  replyToLabel,
  replyCount = 0,
  repliesLabel,
  expandRepliesLabel,
  collapseRepliesLabel,
  collapsed = false,
  onToggleReplies,
}: MessageRowProps) {
  const streaming = message.status === 'streaming';
  const hasMedia = (message.media?.length ?? 0) > 0;
  const hasFiles = (message.files?.length ?? 0) > 0;
  const hasBody =
    !!message.text ||
    (message.content?.length ?? 0) > 0 ||
    hasMedia ||
    hasFiles;
  const [isEditing, setIsEditing] = React.useState(false);
  React.useEffect(() => {
    if (!isEditing || !onEditingChange) return;
    onEditingChange(message.id, true);
    return () => onEditingChange(message.id, false);
  }, [isEditing, message.id, onEditingChange]);
  const [draft, setDraft] = React.useState(message.text ?? '');
  const [draftEdits, setDraftEdits] = React.useState<SuperChatMessageEdits>({
    removedMedia: [],
    removedFiles: [],
  });
  // While editing, what the author has taken off is gone from the message.
  const shownMedia = isEditing
    ? (message.media ?? []).filter(
        (attachment) => !draftEdits.removedMedia.includes(attachment.id)
      )
    : (message.media ?? []);
  const shownFiles = isEditing
    ? (message.files ?? []).filter(
        (file) => !draftEdits.removedFiles.includes(file.id)
      )
    : (message.files ?? []);
  const failed = message.status === 'error';
  const sending = message.status === 'pending';
  // Each attachment with its open action and the host's card for it, if the
  // host draws one. Two or more pictures the host doesn't draw share one
  // gallery (which opens the media view); anything else is its own tile, so
  // a host's card keeps its own controls. None opens while the message is
  // being edited: the media view would unmount this row and its draft.
  const entries = shownMedia.map((attachment) => {
    const launchId = JSON.stringify([message.id, attachment.id]);
    const open =
      onOpenMedia && !isEditing
        ? (play?: boolean) => onOpenMedia(message.id, attachment.id, play)
        : undefined;
    const card =
      renderMessageMedia?.({
        message,
        attachment,
        open,
        launchId,
        maxSize: mediaMaxSize,
      }) ?? null;
    return { attachment, launchId, open, card };
  });
  const pictures = onOpenMedia
    ? entries.filter(
        (entry) => entry.card === null && isVisualMedia(entry.attachment)
      )
    : [];
  const gallery: MessageMediaEntry[] = pictures.length > 1 ? pictures : [];
  // The bubble holds the text; a message that is only attachments has none.
  const showBubble =
    isEditing ||
    !!message.text ||
    (message.content?.length ?? 0) > 0 ||
    (streaming && !hasBody);
  // Keeps the bubble from shrinking when it flips into edit mode: the rendered
  // content width, captured on edit start, becomes the editor's min-width
  // (w-80 stays the floor for short messages, max-w-full the cap).
  const [editMinWidth, setEditMinWidth] = React.useState<number>();
  const editRef = React.useRef<HTMLTextAreaElement>(null);
  const reviewRef = React.useRef<HTMLButtonElement>(null);
  const replyStatusId = React.useId();
  // The width was measured with the content's own padding, which a host can
  // change once the editor shows (Huddle's thinner frame around a video
  // card). A min-width beats max-w-full, so before the editor paints, keep it
  // to the room the bubble has now, or the field and Cancel / Save overflow it.
  React.useLayoutEffect(() => {
    const el = bubbleRef.current;
    if (!isEditing || !el || !editMinWidth) return;
    const cs = getComputedStyle(el);
    const room =
      el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (room > 0 && editMinWidth > room) setEditMinWidth(room);
  }, [isEditing, editMinWidth]);
  // The rendered bubble content, read at copy time for the rich-text payload.
  const bubbleRef = React.useRef<HTMLDivElement>(null);
  const replyToggleRef = React.useRef<HTMLButtonElement>(null);
  // Grow the editor to fit its content (accounts for wrapped lines, not just
  // explicit newlines), clamped by the textarea's CSS max-height.
  const autosize = React.useCallback(() => {
    const el = editRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, []);
  // Move focus into the editor (caret at end) and size it when editing starts.
  React.useEffect(() => {
    if (!isEditing) return;
    const el = editRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    autosize();
  }, [isEditing, autosize]);

  // --- Message actions (copy / edit) ---------------------------------------
  // Computed before the early returns below so the hooks run unconditionally
  // (system/ref rows simply never render the action surfaces).

  // Inline editing applies only to the local user's own plain-text messages
  // (rich content blocks / streaming messages are not inline-editable), and
  // to one that is only attachments, with or without an empty `text`, so its
  // attachments can be taken off.
  const canEdit =
    !!editable &&
    isSelf &&
    confirmation?.state !== 'saving' &&
    !streaming &&
    (typeof message.text === 'string' ||
      (message.text === undefined && (hasMedia || hasFiles))) &&
    !message.content?.length;

  const markdownSource = messageSource(message);

  // A copy affordance appears on every message that has a body (not while it
  // is being edited).
  // Reasoning is never copied, so a message holding only that has nothing to copy.
  const canCopy =
    !isEditing &&
    (!!message.content?.some((block) => block.type !== 'thinking') ||
      (typeof message.text === 'string' && message.text.length > 0));

  const showEditAction = canEdit && !isEditing;
  const actionCount = (canCopy ? 1 : 0) + (showEditAction ? 1 : 0);
  const hasActions = actionCount > 0;
  // A lone action shows its icon directly (with the sticky ⋯ hand-off on long
  // messages); multiple actions collapse into the ⋯ menu alone so the gutter
  // never stacks a pile of icons.
  const collapseToMenu = actionCount > 1;

  const copy = useMessageCopy({
    markdown: markdownSource,
    getHtml: () => copyableBubble(bubbleRef.current)?.innerHTML ?? '',
    getText: () => readableText(copyableBubble(bubbleRef.current)),
    defaultFormat: defaultCopyFormat,
  });

  // Hand-off between the footer action bar and the sticky overflow (⋯): the
  // overflow only shows while the footer bar is scrolled out of view.
  // Clipping by the scrollable thread counts as "not intersecting", so the
  // default viewport root is sufficient. Starts optimistic (footer assumed
  // visible) so rows freshly mounted by the virtualized thread don't flash
  // the overflow before the observer's first callback.
  const actionsBarRef = React.useRef<HTMLDivElement>(null);
  const [footerVisible, setFooterVisible] = React.useState(true);
  React.useEffect(() => {
    const el = actionsBarRef.current;
    if (!el || typeof globalThis.IntersectionObserver === 'undefined') return;
    const observer = new globalThis.IntersectionObserver(([entry]) => {
      setFooterVisible(entry?.isIntersecting ?? false);
    });
    observer.observe(el);
    return () => observer.disconnect();
    // Re-attach whenever the bar's presence changes: it renders only for a
    // lone action (`hasActions && !collapseToMenu`), and a bar mounted after
    // e.g. a readOnly/editable toggle would otherwise never be observed.
  }, [hasActions, collapseToMenu]);

  // Every threaded row variant carries its own id anchor, indent and guide, so
  // the thread can find and nest a system or reference reply like any other.
  const reply = threaded && threadDepth > 0;
  const threadRowProps = {
    'data-message-id': threaded ? message.id : undefined,
    style: reply
      ? { marginInlineStart: `min(${threadDepth * 20}px, 30%)` }
      : undefined,
  };
  const threadGuide =
    reply && 'border-s border-neutral-200 ps-3 dark:border-neutral-700';

  if (message.type === 'system') {
    return (
      <div
        data-slot="superchat-system-message"
        role="status"
        {...threadRowProps}
        className={cn(
          'my-1 text-center text-xs text-neutral-500 dark:text-neutral-400',
          threadGuide
        )}
      >
        {message.text}
      </div>
    );
  }

  if (message.type === 'ref' && message.ref) {
    return (
      <div
        data-slot="superchat-reference"
        {...threadRowProps}
        className={cn(
          'flex',
          isSelf && !threaded && 'justify-end',
          threadGuide
        )}
      >
        <RefItemCard
          reference={message.ref}
          linkBuilder={linkBuilder}
          onReferenceClick={onReferenceClick}
        />
      </div>
    );
  }

  const accent = participant?.color;
  const role = participant?.kind === 'human' ? 'user' : 'assistant';
  const accentTextColor = accessibleAccentTextColor(accent);
  const authorName = participant?.name ?? 'Unknown';
  const tentative = replyStatus === 'tentative' && !isEditing;
  const showDate = message.editedAt || replyStatus;
  const sentTime = showDate
    ? messageLabels.formatRevisionTime(message.time)
    : formatTime(message.time);
  const scheduled = message.scheduledFor
    ? `${messageLabels.scheduled} · ${formatDateTime(message.scheduledFor)}`
    : null;

  const replyDescription =
    replyStatus === 'reconfirmed' && message.reconfirmation
      ? `${messageLabels.reconfirmed} ${messageLabels.formatRevisionTime(message.reconfirmation.time)}`
      : messageLabels.sentBeforeEdit;

  // Use the space beside the bubble. Long replies keep their usual width
  // and show just the checkmark, with the same accessible name.
  const reconfirmButton = confirmation && !isEditing && (
    <button
      type="button"
      aria-label={messageLabels.reconfirm}
      aria-describedby={replyStatusId}
      title={messageLabels.reconfirm}
      disabled={confirmation.state === 'saving'}
      aria-busy={confirmation.state === 'saving'}
      className="bg-primary-50 text-primary-800 dark:bg-primary-950 dark:text-primary-200 focus-visible:ring-ring hover:bg-primary-100 dark:hover:bg-primary-900 inline-flex h-9 max-w-full shrink-0 items-center justify-center gap-1 rounded-full px-2 text-xs font-medium focus-visible:ring-2 disabled:opacity-50"
      onClick={(event) => {
        // This button disappears when confirmed. Keep keyboard focus on its row.
        if (event.detail === 0)
          reviewRef.current?.focus({ preventScroll: true });
        void confirmation.confirm();
      }}
    >
      {confirmation.state === 'saving' ? (
        <Loader2
          size={20}
          className="shrink-0 animate-spin"
          aria-hidden="true"
        />
      ) : (
        <CheckIcon size={20} className="shrink-0" aria-hidden="true" />
      )}
      {showBubble && (
        <span className="hidden truncate [@container(min-width:7rem)]:inline">
          {messageLabels.reconfirm}
        </span>
      )}
    </button>
  );

  const attachmentAction = !showBubble && reconfirmButton;

  const startEdit = () => {
    const el = bubbleRef.current;
    if (el) {
      const cs = getComputedStyle(el);
      const contentWidth =
        el.clientWidth -
        parseFloat(cs.paddingLeft) -
        parseFloat(cs.paddingRight);
      setEditMinWidth(contentWidth > 0 ? contentWidth : undefined);
    }
    setDraft(message.text ?? '');
    // Saving a reply acknowledges only versions visible when editing began.
    setDraftEdits({
      removedMedia: [],
      removedFiles: [],
      ...(replySources && {
        reconfirmEdits: replySources.map(getReviewedEdit),
      }),
    });
    setIsEditing(true);
  };
  const cancelEdit = () => setIsEditing(false);
  const removedAny =
    draftEdits.removedMedia.length > 0 || draftEdits.removedFiles.length > 0;
  // What's saved is what the editor holds: clearing the text clears it.
  const nextText = draft.trim();
  const editChanged = removedAny || nextText !== (message.text ?? '');
  // An edit has to leave some text or an attachment: clearing the text of a
  // message that is only text, or taking every attachment off one with no
  // text, would leave nothing.
  const leavesSomething =
    !!nextText || shownMedia.length + shownFiles.length > 0;
  const canSave = canEdit && editChanged && leavesSomething;
  const saveEdit = () => {
    if (canSave) onMessageEdited?.(message.id, nextText, draftEdits);
    setIsEditing(false);
  };

  // Paste an image into the editor: splice its Markdown at the caret so it
  // becomes part of the message source (the bubble renders Markdown).
  const handleEditPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData.items)
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((f): f is File => f !== null);
    if (files.length === 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? draft.length;
    Promise.all(
      files.map(
        (file, i) =>
          new Promise<string>((resolve) => {
            const reader = new window.FileReader();
            reader.onload = () => {
              const dataUrl =
                typeof reader.result === 'string' ? reader.result : '';
              const name = file.name || `pasted-image-${i + 1}.png`;
              resolve(dataUrl ? `![${name}](${dataUrl})` : '');
            };
            reader.readAsDataURL(file);
          })
      )
    ).then((snippets) => {
      const insert = snippets.filter(Boolean).join('\n');
      if (!insert) return;
      // Insert via `execCommand('insertText')` so the browser records it on its
      // native undo stack (Cmd/Ctrl+Z works) and fires a normal input event
      // that flows back through `onChange`. Fall back to a controlled-state
      // splice if the (deprecated) command is unavailable.
      el.focus();
      el.setSelectionRange(start, end);
      const text = `${insert}\n`;
      const inserted =
        typeof document !== 'undefined' &&
        typeof document.execCommand === 'function' &&
        document.execCommand('insertText', false, text);
      if (!inserted) {
        setDraft((prev) => `${prev.slice(0, start)}${text}${prev.slice(end)}`);
      }
      requestAnimationFrame(autosize);
    });
  };

  // The same action definitions power both surfaces: the footer icon bar and
  // the sticky overflow menu.
  const actions: MessageAction[] = [
    ...(canCopy
      ? [
          {
            id: 'copy',
            label: 'Copy message',
            title: 'Copy message (\u2318/Ctrl-click: default format)',
            icon: copy.copied ? (
              <CheckIcon size={14} aria-hidden="true" />
            ) : (
              <ClipboardIcon size={14} aria-hidden="true" />
            ),
            onSelect: copy.copyDefault,
            submenu: {
              label: 'Copy as',
              items: [
                {
                  id: 'copy-rich',
                  label: 'Copy as rich text',
                  description: 'Rich text + Markdown',
                  onSelect: copy.copyRich,
                },
                {
                  id: 'copy-markdown',
                  label: 'Copy as Markdown',
                  onSelect: copy.copyMarkdown,
                },
                {
                  id: 'copy-plain',
                  label: 'Copy as plain text',
                  onSelect: copy.copyPlain,
                },
              ],
            },
          } satisfies MessageAction,
        ]
      : []),
    ...(showEditAction
      ? [
          {
            id: 'edit',
            label: 'Edit message',
            icon: <PencilIcon size={14} aria-hidden="true" />,
            onSelect: startEdit,
          } satisfies MessageAction,
        ]
      : []),
  ];

  // Threaded mode left-aligns every row so indentation reads as a tree; the
  // bubble variant still reflects `isSelf`, keeping self/other colors native.
  const alignSelf = isSelf && !threaded;
  const showReplyToggle = threaded && replyCount > 0;

  // Edit and Copy sit beside the message's bubble, in the avatar's column on
  // the outer side, level with the bubble and out of the row's flow, so the
  // bubble keeps its edge in line with the attachments under it. A message
  // that is only attachments has no bubble: they sit beside those instead,
  // so it can still be edited. Revealed on hover or focus; on a long message
  // the ⋯ sticks to the bottom of the view.
  const actionsSlot = hasActions && (
    <div
      data-slot="superchat-message-actions-slot"
      className={cn(
        'absolute inset-y-0 flex w-6 flex-col items-center justify-end gap-0.5',
        alignSelf ? '-end-8' : '-start-8'
      )}
    >
      <MessageOverflowMenu
        isSelf={alignSelf}
        actions={actions}
        footerVisible={collapseToMenu ? false : footerVisible}
      />
      {!collapseToMenu && (
        <MessageActionsBar
          ref={actionsBarRef}
          actions={actions}
          isSelf={alignSelf}
        />
      )}
    </div>
  );

  return (
    <div
      data-slot="superchat-message"
      role="article"
      aria-label={`${authorName}, ${sentTime}${scheduled ? `, ${scheduled}` : ''}${
        replyToLabel ? `, ${replyToLabel}` : ''
      }`}
      {...threadRowProps}
      className={cn(
        'group flex gap-2',
        alignSelf ? 'flex-row-reverse' : 'flex-row',
        threadGuide
      )}
    >
      {/* The avatar's column; the message's actions sit beside its bubble. */}
      <div
        data-slot="superchat-message-gutter"
        className="flex shrink-0 flex-col items-center gap-1"
      >
        <ParticipantAvatar participant={participant} />
      </div>
      {/* flex-1 makes the column span the remaining row width so the bubble's
          max-w-[85%] resolves against the thread, not a shrink-wrapped column
          (which would clamp complex content toward its min-content width). */}
      <div
        className={cn(
          'flex min-w-0 flex-1 flex-col gap-1',
          alignSelf && 'items-end'
        )}
      >
        <div
          data-slot="superchat-message-meta"
          className={cn(
            'flex flex-wrap items-baseline gap-x-2 gap-y-1',
            alignSelf && 'justify-end'
          )}
        >
          {/* Each in its own direction: "9:05 AM" must not read "AM 9:05" in
              an RTL page, nor a Latin name take the page's. */}
          {showReplyToggle && (
            <button
              ref={replyToggleRef}
              type="button"
              onClick={onToggleReplies}
              aria-expanded={!collapsed}
              aria-label={collapsed ? expandRepliesLabel : collapseRepliesLabel}
              data-slot="superchat-thread-toggle"
              className="-ms-1 inline-flex h-4 w-4 shrink-0 items-center justify-center self-center rounded text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
            >
              {collapsed ? (
                <ChevronRightIcon
                  size={14}
                  aria-hidden="true"
                  className="rtl:-scale-x-100"
                />
              ) : (
                <ChevronDownIcon size={14} aria-hidden="true" />
              )}
            </button>
          )}
          <span
            dir="auto"
            className="text-xs font-medium"
            style={accentTextColor ? { color: accentTextColor } : undefined}
          >
            {authorName}
          </span>
          {participant?.role && (
            <span
              dir="auto"
              className="text-[10px] text-neutral-500 dark:text-neutral-400"
            >
              {participant.role}
            </span>
          )}
          {replyStatus && !isEditing ? (
            <button
              ref={reviewRef}
              type="button"
              data-slot="superchat-reply-status"
              data-status={replyStatus}
              aria-haspopup="dialog"
              aria-label={messageLabels.reviewChanges}
              aria-describedby={replyStatusId}
              title={`${replyDescription} · ${messageLabels.reviewChanges}`}
              className={cn(
                'focus-visible:ring-ring -my-1 inline-flex min-h-6 items-center gap-1 rounded text-[11px] underline underline-offset-2 focus-visible:ring-2',
                tentative
                  ? 'text-amber-800 dark:text-amber-200'
                  : 'text-primary-800 dark:text-primary-200'
              )}
              onClick={(event) =>
                onShowRevisions({
                  trigger: event.currentTarget,
                  messageId: message.id,
                  mode: 'review',
                })
              }
            >
              {tentative ? (
                <History size={14} aria-hidden="true" />
              ) : (
                <CircleCheck size={14} aria-hidden="true" />
              )}
              <span dir="auto">{sentTime}</span>
              <span id={replyStatusId} className="sr-only">
                <span>
                  {tentative
                    ? messageLabels.sentBeforeEdit
                    : messageLabels.reconfirmed}
                </span>
                {!tentative && message.reconfirmation && (
                  <RevisionTime
                    time={message.reconfirmation.time}
                    labels={messageLabels}
                  />
                )}
              </span>
            </button>
          ) : (
            <span
              dir="auto"
              className={
                showDate
                  ? 'text-muted-foreground text-xs'
                  : 'text-[10px] text-neutral-500 dark:text-neutral-400'
              }
            >
              {sentTime}
            </span>
          )}
          {message.editedAt && (
            <span className="text-muted-foreground inline-flex flex-wrap items-baseline gap-1 text-xs">
              <button
                type="button"
                data-slot="superchat-edited-indicator"
                className="text-primary-800 dark:text-primary-200 focus-visible:ring-ring inline-flex min-h-6 items-center gap-1 rounded text-xs underline underline-offset-2 focus-visible:ring-2"
                aria-haspopup="dialog"
                aria-label={messageLabels.revisionHistory}
                title={messageLabels.revisionHistory}
                onClick={(event) =>
                  onShowRevisions({
                    trigger: event.currentTarget,
                    messageId: message.id,
                    mode: 'history',
                  })
                }
              >
                <History size={12} aria-hidden="true" />
                {messageLabels.edited}
              </button>
              <RevisionTime time={message.editedAt} labels={messageLabels} />
            </span>
          )}
          {scheduled && (
            <span
              data-slot="superchat-scheduled-indicator"
              className="inline-flex items-center gap-1 text-[10px] font-medium text-neutral-600 dark:text-neutral-300"
            >
              <ClockIcon size={10} aria-hidden="true" />
              {scheduled}
            </span>
          )}
        </div>

        {/* w-full keeps this row at thread width even under the column's
            items-end (self messages), preserving the 85% cap's meaning; the
            row direction places the bubble on the correct side. */}
        {showBubble && (
          <div
            className={cn(
              'relative flex w-full items-center gap-1',
              alignSelf ? 'flex-row-reverse' : 'flex-row'
            )}
          >
            {showBubble && actionsSlot}
            <ChatBubble
              ref={bubbleRef}
              data-slot="superchat-bubble"
              variant={isSelf ? 'user' : 'assistant'}
              hasError={message.status === 'error'}
              // Keep the filled bubble while editing: the editor's controls are
              // styled against it, and the pending outline has no fill.
              pending={!!message.scheduledFor && !isEditing}
              className={cn(
                'text-sm has-[[data-slot=superchat-nitro-table]]:w-full has-[[data-slot=superchat-nitro-table]]:max-w-full',
                tentative && tentativeOutline,
                tentative &&
                  'text-foreground bg-transparent px-3.5 py-2 dark:bg-transparent'
              )}
            >
              {isEditing ? (
                <div
                  data-slot="superchat-message-editor"
                  className="flex w-80 max-w-full flex-col gap-2"
                  style={editMinWidth ? { minWidth: editMinWidth } : undefined}
                >
                  <textarea
                    value={draft}
                    ref={editRef}
                    rows={2}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      autosize();
                    }}
                    onPaste={handleEditPaste}
                    onKeyDown={(e) => {
                      // Plain Enter inserts a newline (edits are often
                      // multi-line); Ctrl/Cmd+Enter is the save shortcut. Skip
                      // while an IME is composing so confirming a candidate
                      // never saves or cancels.
                      if (e.nativeEvent.isComposing) return;
                      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                        e.preventDefault();
                        saveEdit();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        cancelEdit();
                      }
                    }}
                    aria-label="Edit message"
                    className="focus:ring-primary-500 max-h-60 min-h-16 w-full resize-none rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:ring-1 focus:outline-none dark:border-neutral-600 dark:bg-neutral-900 dark:text-white [@media(any-pointer:coarse)]:text-[max(16px,0.875rem)]"
                  />
                  {shownMedia.length + shownFiles.length > 0 && (
                    // The message's attachments, each one the author can take
                    // off; Cancel puts them all back.
                    <ul
                      data-slot="superchat-message-editor-attachments"
                      aria-label={attachmentLabels.editAttachments}
                      className="flex flex-wrap gap-1.5"
                    >
                      {[
                        ...shownMedia.map((attachment) => ({
                          id: attachment.id,
                          name:
                            attachment.title ??
                            attachment.alt ??
                            attachmentLabels.attachmentName(attachment.kind),
                          remove: () =>
                            setDraftEdits((was) => ({
                              ...was,
                              removedMedia: [
                                ...was.removedMedia,
                                attachment.id,
                              ],
                            })),
                        })),
                        ...shownFiles.map((file) => ({
                          id: file.id,
                          name: file.name,
                          remove: () =>
                            setDraftEdits((was) => ({
                              ...was,
                              removedFiles: [...was.removedFiles, file.id],
                            })),
                        })),
                      ].map((item) => (
                        <li
                          key={item.id}
                          className="flex max-w-full items-center gap-1 rounded-full bg-white/15 py-0.5 ps-2.5 pe-1 text-xs"
                        >
                          <span className="truncate">{item.name}</span>
                          <button
                            type="button"
                            aria-label={attachmentLabels.removeAttachment(
                              item.name
                            )}
                            onClick={(event) => {
                              // The button goes with its chip: focus moves on
                              // to the next Remove (or the one before, or the
                              // text) rather than falling to the page.
                              const chip = event.currentTarget.closest('li');
                              const neighbour = (
                                chip?.nextElementSibling ??
                                chip?.previousElementSibling
                              )?.querySelector('button');
                              (neighbour ?? editRef.current)?.focus();
                              item.remove();
                            }}
                            className="rounded-full p-0.5 hover:bg-white/20"
                          >
                            <XIcon size={12} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={cancelEdit}
                      className="rounded-md px-2.5 py-1 text-xs font-medium text-neutral-200 hover:bg-white/10"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={saveEdit}
                      disabled={!canSave}
                      className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-neutral-900 hover:bg-neutral-100 disabled:opacity-40"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Rich content blocks (tool calls etc.) reused from the AI module. */}
                  <MessageContentBlocks
                    message={message}
                    streaming={streaming}
                    role={role}
                    renderText={renderText}
                    toolCallGroup={toolCallGroup}
                  />

                  {/* Plain `text` body (the common case). */}
                  {message.text && (
                    <div
                      dir="auto"
                      className="prose prose-sm dark:prose-invert max-w-none **:wrap-break-word"
                    >
                      {renderText(message.text, {
                        messageId: message.id,
                        streaming,
                        role:
                          participant?.kind === 'human' ? 'user' : 'assistant',
                      })}
                    </div>
                  )}

                  {/* Animated typing indicator while a reply streams in with no
                    body yet — matches the AI chat's streaming affordance. */}
                  {streaming && !hasBody && (
                    <div className="flex items-center justify-center">
                      <AITypingIndicator />
                    </div>
                  )}
                </>
              )}
            </ChatBubble>
            {reconfirmButton && (
              <div className="[container-type:inline-size] flex min-w-9 flex-1 justify-end">
                {reconfirmButton}
              </div>
            )}
          </div>
        )}

        {/* Attachments follow the text, each its own tile on the author's
            side, as in a messaging app: a picture is never framed by the text
            bubble, two or more pictures share one gallery, documents share
            one list, and every tile takes the bubble's corners whatever the
            host draws in it. */}
        {(shownMedia.length > 0 || shownFiles.length > 0) && (
          <div
            data-slot="superchat-message-attachments"
            className={cn(
              'relative w-full gap-1',
              // Reserve the checkmark's intrinsic width. All tiles share the
              // second column, capped at the same 85% as a text bubble.
              attachmentAction
                ? [
                    'grid grid-cols-[1fr_fit-content(85%)] items-start justify-items-end',
                    '[&>[data-slot=superchat-message-attachment]]:col-start-2',
                    '[&>[data-slot=superchat-message-attachment]]:max-w-full',
                  ]
                : ['flex flex-col', alignSelf ? 'items-end' : 'items-start']
            )}
          >
            {!showBubble && actionsSlot}
            {attachmentAction}
            {entries.map((entry) => {
              if (gallery.includes(entry)) {
                // The gallery stands where its first picture was.
                return entry === gallery[0] ? (
                  <AttachmentTile
                    key="gallery"
                    tentative={tentative && !showBubble}
                    failed={failed}
                    sending={sending}
                  >
                    <MessageGallery
                      entries={gallery}
                      maxSize={mediaMaxSize}
                      openLabel={openMediaLabel}
                      playLabel={playMediaLabel}
                      labels={attachmentLabels}
                    />
                  </AttachmentTile>
                ) : null;
              }
              const { attachment, launchId, open, card } = entry;
              return (
                <AttachmentTile
                  // Namespaced: a host's attachment id can be "gallery" too.
                  key={`media:${attachment.id}`}
                  tentative={tentative && !showBubble}
                  failed={failed}
                  sending={sending}
                >
                  {card ?? (
                    <MessageMedia
                      attachment={attachment}
                      maxSize={mediaMaxSize}
                      openLabel={openMediaLabel}
                      playLabel={playMediaLabel}
                      labels={attachmentLabels}
                      errorLabel={mediaErrorLabel}
                      retryLabel={mediaRetryLabel}
                      launchId={launchId}
                      mediaView={!!onOpenMedia}
                      onOpen={open}
                    />
                  )}
                </AttachmentTile>
              );
            })}
            {shownFiles.length > 0 && (
              <AttachmentTile
                tentative={tentative && !showBubble}
                failed={failed}
                sending={sending}
              >
                <MessageFiles files={shownFiles} maxSize={mediaMaxSize} />
              </AttachmentTile>
            )}
            {sending && (
              // "Sending…" is announced once; the percent beside it changes
              // with every tick, so it is shown but not announced (it sits in
              // the thread's polite log, hence its own aria-live="off").
              <p
                data-slot="superchat-message-sending"
                className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400"
              >
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                <span role="status">{attachmentLabels.sending}</span>
                {message.progress !== undefined && (
                  <span aria-live="off">
                    {attachmentLabels.sendingProgress(
                      Math.round(
                        Math.min(1, Math.max(0, message.progress)) * 100
                      )
                    )}
                  </span>
                )}
              </p>
            )}
          </div>
        )}
        {confirmation?.state === 'failed' && (
          <span role="alert" className="text-destructive text-xs">
            {messageLabels.reconfirmFailed}
          </span>
        )}
        {/* What the host says about the message (its team, a plan), small
            under it: not its text, so not edited, copied or previewed. */}
        {message.label && (
          <div
            data-slot="superchat-message-label"
            className="max-w-[85%] text-xs text-neutral-500 dark:text-neutral-400 [&_a]:underline [&_p]:m-0"
          >
            {renderText(message.label, {
              messageId: `${message.id}:label`,
              streaming: false,
              role: participant?.kind === 'human' ? 'user' : 'assistant',
            })}
          </div>
        )}
        {showReplyToggle && collapsed && (
          <button
            type="button"
            onClick={() => {
              // The pill unmounts once expanded; keep focus on this thread by
              // handing it to the persistent collapse toggle first, without
              // scrolling a tall message back to its top.
              replyToggleRef.current?.focus({ preventScroll: true });
              onToggleReplies?.();
            }}
            aria-expanded={false}
            data-slot="superchat-thread-replies"
            className="mt-0.5 inline-flex items-center gap-1 self-start rounded-full border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[11px] font-medium text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
          >
            <ChevronRightIcon
              size={12}
              aria-hidden="true"
              className="rtl:-scale-x-100"
            />
            {repliesLabel}
          </button>
        )}

        <MessageFooter
          message={message}
          participant={participant}
          isSelf={isSelf}
          streaming={streaming}
        />
      </div>
    </div>
  );
});

// ============================================================================
// Sidebar item style
// ============================================================================

export const sidebarItem = cva(
  'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm transition-colors',
  {
    variants: {
      active: {
        true: 'bg-primary-100 text-primary-900 dark:bg-primary-900/40 dark:text-primary-100',
        false:
          'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800',
      },
    },
    defaultVariants: { active: false },
  }
);
