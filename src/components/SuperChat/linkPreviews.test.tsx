import { useState } from 'react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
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
      mode: 'text',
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

describe('SuperChat preview choices', () => {
  const page = 'https://www.enterprisehealth.com';
  const image = new Blob(['thumbnail'], { type: 'image/png' });
  const preview = {
    title: 'Enterprise Health',
    imageAlt: 'Enterprise Health logo',
    image,
  };
  const input = () => screen.getByLabelText('Message');
  const choice = () => screen.getByRole('combobox', { name: 'Link preview' });
  const change = (value: string) =>
    fireEvent.change(input(), { target: { value } });

  it.each(['url', 'image'] as const)(
    'honors the %s choice when GFM turns a bare www address into a link',
    async (mode) => {
      const user = userEvent.setup();
      const resolve = vi.fn(async () => preview);
      function Room() {
        const [thread, setThread] = useState<SuperChatMessage[]>([]);
        return (
          <SuperChat
            conversation={conversation(...thread)}
            currentParticipantId="me"
            resolveLinkPreview={resolve}
            onMessageSent={(text, { linkPreviewMode }) =>
              setThread([{ ...message, text, linkPreviewMode }])
            }
          />
        );
      }
      render(<Room />);
      const address = 'WWW.example.org/guide';
      change(`Read (${address}).`);
      await user.selectOptions(choice(), mode);
      expect(resolve).not.toHaveBeenCalled();
      await user.click(screen.getByLabelText('Send message'));
      const href = `http://${address}`;
      expect(link(address)).toHaveAttribute('href', href);
      if (mode === 'url') expect(resolve).not.toHaveBeenCalled();
      else {
        await screen.findByText(preview.title);
        expect(resolve).toHaveBeenCalledExactlyOnceWith(
          href,
          expect.objectContaining({ mode })
        );
      }
    }
  );

  it('ignores www inside a word, an email address or inline code', () => {
    render(panel(vi.fn()));
    for (const text of [
      'mywww.example.org',
      'sam@www.example.org',
      'www.sam@example.org',
      '`www.example.org`',
    ]) {
      change(text);
      expect(screen.queryByLabelText('Link preview')).toBeNull();
    }
  });

  it('keeps the host controls and sends the selected mode without looking up a draft', async () => {
    const user = userEvent.setup();
    const resolve = vi.fn(async () => preview);
    const sent = vi.fn();
    render(
      <SuperChat
        conversation={conversation()}
        currentParticipantId="me"
        resolveLinkPreview={resolve}
        onMessageSent={sent}
        composerProps={{
          leadingSlot: <button type="button">Host action</button>,
        }}
      />
    );
    const hostAction = screen.getByRole('button', { name: 'Host action' });
    change('Visit us');
    expect(screen.queryByLabelText('Link preview')).toBeNull();
    for (const mode of ['image', 'url', 'text']) {
      change(page);
      expect(choice()).toHaveValue('text');
      expect(hostAction).toBeVisible();
      await user.selectOptions(choice(), mode);
      change('See ' + page);
      expect(choice()).toHaveValue(mode);
      await user.click(screen.getByLabelText('Send message'));
      expect(sent).toHaveBeenLastCalledWith(
        'See ' + page,
        expect.objectContaining({ linkPreviewMode: mode })
      );
      expect(screen.queryByLabelText('Link preview')).toBeNull();
    }
    expect(resolve).not.toHaveBeenCalled();
  });

  it('restores the choice after a failed send and resets it when switching Inbox conversations', async () => {
    const user = userEvent.setup();
    const resolve = vi.fn(async () => preview);
    const sent = vi.fn().mockRejectedValueOnce(new Error('Offline'));
    const inbox = (id: string) => (
      <SuperChatInbox
        conversations={[conversation(), { ...conversation(), id: 'second' }]}
        currentParticipantId="me"
        activeConversationId={id}
        showSidebar={false}
        resolveLinkPreview={resolve}
        onMessageSent={sent}
        messageLabels={{
          linkPreview: 'Vista previa del enlace',
          linkPreviewUrl: 'Solo la dirección del enlace',
        }}
      />
    );
    const { rerender } = render(inbox('room'));
    change('[Health](' + page + ')');
    const localized = () => screen.getByLabelText('Vista previa del enlace');
    await user.selectOptions(localized(), 'Solo la dirección del enlace');
    await user.click(screen.getByLabelText('Send message'));
    await waitFor(() => expect(localized()).toHaveValue('url'));
    expect(sent).toHaveBeenCalledExactlyOnceWith(
      '[Health](' + page + ')',
      expect.objectContaining({ linkPreviewMode: 'url' })
    );
    rerender(inbox('second'));
    expect(localized()).toHaveValue('text');
    expect(resolve).not.toHaveBeenCalled();
  });

  it('keeps the latest preview choice for a send waiting on an upload across an Inbox switch', async () => {
    const user = userEvent.setup();
    let finishUpload!: (result: unknown) => void;
    const uploadAttachment = vi.fn(
      () => new Promise<unknown>((resolve) => (finishUpload = resolve))
    );
    const resolve = vi.fn(async () => preview);
    const sent = vi.fn();
    const inbox = (id: string) => (
      <SuperChatInbox
        conversations={[conversation(), { ...conversation(), id: 'second' }]}
        currentParticipantId="me"
        activeConversationId={id}
        showSidebar={false}
        resolveLinkPreview={resolve}
        onMessageSent={sent}
        composerProps={{ uploadAttachment }}
      />
    );
    const { container, rerender } = render(inbox('room'));
    change(page);
    await user.upload(
      container.querySelector<HTMLInputElement>('input[type="file"]')!,
      new File(['report'], 'report.pdf', { type: 'application/pdf' })
    );
    await user.click(screen.getByLabelText('Send message'));
    expect(sent).not.toHaveBeenCalled();
    await user.selectOptions(choice(), 'url');
    rerender(inbox('second'));
    expect(choice()).toHaveValue('text');
    await user.selectOptions(choice(), 'image');
    await act(async () => finishUpload({ id: 'uploaded' }));
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
    expect(sent).toHaveBeenCalledWith(
      page,
      expect.objectContaining({
        conversation: expect.objectContaining({ id: 'room' }),
        linkPreviewMode: 'url',
      })
    );
    expect(resolve).not.toHaveBeenCalled();
  });

  it('skips URL-only requests, ignores images in text mode and releases image URLs on edits and unmount', async () => {
    const create = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValueOnce('blob:first')
      .mockReturnValueOnce('blob:second');
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    onTestFinished(() => {
      create.mockRestore();
      revoke.mockRestore();
    });
    const resolve = vi.fn<SuperChatLinkPreviewResolver>(async () => preview);
    const view = (
      linkPreviewMode: SuperChatMessage['linkPreviewMode'],
      text = page
    ) => panel(resolve, { ...message, text, linkPreviewMode });
    const { rerender, unmount } = render(view('url'));
    expect(link(page)).toBeInTheDocument();
    expect(resolve).not.toHaveBeenCalled();
    rerender(view('text'));
    expect(await screen.findByText(preview.title)).toBeVisible();
    expect(create).not.toHaveBeenCalled();
    rerender(view('image'));
    expect(await screen.findByAltText(preview.imageAlt)).toHaveAttribute(
      'src',
      'blob:first'
    );
    expect(resolve).toHaveBeenLastCalledWith(
      page,
      expect.objectContaining({ mode: 'image' })
    );
    expect(create).toHaveBeenCalledExactlyOnceWith(image);
    expect(cards()[0]).toHaveAttribute('href', page);
    rerender(view('image', second));
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:first');
    expect(await screen.findByAltText(preview.imageAlt)).toHaveAttribute(
      'src',
      'blob:second'
    );
    fireEvent.error(screen.getByAltText(preview.imageAlt));
    expect(screen.queryByAltText(preview.imageAlt)).toBeNull();
    expect(cards()[0]).toHaveTextContent(preview.title);
    unmount();
    expect(revoke).toHaveBeenCalledTimes(2);
    expect(revoke).toHaveBeenLastCalledWith('blob:second');
  });

  it('returns to URL only before a slow thumbnail finishes and drops its result', async () => {
    let finish!: (value: typeof preview) => void;
    const resolve = vi.fn<SuperChatLinkPreviewResolver>(
      () =>
        new Promise((done) => {
          finish = done;
        })
    );
    const { rerender } = render(
      panel(resolve, { ...message, linkPreviewMode: 'image' })
    );
    await waitFor(() => expect(resolve).toHaveBeenCalledTimes(1));
    rerender(panel(resolve, { ...message, linkPreviewMode: 'url' }));
    expect(resolve.mock.calls[0][1].signal.aborted).toBe(true);
    await act(async () => finish(preview));
    expect(cards()).toHaveLength(0);
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it('falls back to a text card for missing or unsupported image data', async () => {
    const resolve = vi
      .fn<SuperChatLinkPreviewResolver>()
      .mockResolvedValueOnce({ title: 'No image' })
      .mockResolvedValueOnce({
        title: 'Not a raster',
        image: new Blob(['<svg/>'], { type: 'image/svg+xml' }),
      });
    render(
      panel(
        resolve,
        { ...message, linkPreviewMode: 'image' },
        { ...message, id: 'm2', text: second, linkPreviewMode: 'image' }
      )
    );
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect(screen.getByText('No image')).toBeVisible();
    expect(screen.getByText('Not a raster')).toBeVisible();
    for (const card of cards()) expect(card.querySelector('img')).toBeNull();
  });
});
