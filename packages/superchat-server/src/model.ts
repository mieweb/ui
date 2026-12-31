/** The text subset of SuperChatMessage. All times are server-issued UTC strings. */
export interface Message {
  id: string;
  participantId: string;
  text: string;
  time: string;
  editedAt?: string;
  revisions?: { time: string; text: string }[];
  reconfirmation?: {
    time: string;
    replyVersion: string;
    edits: { messageId: string; editedAt: string }[];
  };
}

export interface Snapshot {
  threadId: string;
  version: number;
  messages: Message[];
}

/** Use the version the sender saw when composing or reviewing, even after reconnect. */
export type Command = { expectedVersion: number } & (
  | { type: 'send'; text: string }
  | { type: 'edit'; messageId: string; text: string }
  | { type: 'reconfirm'; messageIds: string[] }
);

export type ChatEvent = {
  threadId: string;
  version: number;
  time: string;
} & (
  | { type: 'message.sent' | 'message.edited'; messageId: string }
  | { type: 'reply.reconfirmed'; messageIds: string[] }
  | {
      type: 'reply.context_invalidated';
      recipientId: string;
      messageId: string;
      replyIds: string[];
    }
);

export type PushNotice = {
  threadId: string;
  version: number;
  recipientId: string;
  messageId: string;
};

/** All events in one batch share the version of the atomic write. */
export interface Batch {
  events: ChatEvent[];
  pushes: PushNotice[];
  timestamp: number;
}

export interface ThreadRecord extends Snapshot {
  batches: Batch[];
}

export interface ChatStore {
  read(threadId: string): Promise<ThreadRecord | undefined>;
  /** Atomically persist messages AND batches iff the stored version still matches.
   * Version zero means a new thread. Return false on conflict. */
  compareAndSwap(expectedVersion: number, next: ThreadRecord): Promise<boolean>;
}

export interface ChatOptions {
  store: ChatStore;
  authorize: (
    actorId: string,
    threadId: string,
    action: 'read' | Command['type']
  ) => boolean | Promise<boolean>;
  pushSubscribers?: (
    threadId: string
  ) => readonly string[] | Promise<readonly string[]>;
  /** UTC epoch milliseconds. */
  now?: () => number;
}

export interface Delivery {
  /** Route recipient-scoped events only to that user. */
  publish(event: ChatEvent): Promise<void>;
  push(notice: PushNotice): Promise<void>;
}

export class ChatError extends Error {
  constructor(
    public readonly status: 400 | 403 | 404 | 409,
    message: string
  ) {
    super(message);
  }
}
