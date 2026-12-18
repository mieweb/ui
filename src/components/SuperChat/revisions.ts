import { DateTime } from 'luxon';
import type {
  SuperChatMessage,
  SuperChatMessageEdits,
  SuperChatReviewedEdit,
} from './types';

export function revisionDate(time: Date | string): DateTime {
  // Match the existing thread's date parsing, including legacy non-ISO strings.
  return DateTime.fromJSDate(typeof time === 'string' ? new Date(time) : time);
}

/**
 * Apply a saved edit without moving the message in the thread. Each snapshot
 * holds the text and when it became current. Never retain removed attachments.
 * The host supplies a distinct, increasing timestamp for each saved edit.
 */
export function applyMessageEdit(
  message: SuperChatMessage,
  text: string,
  editedAt: Date | string,
  edits?: SuperChatMessageEdits
): SuperChatMessage {
  const media = edits?.removedMedia.length
    ? message.media?.filter((item) => !edits.removedMedia.includes(item.id))
    : message.media;
  const files = edits?.removedFiles.length
    ? message.files?.filter((file) => !edits.removedFiles.includes(file.id))
    : message.files;
  const previous = message.text ?? '';
  if (
    text === previous &&
    media?.length === message.media?.length &&
    files?.length === message.files?.length
  ) {
    return message;
  }

  return {
    ...message,
    text,
    editedAt,
    media,
    files,
    revisions: [
      ...(message.revisions ?? []),
      { text: previous, time: message.editedAt ?? message.time },
    ],
    reconfirmation: edits?.reconfirmEdits?.length
      ? { replyVersion: editedAt, time: editedAt, edits: edits.reconfirmEdits }
      : undefined,
  };
}

/**
 * Walk the thread in send order, before any display reversal or windowing.
 * An edited message affects subsequent replies only until its edit time.
 * Each active source is visited once per affected reply and once on expiry.
 */
export function getReplyContexts(
  sorted: SuperChatMessage[],
  previous?: Map<string, SuperChatMessage[]>
): Map<string, SuperChatMessage[]> {
  const contexts = new Map<string, SuperChatMessage[]>();
  const active = new Map<SuperChatMessage, number>();
  for (const message of sorted) {
    if (!active.size && !message.editedAt) continue;
    if (
      (message.type && message.type !== 'message') ||
      message.scheduledFor ||
      (message.status && message.status !== 'complete')
    ) {
      continue;
    }
    const sent = revisionDate(message.time).toMillis();
    if (!Number.isFinite(sent)) continue;

    if (active.size) {
      const sources: SuperChatMessage[] = [];
      for (const [source, edited] of active) {
        if (sent < edited) sources.push(source);
        else active.delete(source);
      }
      if (sources.length) {
        const prior = previous?.get(message.id);
        const unchanged =
          prior?.length === sources.length &&
          sources.every((source, index) => source === prior[index]);
        contexts.set(message.id, unchanged ? prior : sources);
      }
    }
    if (message.editedAt) {
      const edited = revisionDate(message.editedAt).toMillis();
      if (edited > sent) active.set(message, edited);
    }
  }
  return contexts;
}

/** Only edited messages enter the list of sources for a reply. */
export function getReviewedEdit(
  source: SuperChatMessage
): SuperChatReviewedEdit {
  return { messageId: source.id, editedAt: source.editedAt! };
}

/**
 * Bind confirmation to the exact versions reviewed. A later edit may have
 * arrived while the author was saving, even before the confirmation time.
 */
export function isReplyReconfirmed(
  reply: SuperChatMessage,
  sources: SuperChatMessage[]
): boolean {
  const confirmation = reply.reconfirmation;
  if (!confirmation || !sources.length) return false;
  const confirmed = revisionDate(confirmation.time).toMillis();
  const replyVersion = revisionDate(reply.editedAt ?? reply.time).toMillis();
  if (
    confirmed < replyVersion ||
    revisionDate(confirmation.replyVersion).toMillis() !== replyVersion
  ) {
    return false;
  }
  const reviewed = new Map(
    confirmation.edits.map(({ messageId, editedAt }) => [
      messageId,
      revisionDate(editedAt).toMillis(),
    ])
  );
  return sources.every((source) => {
    if (!source.editedAt) return false;
    const edited = revisionDate(source.editedAt).toMillis();
    return confirmed >= edited && reviewed.get(source.id) === edited;
  });
}
