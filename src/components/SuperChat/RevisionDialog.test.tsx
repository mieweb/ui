import * as React from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { SuperChat } from './SuperChat';
import { SuperChatInbox } from './SuperChatInbox';
import { applyMessageEdit } from './revisions';
import type { SuperChatConversation, SuperChatMessage } from './types';

const question = {
  id: 'question',
  participantId: 'alice',
  text: 'Want to get a cheeseburger?',
  time: '2026-12-15T18:13:01Z',
  editedAt: '2026-12-15T18:13:40Z',
  revisions: [
    { text: '<img src="/old.png">', time: '2026-12-15T18:13:01Z' },
    { text: 'You wanna go to the store?', time: '2026-12-15T18:13:10Z' },
  ],
};
const reply = {
  id: 'answer',
  participantId: 'sam',
  text: 'yes',
  time: '2026-12-15T18:13:20Z',
};
const conversation: SuperChatConversation = {
  id: 'plans',
  title: 'Plans',
  participants: [
    { id: 'alice', kind: 'human', name: 'Alice' },
    { id: 'sam', kind: 'human', name: 'Sam' },
  ],
  thread: [question, reply],
};
const button = (name: string) => screen.getByRole('button', { name });
const reviewedEdits = [{ messageId: question.id, editedAt: question.editedAt }];
const reconfirmation = {
  time: '2026-12-15T18:13:45Z',
  edits: reviewedEdits,
  replyVersion: reply.time,
};

async function startReplyEdit(user: ReturnType<typeof userEvent.setup>) {
  const [row] = screen.getAllByRole('article', { name: /Sam/ });
  await user.click(
    within(row).getByRole('button', { name: 'Message actions' })
  );
  await user.click(
    await screen.findByRole('menuitem', { name: 'Edit message' })
  );
  return row;
}

function mockThreadViewport() {
  for (const dimension of ['offsetHeight', 'offsetWidth'] as const) {
    const size = vi
      .spyOn(HTMLElement.prototype, dimension, 'get')
      .mockReturnValue(600);
    onTestFinished(() => size.mockRestore());
  }
}

