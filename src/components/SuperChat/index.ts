/**
 * SuperChat — multi-participant chat for `@mieweb/ui`.
 *
 * Three composable surfaces share one import path:
 * - {@link SuperChat} — a single-conversation message panel.
 * - {@link SuperChatConversations} — the conversation list (sidebar).
 * - {@link SuperChatInbox} — the combined list + panel (drop-in for the
 *   original monolithic component).
 *
 * The base entry ships the Markdown core ({@link createMarkdownRenderer}). Rich
 * render plugins (code / math / genui / NITRO / mermaid) are opt-in via the
 * subpath: `@mieweb/ui/components/SuperChat/plugins`.
 */

export {
  SuperChat,
  type SuperChatProps,
  type SuperChatComposerProps,
  type SuperChatComposerHandle,
} from './SuperChat';

export {
  SuperChatConversations,
  type SuperChatConversationsProps,
  type SuperChatConversationsSearch,
} from './SuperChatConversations';

export { SuperChatInbox, type SuperChatInboxProps } from './SuperChatInbox';

export { getConversationMediaItems } from './media';
export { applyMessageEdit } from './revisions';

export {
  createMarkdownRenderer,
  MarkdownLink,
  type CreateMarkdownRendererOptions,
} from './render/createMarkdownRenderer';

export {
  TextRenderContext,
  useTextRenderContext,
  type SuperChatTextContext,
} from './render/renderContext';

export type {
  // participant model
  Participant,
  ParticipantKind,
  ParticipantStatus,
  // conversation / thread
  SuperChatConversation,
  SuperChatMessage,
  SuperChatMessageEdits,
  SuperChatMessageRevision,
  SuperChatReviewedEdit,
  SuperChatReplyReview,
  SuperChatMediaAttachment,
  SuperChatFileAttachment,
  SuperChatMediaItem,
  SuperChatMediaFeedProps,
  SuperChatMediaLabels,
  SuperChatMessageLabels,
  SuperChatMessageMediaRenderProps,
  SuperChatRenderMessageMedia,
  SuperChatView,
  SuperChatItemType,
  SuperChatChannel,
  SuperChatCopyFormat,
  SuperChatRef,
  SuperChatLinkBuilder,
  SuperChatLinkPreview,
  SuperChatLinkPreviewMode,
  SuperChatLinkPreviewResolver,
  SuperChatMessageFooterContext,
  SuperChatRenderMessageFooter,
  ComposerAttachment,
  AttachmentKind,
  // render pipeline
  SuperChatRenderPlugin,
  SuperChatPluggable,
  SuperChatPluggableList,
  AIRenderTextContent,
  AITextRenderContext,
  // genui
  GenUIRegistry,
  GenUIWidgetEntry,
  GenUIWidgetProps,
  GenUIPrefetchPolicy,
  GenUIBlockPayload,
  StandardSchemaV1,
  // re-exports
  AIMessageContent,
  AIMessageStatus,
  MCPResourceLink,
  MCPToolCall,
  MCPToolCallGroupOptions,
  MCPToolCallGroupLabelOverrides,
} from './types';
