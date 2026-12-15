import * as React from 'react';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SuperChat } from './SuperChat';
import { SuperChatInbox } from './SuperChatInbox';
import { applyMessageEdit } from './revisions';
import type { SuperChatConversation } from './types';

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
    expect(confirm).toBeDisabled();
    await act(async () => rejectSave(new Error('offline')));
    expect(within(review).getByRole('alert')).toBeInTheDocument();
    expect(confirm).toBeEnabled();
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
      await user.click(button('Review changes'));
      expect(screen.getByRole('dialog')).toHaveTextContent(question.text);
      expect(
        screen.queryByRole('button', { name: 'Reconfirm reply' })
      ).toBeNull();
    }
  );

  it('flags the same reply in a newest-first virtualized thread', () => {
    const height = vi
      .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
      .mockReturnValue(600);
    const width = vi
      .spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
      .mockReturnValue(600);
    try {
      render(
        <SuperChat conversation={conversation} order="desc" virtualized />
      );
      const [answer, original] = screen.getAllByRole('article');
      expect(answer).toHaveTextContent('Sent before an edit');
      expect(original).not.toHaveTextContent('Sent before an edit');
    } finally {
      height.mockRestore();
      width.mockRestore();
    }
  });
});
