import { describe, expect, it } from 'vitest';
import {
  applyMessageEdit,
  getReplyContexts,
  getReviewedEdit,
  isReplyReconfirmed,
} from './revisions';
import type { SuperChatMessage } from './types';

const question: SuperChatMessage = {
  id: 'question',
  participantId: 'alice',
  time: '2026-12-15T13:13:01-05:00',
  text: 'You wanna go to the store?',
};
const reply: SuperChatMessage = {
  id: 'reply',
  participantId: 'bob',
  time: new Date('2026-12-15T18:13:15Z'),
  text: 'yes',
};
const edited = applyMessageEdit(
  question,
  'Want to get a cheeseburger?',
  '2026-12-15T18:13:30Z'
);

describe('applyMessageEdit', () => {
  it('preserves each previous text with its effective time and the original send time', () => {
    const again = applyMessageEdit(edited, 'Pizza?', '2026-12-15T18:13:45Z');
    expect(again.time).toBe(question.time);
    expect(again.revisions).toEqual([
      { text: question.text, time: question.time },
      { text: edited.text, time: edited.editedAt },
    ]);
    expect(edited.revisions).toHaveLength(1);
    expect(question.editedAt).toBeUndefined();
    expect(applyMessageEdit(again, 'Pizza?', '2026-12-15T18:13:59Z')).toBe(
      again
    );
  });

  it('starts a legacy history at the earliest known version, not the original send', () => {
    const legacy = { ...edited, revisions: undefined };
    expect(
      applyMessageEdit(legacy, 'Pizza?', '2026-12-15T18:14:00Z').revisions
    ).toEqual([{ text: legacy.text, time: legacy.editedAt }]);
  });

  it('confirms the revised reply and flags later answers to its previous wording', () => {
    const last = { ...reply, id: 'last', time: '2026-12-15T18:13:31Z' };
    const time = '2026-12-15T18:13:40Z';
    const revised = applyMessageEdit(reply, 'Just the store.', time, {
      removedMedia: [],
      removedFiles: [],
      reconfirmEdits: [getReviewedEdit(edited)],
    });
    expect(revised.reconfirmation).toEqual({
      time,
      replyVersion: time,
      edits: [getReviewedEdit(edited)],
    });
    expect(isReplyReconfirmed(revised, [edited])).toBe(true);
    expect(getReplyContexts([edited, revised, last]).get(last.id)).toEqual([
      revised,
    ]);
  });

  it('applies attachment-only changes without retaining removed files or a prior confirmation', () => {
    const message: SuperChatMessage = {
      ...reply,
      media: [{ id: 'photo', kind: 'image', src: '/photo.png' }],
      files: [
        { id: 'remove', name: 'remove.pdf', url: '/remove.pdf' },
        { id: 'keep', name: 'keep.pdf', url: '/keep.pdf' },
      ],
      reconfirmation: {
        replyVersion: reply.time,
        time: '2026-12-15T18:13:40Z',
        edits: [getReviewedEdit(edited)],
      },
    };
    const next = applyMessageEdit(message, 'yes', '2026-12-15T18:13:50Z', {
      removedMedia: ['photo'],
      removedFiles: ['remove'],
    });
    expect(next.revisions).toEqual([{ time: message.time, text: 'yes' }]);
    expect(next.media).toEqual([]);
    expect(next.files).toEqual([message.files![1]]);
    expect(next.reconfirmation).toBeUndefined();
    expect(message.media).toHaveLength(1);
    expect(message.files).toHaveLength(2);
  });
});

describe('getReplyContexts', () => {
  it('accepts the same legacy timestamp strings as the thread', () => {
    const source = {
      ...edited,
      time: 'Tue, 15 Dec 2026 18:13:01 GMT',
      editedAt: 'Tue, 15 Dec 2026 18:13:30 GMT',
    };
    expect(getReplyContexts([source, reply]).get(reply.id)).toEqual([source]);
  });

  it('uses stable send order, handles overlapping edits and excludes replies at or after each edit', () => {
    const before = { ...reply, time: question.time, id: 'before' };
    const second = {
      ...reply,
      time: question.time,
      id: 'second',
      editedAt: '2026-12-15T18:13:20Z',
    };
    const atSecond = { ...reply, id: 'atSecond', time: second.editedAt };
    const after = { ...reply, id: 'after', time: '2026-12-15T18:13:31Z' };
    const contexts = getReplyContexts([
      before,
      edited,
      second,
      reply,
      atSecond,
      after,
    ]);
    expect([...contexts]).toEqual([
      ['second', [edited]],
      ['reply', [edited, second]],
      ['atSecond', [edited]],
    ]);

    // A further edit replaces only the lists whose sources changed.
    const updated = applyMessageEdit(second, 'No', '2026-12-15T18:13:22Z');
    const next = getReplyContexts(
      [before, edited, updated, reply, atSecond, after],
      contexts
    );
    expect(next.get(second.id)).toBe(contexts.get(second.id));
    expect(next.get(reply.id)).toEqual([edited, updated]);
    expect(next.get(atSecond.id)).toEqual([edited, updated]);
    expect(next.has(after.id)).toBe(false);
  });

  it('skips notices, unsent messages and invalid times as sources and replies', () => {
    const skipped: Partial<SuperChatMessage>[] = [
      { type: 'system' },
      { type: 'ref' },
      { status: 'streaming' },
      { status: 'pending' },
      { status: 'error' },
      { scheduledFor: '2026-12-16T18:13:30Z' },
      { time: 'invalid' },
    ];
    const rows = skipped.map((values, i) => ({
      ...edited,
      id: String(i),
      ...values,
    }));
    const invalidEdit = {
      ...question,
      id: 'invalid-edit',
      editedAt: 'invalid',
    };
    const legacy = { ...edited, revisions: undefined };
    expect([
      ...getReplyContexts([invalidEdit, legacy, ...rows, reply]),
    ]).toEqual([['reply', [legacy]]]);
  });
});

describe('isReplyReconfirmed', () => {
  it('rejects a late confirmation of a reply that has since changed', () => {
    const changed = applyMessageEdit(reply, 'no', '2026-12-15T18:13:35Z');
    const late = {
      ...changed,
      reconfirmation: {
        replyVersion: reply.time,
        edits: [getReviewedEdit(edited)],
        time: '2026-12-15T18:13:45Z',
      },
    };
    expect(isReplyReconfirmed(late, [edited])).toBe(false);
  });

  it('requires every exact reviewed version, regardless of the order or timestamp format', () => {
    const second = { ...edited, id: 'second' };
    const confirmation = {
      replyVersion: reply.time,
      time: '2026-12-15T18:13:45Z',
      edits: [
        getReviewedEdit(second),
        { messageId: edited.id, editedAt: new Date('2026-12-15T18:13:30Z') },
      ],
    };
    const confirmed = { ...reply, reconfirmation: confirmation };
    expect(isReplyReconfirmed(confirmed, [edited, second])).toBe(true);
    expect(
      isReplyReconfirmed(confirmed, [edited, { ...second, id: 'third' }])
    ).toBe(false);
    const changedWhileSaving = applyMessageEdit(
      edited,
      'Pizza?',
      '2026-12-15T18:13:40Z'
    );
    expect(isReplyReconfirmed(confirmed, [changedWhileSaving, second])).toBe(
      false
    );
    expect(
      isReplyReconfirmed(
        {
          ...reply,
          reconfirmation: { ...confirmation, time: '2026-12-15T18:13:25Z' },
        },
        [edited]
      )
    ).toBe(false);
  });
});