describe('SuperChat revision history', () => {
  it('opens a dated, inert history from the keyboard and closes it with Escape', async () => {
    const user = userEvent.setup();
    render(
      <SuperChat
        conversation={conversation}
        readOnly
        messageLabels={{ formatRevisionTime: String }}
      />
    );
    const trigger = button('Revision history');
    const author = screen.getByRole('article', { name: /Alice/ });
    expect(author).toHaveTextContent(question.time);
    expect(author).toHaveTextContent(question.editedAt);
    expect(screen.getByRole('article', { name: /Sam/ })).toHaveTextContent(
      reply.time
    );
    trigger.focus();
    await user.keyboard('{Enter}');
    const history = screen.getByRole('dialog', { name: 'Revision history' });
    expect(history.querySelector('img')).toBeNull();
    expect(history).toHaveTextContent('Original');
    expect(history).toHaveTextContent('Previous version');
    expect(history).toHaveTextContent('Current version');
    for (const version of question.revisions) {
      expect(history).toHaveTextContent(version.text);
      expect(history).toHaveTextContent(version.time);
    }
    expect(history).toHaveTextContent(question.text);
    expect(history).toHaveTextContent(question.editedAt);
    await user.keyboard('{Escape}');
    expect(history).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('labels missing original text honestly when a legacy message is edited again', async () => {
    const user = userEvent.setup();
    const legacy = applyMessageEdit(
      { ...question, revisions: undefined },
      'Pizza?',
      '2026-12-15T18:14:00Z'
    );
    render(
      <SuperChat
        conversation={{ ...conversation, thread: [legacy] }}
        messageLabels={{
          revisionHistory: 'Historial de cambios',
          noHistory: 'Texto original no disponible',
        }}
      />
    );
    await user.click(button('Historial de cambios'));
    const history = screen.getByRole('dialog', {
      name: 'Historial de cambios',
    });
    expect(history).toHaveTextContent('Texto original no disponible');
    expect(history).toHaveTextContent(question.text);
    expect(history).toHaveTextContent('Pizza?');
  });

  it('reviews the wording in effect at reply time, retries a failed save and waits for host confirmation', async () => {
    const user = userEvent.setup();
    let rejectSave!: (error: Error) => void;
    const save = vi.fn().mockImplementationOnce(
      () =>
        new Promise<void>((_, reject) => {
          rejectSave = reject;
        })
    );
    const inbox = (thread: SuperChatConversation['thread']) => (
      <SuperChatInbox
        conversations={[{ ...conversation, thread }]}
        activeConversationId={conversation.id}
        currentParticipantId="sam"
        onMessageReconfirmed={save}
        messageLabels={{ formatRevisionTime: String }}
      />
    );
    const { rerender } = render(inbox(conversation.thread));
    await user.click(button('Review changes'));
    const review = screen.getByRole('dialog', { name: 'Review changes' });
    expect(review).toHaveTextContent('Wording at reply time');
    expect(review).not.toHaveTextContent(question.revisions[0].text);
    expect(review).toHaveTextContent(question.revisions[1].text);
    expect(review).toHaveTextContent(question.text);
    expect(review).toHaveTextContent(reply.text);
    const confirm = button('Reconfirm reply');
    await user.click(confirm);
    expect(confirm).toHaveAttribute('aria-disabled', 'true');
    await act(async () => rejectSave(new Error('offline')));
    expect(within(review).getByRole('alert')).toBeInTheDocument();
    expect(confirm).not.toHaveAttribute('aria-disabled');
    await user.click(confirm);
    const edits = [{ messageId: question.id, editedAt: question.editedAt }];
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith(reply.id, {
      conversation,
      replyVersion: reply.time,
      edits,
    });
    expect(screen.getByText('Sent before an edit')).toBeInTheDocument();
    const time = '2026-12-15T18:13:45Z';
    const saved = {
      ...reply,
      reconfirmation: { time, edits, replyVersion: reply.time },
    };
    rerender(inbox([question, saved]));
    expect(screen.getByRole('article', { name: /Sam/ })).toHaveTextContent(
      'Reconfirmed'
    );
    expect(screen.getByText(time)).toBeInTheDocument();
    rerender(
      inbox([
        applyMessageEdit(question, 'Pizza?', '2026-12-15T18:13:55Z'),
        saved,
      ])
    );
    expect(screen.getByText('Sent before an edit')).toBeInTheDocument();
    expect(screen.queryByText(/Reconfirmed/)).toBeNull();
  });

  it('restores the same history and confirmation for another reader after a host reload', async () => {
    const user = userEvent.setup();
    const edited = applyMessageEdit(
      question,
      'Pizza?',
      new Date('2026-12-15T18:13:42Z')
    );
    let saved = '';
    const { unmount } = render(
      <SuperChat
        conversation={{ ...conversation, thread: [edited, reply] }}
        currentParticipantId="sam"
        onMessageReconfirmed={(id, { conversation, replyVersion, edits }) => {
          const confirmation = {
            replyVersion,
            edits,
            time: new Date(reconfirmation.time),
          };
          saved = JSON.stringify({
            ...conversation,
            thread: conversation.thread.map((message) =>
              message.id === id
                ? { ...message, reconfirmation: confirmation }
                : message
            ),
          });
        }}
      />
    );
    await user.click(button('Reconfirm'));
    unmount();

    render(
      <SuperChat
        conversation={JSON.parse(saved)}
        currentParticipantId="alice"
        readOnly
        messageLabels={{ formatRevisionTime: String }}
      />
    );
    await user.click(button('Revision history'));
    const history = screen.getByRole('dialog');
    for (const version of [...question.revisions, question]) {
      expect(history).toHaveTextContent(version.text);
    }
    expect(history).toHaveTextContent('Pizza?');
    expect(history).toHaveTextContent(question.time);
    await user.keyboard('{Escape}');
    await user.click(button('Review changes'));
    const review = screen.getByRole('dialog');
    expect(review).toHaveTextContent(reply.time);
    expect(review).toHaveTextContent('Reconfirmed');
    expect(review).toHaveTextContent(
      new Date(reconfirmation.time).toISOString()
    );
  });

  it('reviews rich reply text without exposing thinking or running plugins', async () => {
    const user = userEvent.setup();
    const rich = {
      ...reply,
      text: undefined,
      content: [
        { type: 'thinking' as const, text: 'private reasoning' },
        { type: 'text' as const, text: 'Of course!' },
      ],
    };
    render(
      <SuperChat conversation={{ ...conversation, thread: [question, rich] }} />
    );
    await user.click(button('Review changes'));
    const review = screen.getByRole('dialog');
    expect(review).toHaveTextContent('Of course!');
    expect(review).not.toHaveTextContent('private reasoning');
  });

  it('serializes inline saves across edits and keeps failures on the version submitted', async () => {
    const user = userEvent.setup();
    let rejectSave!: (error: Error) => void;
    const save = vi.fn().mockImplementationOnce(
      () =>
        new Promise<void>((_, reject) => {
          rejectSave = reject;
        })
    );
    const props = { currentParticipantId: 'sam', onMessageReconfirmed: save };
    const { rerender } = render(
      <SuperChat conversation={conversation} {...props} />
    );
    expect(screen.queryByRole('button', { name: /Reconfirm all/ })).toBeNull();
    const confirm = button('Reconfirm');
    await user.click(confirm);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(confirm).toBeDisabled();
    await user.click(confirm);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(reply.id, {
      conversation,
      replyVersion: reply.time,
      edits: reviewedEdits,
    });
    const newer = applyMessageEdit(question, 'Pizza?', '2026-12-15T18:13:50Z');
    rerender(
      <SuperChat
        conversation={{ ...conversation, thread: [newer, reply] }}
        {...props}
      />
    );
    expect(button('Reconfirm')).toBeDisabled();
    await user.click(button('Reconfirm'));
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => rejectSave(new Error('offline')));
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(button('Reconfirm'));
    expect(save).toHaveBeenLastCalledWith(
      reply.id,
      expect.objectContaining({
        edits: [{ messageId: question.id, editedAt: newer.editedAt }],
      })
    );
  });

  it('reconfirms only my tentative replies and lets me retry a partial failure', async () => {
    const user = userEvent.setup();
    const another = { ...reply, id: 'another', text: 'I can drive.' };
    const confirmed = { ...reply, reconfirmation };
    let rejectSave!: (error: Error) => void;
    const save = vi.fn((id: string) => {
      if (id === another.id) {
        return new Promise<void>((_, reject) => {
          rejectSave = reject;
        });
      }
    });
    const panel = (first: typeof reply) => (
      <SuperChat
        conversation={{
          ...conversation,
          thread: [
            question,
            first,
            another,
            { ...confirmed, id: 'done' },
            { ...reply, id: 'other', participantId: 'alice' },
            { ...reply, id: 'later', time: '2026-12-15T18:14:00Z' },
          ],
        }}
        currentParticipantId="sam"
        onMessageReconfirmed={save}
      />
    );
    const { rerender } = render(panel(reply));
    expect(screen.getAllByRole('button', { name: 'Reconfirm' })).toHaveLength(
      2
    );
    const bulk = button('Reconfirm all (2)');
    await user.click(bulk);
    expect(bulk).toHaveAttribute('aria-disabled', 'true');
    await user.click(bulk);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.calls.map(([id]) => id).sort()).toEqual([
      'another',
      'answer',
    ]);
    rerender(panel(confirmed));
    expect(screen.queryByRole('button', { name: /Reconfirm all/ })).toBeNull();
    await act(async () => rejectSave(new Error('offline')));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    save.mockResolvedValueOnce(undefined);
    await user.click(button('Reconfirm'));
    expect(save).toHaveBeenCalledTimes(3);
    expect(save).toHaveBeenLastCalledWith(
      another.id,
      expect.objectContaining({
        replyVersion: another.time,
        edits: reviewedEdits,
      })
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('leaves an open reply draft out of bulk confirmation until Cancel', async () => {
    const user = userEvent.setup();
    const save = vi.fn();
    const thread = [
      question,
      reply,
      { ...reply, id: 'b' },
      { ...reply, id: 'c' },
    ];
    render(
      <SuperChat
        conversation={{ ...conversation, thread }}
        currentParticipantId="sam"
        onMessageEdited={vi.fn()}
        onMessageReconfirmed={save}
      />
    );
    expect(button('Reconfirm all (3)')).toBeEnabled();
    await startReplyEdit(user);
    await user.click(button('Reconfirm all (2)'));
    expect(save.mock.calls.map(([id]) => id).sort()).toEqual(['b', 'c']);
    await user.click(button('Cancel'));
    expect(button('Reconfirm all (3)')).toBeEnabled();
  });

  it('reconfirms an edited reply against only the versions shown when editing began', async () => {
    const user = userEvent.setup();
    const edit = vi.fn();
    const panel = (thread: SuperChatConversation['thread']) => (
      <SuperChat
        conversation={{ ...conversation, thread }}
        currentParticipantId="sam"
        onMessageEdited={edit}
      />
    );
    const { rerender } = render(panel(conversation.thread));
    const row = await startReplyEdit(user);
    await user.type(
      screen.getByRole('textbox', { name: 'Edit message' }),
      ', please'
    );
    const newer = applyMessageEdit(question, 'Pizza?', '2026-12-15T18:13:50Z');
    rerender(panel([newer, reply]));
    await user.click(button('Save'));
    expect(edit).toHaveBeenCalledWith(
      reply.id,
      'yes, please',
      expect.objectContaining({
        reconfirmEdits: reviewedEdits,
      })
    );
    const [, text, meta] = edit.mock.calls[0];
    const updated = applyMessageEdit(reply, text, '2026-12-15T18:13:55Z', meta);
    rerender(panel([question, updated]));
    expect(row).toHaveTextContent('Reconfirmed');
    rerender(panel([newer, updated]));
    expect(row).toHaveTextContent('Sent before an edit');
  });

  it('blocks confirmation if the source changes while the review is open', async () => {
    const user = userEvent.setup();
    const save = vi.fn();
    const props = { currentParticipantId: 'sam', onMessageReconfirmed: save };
    const { rerender } = render(
      <SuperChat conversation={conversation} {...props} />
    );
    await user.click(button('Review changes'));
    const edited = applyMessageEdit(question, 'Pizza?', '2026-12-15T18:13:55Z');
    rerender(
      <SuperChat
        conversation={{ ...conversation, thread: [edited, reply] }}
        {...props}
      />
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(button('Reconfirm reply')).toBeDisabled();
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    {
      currentParticipantId: 'sam',
      readOnly: true,
      onMessageReconfirmed: vi.fn(),
    },
    { currentParticipantId: 'alice', onMessageReconfirmed: vi.fn() },
    { currentParticipantId: 'sam' },
  ])(
    'allows review without granting a confirmation action (%#)',
    async (props) => {
      const user = userEvent.setup();
      render(<SuperChat conversation={conversation} {...props} />);
      expect(screen.queryByRole('button', { name: 'Reconfirm' })).toBeNull();
      await user.click(button('Review changes'));
      expect(screen.getByRole('dialog')).toHaveTextContent(question.text);
      expect(
        screen.queryByRole('button', { name: 'Reconfirm reply' })
      ).toBeNull();
    }
  );

  it('flags the same reply in a newest-first virtualized thread', () => {
    mockThreadViewport();
    render(<SuperChat conversation={conversation} order="desc" virtualized />);
    const [answer, original] = screen.getAllByRole('article');
    expect(answer).toHaveTextContent('Sent before an edit');
    expect(original).not.toHaveTextContent('Sent before an edit');
  });

  it('offers Retry above a virtualized thread when only an offscreen reply failed', async () => {
    mockThreadViewport();
    const user = userEvent.setup();
    const save = vi.fn(async (id: string) => {
      if (id === reply.id) throw new Error('offline');
    });
    const latest = { ...reply, id: 'latest', text: 'I can drive.' };
    const preceding = [
      question,
      reply,
      ...Array.from({ length: 40 }, (_, i) => ({
        ...reply,
        id: String(i),
        type: 'system' as const,
        text: 'Notice',
      })),
    ];
    const panel = (last: SuperChatMessage) => (
      <SuperChat
        conversation={{ ...conversation, thread: [...preceding, last] }}
        currentParticipantId="sam"
        order="desc"
        virtualized
        onMessageReconfirmed={save}
      />
    );
    const { rerender } = render(panel(latest));
    expect(screen.queryByText(reply.text)).toBeNull();
    expect(screen.getByText('I can drive.')).toBeInTheDocument();
    await user.click(button('Reconfirm all (2)'));
    expect(save.mock.calls.map(([id]) => id).sort()).toEqual([
      'answer',
      'latest',
    ]);
    rerender(panel({ ...latest, reconfirmation }));
    expect(screen.queryByText(reply.text)).toBeNull();
    expect(
      screen.getByText('Some replies couldn’t be reconfirmed.')
    ).toHaveAttribute('role', 'status');
    save.mockResolvedValueOnce(undefined);
    const retry = button('Retry');
    expect(screen.getByRole('log')).not.toContainElement(retry);
    await user.click(retry);
    expect(save).toHaveBeenCalledTimes(3);
    expect(save).toHaveBeenLastCalledWith(reply.id, expect.anything());
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});
