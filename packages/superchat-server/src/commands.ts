import {
  ChatError,
  type Command,
  type Message,
  type Batch,
  type Snapshot,
} from './model.js';

function validText(text: unknown): text is string {
  return (
    typeof text === 'string' && text.length <= 16_384 && text.trim().length > 0
  );
}

export function isId(id: unknown): id is string {
  return typeof id === 'string' && id.length <= 256 && id.trim().length > 0;
}

/** Pick only supported fields. The host supplies identity, permissions and time. */
export function parseCommand(input: unknown): Command {
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    const { type, text, messageId, messageIds, expectedVersion } =
      input as Record<string, unknown>;
    if (
      typeof expectedVersion === 'number' &&
      Number.isSafeInteger(expectedVersion) &&
      expectedVersion >= 0
    ) {
      if (type === 'send' && validText(text))
        return { type, expectedVersion, text };
      if (type === 'edit' && isId(messageId) && validText(text)) {
        return { type, expectedVersion, messageId, text };
      }
      if (
        type === 'reconfirm' &&
        Array.isArray(messageIds) &&
        messageIds.length &&
        messageIds.every(isId)
      ) {
        return {
          type,
          expectedVersion,
          messageIds: [...new Set<string>(messageIds)],
        };
      }
    }
  }
  throw new ChatError(400, 'Invalid chat command');
}

function ownedMessage(messages: Message[], id: string, actorId: string) {
  const message = messages.find((m) => m.id === id);
  if (!message) throw new ChatError(404, 'Message not found');
  if (message.participantId !== actorId)
    throw new ChatError(403, 'Only the author can do that');
  return message;
}

// Compare canonical UTC timestamps in send order, matching the panel's
// getReplyContexts rule. No client-supplied list of revisions is trusted.
function review(messages: Message[], reply: Message, time: string) {
  const edits = [];
  for (const source of messages) {
    if (source.id === reply.id) break;
    if (source.editedAt && source.editedAt > reply.time) {
      edits.push({ messageId: source.id, editedAt: source.editedAt });
    }
  }
  if (edits.length)
    return { time, edits, replyVersion: reply.editedAt ?? reply.time };
}

/** Operates only on the private copy prepared for a conditional write. */
export function applyCommand(
  next: Snapshot,
  actorId: string,
  command: Command,
  timestamp: number
): Batch | undefined {
  const { threadId, version, messages } = next;
  const time = new Date(timestamp).toISOString();
  const base = { threadId, version, time };
  const batch: Batch = { timestamp, events: [], pushes: [] };
  const { events } = batch;
  if (command.type === 'send') {
    const id = String(version);
    messages.push({ id, participantId: actorId, text: command.text, time });
    events.push({ ...base, type: 'message.sent', messageId: id });
  } else if (command.type === 'edit') {
    const { messageId, text } = command;
    const message = ownedMessage(messages, messageId, actorId);
    if (message.text === text) return;
    (message.revisions ??= []).push({
      text: message.text,
      time: message.editedAt ?? message.time,
    });
    message.text = text;
    message.editedAt = time;
    events.push({ ...base, type: 'message.edited', messageId });
    const confirmed = review(messages, message, time);
    if (confirmed) {
      message.reconfirmation = confirmed;
      events.push({
        ...base,
        type: 'reply.reconfirmed',
        messageIds: [messageId],
      });
    }
    // Every already-sent message below this one preceded this edit. Preserve
    // old confirmations for audit. Their reviewed versions no longer match.
    const recipients = new Map<string, string[]>();
    for (const reply of messages.slice(messages.indexOf(message) + 1)) {
      const ids = recipients.get(reply.participantId) ?? [];
      ids.push(reply.id);
      recipients.set(reply.participantId, ids);
    }
    for (const [recipientId, replyIds] of recipients) {
      events.push({
        ...base,
        type: 'reply.context_invalidated',
        recipientId,
        messageId,
        replyIds,
      });
    }
  } else {
    const messageIds: string[] = [];
    for (const id of command.messageIds) {
      const reply = ownedMessage(messages, id, actorId);
      const confirmed = review(messages, reply, time);
      if (!confirmed)
        throw new ChatError(400, 'Reply has no prior context change');
      // Every subsequent edit has a later server timestamp than the last review.
      const previous = reply.reconfirmation;
      if (
        previous &&
        confirmed.edits.every((edit) => edit.editedAt <= previous.time)
      )
        continue;
      reply.reconfirmation = confirmed;
      messageIds.push(id);
    }
    if (!messageIds.length) return;
    events.push({ ...base, type: 'reply.reconfirmed', messageIds });
  }
  return batch;
}
