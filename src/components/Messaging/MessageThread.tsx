import * as React from 'react';
import { cn } from '../../utils/cn';
import { useChatTimelineSwipe } from '../ChatComposer/useChatTimelineSwipe';
import type {
  Message,
  MessageParticipant,
  MessageAttachment,
  TypingState,
  Conversation,
  NewMessage,
  MessagingEventHandlers,
} from './types';
import { MessageList } from './MessageList';
import {
  ChatComposer,
  type ChatComposerHandle,
} from '../ChatComposer/ChatComposer';
import { notifyComposerMigrationOnce } from '../ChatComposer/migration-notice';
import { ConversationHeader } from './ConversationHeader';
import {
  CameraButton,
  DragDropZone,
  DEFAULT_ACCEPTED_FILE_TYPES,
  DEFAULT_MAX_FILE_SIZE,
} from './AttachmentPicker';
import { useTypingEmulation } from './hooks';

// ============================================================================
// Lightbox Modal Component
// ============================================================================

export interface LightboxModalProps {
  /** The attachment to display */
  attachment: MessageAttachment | null;
  /** Called when the modal is closed */
  onClose: () => void;
}

/**
 * Full-screen lightbox for viewing media attachments.
 */
function LightboxModal({ attachment, onClose }: LightboxModalProps) {
  // Handle escape key
  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    if (attachment) {
      document.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [attachment, onClose]);

  if (!attachment) return null;

  const isImage = attachment.type === 'image';
  const isVideo = attachment.type === 'video';

  return (
    <div
      data-slot="message-lightbox"
      className={cn('fixed inset-0 z-50', 'flex items-center justify-center')}
      role="dialog"
      aria-modal="true"
      aria-label={`View ${attachment.filename}`}
    >
      {/* Backdrop - clickable to close */}
      <button
        type="button"
        className="absolute inset-0 cursor-default bg-black/90"
        onClick={onClose}
        aria-label="Close lightbox"
      />

      {/* Close button */}
      <button
        type="button"
        onClick={onClose}
        className={cn(
          'absolute end-4 top-4 z-10',
          'rounded-full p-2',
          'bg-white/10 text-white',
          'hover:bg-white/20',
          'focus:ring-2 focus:ring-white focus:outline-none',
          'transition-colors'
        )}
        aria-label="Close"
      >
        <svg
          aria-hidden="true"
          className="h-6 w-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M6 18L18 6M6 6l12 12"
          />
        </svg>
      </button>

      {/* Media content */}
      <div className="relative z-10 max-h-[90vh] max-w-[90vw]">
        {isImage && (
          <img
            src={attachment.url}
            alt={attachment.alt || attachment.filename}
            className="max-h-[90vh] max-w-[90vw] object-contain"
          />
        )}
        {isVideo && (
          <video
            src={attachment.url}
            controls
            autoPlay
            className="max-h-[90vh] max-w-[90vw]"
          >
            <track kind="captions" />
          </video>
        )}
      </div>

      {/* Filename */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2">
        <p className="rounded-full bg-black/50 px-4 py-2 text-sm text-white">
          {attachment.filename}
        </p>
      </div>
    </div>
  );
}

LightboxModal.displayName = 'LightboxModal';

// ============================================================================
// Message Thread Component
// ============================================================================

export interface MessageThreadProps {
  /** The conversation being displayed */
  conversation?: Conversation;
  /** Array of messages in the thread */
  messages: Message[];
  /** Current user for determining message direction */
  currentUser: MessageParticipant;
  /** Typing indicator state */
  typingState?: TypingState;
  /** Whether messages are loading */
  isLoading?: boolean;
  /** Whether more messages are available */
  hasMore?: boolean;
  /** Whether more messages are being loaded */
  isLoadingMore?: boolean;
  /** Whether a message is being sent */
  isSending?: boolean;
  /** Event handlers */
  eventHandlers?: MessagingEventHandlers;
  /** Show header */
  showHeader?: boolean;
  /** Show back button in header */
  showBackButton?: boolean;
  /** Called when back is clicked */
  onBack?: () => void;
  /** Custom header actions */
  headerActions?: React.ReactNode;
  /** Accessible label for the composer’s keyboard dismissal action. */
  dismissKeyboardLabel?: string;
  /** Composer placeholder */
  placeholder?: string;
  /** Maximum message length */
  maxMessageLength?: number;
  /** Show character count */
  showCharacterCount?: boolean;
  /** Enable file attachments in the composer (`+` menu, paste, drag-and-drop) */
  showAttachmentPicker?: boolean;
  /**
   * Show a camera capture button in the composer's action row (mobile).
   * Captured photos are staged via the composer's imperative `addFiles`,
   * which works independently of `showAttachmentPicker` — that prop only
   * gates the `+` menu, paste, and drag-and-drop affordances.
   */
  showCameraButton?: boolean;
  /** Accepted file types */
  acceptedFileTypes?: string[];
  /** Maximum file size */
  maxFileSize?: number;
  /** Maximum attachments */
  maxAttachments?: number;
  /** Show avatars in message list */
  showAvatars?: boolean;
  /** Show sender names (group chats) */
  showSenderNames?: boolean;
  /** Group messages by date */
  groupByDate?: boolean;
  /** Custom empty state */
  emptyState?: React.ReactNode;
  /** Custom timestamp formatter */
  formatTimestamp?: (timestamp: Date | string) => string;
  /** Called when an error occurs */
  onError?: (error: string) => void;
  /** Additional class name */
  className?: string;
}

/**
 * A complete message thread component combining header, message list, and composer.
 *
 * @example
 * ```tsx
 * <MessageThread
 *   conversation={conversation}
 *   messages={messages}
 *   currentUser={currentUser}
 *   typingState={typingState}
 *   eventHandlers={{
 *     onSendMessage: handleSend,
 *     onLoadMore: handleLoadMore,
 *     onRetryMessage: handleRetry,
 *   }}
 *   showHeader
 *   showBackButton
 *   onBack={() => navigate('/conversations')}
 * />
 * ```
 */
const MessageThread = React.forwardRef<HTMLDivElement, MessageThreadProps>(
  (
    {
      conversation,
      messages,
      currentUser,
      typingState,
      isLoading = false,
      hasMore = false,
      isLoadingMore = false,
      isSending = false,
      eventHandlers = {},
      showHeader = true,
      showBackButton = false,
      onBack,
      headerActions,
      placeholder = 'Type a message...',
      dismissKeyboardLabel,
      maxMessageLength = 1600,
      showCharacterCount = false,
      showAttachmentPicker = true,
      showCameraButton = false,
      acceptedFileTypes,
      maxFileSize,
      maxAttachments,
      showAvatars = true,
      showSenderNames = false,
      groupByDate = true,
      emptyState,
      formatTimestamp,
      onError,
      className,
    },
    ref
  ) => {
    const [lightboxAttachment, setLightboxAttachment] =
      React.useState<MessageAttachment | null>(null);
    const [replyTo, setReplyTo] = React.useState<{
      id: string;
      content: string;
      senderName: string;
    } | null>(null);

    const timelineSwipe = useChatTimelineSwipe();
    // Composer handle so files dropped on the message list (and camera
    // captures) are staged in the composer.
    const composerRef = React.useRef<ChatComposerHandle>(null);

    React.useEffect(() => {
      notifyComposerMigrationOnce('MessageThread');
    }, []);

    // Controlled composer draft so a failed send can restore the typed text
    // (ChatComposer clears optimistically and delegates restore to the host;
    // MessageComposer restored it internally).
    const [draft, setDraft] = React.useState('');
    // Bumped on every user edit (including the optimistic clear that precedes
    // a send), so a stale failed send never overwrites newer typed input.
    const draftEpochRef = React.useRef(0);
    const handleDraftChange = React.useCallback((value: string) => {
      draftEpochRef.current += 1;
      setDraft(value);
    }, []);

    // MessageComposer parity: emulate its typing callbacks for
    // eventHandlers.onTypingStart / onTypingStop.
    const { stopTyping } = useTypingEmulation({
      value: draft,
      onTypingStart: eventHandlers.onTypingStart,
      onTypingStop: eventHandlers.onTypingStop,
    });

    // Get participant for direct messages
    const participant =
      conversation?.type === 'direct'
        ? conversation.participants.find((p) => p.id !== currentUser.id)
        : undefined;

    // Handle attachment click
    const handleAttachmentClick = (
      attachment: MessageAttachment,
      message: Message
    ) => {
      if (attachment.type === 'image' || attachment.type === 'video') {
        setLightboxAttachment(attachment);
      }
      eventHandlers.onAttachmentClick?.(attachment, message);
    };

    // Handle send message
    const handleSendMessage = async (newMessage: NewMessage) => {
      // MessageComposer parity: typing stops immediately on send.
      stopTyping();
      const messageWithReply: NewMessage = {
        ...newMessage,
        replyToId: replyTo?.id || newMessage.replyToId,
      };
      setReplyTo(null);
      const epoch = draftEpochRef.current;
      try {
        // A returned promise is awaited so an async rejection follows the
        // same draft-restore path as a synchronous throw.
        await Promise.resolve(eventHandlers.onSendMessage?.(messageWithReply));
      } catch (error) {
        // MessageComposer parity: restore the text when the host callback
        // fails (attachments are not restaged) — unless the user has typed a
        // newer draft while this send was pending.
        if (draftEpochRef.current === epoch) {
          setDraft(newMessage.content);
        }
        // Rethrow so ChatComposer reports the failure through `onError`
        // ('Failed to send message' — the same copy MessageComposer used).
        throw error;
      }
    };

    return (
      <div
        ref={ref}
        data-mieweb-chat=""
        data-slot="message-thread"
        className={cn(
          'flex h-full flex-col',
          'bg-white dark:bg-neutral-900',
          className
        )}
      >
        {/* Header */}
        {showHeader && (
          <ConversationHeader
            conversation={conversation}
            participant={participant}
            showBackButton={showBackButton}
            onBack={onBack}
            actions={headerActions}
          />
        )}

        {/* Message list */}
        <DragDropZone
          onFilesDropped={(files) => {
            // Stage list-area drops in the composer (validation and error
            // reporting happen once, in the composer's addFiles).
            composerRef.current?.addFiles(files);
          }}
          // Without these, the zone's default maxFiles={10} would silently
          // truncate drops before addFiles could enforce/report the limit.
          maxFiles={maxAttachments}
          onError={onError}
          disabled={!showAttachmentPicker}
          className="flex-1 overflow-hidden"
        >
          <div className="h-full" {...timelineSwipe}>
            <MessageList
              messages={messages}
              currentUser={currentUser}
              isLoading={isLoading}
              hasMore={hasMore}
              isLoadingMore={isLoadingMore}
              typingState={typingState}
              showAvatars={showAvatars}
              showSenderNames={showSenderNames}
              groupByDate={groupByDate}
              onLoadMore={eventHandlers.onLoadMore}
              onRetryMessage={eventHandlers.onRetryMessage}
              onAttachmentClick={handleAttachmentClick}
              emptyState={emptyState}
              formatTimestamp={formatTimestamp}
              className="h-full"
            />
          </div>
        </DragDropZone>

        {/* Composer — the shared ChatComposer pill, framed with the same
            border-t + p-3 breathing room MessageComposer's input area used. */}
        <div
          data-slot="message-thread-composer"
          className="shrink-0 border-t border-neutral-200 p-3 dark:border-neutral-700"
        >
          <ChatComposer
            ref={composerRef}
            value={draft}
            onValueChange={handleDraftChange}
            onSend={handleSendMessage}
            placeholder={placeholder}
            dismissKeyboardLabel={dismissKeyboardLabel}
            maxLength={maxMessageLength}
            showCharacterCount={showCharacterCount}
            isSending={isSending}
            allowAttachments={showAttachmentPicker}
            // MessageComposer applied these validation defaults; ChatComposer
            // leaves file types and size unrestricted, so apply them here.
            acceptedFileTypes={acceptedFileTypes ?? DEFAULT_ACCEPTED_FILE_TYPES}
            maxFileSize={maxFileSize ?? DEFAULT_MAX_FILE_SIZE}
            maxAttachments={maxAttachments}
            onError={onError}
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(null)}
            // Same accessible name MessageComposer's textarea had.
            inputLabel="Message"
            micSlot={
              showCameraButton ? (
                <CameraButton
                  onCapture={(file) => composerRef.current?.addFiles([file])}
                  disabled={isSending}
                />
              ) : undefined
            }
          />
        </div>

        {/* Lightbox */}
        <LightboxModal
          attachment={lightboxAttachment}
          onClose={() => setLightboxAttachment(null)}
        />
      </div>
    );
  }
);

