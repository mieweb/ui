import * as React from 'react';
import { DateTime } from 'luxon';
import { Button } from '../Button';
import {
  Modal,
  ModalBody,
  ModalClose,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from '../Modal';
import { messageSource } from './messageSource';
import { isReplyReconfirmed, revisionDate } from './revisions';
import type { ReplyConfirmation } from './useReplyConfirmations';
import type {
  Participant,
  SuperChatMessage,
  SuperChatMessageLabels,
} from './types';

export const DEFAULT_MESSAGE_LABELS: Required<SuperChatMessageLabels> = {
  scheduled: 'Scheduled',
  linkPreview: 'Link preview',
  linkPreviewUrl: 'URL only',
  linkPreviewText: 'Text',
  linkPreviewImage: 'Image',
  edited: '(edited)',
  revisionHistory: 'Revision history',
  original: 'Original',
  previous: 'Previous version',
  current: 'Current version',
  noHistory: 'Original text unavailable',
  noText: 'No message text',
  sentBeforeEdit: 'Sent before an edit',
  reviewChanges: 'Review changes',
  atReplyTime: 'Wording at reply time',
  reply: 'Reply',
  reconfirmPrompt: 'Does your reply still apply to the updated wording?',
  reconfirm: 'Reconfirm',
  reconfirmAll: (count) => `Reconfirm all (${count.toLocaleString()})`,
  yourEarlierReplies: 'Your replies sent before an edit',
  bulkReconfirmFailed: 'Some replies couldn’t be reconfirmed.',
  retryReconfirm: 'Retry',
  reconfirmReply: 'Reconfirm reply',
  reconfirmed: 'Reconfirmed',
  reconfirmFailed: 'Couldn’t save your confirmation. Try again.',
  reviewChanged:
    'The conversation changed. Close and review the latest edits before reconfirming.',
  close: 'Close',
  formatRevisionTime: (time) => {
    const date = revisionDate(time);
    return date.isValid
      ? date.toLocaleString(DateTime.DATETIME_MED_WITH_SECONDS)
      : '—';
  },
};

export interface RevisionView {
  messageId: string;
  mode: 'history' | 'review';
  trigger: HTMLButtonElement;
}

type Labels = Required<SuperChatMessageLabels>;

export function RevisionTime({
  time,
  labels,
}: {
  time: Date | string;
  labels: Labels;
}) {
  return (
    <time dir="auto" dateTime={revisionDate(time).toISO() ?? undefined}>
      {labels.formatRevisionTime(time)}
    </time>
  );
}

/** Historical text stays inert. Never replay a widget or load an old remote image. */
function Version({
  label,
  text,
  time,
  labels,
}: {
  label: string;
  text: string | undefined;
  time: Date | string;
  labels: Labels;
}) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-neutral-600 dark:text-neutral-300">
        <span className="text-foreground font-medium">{label}</span>
        <RevisionTime time={time} labels={labels} />
      </div>
      <p
        dir="auto"
        className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap"
      >
        {text || labels.noText}
      </p>
    </div>
  );
}

function MessageHistory({
  message,
  replyTime,
  labels,
}: {
  message: SuperChatMessage;
  replyTime?: Date | string;
  labels: Labels;
}) {
  const revisions = message.revisions ?? [];
  // A legacy message may have been edited before history was recorded.
  const originalTime = revisionDate(message.time).toMillis();
  let versions = revisions;
  if (replyTime !== undefined) {
    const sent = revisionDate(replyTime).toMillis();
    versions = revisions
      .filter((v) => revisionDate(v.time).toMillis() <= sent)
      .slice(-1);
  }
  const missing =
    !versions.length ||
    (replyTime === undefined &&
      revisionDate(versions[0].time).toMillis() !== originalTime);

  return (
    <div className="space-y-4">
      {missing && (
        <div className="text-muted-foreground text-sm">
          <p>{labels.noHistory}</p>
          <RevisionTime time={message.time} labels={labels} />
        </div>
      )}
      {versions.map((version, index) => (
        <Version
          key={index}
          label={
            replyTime !== undefined
              ? labels.atReplyTime
              : index === 0 && !missing
                ? labels.original
                : labels.previous
          }
          text={version.text}
          time={version.time}
          labels={labels}
        />
      ))}
      <div className="bg-muted rounded-lg p-3">
        <Version
          label={labels.current}
          text={messageSource(message)}
          time={message.editedAt ?? message.time}
          labels={labels}
        />
      </div>
    </div>
  );
}

/** One dialog for inspecting a message or reviewing all edits that affect a reply. */
export function RevisionDialog({
  message,
  sources,
  participants,
  replyPreview,
  labels,
  onClose,
  confirmation,
}: {
  message: SuperChatMessage;
  sources?: SuperChatMessage[];
  participants: Map<string, Participant>;
  replyPreview?: string;
  labels: Labels;
  onClose: () => void;
  confirmation?: ReplyConfirmation;
}) {
  // Never let a live update change what a click will confirm under the reader.
  const replyVersion = message.editedAt ?? message.time;
  const [openedVersion] = React.useState(confirmation?.version);
  const changed = confirmation?.version !== openedVersion;
  const replyText = sources && (messageSource(message) || replyPreview);
  const confirm = async () => {
    if (!changed && (await confirmation?.confirm())) onClose();
  };

  return (
    <Modal open size="lg" onOpenChange={onClose}>
      <ModalHeader>
        <ModalTitle>
          {sources ? labels.reviewChanges : labels.revisionHistory}
        </ModalTitle>
        <ModalClose aria-label={labels.close} />
      </ModalHeader>
      <ModalBody className="space-y-5">
        {(sources ?? [message]).map((source) => (
          <div key={source.id} className="space-y-3">
            <h3 dir="auto" className="text-sm font-semibold">
              {participants.get(source.participantId)?.name ??
                source.participantId}
            </h3>
            <MessageHistory
              message={source}
              replyTime={sources ? message.time : undefined}
              labels={labels}
            />
          </div>
        ))}
        {sources && (
          <div className="border-border space-y-3 border-t pt-4">
            <Version
              label={labels.reply}
              text={replyText}
              time={replyVersion}
              labels={labels}
            />
            <p className="text-muted-foreground text-sm">
              {message.reconfirmation &&
              isReplyReconfirmed(message, sources) ? (
                <>
                  {labels.reconfirmed}{' '}
                  <RevisionTime
                    time={message.reconfirmation.time}
                    labels={labels}
                  />
                </>
              ) : (
                labels.sentBeforeEdit
              )}
            </p>
            {confirmation && (
              <p dir="auto" className="text-sm">
                {labels.reconfirmPrompt}
              </p>
            )}
          </div>
        )}
        {confirmation && (changed || confirmation.state === 'failed') && (
          <p role="alert" className="text-destructive text-sm">
            {changed ? labels.reviewChanged : labels.reconfirmFailed}
          </p>
        )}
      </ModalBody>
      {confirmation && (
        <ModalFooter className="flex-wrap">
          <Button type="button" variant="outline" onClick={onClose}>
            {labels.close}
          </Button>
          <Button
            type="button"
            isLoading={confirmation.state === 'saving'}
            disabled={changed}
            onClick={confirm}
          >
            {labels.reconfirmReply}
          </Button>
        </ModalFooter>
      )}
    </Modal>
  );
}
