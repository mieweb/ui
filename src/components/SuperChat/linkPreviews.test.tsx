import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { SuperChat } from './SuperChat';
import { SuperChatInbox } from './SuperChatInbox';
import type {
  SuperChatConversation,
  SuperChatMessage,
  SuperChatLinkPreviewResolver,
} from './types';

const url = 'https://docs.example.org/guide?q=chat#intro';
const second = 'https://other.example.org/page';
const message: SuperChatMessage = {
  id: 'm1',
  participantId: 'me',
  time: '2026-06-07T09:00:00Z',
  text: url,
};
const conversation = (
  ...thread: SuperChatMessage[]
): SuperChatConversation => ({
  id: 'room',
  title: 'Research',
  participants: [{ id: 'me', kind: 'human', name: 'Sam' }],
  thread,
});

function panel(
  resolveLinkPreview: SuperChatLinkPreviewResolver | undefined,
  ...thread: SuperChatMessage[]
) {
  return (
    <SuperChat
      conversation={conversation(...thread)}
      currentParticipantId="me"
      resolveLinkPreview={resolveLinkPreview}
    />
  );
}

const link = (name: string) => screen.getByRole('link', { name });
const cards = () =>
  document.querySelectorAll<HTMLAnchorElement>(
    'a[data-slot="superchat-link-preview"]'
  );

describe('SuperChat link previews', () => {
  it('keeps both original links and previews only the first with text-only metadata and the real host', async () => {
    const title = '<img src=x> Guide';
    const resolveLinkPreview = vi.fn(async () => ({
      title,
      description: 'Getting started',
      siteName: 'Another site',
    }));
    render(
      panel(resolveLinkPreview, {
        ...message,
        text: `[Guide](${url}) and ${second}`,
      })
    );
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(resolveLinkPreview).toHaveBeenCalledExactlyOnceWith(url, {
      messageId: message.id,
      signal: expect.any(AbortSignal),
    });
    const [card] = cards();
    expect(card).toHaveAttribute('href', url);
    expect(card).toHaveAttribute('target', '_blank');
    expect(card.relList.contains('noopener')).toBe(true);
    expect(card.relList.contains('noreferrer')).toBe(true);
    expect(card).toHaveTextContent('docs.example.org');
    expect(card).toHaveTextContent('Another site');
    expect(card).toHaveTextContent('Getting started');
    expect(card).toHaveTextContent(title);
    expect(card.querySelector('img')).toBeNull();
    expect(link('Guide')).toHaveAttribute('href', url);
    expect(link(second)).toHaveAttribute('href', second);
  });

  it('waits for a host and settled text, then keeps the same preview when another message arrives', async () => {
    const resolve = vi.fn(async () => ({ title: 'Guide' }));
    const { rerender } = render(panel(undefined, message));
    expect(link(url)).toHaveAttribute('href', url);
    expect(cards()).toHaveLength(0);
    for (const status of ['streaming', 'pending', 'error'] as const)
      rerender(panel(resolve, { ...message, status }));
    rerender(
      panel(resolve, { ...message, scheduledFor: '2027-01-02T12:00:00Z' })
    );
    expect(resolve).not.toHaveBeenCalled();
    rerender(panel(resolve, { ...message, status: 'complete' }));
    expect(await screen.findByText('Guide')).toBeInTheDocument();
    const reply = { ...message, id: 'm2', text: 'Thanks!' };
    rerender(panel(resolve, { ...message, status: 'complete' }, reply));
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it('previews only safe, explicitly marked custom links in the active inbox panel', async () => {
    const resolve = vi.fn(async () => ({ title: 'Guide' }));
    render(
      <SuperChatInbox
        conversations={[conversation({ ...message, text: 'See the manual' })]}
        currentParticipantId="me"
        defaultActiveConversationId="room"
        resolveLinkPreview={resolve}
        renderTextContent={() => (
          <>
            <a href="https://unmarked.example.org/">Unmarked</a>
            {[
              '/settings',
              'data:text/plain,hello',
              'https://name:password@example.org/',
              url,
            ].map((href) => (
              <a key={href} data-superchat-link="" href={href}>
                {href}
              </a>
            ))}
          </>
        )}
      />
    );
    expect(await screen.findByText('Guide')).toBeInTheDocument();
    expect(resolve).toHaveBeenCalledExactlyOnceWith(url, expect.anything());
  });

  it('skips code and tool arguments and leaves plain links usable on null or rejection', async () => {
    const resolve = vi
      .fn<SuperChatLinkPreviewResolver>()
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('Unavailable'));
    const blocks: SuperChatMessage = {
      ...message,
      id: 'blocks',
      text: '`https://inline.example.org/`',
      content: [
        { type: 'code', text: 'https://code.example.org/' },
        {
          type: 'tool_use',
          toolCall: {
            id: 'tool',
            toolName: 'read',
            status: 'success',
            startedAt: message.time,
            parameters: [
              {
                name: 'url',
                type: 'string',
                value: 'https://tool.example.org/',
              },
            ],
          },
        },
      ],
    };
    render(
      panel(resolve, blocks, message, { ...message, id: 'm2', text: second })
    );
    await waitFor(() =>
      expect(resolve.mock.calls.map(([href]) => href)).toEqual([url, second])
    );
    expect(cards()).toHaveLength(0);
    for (const href of [url, second])
      expect(link(href)).toHaveAttribute('href', href);
  });

  it('never sends the previous URL to a replacement resolver', async () => {
    const original = vi.fn(async () => ({ title: 'Previous' }));
    const next = vi.fn(async () => ({ title: 'New page' }));
    const { rerender } = render(panel(original, message));
    expect(await screen.findByText('Previous')).toBeInTheDocument();
    const href = 'https://new.example.org/';
    rerender(panel(next, { ...message, text: href }));
    expect(await screen.findByText('New page')).toBeInTheDocument();
    expect(next).toHaveBeenCalledExactlyOnceWith(href, expect.anything());
    expect(screen.queryByText('Previous')).toBeNull();
  });

  it('aborts the old URL on edit and ignores its result even if the host finishes late', async () => {
    let finish!: (preview: { title: string }) => void;
    const old = new Promise<{ title: string }>((resolve) => {
      finish = resolve;
    });
    const resolve = vi
      .fn<SuperChatLinkPreviewResolver>()
      .mockReturnValueOnce(old)
      .mockResolvedValueOnce({ title: 'Revised' });
    const { rerender } = render(panel(resolve, message));
    await waitFor(() => expect(resolve).toHaveBeenCalledTimes(1));
    const { signal } = resolve.mock.calls[0][1];
    expect(signal.aborted).toBe(false);
    const next = 'https://updated.example.org/';
    rerender(
      panel(resolve, {
        ...message,
        text: next,
        editedAt: '2026-06-07T09:01:00Z',
      })
    );
    expect(signal.aborted).toBe(true);
    expect(await screen.findByText('Revised')).toBeInTheDocument();
    await act(async () => finish({ title: 'Stale' }));
    expect(screen.queryByText('Stale')).toBeNull();
    expect(cards()[0]).toHaveAttribute('href', next);
    rerender(panel(resolve, { ...message, text: 'Link removed' }));
    expect(cards()).toHaveLength(0);
  });
});