MessageThread.displayName = 'MessageThread';

// ============================================================================
// Split View Container Component
// ============================================================================

export interface MessagingSplitViewProps {
  /** Conversation list content */
  conversationList: React.ReactNode;
  /** Message thread content */
  messageThread: React.ReactNode;
  /** Whether a conversation is selected */
  hasSelectedConversation?: boolean;
  /** Width of the conversation list on desktop */
  listWidth?: string | number;
  /** Breakpoint for mobile view */
  mobileBreakpoint?: 'sm' | 'md' | 'lg';
  /** Additional class name */
  className?: string;
}

/**
 * Split view container for desktop with responsive mobile behavior.
 *
 * @example
 * ```tsx
 * <MessagingSplitView
 *   conversationList={<ConversationList />}
 *   messageThread={<MessageThread />}
 *   hasSelectedConversation={!!selectedConversation}
 * />
 * ```
 */
function MessagingSplitView({
  conversationList,
  messageThread,
  hasSelectedConversation = false,
  listWidth = 320,
  mobileBreakpoint = 'md',
  className,
}: MessagingSplitViewProps) {
  const breakpointClasses = {
    sm: 'sm:flex',
    md: 'md:flex',
    lg: 'lg:flex',
  };

  const hideMobileClasses = {
    sm: hasSelectedConversation ? 'hidden sm:block' : 'block sm:block',
    md: hasSelectedConversation ? 'hidden md:block' : 'block md:block',
    lg: hasSelectedConversation ? 'hidden lg:block' : 'block lg:block',
  };

  const showMobileClasses = {
    sm: hasSelectedConversation ? 'block sm:block' : 'hidden sm:block',
    md: hasSelectedConversation ? 'block md:block' : 'hidden md:block',
    lg: hasSelectedConversation ? 'block lg:block' : 'hidden lg:block',
  };

  return (
    <div
      data-slot="messaging-split-view"
      className={cn(
        'h-full w-full',
        breakpointClasses[mobileBreakpoint],
        className
      )}
    >
      {/* Conversation list */}
      <div
        data-slot="messaging-list-pane"
        className={cn(
          'h-full w-full min-w-0 flex-shrink-0',
          'border-e border-neutral-200 dark:border-neutral-700',
          hideMobileClasses[mobileBreakpoint]
        )}
        style={{
          // Only the desktop flex layout uses this basis; mobile stays full width.
          flexBasis:
            typeof listWidth === 'number' ? `${listWidth}px` : listWidth,
        }}
      >
        {conversationList}
      </div>

      {/* Message thread */}
      <div
        data-slot="messaging-thread-pane"
        className={cn(
          'h-full min-w-0 flex-1',
          showMobileClasses[mobileBreakpoint]
        )}
      >
        {messageThread}
      </div>
    </div>
  );
}

MessagingSplitView.displayName = 'MessagingSplitView';

export { MessageThread, LightboxModal, MessagingSplitView };
