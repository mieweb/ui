import * as React from 'react';
import { messageSource } from './messageSource';
import { getReviewedEdit, isReplyReconfirmed } from './revisions';
import type { SuperChatProps } from './SuperChat';
import type { SuperChatMessage, SuperChatReplyReview } from './types';

interface Attempt {
  version: string;
  state: 'saving' | 'failed';
  bulk: boolean;
}

export interface ReplyConfirmation {
  key: string;
  version: string;
  state?: Attempt['state'];
  confirm: () => Promise<boolean>;
}

type Options = Pick<
  SuperChatProps,
  'conversation' | 'currentParticipantId' | 'readOnly' | 'onMessageReconfirmed'
>;

interface Target {
  id: string;
  key: string;
  version: string;
  review: SuperChatReplyReview;
}

/** The row, review dialog and bulk button share one save state per reply. */
export function useReplyConfirmations(
  {
    conversation,
    currentParticipantId,
    readOnly,
    onMessageReconfirmed,
  }: Options,
  contexts: Map<string, SuperChatMessage[]>
) {
  const [attempts, setAttempts] = React.useState(
    () => new Map<string, Attempt>()
  );
  const [editing, setEditing] = React.useState(() => new Set<string>());
  const onEditingChange = React.useCallback((id: string, open: boolean) => {
    setEditing((prev) => {
      const next = new Set(prev);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  // Snapshot the full supplied thread, including offscreen replies. Never
  // acknowledge the old text of a reply the author is currently rewriting.
  const targets = React.useMemo(() => {
    const eligible: Target[] = [];
    if (
      !contexts.size ||
      readOnly ||
      !currentParticipantId ||
      !onMessageReconfirmed
    )
      return eligible;
    for (const reply of conversation.thread) {
      if (reply.participantId !== currentParticipantId || editing.has(reply.id))
        continue;
      const sources = contexts.get(reply.id);
      if (!sources || isReplyReconfirmed(reply, sources)) continue;
      if (
        !messageSource(reply).trim() &&
        !reply.media?.length &&
        !reply.files?.length
      )
        continue;
      const review = {
        replyVersion: reply.editedAt ?? reply.time,
        edits: sources.map(getReviewedEdit),
      };
      eligible.push({
        id: reply.id,
        key: JSON.stringify([conversation.id, currentParticipantId, reply.id]),
        version: JSON.stringify(review),
        review,
      });
    }
    return eligible;
  }, [
    contexts,
    conversation,
    currentParticipantId,
    readOnly,
    onMessageReconfirmed,
    editing,
  ]);

  // Stable controls retain the version the reader saw. Resolve the host and
  // pending requests at click time, even if a streamed token replaced them.
  const latest = React.useRef({ conversation, onMessageReconfirmed, attempts });
  const previous = React.useRef(new Map<string, ReplyConfirmation>());
  const confirmations = React.useMemo(() => {
    const save = async (batch: Target[], bulk: boolean) => {
      const { conversation, onMessageReconfirmed, attempts } = latest.current;
      if (
        !onMessageReconfirmed ||
        batch.some(({ key }) => attempts.get(key)?.state === 'saving')
      )
        return false;
      setAttempts((prev) => {
        const next = new Map(prev);
        for (const { key, version } of batch)
          next.set(key, { version, state: 'saving', bulk });
        return next;
      });
      // A failed request must not undo the author's other confirmations.
      const results = await Promise.allSettled(
        batch.map(async ({ id, review }) =>
          onMessageReconfirmed(id, { conversation, ...review })
        )
      );
      setAttempts((prev) => {
        const next = new Map(prev);
        batch.forEach(({ key, version }, index) => {
          if (results[index].status === 'fulfilled') next.delete(key);
          else next.set(key, { version, state: 'failed', bulk });
        });
        return next;
      });
      return results.every((result) => result.status === 'fulfilled');
    };

    const byId = new Map<string, ReplyConfirmation>();
    let saving = false;
    let bulkFailed = false;
    for (const target of targets) {
      const attempt = attempts.get(target.key);
      // Serialize saves per reply. An error applies only to the version attempted.
      const state =
        attempt?.state === 'saving' || attempt?.version === target.version
          ? attempt.state
          : undefined;
      if (state === 'saving') saving = true;
      if (state === 'failed' && attempt?.bulk) bulkFailed = true;
      const prior = previous.current.get(target.id);
      byId.set(
        target.id,
        prior?.key === target.key &&
          prior.version === target.version &&
          prior.state === state
          ? prior
          : {
              key: target.key,
              version: target.version,
              state,
              confirm: () => save([target], false),
            }
      );
    }
    return {
      byId,
      saving,
      bulkFailed,
      onEditingChange,
      confirmAll: () => save(targets, true),
    };
  }, [attempts, targets, onEditingChange]);
  React.useLayoutEffect(() => {
    latest.current = { conversation, onMessageReconfirmed, attempts };
    previous.current = confirmations.byId;
  }, [conversation, onMessageReconfirmed, attempts, confirmations.byId]);
  return confirmations;
}
