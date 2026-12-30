import * as React from 'react';
import { describe, it, expect, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { createMarkdownRenderer } from './render/createMarkdownRenderer';
import { createCodePlugin } from './plugins/code';
import { createGenUIPlugin } from './plugins/genui';
import {
  createMermaidPlugin,
  normalizeMermaidSource,
  renderMermaidWithRecovery,
} from './plugins/mermaid';
import { createImagePlugin } from './plugins/image';
import {
  createAttachmentPlugin,
  attachmentMarkdown,
} from './plugins/attachment';
import { attachmentCache } from './render/attachmentCache';
import { createNitroTablePlugin } from './plugins/nitroTable';
import { SuperChat } from './SuperChat';
import { SuperChatConversations } from './SuperChatConversations';
import { SuperChatInbox } from './SuperChatInbox';
import { MotionProvider } from '../../motion/MotionProvider';
import type {
  GenUIRegistry,
  GenUIWidgetProps,
  SuperChatComposerHandle,
  SuperChatConversation,
} from './index';

function renderText(node: React.ReactNode) {
  return render(<div>{node}</div>);
}

describe('createMarkdownRenderer', () => {
  it('renders GFM markdown (bold + lists)', () => {
    const r = createMarkdownRenderer();
    renderText(
      r('**bold** and\n\n- one\n- two', {
        messageId: 'm1',
        streaming: false,
        role: 'assistant',
      })
    );
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(screen.getByText('one')).toBeInTheDocument();
    expect(screen.getByText('two')).toBeInTheDocument();
  });

  it('preserves single newlines as hard line breaks', () => {
    const r = createMarkdownRenderer();
    const { container } = renderText(
      r('another\none\nthere', {
        messageId: 'm1',
        streaming: false,
        role: 'user',
      })
    );
    // Three lines separated by two <br> elements (newlines preserved).
    expect(container.querySelectorAll('br')).toHaveLength(2);
    expect(container.querySelector('p')?.textContent).toBe(
      'another\none\nthere'
    );
  });

  it('sanitizes untrusted HTML / script by default', () => {
    const r = createMarkdownRenderer();
    const { container } = renderText(
      r('hi <img src=x onerror="alert(1)"> <script>alert(2)</script>', {
        messageId: 'm2',
        streaming: false,
        role: 'assistant',
      })
    );
    expect(container.querySelector('script')).toBeNull();
    // react-markdown does not render raw HTML, so no <img> sink survives at all.
    expect(container.querySelector('img')).toBeNull();
  });

  it('renders inline data: image URLs when the image plugin is enabled', () => {
    const r = createMarkdownRenderer({ plugins: [createImagePlugin()] });
    const dataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const { container } = renderText(
      r(`![shot](${dataUrl})`, {
        messageId: 'mimg',
        streaming: false,
        role: 'assistant',
      })
    );
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe(dataUrl);
  });

  it('keeps syntax-highlight token classes through sanitization (code plugin)', () => {
    const r = createMarkdownRenderer({ plugins: [createCodePlugin()] });
    const { container } = renderText(
      r('```js\nconst x = 1;\n```', {
        messageId: 'm3',
        streaming: false,
        role: 'assistant',
      })
    );
    expect(
      container.querySelector('code.hljs, code[class*="language-"]')
    ).not.toBeNull();
  });

  it('styles each core/GFM markdown element', () => {
    const r = createMarkdownRenderer();
    const md = [
      '# H1',
      '## H2',
      '### H3',
      '',
      'Para with **bold**, _italic_, ~~strike~~, `inline`, and [link](https://example.com).',
      '',
      '> A quote',
      '',
      '- bullet one',
      '- bullet two',
      '',
      '1. step one',
      '2. step two',
      '',
      '| Code | Desc |',
      '| --- | --- |',
      '| 93000 | ECG |',
      '',
      '---',
    ].join('\n');
    const { container } = renderText(
      r(md, { messageId: 'm-md', streaming: false, role: 'assistant' })
    );

    // Headings render with a distinct size/weight class (preflight would
    // otherwise flatten them to body text).
    const h1 = container.querySelector('h1');
    const h2 = container.querySelector('h2');
    const h3 = container.querySelector('h3');
    expect(h1?.textContent).toBe('H1');
    expect(h1?.className).toContain('font-semibold');
    expect(h2?.className).toContain('text-lg');
    expect(h3?.className).toContain('text-base');

    // Inline emphasis.
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(screen.getByText('italic').tagName).toBe('EM');
    expect(screen.getByText('strike').tagName).toBe('DEL');
    expect(screen.getByText('inline').tagName).toBe('CODE');

    // Link opens safely in a new tab.
    const link = screen.getByRole('link', { name: 'link' });
    expect(link).toHaveAttribute('href', 'https://example.com');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));

    // Blockquote.
    expect(container.querySelector('blockquote')?.textContent).toContain(
      'A quote'
    );

    // Unordered list shows disc markers; ordered list shows decimals.
    const ul = container.querySelector('ul');
    const ol = container.querySelector('ol');
    expect(ul?.className).toContain('list-disc');
    expect(ul?.querySelectorAll('li')).toHaveLength(2);
    expect(ol?.className).toContain('list-decimal');
    expect(ol?.querySelectorAll('li')).toHaveLength(2);

    // GFM table.
    expect(container.querySelector('table')).not.toBeNull();
    expect(screen.getByText('Code').tagName).toBe('TH');
    expect(screen.getByText('93000').tagName).toBe('TD');

    // Horizontal rule.
    expect(container.querySelector('hr')).not.toBeNull();
  });
});

describe('GenUI plugin', () => {
  const KpiCard = ({
    data,
  }: GenUIWidgetProps<{ label: string; value: string }>) => (
    <div data-testid="kpi">
      {data.label}: {data.value}
    </div>
  );
  const registry: GenUIRegistry = {
    kpi_card: {
      component: () =>
        Promise.resolve({
          default: KpiCard as React.ComponentType<GenUIWidgetProps>,
        }),
      prefetch: 'eager',
    },
  };

  it('renders a registered widget from a fenced genui block', async () => {
    const r = createMarkdownRenderer({
      plugins: [createGenUIPlugin(registry)],
    });
    renderText(
      r(
        '```genui\n{ "widget": "kpi_card", "props": { "label": "Risk", "value": "High" } }\n```',
        {
          messageId: 'm4',
          streaming: false,
          role: 'assistant',
        }
      )
    );
    await waitFor(() =>
      expect(screen.getByTestId('kpi')).toHaveTextContent('Risk: High')
    );
  });

  it('falls back to an inert block for unknown widgets', () => {
    const r = createMarkdownRenderer({
      plugins: [createGenUIPlugin(registry)],
    });
    const { container } = renderText(
      r('```genui\n{ "widget": "nope", "props": {} }\n```', {
        messageId: 'm5',
        streaming: false,
        role: 'assistant',
      })
    );
    expect(
      container.querySelector('[data-slot="superchat-genui-fallback"]')
    ).not.toBeNull();
  });

  it('falls back to an inert block for malformed JSON once streaming is complete', () => {
    const r = createMarkdownRenderer({
      plugins: [createGenUIPlugin(registry)],
    });
    const { container } = renderText(
      r('```genui\n{ "widget": "kpi_card", "props": { "label": "Risk" \n```', {
        messageId: 'm6',
        streaming: false,
        role: 'assistant',
      })
    );
    expect(
      container.querySelector('[data-slot="superchat-genui-fallback"]')
    ).not.toBeNull();
  });
});

describe('mermaid plugin', () => {
  it('shows a pending card while the message is still streaming', () => {
    const r = createMarkdownRenderer({ plugins: [createMermaidPlugin()] });
    const { container } = renderText(
      r('```mermaid\ngraph TD; A-->B;\n```', {
        messageId: 'mm1',
        streaming: true,
        role: 'assistant',
      })
    );
    expect(
      container.querySelector('[data-slot="superchat-mermaid-pending"]')
    ).not.toBeNull();
  });

  it('falls back for an empty mermaid block once streaming is complete', () => {
    const r = createMarkdownRenderer({ plugins: [createMermaidPlugin()] });
    const { container } = renderText(
      r('```mermaid\n\n```', {
        messageId: 'mm2',
        streaming: false,
        role: 'assistant',
      })
    );
    expect(
      container.querySelector('[data-slot="superchat-mermaid-fallback"]')
    ).not.toBeNull();
  });
});

describe('normalizeMermaidSource', () => {
  it('preserves %%{init}%% directives and %% comments above the declaration', () => {
    const source = [
      '%%{init: {"theme":"dark"} }%%',
      '%% a leading comment',
      'graph TD; A-->B;',
    ].join('\n');
    const out = normalizeMermaidSource(source);
    expect(out).toBe(source);
  });

  it('drops leading prose but keeps directives when both are present', () => {
    const source = [
      'Here is a diagram:',
      '%%{init: {"theme":"dark"} }%%',
      'graph TD; A-->B;',
    ].join('\n');
    expect(normalizeMermaidSource(source)).toBe(
      '%%{init: {"theme":"dark"} }%%\ngraph TD; A-->B;'
    );
  });

  it('strips nested code-fence lines of any language, not just ```mermaid', () => {
    // Fence lines themselves are stripped; leftover prose between them is
    // trimmed by renderMermaidWithRecovery at render time.
    const source = ['```mermaid', 'graph TD; A-->B;', '```json', '```'].join(
      '\n'
    );
    expect(normalizeMermaidSource(source)).toBe('graph TD; A-->B;');
  });
});

describe('renderMermaidWithRecovery', () => {
  it('trims trailing prose lines until the diagram parses', async () => {
    // Fake mermaid: succeeds only when the source is exactly the diagram body.
    const valid = 'graph TD; A-->B;';
    const mermaid = {
      render: vi.fn(async (_id: string, source: string) => {
        if (source.trim() === valid) return { svg: '<svg/>' };
        throw new Error('parse error');
      }),
    } as unknown as typeof import('mermaid').default;

    const noisy = [valid, 'This is an explanation.', 'More prose.'].join('\n');
    const { svg } = await renderMermaidWithRecovery(mermaid, 'id-1', noisy);
    expect(svg).toBe('<svg/>');
  });

  it('rethrows non-Error rejections wrapped in an Error', async () => {
    const mermaid = {
      render: vi.fn(async () => {
        throw 'boom';
      }),
    } as unknown as typeof import('mermaid').default;

    await expect(
      renderMermaidWithRecovery(mermaid, 'id-2', 'graph TD; A-->B;')
    ).rejects.toBeInstanceOf(Error);
  });
});

describe('image plugin', () => {
  it('makes images click-to-zoom and opens a lightbox', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const r = createMarkdownRenderer({ plugins: [createImagePlugin()] });
    renderText(
      r('![ECG strip](https://example.com/ecg.png)', {
        messageId: 'img1',
        streaming: false,
        role: 'assistant',
      })
    );
    const trigger = screen.getByRole('button', {
      name: 'View image: ECG strip',
    });
    await user.click(trigger);
    expect(
      screen.getByRole('dialog', { name: /ECG strip/ })
    ).toBeInTheDocument();
  });
});

describe('attachment plugin', () => {
  it('renders a video player from an attachment block', async () => {
    const r = createMarkdownRenderer({ plugins: [createAttachmentPlugin()] });
    const { container } = renderText(
      r(
        attachmentMarkdown({
          id: 'att-v',
          type: 'video/mp4',
          name: 'clip.mp4',
          src: 'data:video/mp4;base64,AAAA',
        }),
        { messageId: 'att1', streaming: false, role: 'user' }
      )
    );
    await waitFor(() =>
      expect(container.querySelector('video')).toBeInTheDocument()
    );
    expect(container.querySelector('video')).toHaveAttribute(
      'src',
      'data:video/mp4;base64,AAAA'
    );
  });

  it('renders an audio player from an attachment block', async () => {
    const r = createMarkdownRenderer({ plugins: [createAttachmentPlugin()] });
    const { container } = renderText(
      r(
        attachmentMarkdown({
          id: 'att-a',
          type: 'audio/mpeg',
          name: 'song.mp3',
          src: 'data:audio/mpeg;base64,AAAA',
        }),
        { messageId: 'att2', streaming: false, role: 'user' }
      )
    );
    await waitFor(() =>
      expect(container.querySelector('audio')).toBeInTheDocument()
    );
    expect(screen.getByText('song.mp3')).toBeInTheDocument();
  });

  it('renders a pdf in an iframe with a download link', async () => {
    const r = createMarkdownRenderer({ plugins: [createAttachmentPlugin()] });
    const { container } = renderText(
      r(
        attachmentMarkdown({
          id: 'att-p',
          type: 'application/pdf',
          name: 'report.pdf',
          src: 'data:application/pdf;base64,AAAA',
        }),
        { messageId: 'att3', streaming: false, role: 'user' }
      )
    );
    await waitFor(() =>
      expect(container.querySelector('iframe')).toBeInTheDocument()
    );
    const link = screen.getByRole('link', { name: /Open/ });
    expect(link).toHaveAttribute('download', 'report.pdf');
  });

  it('renders a generic file as a download chip', async () => {
    const r = createMarkdownRenderer({ plugins: [createAttachmentPlugin()] });
    renderText(
      r(
        attachmentMarkdown({
          id: 'att-f',
          type: 'application/zip',
          name: 'bundle.zip',
          src: 'data:application/zip;base64,AAAA',
        }),
        { messageId: 'att4', streaming: false, role: 'user' }
      )
    );
    const link = await screen.findByRole('link', { name: /bundle\.zip/ });
    expect(link).toHaveAttribute('download', 'bundle.zip');
  });

  it('caches gracefully when IndexedDB is unavailable', async () => {
    expect(attachmentCache.isAvailable()).toBe(false);
    expect(
      await attachmentCache.put({
        id: 'x',
        name: 'n.txt',
        type: 'text/plain',
        dataUrl: 'data:text/plain;base64,QUJD',
      })
    ).toBe(false);
    expect(await attachmentCache.get('x')).toBeUndefined();
    expect(await attachmentCache.getObjectURL('x')).toBeUndefined();
    expect(await attachmentCache.usage()).toBe(0);
    // configure is a safe no-op even without a backing store.
    expect(() => attachmentCache.configure({ maxBytes: 1024 })).not.toThrow();
  });
});

describe('nitro-table plugin', () => {
  it('renders table data (degrading to an HTML table when datavis is absent)', async () => {
    const r = createMarkdownRenderer({ plugins: [createNitroTablePlugin()] });
    renderText(
      r('| Code | Description |\n| --- | --- |\n| 93000 | ECG, complete |', {
        messageId: 'tbl1',
        streaming: false,
        role: 'assistant',
      })
    );
    await waitFor(() => expect(screen.getByText('93000')).toBeInTheDocument());
    expect(screen.getByText('Description')).toBeInTheDocument();
  });
});

describe('SuperChat', () => {
  const conversation: SuperChatConversation = {
    id: 'c1',
    title: 'Intake',
    participants: [
      { id: 'u1', kind: 'human', name: 'Alice Reyes' },
      { id: 'a1', kind: 'agent', name: 'Triage Agent', color: '#2563eb' },
    ],
    thread: [
      {
        id: 'm1',
        participantId: 'u1',
        text: 'hello @Triage',
        time: '2026-06-07T09:00:00Z',
        mentions: ['a1'],
      },
      {
        id: 'm2',
        participantId: 'a1',
        text: '**hi** Alice',
        time: '2026-06-07T09:00:30Z',
      },
    ],
  };

  it.each([false, true])(
    'dismisses the keyboard from the thread (virtualized=%s)',
    (virtualized) => {
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          virtualized={virtualized}
        />
      );
      const input = screen.getByLabelText('Message');
      fireEvent.change(input, { target: { value: 'unsent' } });
      input.focus();
      const log = screen.getByRole('log', { name: 'Messages' });
      fireEvent.touchStart(log, { touches: [{ clientX: 20, clientY: 20 }] });
      fireEvent.touchMove(log, { touches: [{ clientX: 24, clientY: 80 }] });
      expect(input).not.toHaveFocus();
      expect(input).toHaveValue('unsent');
    }
  );

  it('renders participants and markdown messages', () => {
    render(
      <div style={{ height: 400 }}>
        <SuperChat conversation={conversation} currentParticipantId="u1" />
      </div>
    );
    expect(screen.getByText('Intake')).toBeInTheDocument();
    expect(screen.getAllByText('Triage Agent').length).toBeGreaterThan(0);
    expect(screen.getByText('hi').tagName).toBe('STRONG');
  });

  it("sets a message's text, author and time in their own direction, not the page's", () => {
    const { container } = render(
      <div dir="rtl">
        <SuperChat conversation={conversation} currentParticipantId="u1" />
      </div>
    );
    // "hi Alice." in an RTL page keeps its full stop at the end, and
    // "9:00 AM" doesn't read "AM 9:00".
    const text = screen.getByText('hi').closest('.prose');
    expect(text).toHaveAttribute('dir', 'auto');
    const meta = container.querySelector(
      '[data-slot="superchat-message-meta"]'
    )!;
    for (const part of meta.querySelectorAll('span:not([data-slot])'))
      expect(part).toHaveAttribute('dir', 'auto');
  });

  it('fires onMessageSent with detected mentions', async () => {
    const onMessageSent = vi.fn();
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        onMessageSent={onMessageSent}
      />
    );
    const input = screen.getByLabelText('Message');
    await user.type(input, 'ping @Triage Agent');
    await user.click(screen.getByLabelText('Send message'));
    expect(onMessageSent).toHaveBeenCalledWith(
      'ping @Triage Agent',
      expect.objectContaining({ mentions: ['a1'] })
    );
  });

  it('restores the typed text when onMessageSent throws', async () => {
    const onMessageSent = vi.fn(() => {
      throw new Error('backend down');
    });
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        onMessageSent={onMessageSent}
      />
    );
    const input = screen.getByLabelText('Message');
    await user.type(input, 'important note');
    await user.click(screen.getByLabelText('Send message'));
    // The composer clears optimistically; SuperChat restores the draft on
    // failure (MessageComposer parity — attachments are not restaged).
    await waitFor(() => expect(input).toHaveValue('important note'));
  });

  it('restores the typed text when an async onMessageSent rejects', async () => {
    const onMessageSent = vi.fn(() =>
      Promise.reject(new Error('backend down'))
    );
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        onMessageSent={onMessageSent}
      />
    );
    const input = screen.getByLabelText('Message');
    await user.type(input, 'important note');
    await user.click(screen.getByLabelText('Send message'));
    // The rejection is awaited (not a floating promise), so the draft is
    // restored just like a synchronous throw.
    await waitFor(() => expect(input).toHaveValue('important note'));
  });

  it('does not clobber newer input when a stale send fails', async () => {
    let rejectSend!: (reason: Error) => void;
    const onMessageSent = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectSend = reject;
        })
    );
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        onMessageSent={onMessageSent}
      />
    );
    const input = screen.getByLabelText('Message');
    await user.type(input, 'first message');
    await user.click(screen.getByLabelText('Send message'));
    // While the send is pending, the user starts a newer draft.
    await user.type(input, 'newer draft');
    rejectSend(new Error('backend down'));
    // The failed send must not overwrite the newer input.
    await waitFor(() => expect(onMessageSent).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(input).toHaveValue('newer draft');
  });

  it('takes a larger file when maxFileSize allows it, per file', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const { container } = render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        maxFileSize={(file) =>
          (file.type.startsWith('video/') ? 500 : 25) * 1024 * 1024
        }
      />
    );
    const fileInput = container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const video = new File(['x'], 'long.mp4', { type: 'video/mp4' });
    Object.defineProperty(video, 'size', { value: 400 * 1024 * 1024 });
    const photo = new File(['x'], 'huge.png', { type: 'image/png' });
    Object.defineProperty(photo, 'size', { value: 25 * 1024 * 1024 + 1 });
    await user.upload(fileInput, [video, photo]);
    await screen.findByLabelText('Remove long.mp4');
    expect(screen.queryByLabelText('Remove huge.png')).toBeNull();
  });

  it('rejects files over the 25 MiB cap', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const { container } = render(
      <SuperChat conversation={conversation} currentParticipantId="u1" />
    );
    const fileInput = container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const big = new File(['x'], 'huge.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 25 * 1024 * 1024 + 1 });
    const small = new File(['ok'], 'small.png', { type: 'image/png' });
    await user.upload(fileInput, [big, small]);
    // The in-cap file stages; the oversize one is rejected (old default cap).
    await screen.findByLabelText('Remove small.png');
    expect(screen.queryByLabelText('Remove huge.png')).toBeNull();
  });

  it('attaches a pasted image and sends it with the message', async () => {
    const onMessageSent = vi.fn();
    const { fireEvent } = await import('@testing-library/react');
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        onMessageSent={onMessageSent}
      />
    );
    const input = screen.getByLabelText('Message');
    const file = new File(['fake-bytes'], 'shot.png', { type: 'image/png' });
    // Browsers expose pasted files via `clipboardData.files`.
    fireEvent.paste(input, {
      clipboardData: {
        files: [file],
      },
    });
    // The pasted image shows up as a removable preview thumbnail.
    const remove = await screen.findByLabelText('Remove shot.png');
    expect(remove).toBeInTheDocument();
    await user.click(screen.getByLabelText('Send message'));
    // Sending converts attachments via FileReader, so the callback is async.
    await waitFor(() =>
      expect(onMessageSent).toHaveBeenCalledWith(
        '',
        expect.objectContaining({
          attachments: [
            expect.objectContaining({
              name: 'shot.png',
              type: 'image/png',
              dataUrl: expect.stringMatching(/^data:image\/png/),
            }),
          ],
        })
      )
    );
  });

  it('hands each attachment’s upload result to onMessageSent', async () => {
    const onMessageSent = vi.fn();
    const upload = vi.fn(async () => ({ id: 'v1' }));
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const { container } = render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        attachmentDataUrls={false}
        composerProps={{ uploadAttachment: upload }}
        onMessageSent={onMessageSent}
      />
    );
    const fileInput = container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const file = new File(['x'], 'clip.mp4', { type: 'video/mp4' });
    await user.upload(fileInput, file);
    expect(upload).toHaveBeenCalledTimes(1);
    await user.click(screen.getByLabelText('Send message'));
    await waitFor(() =>
      expect(onMessageSent).toHaveBeenCalledWith(
        '',
        expect.objectContaining({
          attachments: [
            expect.objectContaining({ file, result: { id: 'v1' } }),
          ],
        })
      )
    );
  });

  it('discards a pending capture when switching conversations', async () => {
    let finish!: (files: File[]) => void;
    const scanDocument = () =>
      new Promise<File[]>((resolve) => {
        finish = resolve;
      });
    const uploadAttachment = vi.fn(async () => ({ id: 'scan' }));
    const composerProps = {
      captureRibbon: {
        defaultMode: 'docked',
        actions: ['document'],
        scanDocument,
      },
      uploadAttachment,
    } as const;
    const { fireEvent } = await import('@testing-library/react');
    const { rerender } = render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        composerProps={composerProps}
      />
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Scan document' })
    );
    rerender(
      <SuperChat
        conversation={{ ...conversation, id: 'another' }}
        currentParticipantId="u1"
        composerProps={composerProps}
      />
    );
    await act(async () =>
      finish([new File(['scan'], 'late.jpg', { type: 'image/jpeg' })])
    );
    expect(uploadAttachment).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Remove late.jpg')).toBeNull();
    expect(screen.getByRole('button', { name: 'Scan document' })).toBeVisible();
  });

  it('restores uploaded attachments without re-uploading when onMessageSent rejects', async () => {
    const onMessageSent = vi.fn(() => Promise.reject(new Error('down')));
    const upload = vi.fn(async () => ({ id: 'v1' }));
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const { container } = render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        attachmentDataUrls={false}
        composerProps={{ uploadAttachment: upload }}
        onMessageSent={onMessageSent}
      />
    );
    const fileInput = container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    await user.upload(
      fileInput,
      new File(['x'], 'clip.mp4', { type: 'video/mp4' })
    );
    await user.click(screen.getByLabelText('Send message'));
    await waitFor(() => expect(onMessageSent).toHaveBeenCalledTimes(1));
    // Back in the composer as uploaded, not uploading again.
    expect(await screen.findByLabelText('Remove clip.mp4')).toBeInTheDocument();
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('attaches a file chosen via the + menu file picker and sends it', async () => {
    const onMessageSent = vi.fn();
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const { container } = render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        onMessageSent={onMessageSent}
      />
    );
    // Attaching now goes through the composer's `+` menu.
    await user.click(screen.getByLabelText('Add to message'));
    await user.click(screen.getByRole('menuitem', { name: 'Attach files' }));
    const fileInput = container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const file = new File(['fake-bytes'], 'picked.png', { type: 'image/png' });
    await user.upload(fileInput, file);
    const remove = await screen.findByLabelText('Remove picked.png');
    expect(remove).toBeInTheDocument();
    await user.click(screen.getByLabelText('Send message'));
    // Sending converts attachments via FileReader, so the callback is async.
    await waitFor(() =>
      expect(onMessageSent).toHaveBeenCalledWith(
        '',
        expect.objectContaining({
          attachments: [
            expect.objectContaining({
              name: 'picked.png',
              type: 'image/png',
              dataUrl: expect.stringMatching(/^data:image\/png/),
              file,
            }),
          ],
        })
      )
    );
  });

  it('hands over only the file when attachmentDataUrls is off', async () => {
    const onMessageSent = vi.fn();
    const readAsDataURL = vi.spyOn(
      window.FileReader.prototype,
      'readAsDataURL'
    );
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const { container } = render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        attachmentDataUrls={false}
        onMessageSent={onMessageSent}
      />
    );
    const fileInput = container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const file = new File(['fake-bytes'], 'clip.mp4', { type: 'video/mp4' });
    await user.upload(fileInput, file);
    await screen.findByLabelText('Remove clip.mp4');
    await user.click(screen.getByLabelText('Send message'));
    await waitFor(() =>
      expect(onMessageSent).toHaveBeenCalledWith(
        '',
        expect.objectContaining({
          attachments: [
            expect.objectContaining({
              name: 'clip.mp4',
              type: 'video/mp4',
              dataUrl: '',
              file,
            }),
          ],
        })
      )
    );
    // Never read into memory as base64.
    expect(readAsDataURL).not.toHaveBeenCalled();
    readAsDataURL.mockRestore();
  });

  it('attaches a non-image file (pdf) with an icon preview', async () => {
    const onMessageSent = vi.fn();
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const { container } = render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        onMessageSent={onMessageSent}
      />
    );
    const fileInput = container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const file = new File(['%PDF-1.4'], 'report.pdf', {
      type: 'application/pdf',
    });
    await user.upload(fileInput, file);
    // Non-image attachments show a labelled chip (no broken <img> preview).
    const remove = await screen.findByLabelText('Remove report.pdf');
    expect(remove).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'report.pdf' })).toBeNull();
    await user.click(screen.getByLabelText('Send message'));
    // Sending converts attachments via FileReader, so the callback is async.
    await waitFor(() =>
      expect(onMessageSent).toHaveBeenCalledWith(
        '',
        expect.objectContaining({
          attachments: [
            expect.objectContaining({
              name: 'report.pdf',
              type: 'application/pdf',
            }),
          ],
        })
      )
    );
  });

  it("puts a message's actions beside its bubble, not under the avatar", () => {
    const { container } = render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        onMessageEdited={() => {}}
      />
    );
    const gutter = container.querySelector(
      '[data-slot="superchat-message-gutter"]'
    )!;
    expect(gutter.querySelector('button')).toBeNull();
    const slot = container.querySelector(
      '[data-slot="superchat-message-actions-slot"]'
    )!;
    const bubble = slot.parentElement?.querySelector(
      '[data-slot="superchat-bubble"]'
    );
    expect(bubble).toBeTruthy();
    // On the outer side, by the avatar: first in the row, which runs the
    // author's way.
    expect(
      slot.compareDocumentPosition(bubble!) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      within(slot as HTMLElement).getAllByRole('button').length
    ).toBeGreaterThan(0);
  });

  it('restricts the file picker to acceptedFileTypes', async () => {
    const onMessageSent = vi.fn();
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const { container } = render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        acceptedFileTypes={['image']}
        onMessageSent={onMessageSent}
      />
    );
    const fileInput = container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    expect(fileInput.accept).toBe(
      'image/jpeg,image/png,image/gif,image/webp,image/avif'
    );
    // A disallowed type (audio) is ignored — no preview chip appears.
    const file = new File(['id3'], 'song.mp3', { type: 'audio/mpeg' });
    await user.upload(fileInput, file);
    expect(screen.queryByLabelText('Remove song.mp3')).toBeNull();
  });

  it('refuses a HEIC photo and a file over maxFileSize, and says why', async () => {
    const onComposerError = vi.fn();
    const { default: userEvent } = await import('@testing-library/user-event');
    // Past the picker's own filter, as a drop or a paste would be.
    const user = userEvent.setup({ applyAccept: false });
    const { container } = render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        acceptedFileTypes={['image', 'document']}
        maxFileSize={1000}
        onComposerError={onComposerError}
      />
    );
    const fileInput = container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    expect(fileInput.accept).toContain('.docx');
    await user.upload(fileInput, [
      new File(['x'], 'IMG_0001.HEIC', { type: 'image/heic' }),
      new File(['x'.repeat(2000)], 'big.png', { type: 'image/png' }),
      new File(['x'], 'notes.docx', {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }),
    ]);
    expect(onComposerError).toHaveBeenCalledWith(
      expect.stringContaining('IMG_0001.HEIC'),
      expect.objectContaining({ reason: 'file-type' })
    );
    expect(onComposerError).toHaveBeenCalledWith(
      expect.stringContaining('big.png'),
      expect.objectContaining({ reason: 'file-size' })
    );
    expect(screen.getByLabelText('Remove notes.docx')).toBeTruthy();
  });

  it('shows the send in progress, and a failed send puts the files back', async () => {
    let fail: (error: Error) => void = () => {};
    const onMessageSent = vi.fn(
      () => new Promise<void>((_, reject) => (fail = reject))
    );
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const { container } = render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        onMessageSent={onMessageSent}
      />
    );
    const fileInput = container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    await user.upload(
      fileInput,
      new File(['png'], 'shot.png', { type: 'image/png' })
    );
    await user.type(screen.getByLabelText('Message'), 'See this');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() => expect(onMessageSent).toHaveBeenCalled());
    expect(
      screen.getByRole('button', { name: 'Sending message…' })
    ).toBeTruthy();
    expect(screen.queryByLabelText('Remove shot.png')).toBeNull();
    await act(async () => fail(new Error('offline')));
    expect(await screen.findByLabelText('Remove shot.png')).toBeTruthy();
    expect(screen.getByLabelText('Message')).toHaveValue('See this');
  });

  it('does not detect mentions for system participants', async () => {
    const onMessageSent = vi.fn();
    const withSystem: SuperChatConversation = {
      ...conversation,
      participants: [
        ...conversation.participants,
        { id: 's1', kind: 'system', name: 'System' },
      ],
    };
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    render(
      <SuperChat
        conversation={withSystem}
        currentParticipantId="u1"
        onMessageSent={onMessageSent}
      />
    );
    const input = screen.getByLabelText('Message');
    await user.type(input, 'ping @System');
    await user.click(screen.getByLabelText('Send message'));
    expect(onMessageSent).toHaveBeenCalledWith(
      'ping @System',
      expect.objectContaining({ mentions: [] })
    );
  });

  it('disables the composer when readOnly', () => {
    render(
      <SuperChat
        conversation={conversation}
        currentParticipantId="u1"
        readOnly
      />
    );
    expect(screen.getByLabelText('Message')).toBeDisabled();
  });

  describe('composerProps', () => {
    it('overrides the placeholder and renders a leadingSlot button', () => {
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          composerProps={{
            placeholder: 'Post an update…',
            leadingSlot: <button type="button">Pulse video</button>,
          }}
        />
      );
      expect(screen.getByLabelText('Message')).toHaveAttribute(
        'placeholder',
        'Post an update…'
      );
      expect(
        screen.getByRole('button', { name: 'Pulse video' })
      ).toBeInTheDocument();
    });

    it('keeps sending through onMessageSent', async () => {
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      const onMessageSent = vi.fn();
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          onMessageSent={onMessageSent}
          composerProps={{ placeholder: 'Post an update…' }}
        />
      );
      await user.type(screen.getByLabelText('Message'), 'hi there');
      await user.click(screen.getByRole('button', { name: 'Send message' }));
      await waitFor(() =>
        expect(onMessageSent).toHaveBeenCalledWith(
          'hi there',
          expect.objectContaining({ conversation })
        )
      );
    });

    it('passes the chosen send option to onMessageSent', async () => {
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      const onMessageSent = vi.fn();
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          onMessageSent={onMessageSent}
          composerProps={{
            sendOptions: [{ id: 'later', label: 'Send later…' }],
          }}
        />
      );
      await user.type(screen.getByLabelText('Message'), 'tomorrow');
      await user.click(
        screen.getByRole('button', { name: 'More send options' })
      );
      await user.click(screen.getByRole('menuitem', { name: 'Send later…' }));
      await waitFor(() =>
        expect(onMessageSent).toHaveBeenCalledWith(
          'tomorrow',
          expect.objectContaining({ sendOption: 'later' })
        )
      );
    });

    it('turns @mentions off with an empty mentionOptions', async () => {
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          composerProps={{ mentionOptions: [] }}
        />
      );
      await user.type(screen.getByLabelText('Message'), 'hello @Tri');
      expect(
        screen.queryByRole('listbox', { name: 'Mention' })
      ).not.toBeInTheDocument();
    });

    it('resolves mentions by the token each host mentionOption inserts', async () => {
      const onMessageSent = vi.fn();
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          composerProps={{
            mentionOptions: [
              { id: 'u2', label: 'Alice Reyes', value: 'reviewer' },
              { id: 'team', label: 'Review Team' },
              { id: 'lead', label: 'Review Lead' },
            ],
          }}
          onMessageSent={onMessageSent}
        />
      );
      const text = 'cc @reviewer and @Review Team about @Triage Agent';
      await user.type(screen.getByLabelText('Message'), text);
      await user.click(screen.getByLabelText('Send message'));
      expect(onMessageSent).toHaveBeenCalledWith(
        text,
        expect.objectContaining({ mentions: ['u2', 'team'] })
      );
    });

    it('matches whole mention tokens only, longest first, in any script', async () => {
      const onMessageSent = vi.fn();
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      const send = async (text: string) => {
        onMessageSent.mockClear();
        await user.clear(screen.getByLabelText('Message'));
        await user.type(screen.getByLabelText('Message'), text);
        await user.click(screen.getByLabelText('Send message'));
        return onMessageSent.mock.calls[0][1].mentions;
      };
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          composerProps={{
            mentionOptions: [
              { id: 'john', label: 'John', value: 'john' },
              { id: 'johndoe', label: 'John Doe', value: 'john.doe' },
              {
                id: 'johnalias',
                label: 'John Doe (backup)',
                value: 'john.doe',
              },
              { id: 'li', label: '李', value: '李' },
              { id: 'liming', label: '李明', value: '李明' },
            ],
          }}
          onMessageSent={onMessageSent}
        />
      );
      expect(await send('ask @john.doe')).toEqual(['johndoe', 'johnalias']);
      expect(await send('thanks @john.')).toEqual(['john']);
      expect(await send('@john, @john.doe!')).toEqual([
        'john',
        'johndoe',
        'johnalias',
      ]);
      expect(await send('问 @李明')).toEqual(['liming']);
      expect(await send('问 @李，好')).toEqual(['li']);
      expect(await send('mail me@john.doe')).toEqual([]);
    });

    it('addresses the selected participant when two people share a first name', async () => {
      const onMessageSent = vi.fn();
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      render(
        <SuperChat
          conversation={{
            ...conversation,
            participants: [
              ...conversation.participants,
              { id: 'alex1', kind: 'human', name: 'Alex Smith' },
              { id: 'alex2', kind: 'human', name: 'Alex Jones' },
            ],
          }}
          currentParticipantId="u1"
          onMessageSent={onMessageSent}
        />
      );
      const input = screen.getByLabelText('Message');
      await user.type(input, 'hi @Alex');
      await user.click(screen.getByRole('option', { name: /Alex Jones/ }));
      expect(input).toHaveValue('hi @Alex Jones ');
      await user.click(screen.getByLabelText('Send message'));
      expect(onMessageSent).toHaveBeenCalledWith(
        'hi @Alex Jones',
        expect.objectContaining({ mentions: ['alex2'] })
      );

      await user.type(input, 'hi @Alex');
      await user.click(screen.getByLabelText('Send message'));
      expect(onMessageSent).toHaveBeenLastCalledWith(
        'hi @Alex',
        expect.objectContaining({ mentions: [] })
      );
    });

    it('keeps a read-only conversation disabled whatever composerProps says', () => {
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          readOnly
          composerProps={{ disabled: false }}
        />
      );
      expect(screen.getByLabelText('Message')).toBeDisabled();
    });

    it('sends no mentions with an empty mentionOptions', async () => {
      const onMessageSent = vi.fn();
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          composerProps={{ mentionOptions: [] }}
          onMessageSent={onMessageSent}
        />
      );
      await user.type(screen.getByLabelText('Message'), 'ping @Triage');
      await user.click(screen.getByLabelText('Send message'));
      expect(onMessageSent).toHaveBeenCalledWith(
        'ping @Triage',
        expect.objectContaining({ mentions: [] })
      );
    });

    it('reports the people picked from onMentionSearch, even outside the conversation', async () => {
      const onMessageSent = vi.fn();
      const onMentionSearch = vi.fn(() =>
        Promise.resolve([{ id: 'guest', label: 'Jordan Guest' }])
      );
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          composerProps={{ onMentionSearch }}
          onMessageSent={onMessageSent}
        />
      );
      await user.type(screen.getByLabelText('Message'), 'ask @jor');
      await user.click(
        await screen.findByRole('option', { name: /Jordan Guest/ })
      );
      await user.type(screen.getByLabelText('Message'), 'and @Triage Agent');
      await user.click(screen.getByLabelText('Send message'));
      expect(onMentionSearch).toHaveBeenCalledWith('jor');
      expect(onMessageSent).toHaveBeenCalledWith(
        'ask @Jordan Guest and @Triage Agent',
        expect.objectContaining({ mentions: ['guest'] })
      );
    });

    const peopleTrigger = {
      kind: 'colleague',
      char: '@',
      label: 'People',
      search: () => [],
      toHref: (id: string) => `/people/${id}`,
      fromHref: (href: string) => href.match(/^\/people\/(.+)/)?.[1] ?? null,
    };

    it('routes linked people by ID and includes tickets in the typed mentions', async () => {
      const onMessageSent = vi
        .fn()
        .mockRejectedValueOnce(new Error('Try again'))
        .mockResolvedValueOnce(undefined);
      const triggers = [
        peopleTrigger,
        {
          kind: 'ticket',
          char: '#',
          label: 'Tickets',
          search: () => [],
          toHref: (id: string) => `/tickets/${id}`,
          fromHref: (href: string) =>
            href.match(/^\/tickets\/(.+)/)?.[1] ?? null,
        },
      ];
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          composerProps={{ triggers }}
          onMessageSent={onMessageSent}
        />
      );

      const input = screen.getByLabelText('Message');
      const send = screen.getByLabelText('Send message');
      // Alice Reyes is also a participant (u1), but this link addresses a
      // different person with the same display name. Record IDs are per kind.
      const guest = '[@Alice Reyes](/people/42)';
      const issue = '[Training for @Alice Reyes](/tickets/42)';
      const text = `@Triage Agent ask ${guest} and review ${issue}`;
      fireEvent.change(input, { target: { value: text } });
      fireEvent.click(send);
      await waitFor(() => expect(onMessageSent).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(input).toHaveValue(text));
      const first = onMessageSent.mock.calls[0][1];
      expect([...first.mentions].sort()).toEqual(['42', 'a1']);
      expect(first.mentionRecords).toHaveLength(3);
      expect(first.mentionRecords).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: 'a1', label: 'Triage Agent' }),
          expect.objectContaining({
            kind: 'colleague',
            id: '42',
            href: '/people/42',
          }),
          expect.objectContaining({
            kind: 'ticket',
            id: '42',
            href: '/tickets/42',
          }),
        ])
      );

      // Removing the person from the restored draft leaves a ticket mention
      // whose title contains a participant name but has no recipient.
      fireEvent.change(input, { target: { value: issue } });
      fireEvent.click(send);
      await waitFor(() => expect(onMessageSent).toHaveBeenCalledTimes(2));
      expect(onMessageSent).toHaveBeenLastCalledWith(
        issue,
        expect.objectContaining({
          mentions: [],
          mentionRecords: [
            expect.objectContaining({ kind: 'ticket', id: '42' }),
          ],
        })
      );
    });

    it('keeps the picked people when a failed send is retried', async () => {
      const onMessageSent = vi
        .fn()
        .mockRejectedValueOnce(new Error('backend down'))
        .mockResolvedValueOnce(undefined);
      const onMentionSearch = vi.fn(() =>
        Promise.resolve([{ id: 'guest', label: 'Jordan Guest' }])
      );
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          composerProps={{ onMentionSearch }}
          onMessageSent={onMessageSent}
        />
      );
      const input = screen.getByLabelText('Message');
      await user.type(input, 'ask @jor');
      await user.click(
        await screen.findByRole('option', { name: /Jordan Guest/ })
      );
      await user.click(screen.getByLabelText('Send message'));
      // The draft comes back after the failure; sending it again still
      // reports the person picked for it.
      await waitFor(() => expect(input).toHaveValue('ask @Jordan Guest'));
      await user.click(screen.getByLabelText('Send message'));

      await waitFor(() => expect(onMessageSent).toHaveBeenCalledTimes(2));
      expect(onMessageSent).toHaveBeenLastCalledWith(
        'ask @Jordan Guest',
        expect.objectContaining({ mentions: ['guest'] })
      );
    });

    it('restores a picked handle alongside its link when a send is retried', async () => {
      const onMessageSent = vi
        .fn()
        .mockRejectedValueOnce(new Error('Try again'))
        .mockResolvedValueOnce(undefined);
      const jordan = { id: 'guest', label: 'Jordan Guest', value: 'reviewer' };
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          composerProps={{
            onMentionSearch: async () => [jordan],
            triggers: [peopleTrigger],
          }}
          onMessageSent={onMessageSent}
        />
      );

      const input = screen.getByLabelText('Message');
      const send = screen.getByLabelText('Send message');
      fireEvent.change(input, { target: { value: 'Ask @jo' } });
      fireEvent.mouseDown(
        await screen.findByRole('option', { name: 'Jordan Guest' })
      );
      expect(input).toHaveValue('Ask @reviewer ');
      const draft = 'Ask @reviewer about [@Jordan Guest](/people/guest)';
      fireEvent.change(input, { target: { value: draft } });
      fireEvent.click(send);
      await waitFor(() => expect(onMessageSent).toHaveBeenCalledTimes(1));
      expect(onMessageSent).toHaveBeenCalledWith(
        draft,
        expect.objectContaining({
          mentions: ['guest'],
          mentionRecords: [
            expect.objectContaining({
              kind: 'colleague',
              id: 'guest',
              href: '/people/guest',
            }),
          ],
        })
      );
      await waitFor(() => expect(input).toHaveValue(draft));
      fireEvent.change(input, { target: { value: 'Ask @reviewer' } });
      fireEvent.click(send);
      await waitFor(() => expect(onMessageSent).toHaveBeenCalledTimes(2));
      expect(onMessageSent).toHaveBeenLastCalledWith(
        'Ask @reviewer',
        expect.objectContaining({
          mentions: ['guest'],
          mentionRecords: [
            expect.objectContaining({ id: 'guest', value: 'reviewer' }),
          ],
        })
      );
    });
  });

  describe('composerRef and onDraftChange', () => {
    it('lets the host stage files, append, replace and focus the draft', async () => {
      const ref = React.createRef<SuperChatComposerHandle>();
      const onMessageSent = vi.fn();
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          composerRef={ref}
          onMessageSent={onMessageSent}
        />
      );
      const input = screen.getByLabelText('Message');

      act(() => ref.current?.setDraft('Describe the image'));
      expect(input).toHaveValue('Describe the image');
      act(() => ref.current?.appendText('in detail'));
      expect(input).toHaveValue('Describe the image in detail');

      const photo = new File(['data'], 'photo.png', { type: 'image/png' });
      act(() => ref.current?.addFiles([photo]));
      expect(screen.getByText('photo.png')).toBeInTheDocument();

      act(() => ref.current?.focus());
      expect(input).toHaveFocus();

      fireEvent.click(screen.getByLabelText('Send message'));
      await waitFor(() =>
        expect(onMessageSent).toHaveBeenCalledWith(
          'Describe the image in detail',
          expect.objectContaining({
            attachments: [expect.objectContaining({ file: photo })],
          })
        )
      );
    });

    it('reports draft changes, not the initial empty draft', () => {
      const onDraftChange = vi.fn();
      const ref = React.createRef<SuperChatComposerHandle>();
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          composerRef={ref}
          onDraftChange={onDraftChange}
        />
      );
      expect(onDraftChange).not.toHaveBeenCalled();

      fireEvent.change(screen.getByLabelText('Message'), {
        target: { value: 'Hi' },
      });
      expect(onDraftChange).toHaveBeenLastCalledWith('Hi');
      act(() => ref.current?.appendText('there'));
      expect(onDraftChange).toHaveBeenLastCalledWith('Hi there');
    });

    it('is forwarded by SuperChatInbox to the active panel', () => {
      const ref = React.createRef<SuperChatComposerHandle>();
      const onDraftChange = vi.fn();
      render(
        <SuperChatInbox
          conversations={[conversation]}
          activeConversationId={conversation.id}
          currentParticipantId="u1"
          composerRef={ref}
          onDraftChange={onDraftChange}
        />
      );
      act(() => ref.current?.setDraft('From the inbox'));
      expect(screen.getByLabelText('Message')).toHaveValue('From the inbox');
      expect(onDraftChange).toHaveBeenLastCalledWith('From the inbox');
    });

    it('drops staged files on a conversation switch and keeps the text', async () => {
      const ref = React.createRef<SuperChatComposerHandle>();
      const onMessageSent = vi.fn();
      const other = { ...conversation, id: 'other', title: 'Other' };
      const inbox = (activeId: string) => (
        <SuperChatInbox
          conversations={[conversation, other]}
          activeConversationId={activeId}
          currentParticipantId="u1"
          composerRef={ref}
          onMessageSent={onMessageSent}
        />
      );
      const { rerender } = render(inbox(conversation.id));
      const photo = new File(['data'], 'private.png', { type: 'image/png' });
      act(() => {
        ref.current?.addFiles([photo]);
        ref.current?.setDraft('Look at this');
      });
      expect(screen.getByText('private.png')).toBeInTheDocument();

      rerender(inbox(other.id));

      expect(screen.queryByText('private.png')).toBeNull();
      expect(screen.getByLabelText('Message')).toHaveValue('Look at this');
      fireEvent.click(screen.getByLabelText('Send message'));
      await waitFor(() =>
        expect(onMessageSent).toHaveBeenCalledWith(
          'Look at this',
          expect.objectContaining({
            conversation: expect.objectContaining({ id: 'other' }),
            attachments: [],
          })
        )
      );
    });
  });

  it('opens an @-mention menu and inserts the chosen participant', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    render(<SuperChat conversation={conversation} currentParticipantId="u1" />);
    const input = screen.getByLabelText('Message') as HTMLTextAreaElement;
    await user.type(input, 'hello @Tri');
    const menu = screen.getByRole('listbox', { name: 'Mention' });
    expect(menu).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: /Triage Agent/ }));
    expect(input.value).toBe('hello @Triage Agent ');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('orders the thread newest-first when order="desc"', () => {
    const { getAllByRole } = render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          order="desc"
        />
      </div>
    );
    const articles = getAllByRole('article');
    // Newest (m2 "hi Alice") should appear before oldest (m1 "hello @Triage").
    expect(articles[0]).toHaveTextContent('hi');
    expect(articles[1]).toHaveTextContent('hello');
  });

  it('mounts the virtualized thread without error when virtualized', () => {
    const { getByRole } = render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          virtualized
        />
      </div>
    );
    // The scroll container keeps its log role; rows window in based on layout
    // (jsdom reports zero size, so the assertion stays on the container).
    const log = getByRole('log', { name: 'Messages' });
    expect(log).toBeInTheDocument();
    expect(log).toHaveAttribute('data-slot', 'superchat-thread');
  });

  it('does not show an edit affordance without onMessageEdited', () => {
    render(
      <div style={{ height: 400 }}>
        <SuperChat conversation={conversation} currentParticipantId="u1" />
      </div>
    );
    expect(
      screen.queryByRole('button', { name: 'Edit message' })
    ).not.toBeInTheDocument();
  });

  it('only offers editing on the local user’s own messages', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          onMessageEdited={() => {}}
        />
      </div>
    );
    // Editable messages collapse copy + edit into the ⋯ menu, so there is no
    // direct edit button; only u1's own message (m1, first) offers the entry.
    expect(
      screen.queryByRole('button', { name: 'Edit message' })
    ).not.toBeInTheDocument();
    const overflows = screen.getAllByRole('button', {
      name: 'Message actions',
    });
    await user.click(overflows[0]);
    expect(
      await screen.findByRole('menuitem', { name: 'Edit message' })
    ).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(overflows[1]);
    await screen.findByRole('menuitem', { name: 'Copy as' });
    expect(
      screen.queryByRole('menuitem', { name: 'Edit message' })
    ).not.toBeInTheDocument();
  });

  /**
   * Starts editing the local user's own message (m1, the first overflow
   * trigger): with copy + edit collapsed into the ⋯ menu, editing begins from
   * its menu item rather than a direct icon button.
   */
  async function startEditViaMenu(user: {
    click: (element: Element) => Promise<void>;
  }) {
    const [selfOverflow] = screen.getAllByRole('button', {
      name: 'Message actions',
    });
    await user.click(selfOverflow);
    await user.click(
      await screen.findByRole('menuitem', { name: 'Edit message' })
    );
  }

  it('edits a message and fires onMessageEdited with the new text', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const onMessageEdited = vi.fn();
    render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          onMessageEdited={onMessageEdited}
        />
      </div>
    );
    await startEditViaMenu(user);
    const editor = screen.getByRole('textbox', { name: 'Edit message' });
    await user.clear(editor);
    await user.type(editor, 'edited body');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(onMessageEdited).toHaveBeenCalledTimes(1);
    expect(onMessageEdited).toHaveBeenCalledWith('m1', 'edited body', {
      removedMedia: [],
      removedFiles: [],
      conversation,
    });
  });

  it('inserts a newline on Enter instead of saving the edit', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const onMessageEdited = vi.fn();
    render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          onMessageEdited={onMessageEdited}
        />
      </div>
    );
    await startEditViaMenu(user);
    const editor = screen.getByRole('textbox', { name: 'Edit message' });
    await user.clear(editor);
    await user.type(editor, 'line one{Enter}line two');

    expect(onMessageEdited).not.toHaveBeenCalled();
    expect(editor).toHaveValue('line one\nline two');

    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onMessageEdited).toHaveBeenCalledWith('m1', 'line one\nline two', {
      removedMedia: [],
      removedFiles: [],
      conversation,
    });
  });

  it.each([['Control'], ['Meta']])(
    'saves the edit on %s+Enter',
    async (modifier) => {
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      const onMessageEdited = vi.fn();
      render(
        <div style={{ height: 400 }}>
          <SuperChat
            conversation={conversation}
            currentParticipantId="u1"
            onMessageEdited={onMessageEdited}
          />
        </div>
      );
      await startEditViaMenu(user);
      const editor = screen.getByRole('textbox', { name: 'Edit message' });
      await user.clear(editor);
      await user.type(editor, 'shortcut save');
      await user.keyboard(`{${modifier}>}{Enter}{/${modifier}}`);

      expect(onMessageEdited).toHaveBeenCalledWith('m1', 'shortcut save', {
        removedMedia: [],
        removedFiles: [],
        conversation,
      });
      expect(
        screen.queryByRole('textbox', { name: 'Edit message' })
      ).not.toBeInTheDocument();
    }
  );

  it.each([
    ['Ctrl+Enter', { key: 'Enter', ctrlKey: true }],
    ['Cmd+Enter', { key: 'Enter', metaKey: true }],
    ['Escape', { key: 'Escape' }],
  ])('ignores %s while an IME is composing', async (_label, keyInit) => {
    const { fireEvent } = await import('@testing-library/react');
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const onMessageEdited = vi.fn();
    render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          onMessageEdited={onMessageEdited}
        />
      </div>
    );
    await startEditViaMenu(user);
    const editor = screen.getByRole('textbox', { name: 'Edit message' });
    fireEvent.change(editor, { target: { value: 'こんにちは' } });
    fireEvent.keyDown(editor, { ...keyInit, isComposing: true });

    expect(onMessageEdited).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Edit message' })).toHaveValue(
      'こんにちは'
    );
  });

  it('pastes an image into the edit window as Markdown', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const onMessageEdited = vi.fn();
    render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          onMessageEdited={onMessageEdited}
        />
      </div>
    );
    await startEditViaMenu(user);
    const editor = screen.getByRole('textbox', { name: 'Edit message' });
    const file = new File(['fake-bytes'], 'edited.png', { type: 'image/png' });
    fireEvent.paste(editor, {
      clipboardData: {
        items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }],
      },
    });
    await waitFor(() =>
      expect((editor as HTMLTextAreaElement).value).toMatch(
        /!\[edited\.png\]\(data:image\/png/
      )
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onMessageEdited).toHaveBeenCalledTimes(1);
    const [, savedText] = onMessageEdited.mock.calls[0];
    expect(savedText).toMatch(/!\[edited\.png\]\(data:image\/png/);
  });

  it('keeps the editor inside its bubble, however wide its content was', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    // The message measured wider than the bubble will have room for once it
    // edits (a host card on thinner padding, say).
    // At its widest (997px), on a host's thinner frame (6px) until the
    // editor shows, then the usual 16px.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(997);
    const computed = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
      const style = computed(el, pseudo);
      const bubble = el as HTMLElement;
      if (bubble.dataset?.slot === 'superchat-bubble') {
        const pad = bubble.querySelector(
          '[data-slot="superchat-message-editor"]'
        )
          ? '16px'
          : '6px';
        Object.defineProperty(style, 'paddingLeft', { value: pad });
        Object.defineProperty(style, 'paddingRight', { value: pad });
      }
      return style;
    });
    render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          onMessageEdited={() => {}}
        />
      </div>
    );
    await startEditViaMenu(user);
    const editor = screen
      .getByRole('textbox', { name: 'Edit message' })
      .closest<HTMLElement>('[data-slot="superchat-message-editor"]')!;
    // Measured at 985px (997 - 2 × 6), kept to the 965px it has room for now.
    expect(editor.style.minWidth).toBe('965px');
  });

  it('cancels an edit without firing onMessageEdited', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const onMessageEdited = vi.fn();
    render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          onMessageEdited={onMessageEdited}
        />
      </div>
    );
    await startEditViaMenu(user);
    const editor = screen.getByRole('textbox', { name: 'Edit message' });
    await user.type(editor, ' extra');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onMessageEdited).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('textbox', { name: 'Edit message' })
    ).not.toBeInTheDocument();
  });

  it('keeps an edit in progress when the first reply turns threading on', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const show = (thread: SuperChatConversation['thread']) => (
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={{ ...conversation, thread }}
          currentParticipantId="u1"
          onMessageEdited={() => {}}
        />
      </div>
    );
    const { rerender } = render(show(conversation.thread));
    await startEditViaMenu(user);
    const editor = screen.getByRole('textbox', { name: 'Edit message' });
    await user.type(editor, ' draft');

    rerender(
      show([
        ...conversation.thread,
        {
          id: 'm3',
          participantId: 'a1',
          parentId: 'm2',
          text: 'a reply',
          time: '2026-06-07T09:01:00Z',
        },
      ])
    );
    // Threading is now on: m2 has a reply toggle.
    expect(
      screen.getByRole('button', { name: /Collapse replies/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Edit message' })).toBe(editor);
    expect(editor).toHaveValue('hello @Triage draft');
    expect(editor).toHaveFocus();
  });

  it('shows an "(edited)" indicator when a message has editedAt', () => {
    const edited: SuperChatConversation = {
      ...conversation,
      thread: [
        { ...conversation.thread[0], editedAt: '2026-06-07T09:05:00Z' },
        conversation.thread[1],
      ],
    };
    render(
      <div style={{ height: 400 }}>
        <SuperChat conversation={edited} currentParticipantId="u1" />
      </div>
    );
    expect(screen.getByText('(edited)')).toBeInTheDocument();
  });

  it('draws a scheduled message as pending with its time', () => {
    const scheduled: SuperChatConversation = {
      ...conversation,
      thread: [
        { ...conversation.thread[0], scheduledFor: '2026-06-08T09:00:00Z' },
        conversation.thread[1],
      ],
    };
    const { container } = render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={scheduled}
          currentParticipantId="u1"
          messageLabels={{ scheduled: 'Programado' }}
        />
      </div>
    );
    const indicators = container.querySelectorAll(
      '[data-slot="superchat-scheduled-indicator"]'
    );
    expect(indicators).toHaveLength(1);
    expect(indicators[0]).toHaveTextContent(/^Programado · /);
    expect(
      container.querySelectorAll('[data-slot="superchat-bubble"][data-pending]')
    ).toHaveLength(1);
    expect(
      screen.getByRole('article', { name: /Programado · / })
    ).toBeInTheDocument();
  });

  it('fills a scheduled message bubble again while it is edited', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const scheduled: SuperChatConversation = {
      ...conversation,
      thread: [
        { ...conversation.thread[0], scheduledFor: '2026-06-08T09:00:00Z' },
        conversation.thread[1],
      ],
    };
    const { container } = render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={scheduled}
          currentParticipantId="u1"
          onMessageEdited={vi.fn()}
        />
      </div>
    );
    const pendingBubbles = () =>
      container.querySelectorAll(
        '[data-slot="superchat-bubble"][data-pending]'
      );
    expect(pendingBubbles()).toHaveLength(1);
    await startEditViaMenu(user);
    expect(
      screen.getByRole('textbox', { name: 'Edit message' })
    ).toBeInTheDocument();
    // The editor's Cancel / Save are styled for the filled bubble.
    expect(pendingBubbles()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(pendingBubbles()).toHaveLength(1);
  });

  it('shows a copy affordance on every content message', () => {
    render(
      <div style={{ height: 400 }}>
        <SuperChat conversation={conversation} currentParticipantId="u1" />
      </div>
    );
    // m1 (u1) and m2 (a1) are content messages; the system/ref rows have none.
    const copyButtons = screen.getAllByRole('button', {
      name: 'Copy message',
    });
    expect(copyButtons).toHaveLength(2);
  });

  it('copies the message source as Markdown via the footer copy menu', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const writeText = vi.fn(async () => {});
    const write = vi.fn(async () => {});
    vi.stubGlobal('navigator', {
      ...globalThis.navigator,
      clipboard: { writeText, write },
    });

    render(
      <div style={{ height: 400 }}>
        <SuperChat conversation={conversation} currentParticipantId="u1" />
      </div>
    );

    // The footer copy button opens the format menu (like the original copy
    // control); pick Markdown.
    const [firstCopy] = screen.getAllByRole('button', {
      name: 'Copy message',
    });
    await user.click(firstCopy);
    await user.click(
      screen.getByRole('menuitem', { name: 'Copy as Markdown' })
    );

    expect(writeText).toHaveBeenCalledWith(conversation.thread[0].text);
    vi.unstubAllGlobals();
  });

  it('Ctrl/Cmd-click on the footer copy button copies in the default format', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const writeText = vi.fn(async () => {});
    const write = vi.fn(async () => {});
    vi.stubGlobal('navigator', {
      ...globalThis.navigator,
      clipboard: { writeText, write },
    });

    render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          defaultCopyFormat="markdown"
        />
      </div>
    );

    const [firstCopy] = screen.getAllByRole('button', {
      name: 'Copy message',
    });
    await user.keyboard('{Control>}');
    await user.click(firstCopy);
    await user.keyboard('{/Control}');

    // Copies immediately in the configured format without opening the menu.
    expect(writeText).toHaveBeenCalledWith(conversation.thread[0].text);
    expect(
      screen.queryByRole('menuitem', { name: 'Copy as Markdown' })
    ).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('copies the message source as Markdown via the overflow menu', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const writeText = vi.fn(async () => {});
    const write = vi.fn(async () => {});
    vi.stubGlobal('navigator', {
      ...globalThis.navigator,
      clipboard: { writeText, write },
    });

    render(
      <div style={{ height: 400 }}>
        <SuperChat conversation={conversation} currentParticipantId="u1" />
      </div>
    );

    // Open the overflow menu on the first message (m1, authored by u1), then
    // the "Copy as" submenu, and pick Markdown.
    const [firstOverflow] = screen.getAllByRole('button', {
      name: 'Message actions',
    });
    await user.click(firstOverflow);
    await user.click(screen.getByRole('menuitem', { name: 'Copy as' }));
    await user.click(
      await screen.findByRole('menuitem', { name: 'Copy as Markdown' })
    );

    expect(writeText).toHaveBeenCalledWith(conversation.thread[0].text);
    vi.unstubAllGlobals();
  });

  it('renders AI content blocks of type code', () => {
    const withCode: SuperChatConversation = {
      ...conversation,
      thread: [
        ...conversation.thread,
        {
          id: 'm3',
          participantId: 'a1',
          time: '2026-06-07T09:01:00Z',
          content: [{ type: 'code', text: 'const x = 1;', language: 'ts' }],
        },
      ],
    };
    const { container } = render(
      <div style={{ height: 400 }}>
        <SuperChat conversation={withCode} currentParticipantId="u1" />
      </div>
    );
    expect(container.querySelector('code')).toHaveTextContent('const x = 1;');
  });

  it('folds finished tool calls once the reply stops streaming', () => {
    const toolMessage = (status: 'streaming' | 'complete') => ({
      id: 'm-tool',
      participantId: 'a1',
      time: '2026-06-07T09:01:00Z',
      status,
      content: [
        {
          type: 'tool_use' as const,
          toolCall: {
            id: 't1',
            toolName: 'list_issues',
            parameters: [{ name: 'limit', type: 'number', value: 5 }],
            status: 'success' as const,
            startedAt: '2026-06-07T09:01:00Z',
            duration: 800,
          },
        },
      ],
    });
    const withTool = (
      status: 'streaming' | 'complete'
    ): SuperChatConversation => ({
      ...conversation,
      thread: [...conversation.thread, toolMessage(status)],
    });
    const pill = () =>
      document.querySelector('[data-slot="ai-tool-call"] [aria-expanded]');

    const { rerender } = render(
      <SuperChat
        conversation={withTool('streaming')}
        currentParticipantId="u1"
      />
    );
    expect(pill()).toHaveAttribute('aria-expanded', 'true');

    rerender(
      <SuperChat
        conversation={withTool('complete')}
        currentParticipantId="u1"
      />
    );
    expect(pill()).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps a card the user opened while running open and focused when tool and reply finish together', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const withTool = (
      messageStatus: 'streaming' | 'complete',
      toolStatus: 'running' | 'success'
    ): SuperChatConversation => ({
      ...conversation,
      thread: [
        ...conversation.thread,
        {
          id: 'm-tool',
          participantId: 'a1',
          time: '2026-06-07T09:01:00Z',
          status: messageStatus,
          content: [
            {
              type: 'tool_use' as const,
              toolCall: {
                id: 't1',
                toolName: 'list_issues',
                parameters: [{ name: 'limit', type: 'number', value: 5 }],
                status: toolStatus,
                startedAt: '2026-06-07T09:01:00Z',
              },
            },
          ],
        },
      ],
    });
    const pill = () =>
      document.querySelector('[data-slot="ai-tool-call"] [aria-expanded]')!;

    const { rerender } = render(
      <SuperChat
        conversation={withTool('streaming', 'running')}
        currentParticipantId="u1"
      />
    );
    expect(pill()).toHaveAttribute('aria-expanded', 'false');
    const toggle = pill() as HTMLElement;
    toggle.focus();
    fireEvent.click(toggle);
    expect(pill()).toHaveAttribute('aria-expanded', 'true');

    rerender(
      <SuperChat
        conversation={withTool('complete', 'success')}
        currentParticipantId="u1"
      />
    );
    expect(pill()).toBe(toggle);
    expect(pill()).toHaveAttribute('aria-expanded', 'true');
    expect(document.activeElement).toBe(toggle);
  });

  describe('renderMessageFooter', () => {
    const footerSlots = () =>
      document.querySelectorAll('[data-slot="superchat-message-footer"]');

    it('renders host controls under human and agent messages with context', () => {
      const renderMessageFooter = vi.fn(
        (
          message: SuperChatConversation['thread'][number],
          ctx: { isSelf: boolean; streaming: boolean }
        ) => (
          <button type="button">
            {`Feedback ${message.id}${ctx.isSelf ? ' (mine)' : ''}`}
          </button>
        )
      );
      render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          renderMessageFooter={renderMessageFooter}
        />
      );
      const [human, agent] = screen.getAllByRole('article');
      expect(
        within(human).getByRole('button', { name: 'Feedback m1 (mine)' })
      ).toBeInTheDocument();
      expect(
        within(agent).getByRole('button', { name: 'Feedback m2' })
      ).toBeInTheDocument();
      expect(renderMessageFooter).toHaveBeenCalledWith(conversation.thread[1], {
        conversation,
        participant: conversation.participants[1],
        isSelf: false,
        streaming: false,
      });
      // Outside the bubble, so it isn't copied with the message.
      expect(
        within(agent)
          .getByRole('button', { name: 'Feedback m2' })
          .closest('[data-slot="superchat-bubble"]')
      ).toBeNull();
    });

    it('passes streaming and skips footers for null and false', () => {
      const streamingConvo: SuperChatConversation = {
        ...conversation,
        thread: [
          conversation.thread[0],
          { ...conversation.thread[1], status: 'streaming' },
        ],
      };
      render(
        <SuperChat
          conversation={streamingConvo}
          currentParticipantId="u1"
          renderMessageFooter={(message, { streaming }) =>
            message.id === 'm1' ? null : streaming ? 'Generating' : false
          }
        />
      );
      expect(footerSlots()).toHaveLength(1);
      expect(footerSlots()[0]).toHaveTextContent('Generating');
    });

    it('gives system notices and reference chips no footer', () => {
      const renderMessageFooter = vi.fn(() => 'footer');
      render(
        <SuperChat
          conversation={{
            ...conversation,
            thread: [
              {
                id: 's1',
                type: 'system',
                participantId: 'a1',
                text: 'Agent joined',
                time: '2026-06-07T08:59:00Z',
              },
              {
                id: 'r1',
                type: 'ref',
                participantId: 'a1',
                time: '2026-06-07T08:59:30Z',
                ref: { refType: 'doc', refId: 'd1', title: 'Lab report' },
              },
            ],
          }}
          currentParticipantId="u1"
          renderMessageFooter={renderMessageFooter}
        />
      );
      expect(screen.getByText('Agent joined')).toBeInTheDocument();
      expect(footerSlots()).toHaveLength(0);
      expect(renderMessageFooter).not.toHaveBeenCalled();
    });

    it('leaves the built-in actions in place', () => {
      render(
        <div style={{ height: 400 }}>
          <SuperChat
            conversation={conversation}
            currentParticipantId="u1"
            renderMessageFooter={() => 'host'}
          />
        </div>
      );
      expect(
        screen.getAllByRole('button', { name: 'Copy message' })
      ).toHaveLength(2);
    });

    it('renders no footer when omitted', () => {
      render(
        <SuperChat conversation={conversation} currentParticipantId="u1" />
      );
      expect(footerSlots()).toHaveLength(0);
    });

    it('renders the footer in the virtualized thread', () => {
      const height = vi
        .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
        .mockReturnValue(600);
      const width = vi
        .spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
        .mockReturnValue(600);
      try {
        render(
          <SuperChat
            conversation={conversation}
            currentParticipantId="u1"
            renderMessageFooter={(message) => `Footer ${message.id}`}
            virtualized
          />
        );
        expect(footerSlots()).toHaveLength(2);
        expect(screen.getByText('Footer m2')).toBeInTheDocument();
      } finally {
        height.mockRestore();
        width.mockRestore();
      }
    });

    it('refreshes footers without re-rendering unchanged message bodies', async () => {
      const renderTextContent = vi.fn((text: string) => <p>{text}</p>);
      const question = {
        id: 'question',
        participantId: 'a1',
        text: 'Do you need help?',
        time: '2026-06-07T08:59:00Z',
        editedAt: '2026-06-07T09:00:15Z',
      };
      const withReply = (text: string): SuperChatConversation => ({
        ...conversation,
        thread: [
          question,
          ...conversation.thread,
          {
            id: 'm3',
            participantId: 'a1',
            text,
            time: '2026-06-07T09:01:00Z',
            status: 'streaming',
          },
        ],
      });
      const onMessageEdited = vi.fn();
      const { rerender } = render(
        <SuperChat
          conversation={withReply('Thin')}
          currentParticipantId="u1"
          renderTextContent={renderTextContent}
          onMessageEdited={onMessageEdited}
          onMessageReconfirmed={vi.fn()}
          renderMessageFooter={(message) => `v1 ${message.id}`}
        />
      );
      renderTextContent.mockClear();

      // Only m3 changes. The host supplies fresh footer and save callbacks.
      const latest = withReply('Thinking');
      const save = vi.fn();
      rerender(
        <SuperChat
          conversation={latest}
          currentParticipantId="u1"
          renderTextContent={renderTextContent}
          onMessageEdited={onMessageEdited}
          onMessageReconfirmed={save}
          renderMessageFooter={(message) => `v2 ${message.id}`}
        />
      );

      // Only the streaming message's body re-rendered…
      expect(renderTextContent.mock.calls.map(([text]) => text)).toEqual([
        'Thinking',
      ]);
      // …while every footer shows the latest renderer's output.
      expect(screen.getByText('v2 m1')).toBeInTheDocument();
      expect(screen.getByText('v2 m2')).toBeInTheDocument();
      expect(screen.getByText('v2 m3')).toBeInTheDocument();

      // The memoized row still saves against the latest conversation.
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Reconfirm' }));
      });
      expect(save).toHaveBeenCalledWith('m1', {
        conversation: latest,
        replyVersion: conversation.thread[0].time,
        edits: [{ messageId: question.id, editedAt: question.editedAt }],
      });
    });
  });

  describe('tool-call groups and thinking', () => {
    const call = (
      id: string,
      status: 'running' | 'success' | 'awaiting-approval'
    ) => ({
      type: 'tool_use' as const,
      toolCall: {
        id,
        toolName: `tool_${id}`,
        parameters: [],
        status,
        startedAt: '2026-06-07T09:01:00Z',
      },
    });
    const withContent = (
      content: NonNullable<SuperChatConversation['thread'][number]['content']>,
      extra: Partial<SuperChatConversation['thread'][number]> = {}
    ): SuperChatConversation => ({
      ...conversation,
      thread: [
        ...conversation.thread,
        {
          id: 'm-ai',
          participantId: 'a1',
          time: '2026-06-07T09:01:00Z',
          content,
          ...extra,
        },
      ],
    });
    const groups = () =>
      document.querySelectorAll('[data-slot="ai-tool-call-group"]');

    it('renders consecutive tool calls as one group wired to the host callbacks', async () => {
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      const onApprove = vi.fn();
      const onDeny = vi.fn();
      render(
        <SuperChat
          conversation={withContent(
            [
              call('t1', 'awaiting-approval'),
              call('t2', 'awaiting-approval'),
              { type: 'text', text: 'between' },
              call('t3', 'success'),
            ],
            { status: 'streaming' }
          )}
          currentParticipantId="u1"
          toolCallGroup={{
            onApprove,
            onDeny,
            labels: { allowOnce: 'Approve' },
          }}
        />
      );

      // Two runs split by the text block: [t1, t2] and [t3].
      expect(groups()).toHaveLength(2);
      expect(
        within(groups()[0] as HTMLElement).getByText('Running 2 tools')
      ).toBeInTheDocument();
      expect(
        document.querySelector(
          '[data-slot="superchat-bubble"] > [data-slot="ai-tool-call"]'
        )
      ).toBeNull();

      const [approve] = screen.getAllByRole('button', { name: 'Approve' });
      await user.click(approve);
      expect(onApprove).toHaveBeenCalledWith(
        expect.objectContaining({ id: 't1' }),
        { always: false }
      );

      const [, moreOptions] = screen.getAllByRole('button', {
        name: 'More approval options',
      });
      await user.click(moreOptions);
      await user.click(
        await screen.findByRole('menuitem', {
          name: 'Allow this tool for this chat',
        })
      );
      expect(onApprove).toHaveBeenCalledWith(
        expect.objectContaining({ id: 't2' }),
        { always: true }
      );

      const [deny] = screen.getAllByRole('button', { name: 'Deny' });
      await user.click(deny);
      expect(onDeny).toHaveBeenCalledWith(
        expect.objectContaining({ id: 't1' })
      );
    });

    it('calls the latest host callbacks without a new options object', async () => {
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      const first = vi.fn();
      const second = vi.fn();
      const convo = withContent([call('t1', 'awaiting-approval')]);
      const { rerender } = render(
        <SuperChat
          conversation={convo}
          currentParticipantId="u1"
          toolCallGroup={{ onApprove: first }}
        />
      );
      rerender(
        <SuperChat
          conversation={convo}
          currentParticipantId="u1"
          toolCallGroup={{ onApprove: second }}
        />
      );
      await user.click(screen.getByRole('button', { name: 'Allow once' }));
      expect(first).not.toHaveBeenCalled();
      expect(second).toHaveBeenCalledTimes(1);
      // No onDeny from the host: the group offers no Deny control.
      expect(screen.queryByRole('button', { name: 'Deny' })).toBeNull();
    });

    it('forwards onApproveAll so the menu offers all tools for this chat', async () => {
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      const onApproveAll = vi.fn();
      render(
        <SuperChat
          conversation={withContent([call('t1', 'awaiting-approval')])}
          currentParticipantId="u1"
          toolCallGroup={{ onApprove: vi.fn(), onApproveAll }}
        />
      );
      await user.click(
        screen.getByRole('button', { name: 'More approval options' })
      );
      await user.click(
        await screen.findByRole('menuitem', {
          name: 'Allow all tools for this chat',
        })
      );
      expect(onApproveAll).toHaveBeenCalledWith(
        expect.objectContaining({ id: 't1' })
      );
    });

    it('collapses a finished group once the reply stops streaming', () => {
      const header = () =>
        within(groups()[0] as HTMLElement).getAllByRole('button')[0];
      const { rerender } = render(
        <SuperChat
          conversation={withContent(
            [call('t1', 'running'), call('t2', 'running')],
            { status: 'streaming' }
          )}
          currentParticipantId="u1"
          toolCallGroup={{}}
        />
      );
      expect(header()).toHaveAttribute('aria-expanded', 'true');

      rerender(
        <SuperChat
          conversation={withContent(
            [call('t1', 'success'), call('t2', 'success')],
            { status: 'complete', text: 'All done' }
          )}
          currentParticipantId="u1"
          toolCallGroup={{}}
        />
      );
      expect(header()).toHaveTextContent('Used 2 tools');
      expect(header()).toHaveAttribute('aria-expanded', 'false');
    });

    it('keeps one pill per call without toolCallGroup', () => {
      render(
        <SuperChat
          conversation={withContent([
            call('t1', 'success'),
            call('t2', 'success'),
          ])}
          currentParticipantId="u1"
        />
      );
      expect(groups()).toHaveLength(0);
      expect(
        document.querySelectorAll('[data-slot="ai-tool-call"]')
      ).toHaveLength(2);
    });

    it('renders tool groups and thinking in the virtualized thread', () => {
      const height = vi
        .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
        .mockReturnValue(600);
      const width = vi
        .spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
        .mockReturnValue(600);
      try {
        render(
          <SuperChat
            conversation={withContent([
              { type: 'thinking', text: 'Weighing the options' },
              call('t1', 'success'),
              call('t2', 'success'),
            ])}
            currentParticipantId="u1"
            toolCallGroup={{}}
            virtualized
          />
        );
        expect(groups()).toHaveLength(1);
        expect(
          document.querySelector('[data-slot="ai-message-thinking"]')
        ).toHaveTextContent('Weighing the options');
      } finally {
        height.mockRestore();
        width.mockRestore();
      }
    });

    it('renders thinking as a collapsible block, not as the answer body', () => {
      const { container } = render(
        <SuperChat
          conversation={withContent(
            [{ type: 'thinking', text: 'Checking the **chart**' }],
            { status: 'streaming' }
          )}
          currentParticipantId="u1"
        />
      );
      const thinking = container.querySelector(
        '[data-slot="ai-message-thinking"]'
      ) as HTMLElement;
      expect(thinking).not.toBeNull();
      // Raw reasoning text, outside the Markdown prose body.
      expect(thinking).toHaveTextContent('Checking the **chart**');
      expect(thinking.closest('.prose')).toBeNull();
      const reasoning = within(thinking).getByText('Checking the **chart**');
      expect(reasoning).toHaveAttribute('dir', 'auto');
      expect(reasoning).toHaveClass('break-words');
      expect(
        within(thinking).getByRole('button', { name: /Thinking/ })
      ).toHaveAttribute('aria-expanded', 'true');
    });

    it('collapses thinking once the answer starts streaming', () => {
      const pill = () =>
        within(
          document.querySelector(
            '[data-slot="ai-message-thinking"]'
          ) as HTMLElement
        ).getByRole('button');
      const thinking = { type: 'thinking' as const, text: 'Considering' };
      const { rerender } = render(
        <SuperChat
          conversation={withContent([thinking], { status: 'streaming' })}
          currentParticipantId="u1"
        />
      );
      expect(pill()).toHaveAttribute('aria-expanded', 'true');

      rerender(
        <SuperChat
          conversation={withContent(
            [thinking, { type: 'text', text: 'The answer' }],
            { status: 'streaming' }
          )}
          currentParticipantId="u1"
        />
      );
      expect(pill()).toHaveAttribute('aria-expanded', 'false');
      expect(screen.getByText('The answer')).toBeInTheDocument();
    });

    it('collapses thinking when a file-only answer arrives', () => {
      render(
        <SuperChat
          conversation={withContent(
            [{ type: 'thinking', text: 'Drafting the report' }],
            {
              status: 'streaming',
              files: [
                { id: 'f1', name: 'report.pdf', url: 'https://x/report.pdf' },
              ],
            }
          )}
          currentParticipantId="u1"
        />
      );
      const pill = within(
        document.querySelector(
          '[data-slot="ai-message-thinking"]'
        ) as HTMLElement
      ).getByRole('button');
      expect(pill).toHaveAttribute('aria-expanded', 'false');
      expect(pill).not.toHaveTextContent('Thinking');
    });

    it('shows finished thinking collapsed', () => {
      render(
        <SuperChat
          conversation={withContent([
            { type: 'thinking', text: 'Old reasoning' },
            { type: 'text', text: 'Answer' },
          ])}
          currentParticipantId="u1"
        />
      );
      const pill = within(
        document.querySelector(
          '[data-slot="ai-message-thinking"]'
        ) as HTMLElement
      ).getByRole('button', { name: /Thought/ });
      expect(pill).toHaveAttribute('aria-expanded', 'false');
    });

    /** Copies the reasoning-plus-answer message in `format`; returns what
     * reached the clipboard. */
    async function copyAs(format: string, answer: string) {
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      const writeText = vi.fn(async (_text: string) => {});
      const write = vi.fn(async (_items: unknown[]) => {});
      vi.stubGlobal(
        'ClipboardItem',
        class {
          constructor(readonly items: Record<string, Blob>) {}
        }
      );
      vi.stubGlobal('navigator', {
        ...globalThis.navigator,
        clipboard: { writeText, write },
      });
      try {
        render(
          <div style={{ height: 400 }}>
            <SuperChat
              conversation={withContent([
                { type: 'thinking', text: 'Private reasoning' },
                { type: 'text', text: answer },
              ])}
              currentParticipantId="u1"
            />
          </div>
        );
        const copyButtons = screen.getAllByRole('button', {
          name: 'Copy message',
        });
        await user.click(copyButtons[copyButtons.length - 1]);
        await user.click(
          // The rich item's name carries its description after the label.
          screen.getByRole('menuitem', { name: new RegExp(`^${format}`) })
        );
        await waitFor(() =>
          expect(writeText.mock.calls.length + write.mock.calls.length).toBe(1)
        );
        const item = write.mock.calls[0]?.[0][0] as
          | { items: Record<string, Blob> }
          | undefined;
        const html = item?.items['text/html'];
        return {
          text: writeText.mock.calls[0]?.[0],
          // jsdom's Blob has no text(), so read it the old way.
          html:
            html &&
            (await new Promise<string>((resolve) => {
              const reader = new window.FileReader();
              reader.onload = () => resolve(reader.result as string);
              reader.readAsText(html);
            })),
        };
      } finally {
        vi.unstubAllGlobals();
      }
    }

    /** The live (rendered) reasoning block is untouched by a copy. */
    function expectLiveReasoningIntact() {
      const thinking = document.querySelector(
        '[data-slot="ai-message-thinking"]'
      ) as HTMLElement;
      expect(thinking).not.toBeNull();
      expect(
        within(thinking).getByRole('button', { name: /Thought/ })
      ).toBeInTheDocument();
    }

    it('offers no copy for a message that is only reasoning', () => {
      render(
        <SuperChat
          conversation={withContent([
            { type: 'thinking', text: 'Private reasoning' },
          ])}
          currentParticipantId="u1"
        />
      );
      const agentMessage = document
        .querySelector('[data-slot="ai-message-thinking"]')!
        .closest('[data-slot="superchat-message"]') as HTMLElement;
      expect(
        within(agentMessage).queryByRole('button', { name: 'Copy message' })
      ).toBeNull();
    });

    it('leaves reasoning out of a Markdown copy', async () => {
      const { text } = await copyAs('Copy as Markdown', 'Public answer');
      expect(text).toBe('Public answer');
    });

    it('leaves reasoning and its label out of a rich-text copy', async () => {
      const { html } = await copyAs('Copy as rich text', 'Public **answer**');
      expect(html).toContain('<strong>answer</strong>');
      expect(html).not.toContain('Private reasoning');
      expect(html).not.toContain('Thought');
      expectLiveReasoningIntact();
    });

    it('leaves reasoning and its label out of a plain-text copy', async () => {
      const { text } = await copyAs('Copy as plain text', 'Public **answer**');
      expect(text).toContain('Public answer');
      expect(text).not.toContain('Private reasoning');
      expect(text).not.toContain('Thought');
      expectLiveReasoningIntact();
    });
  });

  describe('scroll anchoring', () => {
    // jsdom has no layout, so scroll metrics are mocked directly on the
    // thread element and position changes are driven with scroll events.
    function getThread(container: HTMLElement): HTMLDivElement {
      const el = container.querySelector<HTMLDivElement>(
        '[data-slot="superchat-thread"]'
      );
      if (!el) throw new Error('thread not found');
      return el;
    }

    function mockMetrics(
      el: HTMLElement,
      { scrollHeight = 1000, clientHeight = 400 } = {}
    ) {
      Object.defineProperty(el, 'scrollHeight', {
        configurable: true,
        value: scrollHeight,
      });
      Object.defineProperty(el, 'clientHeight', {
        configurable: true,
        value: clientHeight,
      });
    }

    function appended(
      from: string,
      base: SuperChatConversation = conversation
    ): SuperChatConversation {
      return {
        ...base,
        thread: [
          ...base.thread,
          {
            id: `new-${from}`,
            participantId: from,
            text: 'more content below',
            time: '2026-06-07T09:05:00Z',
          },
        ],
      };
    }

    it('shows the jump-to-bottom button only while scrolled up', async () => {
      const { fireEvent } = await import('@testing-library/react');
      const { container } = render(
        <SuperChat conversation={conversation} currentParticipantId="u1" />
      );
      const thread = getThread(container);
      mockMetrics(thread);

      // At the bottom (1000 - 600 - 400 = 0): no button.
      thread.scrollTop = 600;
      fireEvent.scroll(thread);
      expect(screen.queryByLabelText('Scroll to bottom')).toBeNull();

      // Scrolled up: the button appears.
      thread.scrollTop = 100;
      fireEvent.scroll(thread);
      expect(screen.getByLabelText('Scroll to bottom')).toBeInTheDocument();
    });

    it('preserves the reading position when a message arrives while scrolled up, and flags it', async () => {
      const { fireEvent } = await import('@testing-library/react');
      const { container, rerender } = render(
        <SuperChat conversation={conversation} currentParticipantId="u1" />
      );
      const thread = getThread(container);
      mockMetrics(thread);
      thread.scrollTop = 100;
      fireEvent.scroll(thread);

      rerender(
        <SuperChat conversation={appended('a1')} currentParticipantId="u1" />
      );

      // Position untouched; the button now carries the new-messages hint.
      expect(thread.scrollTop).toBe(100);
      expect(screen.getByText('New messages')).toBeInTheDocument();
      expect(
        screen.getByLabelText('New messages — scroll to bottom')
      ).toBeInTheDocument();
    });

    it('follows an incoming message while at the bottom', async () => {
      const { fireEvent } = await import('@testing-library/react');
      const { container, rerender } = render(
        <SuperChat conversation={conversation} currentParticipantId="u1" />
      );
      const thread = getThread(container);
      mockMetrics(thread);
      thread.scrollTop = 600; // at the bottom
      fireEvent.scroll(thread);

      rerender(
        <SuperChat conversation={appended('a1')} currentParticipantId="u1" />
      );

      expect(thread.scrollTop).toBe(thread.scrollHeight);
      expect(screen.queryByText('New messages')).toBeNull();
    });

    it('opens an anchored turn for the local user’s own message instead of pinning to the bottom', async () => {
      const { fireEvent } = await import('@testing-library/react');
      const { container, rerender } = render(
        <SuperChat conversation={conversation} currentParticipantId="u1" />
      );
      const thread = getThread(container);
      mockMetrics(thread);
      mockMetrics(thread.parentElement!);
      thread.scrollTop = 100; // scrolled up
      fireEvent.scroll(thread);

      rerender(
        <SuperChat conversation={appended('u1')} currentParticipantId="u1" />
      );

      // The new turn reserves a viewport of space (clientHeight 400 − p-4
      // padding) so its start can anchor to the top edge…
      const turn = container.querySelector<HTMLElement>(
        '[data-slot="superchat-turn"]'
      );
      expect(turn).not.toBeNull();
      expect(turn!.style.minHeight).toBe('368px');
      expect(turn!.textContent).toContain('more content below');
      // …and the thread is NOT yanked to the bottom (reading mode).
      expect(thread.scrollTop).not.toBe(thread.scrollHeight);
    });

    it.each([0, 300])('anchors a turn at keyboard offset %i', (offsetTop) => {
      const visual = Object.assign(new window.EventTarget(), {
        offsetTop,
        pageTop: 300,
        scale: 1,
      });
      vi.stubGlobal('visualViewport', visual);
      const root = vi.spyOn(document.documentElement, 'getBoundingClientRect');
      try {
        const { container, rerender } = render(
          <SuperChat conversation={conversation} currentParticipantId="u1" />
        );
        const thread = getThread(container);
        const viewport = thread.parentElement!;
        mockMetrics(thread);
        mockMetrics(viewport);
        // The browser can scroll the document or pan the visual viewport.
        // Both put the visible top 200px past the start of the thread.
        root.mockImplementation(() => new window.DOMRect(0, -visual.pageTop));
        viewport.getBoundingClientRect = () =>
          new window.DOMRect(0, 100 - visual.pageTop);
        rerender(
          <SuperChat conversation={appended('u1')} currentParticipantId="u1" />
        );
        const turn = thread.querySelector<HTMLElement>(
          '[data-slot="superchat-turn"]'
        )!;
        expect(thread.style.marginBlockStart).toBe('200px');
        expect(turn.style.minHeight).toBe('168px');

        thread.scrollTop = 42;
        fireEvent.scroll(thread);
        visual.offsetTop = visual.pageTop = 0;
        act(() => {
          if (offsetTop) visual.dispatchEvent(new Event('resize'));
          else window.dispatchEvent(new Event('scroll'));
        });
        expect(thread.style.marginBlockStart).toBe('');
        expect(turn.style.minHeight).toBe('368px');
        expect(thread.scrollTop).toBe(42);

        // Panning a zoomed page also changes the visible top.
        visual.scale = 2;
        visual.offsetTop = visual.pageTop = 250;
        act(() => {
          visual.dispatchEvent(new Event('scroll'));
        });
        expect(thread.style.marginBlockStart).toBe('');
      } finally {
        root.mockRestore();
        vi.unstubAllGlobals();
      }
    });

    it('tracks scrolls around an embedded chat without measuring its own scrolls', () => {
      const visual = Object.assign(new window.EventTarget(), {
        pageTop: 0,
        scale: 1,
      });
      vi.stubGlobal('visualViewport', visual);
      const panel = document.body.appendChild(document.createElement('div'));
      panel.style.overflowY = 'auto';
      const frame = panel.appendChild(document.createElement('iframe'));
      const inner = frame.contentDocument!;
      const host = inner.body.appendChild(inner.createElement('div'));
      try {
        const { rerender, unmount } = render(
          <SuperChat conversation={conversation} currentParticipantId="u1" />,
          { container: host }
        );
        const thread = getThread(host);
        const viewport = thread.parentElement!;
        mockMetrics(thread);
        mockMetrics(viewport);
        const rect = vi.spyOn(viewport, 'getBoundingClientRect');
        // A frame below the page top still clips its own scrolled content.
        frame.getBoundingClientRect = () => new window.DOMRect(0, 200);
        rerender(
          <SuperChat conversation={appended('u1')} currentParticipantId="u1" />
        );
        rect.mockReturnValue(new window.DOMRect(0, -80));
        fireEvent.scroll(host);
        expect(thread.style.marginBlockStart).toBe('80px');

        rect.mockReturnValue(new window.DOMRect(0, -120));
        fireEvent.scroll(inner);
        expect(thread.style.marginBlockStart).toBe('120px');

        frame.getBoundingClientRect = () => new window.DOMRect(0, -20);
        fireEvent.scroll(document.body);
        expect(thread.style.marginBlockStart).toBe('140px');

        // The panel clips the frame a further 50px below the page top.
        panel.getBoundingClientRect = () => new window.DOMRect(0, 50);
        fireEvent.scroll(panel);
        expect(thread.style.marginBlockStart).toBe('190px');

        rect.mockClear();
        fireEvent.scroll(thread);
        expect(rect).not.toHaveBeenCalled();
        unmount();
        fireEvent.scroll(frame.contentWindow!);
        fireEvent.scroll(window);
        expect(rect).not.toHaveBeenCalled();
      } finally {
        panel.remove();
        vi.unstubAllGlobals();
      }
    });

    it('does not anchor a turn for own messages arriving with a conversation switch', async () => {
      const { fireEvent } = await import('@testing-library/react');
      const { container, rerender } = render(
        <SuperChat conversation={conversation} currentParticipantId="u1" />
      );
      const thread = getThread(container);
      mockMetrics(thread);
      thread.scrollTop = 100; // scrolled up in the old conversation
      fireEvent.scroll(thread);

      // The replacement conversation is longer and includes the local user's
      // messages — that's history, not a fresh send: reset to the bottom.
      rerender(
        <SuperChat
          conversation={{ ...appended('u1'), id: 'c2' }}
          currentParticipantId="u1"
        />
      );

      expect(
        container.querySelector('[data-slot="superchat-turn"]')
      ).toBeNull();
      expect(thread.scrollTop).toBe(thread.scrollHeight);
    });

    it('holds instead of following when mounted with a streaming reply', async () => {
      const { fireEvent } = await import('@testing-library/react');
      const streamingConversation: SuperChatConversation = {
        ...conversation,
        thread: [
          ...conversation.thread,
          {
            id: 'live',
            participantId: 'a1',
            text: 'tokens…',
            time: '2026-06-07T09:04:00Z',
            status: 'streaming',
          },
        ],
      };
      const { container, rerender } = render(
        <SuperChat
          conversation={streamingConversation}
          currentParticipantId="u1"
        />
      );
      const thread = getThread(container);
      mockMetrics(thread);
      thread.scrollTop = 600; // at the bottom
      fireEvent.scroll(thread);

      // The mount established a stream hold, so the next growth must not
      // push the view to the bottom (a pinned follow would set scrollTop to
      // scrollHeight).
      rerender(
        <SuperChat
          conversation={appended('a1', streamingConversation)}
          currentParticipantId="u1"
        />
      );

      expect(thread.scrollTop).toBe(600);
    });

    it('anchors the turn at the own message when a batch append ends with another sender', async () => {
      const { fireEvent } = await import('@testing-library/react');
      const { container, rerender } = render(
        <SuperChat conversation={conversation} currentParticipantId="u1" />
      );
      const thread = getThread(container);
      mockMetrics(thread);
      thread.scrollTop = 100; // scrolled up
      fireEvent.scroll(thread);

      // Optimistic send: the local user's message and the peer's reply land
      // in a single update, so the newest message is not the local user's.
      rerender(
        <SuperChat
          conversation={appended('a1', appended('u1'))}
          currentParticipantId="u1"
        />
      );

      // The turn starts at the own message and carries the peer's reply.
      const turn = container.querySelector<HTMLElement>(
        '[data-slot="superchat-turn"]'
      );
      expect(turn).not.toBeNull();
      expect(
        turn!.querySelectorAll('[data-slot="superchat-message"]')
      ).toHaveLength(2);
      expect(thread.scrollTop).not.toBe(thread.scrollHeight);
    });

    it('upgrades the jump button to “New messages” when a stream finishes below the fold', async () => {
      const { fireEvent } = await import('@testing-library/react');
      const streaming: SuperChatConversation = {
        ...conversation,
        thread: [
          ...conversation.thread,
          {
            id: 'stream-1',
            participantId: 'a1',
            text: 'partial answer…',
            time: '2026-06-07T09:06:00Z',
            status: 'streaming',
          },
        ],
      };
      const { container, rerender } = render(
        <SuperChat conversation={streaming} currentParticipantId="u1" />
      );
      const thread = getThread(container);
      mockMetrics(thread);
      thread.scrollTop = 100; // the end of the reply is below the fold
      fireEvent.scroll(thread);
      expect(screen.queryByText('New messages')).toBeNull(); // still streaming

      const finished: SuperChatConversation = {
        ...streaming,
        thread: [
          ...conversation.thread,
          { ...streaming.thread.at(-1)!, status: 'complete' },
        ],
      };
      rerender(<SuperChat conversation={finished} currentParticipantId="u1" />);

      expect(screen.getByText('New messages')).toBeInTheDocument();
    });

    it('resumes following after a short stream that ended at the bottom', async () => {
      const { fireEvent } = await import('@testing-library/react');
      const { container, rerender } = render(
        <SuperChat conversation={conversation} currentParticipantId="u1" />
      );
      const thread = getThread(container);
      mockMetrics(thread);
      thread.scrollTop = 600; // at the bottom
      fireEvent.scroll(thread);

      // A streaming reply appends: its first line is revealed, then the view
      // holds (no following) while it streams.
      const streaming: SuperChatConversation = {
        ...conversation,
        thread: [
          ...conversation.thread,
          {
            id: 'stream-1',
            participantId: 'a1',
            text: 'short answer',
            time: '2026-06-07T09:06:00Z',
            status: 'streaming',
          },
        ],
      };
      rerender(
        <SuperChat conversation={streaming} currentParticipantId="u1" />
      );
      expect(thread.scrollTop).toBe(thread.scrollHeight); // revealed

      // It finishes above the fold → following resumes: the next append is
      // followed instead of raising the hint.
      const finished: SuperChatConversation = {
        ...streaming,
        thread: [
          ...conversation.thread,
          { ...streaming.thread.at(-1)!, status: 'complete' },
        ],
      };
      rerender(<SuperChat conversation={finished} currentParticipantId="u1" />);
      rerender(
        <SuperChat
          conversation={appended('a1', finished)}
          currentParticipantId="u1"
        />
      );
      expect(thread.scrollTop).toBe(thread.scrollHeight);
      expect(screen.queryByText('New messages')).toBeNull();
    });

    it('jump-to-bottom scrolls down, clears the hint, and hides', async () => {
      const { fireEvent } = await import('@testing-library/react');
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      const { container, rerender } = render(
        <SuperChat conversation={conversation} currentParticipantId="u1" />
      );
      const thread = getThread(container);
      mockMetrics(thread);
      thread.scrollTop = 100;
      fireEvent.scroll(thread);
      rerender(
        <SuperChat conversation={appended('a1')} currentParticipantId="u1" />
      );

      await user.click(
        screen.getByLabelText('New messages — scroll to bottom')
      );

      expect(thread.scrollTop).toBe(thread.scrollHeight);
      expect(screen.queryByText('New messages')).toBeNull();
      expect(screen.queryByLabelText('Scroll to bottom')).toBeNull();
    });

    it('keeps the top anchor and offers no jump button when order="desc"', async () => {
      const { fireEvent } = await import('@testing-library/react');
      const { container, rerender } = render(
        <SuperChat
          conversation={conversation}
          currentParticipantId="u1"
          order="desc"
        />
      );
      const thread = getThread(container);
      mockMetrics(thread);
      thread.scrollTop = 300;
      fireEvent.scroll(thread);
      expect(screen.queryByLabelText('Scroll to bottom')).toBeNull();

      rerender(
        <SuperChat
          conversation={appended('a1')}
          currentParticipantId="u1"
          order="desc"
        />
      );

      // New message re-anchors to the top (feed style), still no button.
      expect(thread.scrollTop).toBe(0);
      expect(screen.queryByLabelText('Scroll to bottom')).toBeNull();
    });
  });
});

describe('SuperChat threading', () => {
  const threaded: SuperChatConversation = {
    id: 'c-thread',
    title: 'Rounds',
    participants: [
      { id: 'u1', kind: 'human', name: 'Alice Reyes' },
      { id: 'a1', kind: 'agent', name: 'Triage Agent', color: '#2563eb' },
      { id: 'u2', kind: 'human', name: 'Sam Carter' },
    ],
    thread: [
      {
        id: 't1',
        participantId: 'u1',
        text: 'root',
        time: '2026-06-07T09:00:00Z',
      },
      {
        id: 't2',
        participantId: 'a1',
        parentId: 't1',
        text: 'reply one',
        time: '2026-06-07T09:00:30Z',
      },
      {
        id: 't3',
        participantId: 'u2',
        parentId: 't2',
        text: 'nested reply',
        time: '2026-06-07T09:01:00Z',
      },
      {
        id: 't4',
        participantId: 'u1',
        text: 'second root',
        time: '2026-06-07T09:02:00Z',
      },
    ],
  };

  it('auto-enables threading and shows a collapse toggle on messages with replies', () => {
    render(
      <div style={{ height: 400 }}>
        <SuperChat conversation={threaded} currentParticipantId="u1" />
      </div>
    );
    // Roots + replies all render.
    expect(screen.getByText('root')).toBeInTheDocument();
    expect(screen.getByText('reply one')).toBeInTheDocument();
    expect(screen.getByText('nested reply')).toBeInTheDocument();
    // Collapse toggles appear on the two messages that have replies (t1, t2).
    expect(
      screen.getAllByRole('button', { name: /Collapse replies/i })
    ).toHaveLength(2);
  });

  it('collapses a subtree and reveals it again via the replies pill', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    render(
      <div style={{ height: 400 }}>
        <SuperChat conversation={threaded} currentParticipantId="u1" />
      </div>
    );
    // Collapse the root: both descendants (reply one, nested reply) hide.
    const rootToggle = screen
      .getByText('root')
      .closest('[data-slot="superchat-message"]')!
      .querySelector<HTMLButtonElement>(
        '[data-slot="superchat-thread-toggle"]'
      )!;
    await user.click(rootToggle);
    expect(screen.queryByText('reply one')).toBeNull();
    expect(screen.queryByText('nested reply')).toBeNull();
    // A "2 replies" pill offers to expand (exact name avoids the toggle's
    // "Expand 2 replies" aria-label).
    const pill = screen.getByRole('button', { name: '2 replies' });
    await user.click(pill);
    expect(screen.getByText('reply one')).toBeInTheDocument();
    expect(screen.getByText('nested reply')).toBeInTheDocument();
  });

  it('localizes reply controls through threadLabels', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={threaded}
          currentParticipantId="u1"
          threadLabels={{
            replyCount: (n) => `${n} respuestas`,
            expandReplies: (n) => `Mostrar ${n} respuestas`,
            collapseReplies: 'Ocultar respuestas',
            replyTo: (author) => `respuesta a ${author}`,
          }}
        />
      </div>
    );
    expect(
      screen.getByRole('article', { name: /respuesta a Alice Reyes$/ })
    ).toHaveTextContent('reply one');
    const toggles = screen.getAllByRole('button', {
      name: 'Ocultar respuestas',
    });
    await user.click(toggles[0]);
    expect(
      screen.getByRole('button', { name: 'Mostrar 2 respuestas' })
    ).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.getByRole('button', { name: '2 respuestas' })
    ).toBeInTheDocument();
  });

  it('defaultCollapsed hides replies on first render', () => {
    render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={threaded}
          currentParticipantId="u1"
          defaultCollapsed
        />
      </div>
    );
    expect(screen.getByText('root')).toBeInTheDocument();
    expect(screen.getByText('second root')).toBeInTheDocument();
    expect(screen.queryByText('reply one')).toBeNull();
    expect(screen.queryByText('nested reply')).toBeNull();
  });

  it('threaded={false} keeps the flat thread (no collapse toggles)', () => {
    render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={threaded}
          currentParticipantId="u1"
          threaded={false}
        />
      </div>
    );
    expect(screen.getByText('reply one')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Collapse replies/i })
    ).toBeNull();
  });

  it('keeps collapse choices when the thread updates', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const { rerender } = render(
      <div style={{ height: 400 }}>
        <SuperChat conversation={threaded} currentParticipantId="u1" />
      </div>
    );
    const rootToggle = screen
      .getByText('root')
      .closest('[data-slot="superchat-message"]')!
      .querySelector<HTMLButtonElement>(
        '[data-slot="superchat-thread-toggle"]'
      )!;
    await user.click(rootToggle);
    expect(screen.queryByText('reply one')).toBeNull();

    rerender(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={{
            ...threaded,
            thread: [
              ...threaded.thread,
              {
                id: 't5',
                participantId: 'a1',
                text: 'late arrival',
                time: '2026-06-07T09:03:00Z',
              },
            ],
          }}
          currentParticipantId="u1"
        />
      </div>
    );
    expect(screen.getByText('late arrival')).toBeInTheDocument();
    expect(screen.queryByText('reply one')).toBeNull();
  });

  it("reveals the local user's own reply inside a collapsed branch", () => {
    const { rerender } = render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={threaded}
          currentParticipantId="u1"
          defaultCollapsed
        />
      </div>
    );
    expect(screen.queryByText('reply one')).toBeNull();

    rerender(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={{
            ...threaded,
            thread: [
              ...threaded.thread,
              {
                id: 't6',
                participantId: 'u1',
                parentId: 't3',
                text: 'my own reply',
                time: '2026-06-07T09:04:00Z',
              },
            ],
          }}
          currentParticipantId="u1"
          defaultCollapsed
        />
      </div>
    );
    expect(screen.getByText('my own reply')).toBeInTheDocument();
    expect(screen.getByText('nested reply')).toBeInTheDocument();
  });

  it('reveals an own reply inside a collapsed branch in descending order', () => {
    const { rerender } = render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={threaded}
          currentParticipantId="u1"
          order="desc"
          defaultCollapsed
        />
      </div>
    );
    expect(screen.queryByText('nested reply')).toBeNull();

    rerender(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={{
            ...threaded,
            thread: [
              ...threaded.thread,
              {
                id: 't7',
                participantId: 'u1',
                parentId: 't3',
                text: 'my feed reply',
                time: '2026-06-07T09:04:00Z',
              },
            ],
          }}
          currentParticipantId="u1"
          order="desc"
          defaultCollapsed
        />
      </div>
    );
    expect(screen.getByText('my feed reply')).toBeInTheDocument();
  });

  it('scrolls an own reply under an older root into view in descending order', () => {
    const { container, rerender } = render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={threaded}
          currentParticipantId="u1"
          order="desc"
        />
      </div>
    );
    const thread = container.querySelector<HTMLElement>(
      '[data-slot="superchat-thread"]'
    )!;
    Object.defineProperty(thread, 'scrollHeight', {
      configurable: true,
      value: 2000,
    });
    Object.defineProperty(thread, 'clientHeight', {
      configurable: true,
      value: 400,
    });
    // jsdom has no layout: place the new reply 900px down the feed.
    const rect = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: Element) {
        const top = (this as HTMLElement).dataset?.messageId === 't8' ? 900 : 0;
        return {
          x: 0,
          y: top,
          top,
          left: 0,
          right: 100,
          bottom: top + 40,
          width: 100,
          height: 40,
          toJSON: () => ({}),
        } as ReturnType<Element['getBoundingClientRect']>;
      });
    try {
      rerender(
        <div style={{ height: 400 }}>
          <SuperChat
            conversation={{
              ...threaded,
              thread: [
                ...threaded.thread,
                {
                  id: 't8',
                  participantId: 'u1',
                  parentId: 't1',
                  text: 'late reply to the first root',
                  time: '2026-06-07T09:05:00Z',
                },
              ],
            }}
            currentParticipantId="u1"
            order="desc"
          />
        </div>
      );
      // Anchored to the top of the viewport instead of reset to the feed top.
      expect(thread.scrollTop).toBe(900);
    } finally {
      rect.mockRestore();
    }
  });

  it('anchors an own threaded reply below a keyboard-panned visible top', () => {
    // Safari pans the page to reveal the keyboard: the visible top is 200px
    // past the start of the thread, as in the flat turn's keyboard test.
    const visual = Object.assign(new window.EventTarget(), {
      offsetTop: 0,
      pageTop: 300,
      scale: 1,
    });
    vi.stubGlobal('visualViewport', visual);
    const root = vi
      .spyOn(document.documentElement, 'getBoundingClientRect')
      .mockImplementation(() => new window.DOMRect(0, -visual.pageTop));
    // jsdom has no layout: place the new reply 500px down the thread.
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        return new window.DOMRect(
          0,
          this.dataset.slot === 'superchat-thread-viewport'
            ? 100 - visual.pageTop
            : this.dataset.messageId === 't8'
              ? 500
              : 0
        );
      });
    try {
      const show = (thread: SuperChatConversation['thread']) => (
        <div style={{ height: 400 }}>
          <SuperChat
            conversation={{ ...threaded, thread }}
            currentParticipantId="u1"
          />
        </div>
      );
      const { container, rerender } = render(show(threaded.thread));
      const thread = container.querySelector<HTMLElement>(
        '[data-slot="superchat-thread"]'
      )!;
      for (const el of [thread, thread.parentElement!]) {
        Object.defineProperty(el, 'scrollHeight', {
          configurable: true,
          value: 2000,
        });
        Object.defineProperty(el, 'clientHeight', {
          configurable: true,
          value: 400,
        });
      }

      rerender(
        show([
          ...threaded.thread,
          {
            id: 't8',
            participantId: 'u1',
            parentId: 't1',
            text: 'late reply to the first root',
            time: '2026-06-07T09:05:00Z',
          },
        ])
      );
      expect(thread.style.marginBlockStart).toBe('200px');
      expect(
        container.querySelector('[data-slot="superchat-turn"]')
      ).toBeNull();
      expect(thread.scrollTop).toBe(500);
    } finally {
      rect.mockRestore();
      root.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('keeps an own reference reply on the tree’s start side', () => {
    render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={{
            ...threaded,
            thread: [
              ...threaded.thread,
              {
                id: 't8',
                type: 'ref',
                participantId: 'u1',
                parentId: 't1',
                ref: { refType: 'doc', refId: 'doc-1', title: 'Own doc reply' },
                time: '2026-06-07T09:05:00Z',
              },
            ],
          }}
          currentParticipantId="u1"
        />
      </div>
    );
    const row = screen
      .getByText('Own doc reply')
      .closest<HTMLElement>('[data-slot="superchat-reference"]')!;
    expect(row).toHaveAttribute('data-message-id', 't8');
    expect(row).not.toHaveClass('justify-end');
  });

  it('points the jump control at an incoming reply that lands mid-thread', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const { fireEvent } = await import('@testing-library/react');
    const user = userEvent.setup();
    const withReply = (collapsed: boolean) => (
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={{
            ...threaded,
            thread: [
              ...threaded.thread,
              {
                id: 't9',
                participantId: 'a1',
                parentId: 't2',
                text: 'incoming mid-thread reply',
                time: '2026-06-07T09:06:00Z',
              },
            ],
          }}
          currentParticipantId="u1"
          defaultCollapsed={collapsed}
        />
      </div>
    );
    const { container, rerender } = render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={threaded}
          currentParticipantId="u1"
          defaultCollapsed
        />
      </div>
    );
    const thread = container.querySelector<HTMLElement>(
      '[data-slot="superchat-thread"]'
    )!;
    Object.defineProperty(thread, 'scrollHeight', {
      configurable: true,
      value: 1000,
    });
    Object.defineProperty(thread, 'clientHeight', {
      configurable: true,
      value: 400,
    });
    thread.scrollTop = 600; // pinned to the bottom
    fireEvent.scroll(thread);

    rerender(withReply(true));
    // Nothing changed at the bottom, so the view stays put and the reply —
    // hidden in a collapsed branch — is offered through the jump control.
    expect(thread.scrollTop).toBe(600);
    expect(screen.queryByText('incoming mid-thread reply')).toBeNull();
    const jump = screen.getByRole('button', { name: 'New reply — show it' });
    expect(jump).toHaveTextContent('New reply');

    await user.click(jump);
    expect(screen.getByText('incoming mid-thread reply')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'New reply — show it' })
    ).toBeNull();
  });

  it('drops the "New reply" target once the host removes that reply', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const show = (thread: SuperChatConversation['thread']) => (
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={{ ...threaded, thread }}
          currentParticipantId="u1"
          defaultCollapsed
        />
      </div>
    );
    const { container, rerender } = render(show(threaded.thread));
    const thread = container.querySelector<HTMLElement>(
      '[data-slot="superchat-thread"]'
    )!;
    Object.defineProperty(thread, 'scrollHeight', {
      configurable: true,
      value: 1000,
    });
    Object.defineProperty(thread, 'clientHeight', {
      configurable: true,
      value: 400,
    });
    thread.scrollTop = 600; // pinned to the bottom
    fireEvent.scroll(thread);

    rerender(
      show([
        ...threaded.thread,
        {
          id: 't9',
          participantId: 'a1',
          parentId: 't2',
          text: 'incoming mid-thread reply',
          time: '2026-06-07T09:06:00Z',
        },
      ])
    );
    expect(
      screen.getByRole('button', { name: 'New reply — show it' })
    ).toBeInTheDocument();

    // Other replies keep threading on; only the pending one is gone.
    rerender(show(threaded.thread));
    expect(
      screen.queryByRole('button', { name: 'New reply — show it' })
    ).toBeNull();
  });

  it.each([
    [
      'system',
      { type: 'system', text: 'incoming system reply' },
      (el: HTMLElement) =>
        el.closest<HTMLElement>('[data-slot="superchat-system-message"]')!,
    ],
    [
      'reference',
      {
        type: 'ref',
        ref: { refType: 'doc', refId: 'doc-1', title: 'incoming doc reply' },
      },
      (el: HTMLElement) =>
        el.closest<HTMLElement>('[data-slot="superchat-reference"]')!,
    ],
  ] as const)(
    'scrolls to an incoming %s reply from the jump control',
    async (_kind, fields, rowOf) => {
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const { fireEvent } = await import('@testing-library/react');
      const user = userEvent.setup();
      const reply = {
        id: 't9',
        participantId: 'a1',
        parentId: 't2',
        time: '2026-06-07T09:06:00Z',
        ...fields,
      } as SuperChatConversation['thread'][number];
      const show = (thread: SuperChatConversation['thread']) => (
        <div style={{ height: 400 }}>
          <SuperChat
            conversation={{ ...threaded, thread }}
            currentParticipantId="u1"
            defaultCollapsed
          />
        </div>
      );
      const { container, rerender } = render(show(threaded.thread));
      const thread = container.querySelector<HTMLElement>(
        '[data-slot="superchat-thread"]'
      )!;
      Object.defineProperty(thread, 'scrollHeight', {
        configurable: true,
        value: 1000,
      });
      Object.defineProperty(thread, 'clientHeight', {
        configurable: true,
        value: 400,
      });
      thread.scrollTop = 600; // pinned to the bottom
      fireEvent.scroll(thread);

      rerender(show([...threaded.thread, reply]));
      // The revealed reply sits 500px above the viewport's top.
      const rect = vi
        .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
        .mockImplementation(function (this: HTMLElement) {
          return {
            top: this.dataset.messageId === 't9' ? -500 : 0,
          } as globalThis.DOMRect;
        });
      await user.click(
        screen.getByRole('button', { name: 'New reply — show it' })
      );
      const row = rowOf(
        screen.getByText(/incoming (system|doc) reply/) as HTMLElement
      );
      expect(row).toHaveAttribute('data-message-id', 't9');
      expect(row.style.marginInlineStart).toBe('min(40px, 30%)');
      expect(thread.scrollTop).toBe(100);
      rect.mockRestore();
    }
  );

  it('follows a batch of new roots without a "New reply" hint', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const { container, rerender } = render(
      <div style={{ height: 400 }}>
        <SuperChat conversation={threaded} currentParticipantId="u1" />
      </div>
    );
    const thread = container.querySelector<HTMLElement>(
      '[data-slot="superchat-thread"]'
    )!;
    Object.defineProperty(thread, 'scrollHeight', {
      configurable: true,
      value: 1000,
    });
    Object.defineProperty(thread, 'clientHeight', {
      configurable: true,
      value: 400,
    });
    thread.scrollTop = 600; // pinned to the bottom
    fireEvent.scroll(thread);

    rerender(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={{
            ...threaded,
            thread: [
              ...threaded.thread,
              {
                id: 'r1',
                participantId: 'a1',
                text: 'first new root',
                time: '2026-06-07T09:06:00Z',
              },
              {
                id: 'r2',
                participantId: 'a1',
                text: 'second new root',
                time: '2026-06-07T09:07:00Z',
              },
            ],
          }}
          currentParticipantId="u1"
        />
      </div>
    );
    expect(thread.scrollTop).toBe(thread.scrollHeight);
    expect(
      screen.queryByRole('button', { name: 'New reply — show it' })
    ).toBeNull();
  });

  it('names the parent author in each reply row for assistive technology', () => {
    render(
      <div style={{ height: 400 }}>
        <SuperChat conversation={threaded} currentParticipantId="u1" />
      </div>
    );
    const rowOf = (text: string) =>
      screen.getByText(text).closest('[role="article"]')!;
    expect(rowOf('root').getAttribute('aria-label')).not.toMatch(/reply to/);
    expect(rowOf('reply one').getAttribute('aria-label')).toMatch(
      /, reply to Alice Reyes$/
    );
    expect(rowOf('nested reply').getAttribute('aria-label')).toMatch(
      /, reply to Triage Agent$/
    );
  });

  it('caps reply indentation for deep chains', () => {
    const deep: SuperChatConversation = {
      ...threaded,
      thread: Array.from({ length: 30 }, (_, i) => ({
        id: `d${i}`,
        participantId: 'u1',
        text: `depth ${i}`,
        time: new Date(Date.UTC(2026, 5, 7, 9, i)).toISOString(),
        ...(i > 0 ? { parentId: `d${i - 1}` } : {}),
      })),
    };
    const { container } = render(
      <div style={{ height: 400 }}>
        <SuperChat conversation={deep} currentParticipantId="u1" />
      </div>
    );
    const branch = container.querySelector<HTMLElement>(
      '[data-slot="superchat-message"][data-message-id="d29"]'
    )!;
    expect(branch.getAttribute('style')).toContain('min(580px, 30%)');
  });

  it('keeps keyboard focus on the thread when expanding via the replies pill', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={threaded}
          currentParticipantId="u1"
          defaultCollapsed
        />
      </div>
    );
    const rootRow = screen
      .getByText('root')
      .closest('[data-slot="superchat-message"]') as HTMLElement;
    const pill = rootRow.querySelector<HTMLButtonElement>(
      '[data-slot="superchat-thread-replies"]'
    )!;
    pill.focus();
    await user.keyboard('{Enter}');

    expect(screen.getByText('reply one')).toBeInTheDocument();
    const toggle = rootRow.querySelector<HTMLButtonElement>(
      '[data-slot="superchat-thread-toggle"]'
    )!;
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('never collapses replies under system rows (they have no toggle)', () => {
    render(
      <div style={{ height: 400 }}>
        <SuperChat
          conversation={{
            ...threaded,
            thread: [
              {
                id: 's1',
                participantId: 'u1',
                type: 'system',
                text: 'Shift change',
                time: '2026-06-07T08:59:00Z',
              },
              {
                id: 's2',
                participantId: 'a1',
                parentId: 's1',
                text: 'handoff note',
                time: '2026-06-07T08:59:30Z',
              },
            ],
          }}
          currentParticipantId="u1"
          defaultCollapsed
        />
      </div>
    );
    expect(screen.getByText('handoff note')).toBeInTheDocument();
  });

  it('SuperChatInbox forwards threaded and defaultCollapsed to the active panel', () => {
    const { container, rerender } = render(
      <div style={{ height: 400 }}>
        <SuperChatInbox
          conversations={[threaded]}
          currentParticipantId="u1"
          defaultCollapsed
        />
      </div>
    );
    const panel = () =>
      within(container.querySelector('[data-slot="superchat"]') as HTMLElement);
    expect(panel().getByText('second root')).toBeInTheDocument();
    expect(panel().queryByText('reply one')).toBeNull();

    rerender(
      <div style={{ height: 400 }}>
        <SuperChatInbox
          conversations={[threaded]}
          currentParticipantId="u1"
          threaded={false}
        />
      </div>
    );
    expect(panel().getByText('reply one')).toBeInTheDocument();
    expect(
      panel().queryByRole('button', { name: /Collapse replies/i })
    ).toBeNull();
  });
});

describe('SuperChatConversations', () => {
  const conversations: SuperChatConversation[] = [
    {
      id: 'c1',
      title: 'Intake',
      unread: 2,
      participants: [{ id: 'u1', kind: 'human', name: 'Alice Reyes' }],
      thread: [
        {
          id: 'm1',
          participantId: 'u1',
          text: 'hello',
          time: '2026-06-07T09:00:00Z',
        },
      ],
    },
    {
      id: 'c2',
      title: 'Follow-up',
      participants: [{ id: 'u1', kind: 'human', name: 'Alice Reyes' }],
      thread: [
        {
          id: 'm2',
          participantId: 'u1',
          text: 'later',
          time: '2026-06-07T10:00:00Z',
        },
      ],
    },
  ];

  it('renders the conversation list with an unread badge', () => {
    render(<SuperChatConversations conversations={conversations} />);
    expect(screen.getByText('Intake')).toBeInTheDocument();
    expect(screen.getByText('Follow-up')).toBeInTheDocument();
    expect(screen.getByText('unread messages', { exact: false }));
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it("keeps the unread badges' screen-reader text inside the scrolling list", () => {
    // sr-only is position: absolute. An unpositioned list lets it escape to
    // the page, so a long list makes the whole document taller than the
    // window. The list must be its containing block.
    const { container } = render(
      <SuperChatConversations conversations={conversations} />
    );
    const list = container.querySelector(
      '[data-slot="superchat-conversation-list"]'
    ) as HTMLElement;
    expect(list).toHaveClass('relative', 'overflow-y-auto');
    expect(list).toContainElement(
      screen.getByText('unread messages', { exact: false })
    );
  });

  it('fires onConversationOpened when a conversation is selected', async () => {
    const onConversationOpened = vi.fn();
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    render(
      <SuperChatConversations
        conversations={conversations}
        onConversationOpened={onConversationOpened}
      />
    );
    await user.click(screen.getByText('Follow-up'));
    expect(onConversationOpened).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'c2' })
    );
  });

  it('only animates unread badges that arrive after the first render', () => {
    const badgeOf = (title: string) =>
      screen
        .getByText(title)
        .closest('button')!
        .querySelector<HTMLElement>('[data-slot="superchat-unread-badge"]')!;

    const { rerender } = render(
      <MotionProvider>
        <SuperChatConversations conversations={conversations} />
      </MotionProvider>
    );
    // Present on mount: rendered at rest, no enter animation.
    expect(badgeOf('Intake').style.opacity).not.toBe('0');

    const inserted: SuperChatConversation = {
      ...conversations[1],
      id: 'c3',
      title: 'Referral',
      unread: 1,
    };
    rerender(
      <MotionProvider>
        <SuperChatConversations conversations={[...conversations, inserted]} />
      </MotionProvider>
    );
    // A row inserted later starts from the closed variant so its badge pops.
    expect(badgeOf('Referral').style.opacity).toBe('0');
  });

  it('fires onNewConversation from the new-conversation button', async () => {
    const onNewConversation = vi.fn();
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    render(
      <SuperChatConversations
        conversations={conversations}
        onNewConversation={onNewConversation}
      />
    );
    await user.click(screen.getByLabelText('New conversation'));
    expect(onNewConversation).toHaveBeenCalled();
  });

  it('renders listFooter after the last conversation, inside the list', () => {
    const { container } = render(
      <SuperChatConversations
        conversations={conversations}
        listFooter={<span>No older conversations</span>}
      />
    );
    const list = container.querySelector(
      '[data-slot="superchat-conversation-list"]'
    ) as HTMLElement;
    expect(
      within(list).getByText('No older conversations')
    ).toBeInTheDocument();
    expect(list.lastElementChild).toContainElement(
      screen.getByText('No older conversations')
    );
  });

  it('renders no footer element without listFooter', () => {
    const { container } = render(
      <SuperChatConversations conversations={conversations} />
    );
    expect(
      container.querySelector(
        '[data-slot="superchat-conversation-list-footer"]'
      )
    ).toBeNull();
  });

  describe('list header', () => {
    it('renders exactly as before when no header props are passed', () => {
      const { container } = render(
        <SuperChatConversations conversations={conversations} />
      );
      expect(screen.getByText('Conversations')).toBeInTheDocument();
      expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(
        container.querySelector('[data-slot="superchat-conversations-header"]')
      ).toBeNull();
    });

    it('replaces the heading with listTitle', () => {
      render(
        <SuperChatConversations
          conversations={conversations}
          listTitle="Work sessions"
        />
      );
      expect(screen.getByText('Work sessions')).toBeInTheDocument();
      expect(screen.queryByText('Conversations')).not.toBeInTheDocument();
    });

    it('hides the heading row when listTitle is null and there is no new button', () => {
      const { container } = render(
        <SuperChatConversations
          conversations={conversations}
          listTitle={null}
        />
      );
      expect(screen.queryByText('Conversations')).not.toBeInTheDocument();
      expect(
        container.querySelector('[data-slot="superchat-conversations-title"]')
      ).toBeNull();
    });

    it('keeps the new-conversation button when listTitle is null', () => {
      render(
        <SuperChatConversations
          conversations={conversations}
          listTitle={null}
          onNewConversation={() => {}}
        />
      );
      expect(screen.queryByText('Conversations')).not.toBeInTheDocument();
      expect(screen.getByLabelText('New conversation')).toBeInTheDocument();
    });

    it('renders listHeader content above the list', () => {
      render(
        <SuperChatConversations
          conversations={conversations}
          listHeader={<button type="button">Group by: Day</button>}
        />
      );
      const filter = screen.getByRole('button', { name: 'Group by: Day' });
      const list = screen.getByRole('list');
      expect(
        filter.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    });

    it('renders a labelled search box that reports each change', async () => {
      const onChange = vi.fn();
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      render(
        <SuperChatConversations
          conversations={conversations}
          search={{ value: '', onChange }}
        />
      );
      const box = screen.getByRole('searchbox', {
        name: 'Search conversations',
      });
      expect(box).toHaveAttribute('placeholder', 'Search…');
      await user.type(box, 'a');
      expect(onChange).toHaveBeenCalledWith('a');
    });

    it('uses the host labels for the search box', () => {
      render(
        <SuperChatConversations
          conversations={[]}
          search={{
            value: 'zzz',
            onChange: () => {},
            label: 'Search posts',
            placeholder: 'Search posts, people…',
            noResultsLabel: 'No matching posts',
          }}
        />
      );
      expect(
        screen.getByRole('searchbox', { name: 'Search posts' })
      ).toHaveAttribute('placeholder', 'Search posts, people…');
      expect(screen.getByRole('status')).toHaveTextContent('No matching posts');
    });

    it('announces no results only when a query matches nothing', () => {
      const search = { value: '', onChange: () => {} };
      const { rerender } = render(
        <SuperChatConversations conversations={[]} search={search} />
      );
      // An empty query with an empty list is not a "no results" state.
      expect(screen.getByRole('status')).toHaveTextContent('');

      rerender(
        <SuperChatConversations
          conversations={conversations}
          search={{ ...search, value: 'Intake' }}
        />
      );
      expect(screen.getByRole('status')).toHaveTextContent('');

      rerender(
        <SuperChatConversations
          conversations={[]}
          search={{ ...search, value: 'nothing' }}
        />
      );
      expect(screen.getByRole('status')).toHaveTextContent(
        'No matching conversations'
      );
    });
  });
});

describe('SuperChatInbox', () => {
  const conversations: SuperChatConversation[] = [
    {
      id: 'c1',
      title: 'Intake',
      participants: [
        { id: 'u1', kind: 'human', name: 'Alice Reyes' },
        { id: 'a1', kind: 'agent', name: 'Triage Agent', color: '#2563eb' },
      ],
      thread: [
        {
          id: 'm1',
          participantId: 'a1',
          text: 'first conversation',
          time: '2026-06-07T09:00:00Z',
        },
      ],
    },
    {
      id: 'c2',
      title: 'Follow-up',
      participants: [{ id: 'u1', kind: 'human', name: 'Alice Reyes' }],
      thread: [
        {
          id: 'm2',
          participantId: 'u1',
          text: 'second conversation',
          time: '2026-06-07T10:00:00Z',
        },
      ],
    },
  ];

  it('renders both the conversation list and the active panel', () => {
    const { container } = render(
      <div style={{ height: 400 }}>
        <SuperChatInbox
          conversations={conversations}
          currentParticipantId="u1"
          defaultActiveConversationId="c1"
        />
      </div>
    );
    expect(
      container.querySelector('[data-slot="superchat-conversations"]')
    ).not.toBeNull();
    const panel = container.querySelector('[data-slot="superchat"]');
    expect(panel).not.toBeNull();
    const thread = within(panel as HTMLElement);
    expect(thread.getByText('first conversation')).toBeInTheDocument();
  });

  it('starts on the list below sm, or on the chat with defaultMobileView="chat"', () => {
    const panelHidden = (defaultMobileView?: 'list' | 'chat') => {
      const { container, unmount } = render(
        <div style={{ height: 400 }}>
          <SuperChatInbox
            conversations={conversations}
            currentParticipantId="u1"
            defaultActiveConversationId="c1"
            defaultMobileView={defaultMobileView}
          />
        </div>
      );
      const hidden = (
        container.querySelector('[data-slot="superchat"]') as HTMLElement
      ).classList.contains('hidden');
      unmount();
      return hidden;
    };
    expect(panelHidden()).toBe(true);
    expect(panelHidden('chat')).toBe(false);
  });

  it('keeps the list on screen with defaultMobileView="chat" and no conversations', () => {
    const { container } = render(
      <div style={{ height: 400 }}>
        <SuperChatInbox
          conversations={[]}
          currentParticipantId="u1"
          defaultMobileView="chat"
        />
      </div>
    );
    // The empty panel has no Back control, so the list must stay reachable.
    expect(
      (
        container.querySelector(
          '[data-slot="superchat-conversations"]'
        ) as HTMLElement
      ).classList.contains('hidden')
    ).toBe(false);
  });

  it('forwards renderMessageFooter to the active panel', () => {
    render(
      <SuperChatInbox
        conversations={conversations}
        currentParticipantId="u1"
        defaultActiveConversationId="c1"
        renderMessageFooter={(message, { conversation }) =>
          `${conversation.title}: ${message.id}`
        }
      />
    );
    expect(screen.getByText('Intake: m1')).toBeInTheDocument();
  });

  it('forwards toolCallGroup to the active panel', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const onApprove = vi.fn();
    const withTools: SuperChatConversation[] = conversations.map((c, i) =>
      i === 0
        ? {
            ...c,
            thread: [
              ...c.thread,
              {
                id: 'm-tools',
                participantId: 'a1',
                time: '2026-06-07T10:00:00Z',
                content: [
                  {
                    type: 'tool_use' as const,
                    toolCall: {
                      id: 'tc1',
                      toolName: 'lookup',
                      parameters: [],
                      status: 'awaiting-approval' as const,
                      startedAt: '2026-06-07T10:00:00Z',
                    },
                  },
                ],
              },
            ],
          }
        : c
    );
    render(
      <SuperChatInbox
        conversations={withTools}
        currentParticipantId="u1"
        defaultActiveConversationId={withTools[0].id}
        toolCallGroup={{ onApprove }}
      />
    );
    expect(
      document.querySelector('[data-slot="ai-tool-call-group"]')
    ).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Allow once' }));
    expect(onApprove).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'tc1' }),
      { always: false }
    );
  });

  describe('resizable sidebar', () => {
    const renderInbox = (
      props: Partial<React.ComponentProps<typeof SuperChatInbox>> = {}
    ) =>
      render(
        <div style={{ height: 400 }}>
          <SuperChatInbox
            conversations={conversations}
            currentParticipantId="u1"
            {...props}
          />
        </div>
      );
    const sidebarWidth = (container: HTMLElement) =>
      (
        container.querySelector('[data-slot="superchat-inbox"]') as HTMLElement
      ).style.getPropertyValue('--superchat-sidebar-width');
    // jsdom has no PointerEvent, and fireEvent.pointer* drops clientX; a
    // MouseEvent of the pointer type carries it.
    const pointer = (
      el: HTMLElement,
      type: 'pointerdown' | 'pointermove' | 'pointerup',
      clientX = 0
    ) =>
      fireEvent(
        el,
        new MouseEvent(type, { bubbles: true, button: 0, clientX })
      );

    it('renders no divider and the default 256px width without resizableSidebar', () => {
      const { container } = renderInbox();
      expect(screen.queryByRole('separator')).toBeNull();
      expect(sidebarWidth(container)).toBe('256px');
    });

    it('exposes the divider as a labelled vertical separator', () => {
      renderInbox({ resizableSidebar: true });
      const handle = screen.getByRole('separator', {
        name: 'Resize conversation list',
      });
      expect(handle).toHaveAttribute('aria-orientation', 'vertical');
      expect(handle).toHaveAttribute('aria-valuenow', '256');
      expect(handle).toHaveAttribute('aria-valuemin', '200');
      expect(handle).toHaveAttribute('aria-valuemax', '480');
      expect(handle).toHaveAttribute('tabindex', '0');
      // Hidden below sm, where only one pane shows.
      expect(handle).toHaveClass('hidden', 'sm:block');
    });

    it('resizes by dragging, clamped to the min and max', () => {
      const onSidebarWidthChange = vi.fn();
      const { container } = renderInbox({
        resizableSidebar: true,
        onSidebarWidthChange,
      });
      const handle = screen.getByRole('separator');
      pointer(handle, 'pointerdown', 256);
      pointer(handle, 'pointermove', 300);
      expect(sidebarWidth(container)).toBe('300px');
      // Reported once the drag ends, not on every move.
      expect(onSidebarWidthChange).not.toHaveBeenCalled();
      pointer(handle, 'pointermove', 2000);
      expect(sidebarWidth(container)).toBe('480px');
      pointer(handle, 'pointermove', 0);
      expect(sidebarWidth(container)).toBe('200px');
      pointer(handle, 'pointerup');
      expect(onSidebarWidthChange).toHaveBeenCalledTimes(1);
      expect(onSidebarWidthChange).toHaveBeenCalledWith(200);
      pointer(handle, 'pointermove', 400);
      expect(sidebarWidth(container)).toBe('200px');
    });

    it('reports the width right away for a key press', () => {
      const onSidebarWidthChange = vi.fn();
      renderInbox({ resizableSidebar: true, onSidebarWidthChange });
      fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowRight' });
      expect(onSidebarWidthChange).toHaveBeenCalledWith(272);
    });

    it('reverts a drag to a controlled sidebarWidth the host did not update', () => {
      const { container } = renderInbox({
        resizableSidebar: true,
        sidebarWidth: 360,
      });
      const handle = screen.getByRole('separator');
      pointer(handle, 'pointerdown', 360);
      pointer(handle, 'pointermove', 400);
      expect(sidebarWidth(container)).toBe('400px');
      pointer(handle, 'pointerup');
      expect(sidebarWidth(container)).toBe('360px');
    });

    it('resizes with the arrow keys, Home and End', () => {
      renderInbox({ resizableSidebar: true });
      const handle = screen.getByRole('separator');
      fireEvent.keyDown(handle, { key: 'ArrowRight' });
      expect(handle).toHaveAttribute('aria-valuenow', '272');
      fireEvent.keyDown(handle, { key: 'ArrowLeft' });
      fireEvent.keyDown(handle, { key: 'ArrowLeft' });
      expect(handle).toHaveAttribute('aria-valuenow', '240');
      fireEvent.keyDown(handle, { key: 'End' });
      expect(handle).toHaveAttribute('aria-valuenow', '480');
      fireEvent.keyDown(handle, { key: 'Home' });
      expect(handle).toHaveAttribute('aria-valuenow', '200');
    });

    it('inverts drag and arrow keys in RTL', () => {
      const { container } = render(
        <div dir="rtl" style={{ height: 400 }}>
          <SuperChatInbox
            conversations={conversations}
            currentParticipantId="u1"
            resizableSidebar
          />
        </div>
      );
      const handle = screen.getByRole('separator');
      // jsdom doesn't inherit `direction` from `dir`; set it on the handle.
      handle.style.direction = 'rtl';
      fireEvent.keyDown(handle, { key: 'ArrowLeft' });
      expect(handle).toHaveAttribute('aria-valuenow', '272');
      pointer(handle, 'pointerdown', 500);
      pointer(handle, 'pointermove', 450);
      expect(sidebarWidth(container)).toBe('322px');
    });

    it('restores defaultSidebarWidth on double-click', () => {
      const onSidebarWidthChange = vi.fn();
      renderInbox({
        resizableSidebar: true,
        sidebarWidth: 400,
        defaultSidebarWidth: 300,
        onSidebarWidthChange,
      });
      fireEvent.doubleClick(screen.getByRole('separator'));
      expect(onSidebarWidthChange).toHaveBeenCalledWith(300);
    });

    it('follows a controlled sidebarWidth', () => {
      const { container } = renderInbox({
        resizableSidebar: true,
        sidebarWidth: 360,
      });
      const handle = screen.getByRole('separator');
      fireEvent.keyDown(handle, { key: 'ArrowRight' });
      // Controlled: the width stays until the host passes the new one.
      expect(sidebarWidth(container)).toBe('360px');
    });

    it('limits the width so the panel keeps 240px, and announces it', () => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private cb: (e: unknown[]) => void) {}
          observe() {
            this.cb([{ contentRect: { width: 600 } }]);
          }
          disconnect() {}
        }
      );
      try {
        const { container } = renderInbox({
          resizableSidebar: true,
          sidebarWidth: 480,
        });
        const handle = screen.getByRole('separator');
        expect(sidebarWidth(container)).toBe('360px');
        expect(handle).toHaveAttribute('aria-valuenow', '360');
        expect(handle).toHaveAttribute('aria-valuemax', '360');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('lowers the sidebar minimum when the inbox is too narrow for both panes', () => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private cb: (e: unknown[]) => void) {}
          observe() {
            this.cb([{ contentRect: { width: 400 } }]);
          }
          disconnect() {}
        }
      );
      try {
        const { container } = renderInbox({ resizableSidebar: true });
        const handle = screen.getByRole('separator');
        // 400 - 240 for the panel leaves 160 for the list, below its 200 minimum.
        expect(sidebarWidth(container)).toBe('160px');
        expect(handle).toHaveAttribute('aria-valuemin', '160');
        expect(handle).toHaveAttribute('aria-valuemax', '160');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('re-clamps a drag in progress when the inbox shrinks', () => {
      let resize: (width: number) => void = () => {};
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private cb: (e: unknown[]) => void) {}
          observe(target: Element) {
            // Other parts observe too; drive only the inbox's own observer.
            if (target.getAttribute('data-slot') !== 'superchat-inbox') return;
            resize = (width) => this.cb([{ contentRect: { width } }]);
            this.cb([{ contentRect: { width: 1000 } }]);
          }
          disconnect() {}
        }
      );
      try {
        const { container } = renderInbox({ resizableSidebar: true });
        const handle = screen.getByRole('separator');
        pointer(handle, 'pointerdown', 256);
        pointer(handle, 'pointermove', 480);
        expect(sidebarWidth(container)).toBe('480px');
        act(() => resize(600));
        expect(sidebarWidth(container)).toBe('360px');
        expect(handle).toHaveAttribute('aria-valuenow', '360');
        expect(handle).toHaveAttribute('aria-valuemax', '360');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('saves the default on double-click even when a narrow inbox already shows it', () => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private cb: (e: unknown[]) => void) {}
          observe() {
            this.cb([{ contentRect: { width: 496 } }]);
          }
          disconnect() {}
        }
      );
      try {
        const onSidebarWidthChange = vi.fn();
        const { container } = renderInbox({
          resizableSidebar: true,
          sidebarWidth: 480,
          onSidebarWidthChange,
        });
        expect(sidebarWidth(container)).toBe('256px');
        fireEvent.doubleClick(screen.getByRole('separator'));
        expect(onSidebarWidthChange).toHaveBeenCalledWith(256);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('keeps the stored width when a key press leaves the divider where it is', () => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private cb: (e: unknown[]) => void) {}
          observe() {
            this.cb([{ contentRect: { width: 600 } }]);
          }
          disconnect() {}
        }
      );
      try {
        const onSidebarWidthChange = vi.fn();
        const { container } = renderInbox({
          resizableSidebar: true,
          sidebarWidth: 480,
          onSidebarWidthChange,
        });
        expect(sidebarWidth(container)).toBe('360px');
        fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowRight' });
        expect(onSidebarWidthChange).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('saves the default itself on reset in an inbox too narrow to show it', () => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private cb: (e: unknown[]) => void) {}
          observe() {
            this.cb([{ contentRect: { width: 480 } }]);
          }
          disconnect() {}
        }
      );
      try {
        const onSidebarWidthChange = vi.fn();
        const { container } = renderInbox({
          resizableSidebar: true,
          sidebarWidth: 480,
          onSidebarWidthChange,
        });
        expect(sidebarWidth(container)).toBe('240px');
        fireEvent.doubleClick(screen.getByRole('separator'));
        expect(onSidebarWidthChange).toHaveBeenCalledWith(256);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('renders no divider when the sidebar is hidden', () => {
      renderInbox({ resizableSidebar: true, showSidebar: false });
      expect(screen.queryByRole('separator')).toBeNull();
    });
  });

  it('passes the list header props through to the conversation list', () => {
    const { container } = render(
      <div style={{ height: 400 }}>
        <SuperChatInbox
          conversations={conversations}
          currentParticipantId="u1"
          listTitle="Days"
          listHeader={<span>Team: Platform</span>}
          search={{ value: '', onChange: () => {} }}
        />
      </div>
    );
    const list = within(
      container.querySelector(
        '[data-slot="superchat-conversations"]'
      ) as HTMLElement
    );
    expect(list.getByText('Days')).toBeInTheDocument();
    expect(list.getByText('Team: Platform')).toBeInTheDocument();
    expect(
      list.getByRole('searchbox', { name: 'Search conversations' })
    ).toBeInTheDocument();
  });

  it('keeps the open conversation and its draft when a search empties the list', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const inbox = (
      query: string,
      listConversations?: SuperChatConversation[]
    ) => (
      <div style={{ height: 400 }}>
        <SuperChatInbox
          conversations={conversations}
          listConversations={listConversations}
          currentParticipantId="u1"
          defaultActiveConversationId="c1"
          search={{ value: query, onChange: () => {} }}
        />
      </div>
    );
    const { container, rerender } = render(inbox(''));
    await user.type(screen.getByLabelText('Message'), 'unsent reply');

    rerender(inbox('nothing', []));

    const panel = within(
      container.querySelector('[data-slot="superchat"]') as HTMLElement
    );
    expect(panel.getByText('first conversation')).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toHaveValue('unsent reply');
    expect(screen.getByRole('status')).toHaveTextContent(
      'No matching conversations'
    );
  });

  it('highlights no row when the open conversation is filtered out of the list', () => {
    render(
      <div style={{ height: 400 }}>
        <SuperChatInbox
          conversations={conversations}
          listConversations={conversations.filter((c) => c.id === 'c2')}
          currentParticipantId="u1"
          defaultActiveConversationId="c1"
        />
      </div>
    );
    const list = screen.getByRole('list');
    expect(within(list).getByText('Follow-up')).toBeInTheDocument();
    expect(within(list).queryByText('Intake')).not.toBeInTheDocument();
    expect(list.querySelector('[aria-current="true"]')).not.toBeInTheDocument();
  });

  it('switches the active panel when another conversation is opened', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const { container } = render(
      <div style={{ height: 400 }}>
        <SuperChatInbox
          conversations={conversations}
          currentParticipantId="u1"
          defaultActiveConversationId="c1"
        />
      </div>
    );
    const panel = () =>
      within(container.querySelector('[data-slot="superchat"]') as HTMLElement);
    expect(panel().getByText('first conversation')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Follow-up/ }));
    expect(panel().getByText('second conversation')).toBeInTheDocument();
  });

  describe('nested children (accordion)', () => {
    const today: SuperChatConversation['thread'][number] = {
      id: 'n1',
      participantId: 'u1',
      text: 'sent today',
      time: '2026-06-07T09:00:00Z',
    };
    const older: SuperChatConversation['thread'][number] = {
      id: 'n2',
      participantId: 'u1',
      text: 'sent long ago',
      time: '2025-01-07T09:00:00Z',
    };
    const participants = [
      { id: 'u1', kind: 'human' as const, name: 'Alice Reyes' },
    ];
    const rooms: SuperChatConversation[] = [
      {
        id: 'room',
        title: 'Bed 12',
        participants,
        thread: [older, today],
        children: [
          { id: 'room:today', title: 'Today', participants, thread: [today] },
          { id: 'room:older', title: 'Older', participants, thread: [older] },
        ],
      },
      {
        id: 'other',
        title: 'Pharmacy',
        participants,
        thread: [{ ...today, id: 'o1', text: 'pharmacy note' }],
      },
    ];

    function renderRooms() {
      return render(
        <div style={{ height: 400 }}>
          <SuperChatInbox
            conversations={rooms}
            currentParticipantId="u1"
            defaultActiveConversationId="other"
          />
        </div>
      );
    }

    it('opens a header with all messages and nests its children', async () => {
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      const { container } = renderRooms();
      const header = screen.getByRole('button', { name: /^Bed 12/ });
      expect(header).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('button', { name: /^Today/ })).toBeNull();

      await user.click(header);
      expect(header).toHaveAttribute('aria-expanded', 'true');
      expect(header).toHaveAttribute('aria-current', 'true');
      const panel = within(
        container.querySelector('[data-slot="superchat"]') as HTMLElement
      );
      expect(panel.getByText('sent today')).toBeInTheDocument();
      expect(panel.getByText('sent long ago')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Today 1 messages' })
      ).toBeInTheDocument();

      // Clicking the active header again collapses it.
      await user.click(header);
      expect(header).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('button', { name: /^Today/ })).toBeNull();
    });

    it('opens a child with only its messages and the parent in the title', async () => {
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      const { container } = renderRooms();
      await user.click(screen.getByRole('button', { name: /^Bed 12/ }));
      const child = screen.getByRole('button', { name: 'Older 1 messages' });
      await user.click(child);

      expect(child).toHaveAttribute('aria-current', 'true');
      const panelEl = container.querySelector(
        '[data-slot="superchat"]'
      ) as HTMLElement;
      const panel = within(panelEl);
      expect(panel.getByText('sent long ago')).toBeInTheDocument();
      expect(panel.queryByText('sent today')).toBeNull();
      expect(
        panel.getByRole('heading', { name: 'Bed 12 · Older' })
      ).toBeInTheDocument();
      // The parent stays expanded but is no longer the current item.
      const header = screen.getByRole('button', { name: /^Bed 12/ });
      expect(header).toHaveAttribute('aria-expanded', 'true');
      expect(header).not.toHaveAttribute('aria-current');
    });

    it('follows host-driven selection after a header click', async () => {
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      const withTwoRooms: SuperChatConversation[] = [
        ...rooms,
        {
          id: 'room2',
          title: 'Bed 14',
          participants,
          thread: [{ ...older, id: 'r2' }],
          children: [
            {
              id: 'room2:older',
              title: 'Older',
              participants,
              thread: [{ ...older, id: 'r2' }],
            },
          ],
        },
      ];
      const renderList = (activeConversationId: string) => (
        <SuperChatConversations
          conversations={withTwoRooms}
          activeConversationId={activeConversationId}
        />
      );
      const { rerender } = render(renderList('other'));
      await user.click(screen.getByRole('button', { name: /^Bed 12/ }));
      rerender(renderList('room')); // the host follows the click
      expect(screen.getByRole('button', { name: /^Bed 12/ })).toHaveAttribute(
        'aria-expanded',
        'true'
      );

      // The host then moves the selection to a child of another room.
      rerender(renderList('room2:older'));
      expect(screen.getByRole('button', { name: /^Bed 14/ })).toHaveAttribute(
        'aria-expanded',
        'true'
      );
      expect(screen.getByRole('button', { name: /^Bed 12/ })).toHaveAttribute(
        'aria-expanded',
        'false'
      );
      expect(
        screen.getByRole('button', { name: 'Older 1 messages' })
      ).toHaveAttribute('aria-current', 'true');
    });

    it('keeps an active child visible even after its parent was collapsed', async () => {
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      const withTwoRooms: SuperChatConversation[] = [
        ...rooms,
        {
          id: 'room2',
          title: 'Bed 14',
          participants,
          thread: [{ ...older, id: 'r2' }],
        },
      ];
      const renderList = (activeConversationId: string) => (
        <SuperChatConversations
          conversations={withTwoRooms}
          activeConversationId={activeConversationId}
        />
      );
      const bed12 = () => screen.getByRole('button', { name: /^Bed 12/ });
      const { rerender } = render(renderList('room'));
      await user.click(bed12()); // collapse the active room
      expect(bed12()).toHaveAttribute('aria-expanded', 'false');

      // Direct: the host selects a child of the collapsed room.
      rerender(renderList('room:older'));
      expect(bed12()).toHaveAttribute('aria-expanded', 'true');
      expect(
        screen.getByRole('button', { name: 'Older 1 messages' })
      ).toHaveAttribute('aria-current', 'true');

      // Return: collapse again, select elsewhere, then come back to a child.
      rerender(renderList('room'));
      await user.click(bed12());
      expect(bed12()).toHaveAttribute('aria-expanded', 'false');
      rerender(renderList('room2'));
      rerender(renderList('room:today'));
      expect(bed12()).toHaveAttribute('aria-expanded', 'true');
      expect(
        screen.getByRole('button', { name: 'Today 1 messages' })
      ).toHaveAttribute('aria-current', 'true');
    });

    it('keeps only one header open at a time', async () => {
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      const withTwoRooms = [
        ...rooms,
        {
          id: 'room2',
          title: 'Bed 14',
          participants,
          thread: [{ ...older, id: 'r2' }],
          children: [
            {
              id: 'room2:older',
              title: 'Older',
              participants,
              thread: [{ ...older, id: 'r2' }],
            },
          ],
        },
      ];
      render(
        <div style={{ height: 400 }}>
          <SuperChatInbox
            conversations={withTwoRooms}
            currentParticipantId="u1"
            defaultActiveConversationId="other"
          />
        </div>
      );
      const bed12 = screen.getByRole('button', { name: /^Bed 12/ });
      const bed14 = screen.getByRole('button', { name: /^Bed 14/ });
      await user.click(bed12);
      await user.click(bed14);
      expect(bed14).toHaveAttribute('aria-expanded', 'true');
      expect(bed12).toHaveAttribute('aria-expanded', 'false');

      // Opening a plain entry closes the accordion.
      await user.click(screen.getByRole('button', { name: /^Pharmacy/ }));
      expect(bed14).toHaveAttribute('aria-expanded', 'false');
    });

    it('highlights a child given as the default, uncontrolled', async () => {
      const { default: userEvent } =
        await import('@testing-library/user-event');
      const user = userEvent.setup();
      render(
        <SuperChatConversations
          conversations={rooms}
          defaultActiveConversationId="room:older"
        />
      );
      const older = screen.getByRole('button', { name: 'Older 1 messages' });
      expect(older).toHaveAttribute('aria-current', 'true');

      await user.click(
        screen.getByRole('button', { name: 'Today 1 messages' })
      );
      expect(
        screen.getByRole('button', { name: 'Today 1 messages' })
      ).toHaveAttribute('aria-current', 'true');
      expect(
        screen.getByRole('button', { name: /^Bed 12/ })
      ).not.toHaveAttribute('aria-current');
    });

    it('points aria-controls at the child list even when the id has spaces', () => {
      render(
        <SuperChatConversations
          conversations={[{ ...rooms[0], id: 'bed 12' }]}
          defaultActiveConversationId="bed 12"
        />
      );
      const header = screen.getByRole('button', { name: /^Bed 12/ });
      const controls = header.getAttribute('aria-controls')!;
      expect(controls).not.toMatch(/\s/);
      expect(document.getElementById(controls)).toHaveAttribute(
        'data-slot',
        'superchat-conversation-children'
      );
    });
  });
});

describe('SuperChat composer options', () => {
  const convo: SuperChatConversation = {
    id: 'opts',
    title: 'Agent chat',
    participants: [
      { id: 'u1', kind: 'human', name: 'Me' },
      { id: 'a1', kind: 'agent', name: 'Agent' },
    ],
    thread: [],
  };
  const agents = [
    { id: 'a1', label: 'Triage Agent' },
    { id: 'a2', label: 'Scribe' },
  ];
  const models = [
    { provider: 'openai', model: 'gpt-5.2', label: 'gpt-5.2' },
    { provider: 'anthropic', model: 'claude-opus-5', label: 'claude-opus-5' },
  ];

  it('renders controlled agent and model selectors and reports changes', async () => {
    const onAgentChange = vi.fn();
    render(
      <SuperChat
        conversation={convo}
        currentParticipantId="u1"
        agents={agents}
        selectedAgent="a1"
        onAgentChange={onAgentChange}
        modelSelectorProps={{
          models,
          value: { provider: 'openai', model: 'gpt-5.2' },
          onChange: vi.fn(),
        }}
      />
    );
    const agentTrigger = screen.getByRole('button', {
      name: 'Select agent: Triage Agent',
    });
    expect(screen.getByRole('button', { name: /gpt-5\.2/ })).toBeTruthy();
    fireEvent.click(agentTrigger);
    const scribe = await screen.findByRole('menuitemradio', { name: /Scribe/ });
    fireEvent.click(scribe);
    expect(onAgentChange).toHaveBeenCalledWith('a2');
  });

  it('forwards localized agent and stop labels', () => {
    render(
      <SuperChat
        conversation={convo}
        currentParticipantId="u1"
        agents={agents}
        selectedAgent={null}
        agentSelectorLabel="Elegir agente"
        isStreaming
        onStop={vi.fn()}
        stopLabel="Detener"
      />
    );
    expect(screen.getByRole('button', { name: 'Elegir agente' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Detener' })).toBeTruthy();
  });

  it('omits selectors when not configured', () => {
    render(<SuperChat conversation={convo} currentParticipantId="u1" />);
    expect(screen.queryByRole('button', { name: /Select agent/ })).toBeNull();
  });

  it('keeps an accessible name when the header is hidden', () => {
    render(
      <SuperChat
        conversation={convo}
        currentParticipantId="u1"
        showHeader={false}
      />
    );
    expect(screen.getByRole('group', { name: 'Agent chat' })).toBeTruthy();
    expect(document.querySelector('[data-slot="superchat-header"]')).toBeNull();
  });

  describe('headerActions', () => {
    const actions = (
      <>
        <button type="button">Rename</button>
        <button type="button">Share</button>
      </>
    );

    it('renders host actions in the header, after Back and before Close', () => {
      render(
        <SuperChat
          conversation={convo}
          currentParticipantId="u1"
          headerActions={actions}
          onBack={() => {}}
          onConversationClosed={() => {}}
        />
      );
      const header = document.querySelector(
        '[data-slot="superchat-header"]'
      ) as HTMLElement;
      const slot = header.querySelector(
        '[data-slot="superchat-header-actions"]'
      ) as HTMLElement;
      expect(
        within(slot).getByRole('button', { name: 'Rename' })
      ).toBeInTheDocument();
      // DOM (and so tab) order: Back → title → host actions → Close.
      expect(
        within(header)
          .getAllByRole('button')
          .map((b) => b.getAttribute('aria-label') ?? b.textContent)
      ).toEqual([
        'Back to conversations',
        'Rename',
        'Share',
        'Close conversation',
      ]);
    });

    it('keeps Close focused when actions appear or go away', () => {
      const { rerender } = render(
        <SuperChat
          conversation={convo}
          currentParticipantId="u1"
          onConversationClosed={() => {}}
        />
      );
      const close = screen.getByRole('button', { name: 'Close conversation' });
      close.focus();

      rerender(
        <SuperChat
          conversation={convo}
          currentParticipantId="u1"
          headerActions={actions}
          onConversationClosed={() => {}}
        />
      );
      expect(screen.getByRole('button', { name: 'Close conversation' })).toBe(
        close
      );
      expect(close).toHaveFocus();

      rerender(
        <SuperChat
          conversation={convo}
          currentParticipantId="u1"
          onConversationClosed={() => {}}
        />
      );
      expect(close).toHaveFocus();
    });

    it('clips the participant row only when actions share the header', () => {
      const participantsRow = () =>
        document.querySelector(
          '[data-slot="superchat-participants"]'
        ) as HTMLElement;
      const { rerender } = render(
        <SuperChat
          conversation={convo}
          currentParticipantId="u1"
          onConversationClosed={() => {}}
        />
      );
      expect(participantsRow()).not.toHaveClass('overflow-hidden');

      rerender(
        <SuperChat
          conversation={convo}
          currentParticipantId="u1"
          headerActions={actions}
          onConversationClosed={() => {}}
        />
      );
      expect(participantsRow()).toHaveClass('overflow-hidden');
    });

    it('omits the slot when not provided or the header is hidden', () => {
      const { rerender } = render(
        <SuperChat
          conversation={convo}
          currentParticipantId="u1"
          onConversationClosed={() => {}}
        />
      );
      expect(
        document.querySelector('[data-slot="superchat-header-actions"]')
      ).toBeNull();
      expect(
        screen.getByRole('button', { name: 'Close conversation' })
      ).toBeInTheDocument();

      rerender(
        <SuperChat
          conversation={convo}
          currentParticipantId="u1"
          headerActions={actions}
          showHeader={false}
        />
      );
      expect(screen.queryByRole('button', { name: 'Rename' })).toBeNull();
    });
  });
});

describe('SuperChatInbox panel props', () => {
  const conversations: SuperChatConversation[] = [
    {
      id: 'c1',
      title: 'Intake',
      participants: [
        { id: 'u1', kind: 'human', name: 'Alice Reyes' },
        { id: 'a1', kind: 'agent', name: 'Triage Agent' },
      ],
      thread: [
        {
          id: 'm1',
          participantId: 'a1',
          text: 'first conversation',
          time: '2026-06-07T09:00:00Z',
        },
      ],
    },
    {
      id: 'c2',
      title: 'Follow-up',
      participants: [{ id: 'u1', kind: 'human', name: 'Alice Reyes' }],
      thread: [
        {
          id: 'm2',
          participantId: 'u1',
          text: 'second conversation',
          time: '2026-06-07T10:00:00Z',
        },
      ],
    },
  ];
  const renderInbox = (
    props: Partial<React.ComponentProps<typeof SuperChatInbox>> = {}
  ) =>
    render(
      <SuperChatInbox
        conversations={conversations}
        currentParticipantId="u1"
        defaultActiveConversationId="c1"
        {...props}
      />
    );
  const panel = () =>
    document.querySelector('section[data-slot="superchat"]') as HTMLElement;

  it('forwards showHeader', () => {
    renderInbox({ showHeader: false });
    expect(document.querySelector('[data-slot="superchat-header"]')).toBeNull();
    expect(screen.getByRole('group', { name: 'Intake' })).toBeInTheDocument();
  });

  it('keeps a small-screen Back control when the header is hidden', () => {
    renderInbox({ showHeader: false });
    const list = document.querySelector(
      '[data-slot="superchat-conversations"]'
    ) as HTMLElement;
    fireEvent.click(screen.getByRole('button', { name: /Follow-up/ }));
    expect(list).toHaveClass('hidden');
    expect(panel()).not.toHaveClass('hidden');

    fireEvent.click(
      within(panel()).getByRole('button', { name: 'Back to conversations' })
    );
    expect(list).not.toHaveClass('hidden');
    expect(panel()).toHaveClass('hidden');
  });

  it('forwards headerActions, shown beside Back in the panel header', () => {
    renderInbox({
      headerActions: <button type="button">Share conversation</button>,
    });
    const header = within(panel()).getByRole('banner');
    expect(
      within(header).getByRole('button', { name: 'Share conversation' })
    ).toBeInTheDocument();
    expect(
      within(header).getByRole('button', { name: 'Back to conversations' })
    ).toBeInTheDocument();
  });

  it('forwards placeholder', () => {
    renderInbox({ placeholder: 'Ask the team' });
    expect(screen.getByLabelText('Message')).toHaveAttribute(
      'placeholder',
      'Ask the team'
    );
  });

  it('forwards allowAttachments', () => {
    const { unmount } = renderInbox();
    expect(
      screen.getByRole('button', { name: 'Add to message' })
    ).toBeInTheDocument();
    unmount();
    renderInbox({ allowAttachments: false });
    expect(screen.queryByRole('button', { name: 'Add to message' })).toBeNull();
  });

  it('forwards the agent selector props', async () => {
    const onAgentChange = vi.fn();
    renderInbox({
      agents: [
        { id: 'a1', label: 'Triage Agent' },
        { id: 'a2', label: 'Scribe' },
      ],
      selectedAgent: 'a1',
      onAgentChange,
      agentSelectorLabel: 'Pick agent',
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Pick agent: Triage Agent' })
    );
    fireEvent.click(
      await screen.findByRole('menuitemradio', { name: /Scribe/ })
    );
    expect(onAgentChange).toHaveBeenCalledWith('a2');
  });

  it('forwards modelSelectorProps and composerSelectorsEndSlot', () => {
    renderInbox({
      modelSelectorProps: {
        models: [{ provider: 'openai', model: 'gpt-5.2', label: 'gpt-5.2' }],
        value: { provider: 'openai', model: 'gpt-5.2' },
        onChange: vi.fn(),
      },
      composerSelectorsEndSlot: <span>Voice: on</span>,
    });
    expect(screen.getByRole('button', { name: /gpt-5\.2/ })).toBeTruthy();
    expect(screen.getByText('Voice: on')).toBeInTheDocument();
  });

  it('forwards isStreaming, onStop and stopLabel', () => {
    const onStop = vi.fn();
    renderInbox({ isStreaming: true, onStop, stopLabel: 'Halt' });
    fireEvent.click(screen.getByRole('button', { name: 'Halt' }));
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('forwards dictation', () => {
    const { unmount } = renderInbox();
    expect(
      screen.queryByRole('button', { name: 'Start dictation' })
    ).toBeNull();
    unmount();
    renderInbox({ dictation: { transcribe: async () => '' } });
    expect(
      screen.getByRole('button', { name: 'Start dictation' })
    ).toBeInTheDocument();
  });

  describe('controlled activeConversationId', () => {
    it('shows the empty panel, not another thread, for an unknown id', () => {
      renderInbox({
        defaultActiveConversationId: undefined,
        activeConversationId: 'not-loaded',
      });
      expect(screen.getByText('No conversation selected')).toBeInTheDocument();
      // No thread at all (the list still previews both conversations).
      expect(screen.queryByRole('log', { name: 'Messages' })).toBeNull();
      expect(screen.getAllByText('first conversation')).toHaveLength(1);
      // No list row claims to be the open conversation.
      expect(
        document.querySelectorAll(
          '[data-slot="superchat-conversations"] [aria-current]'
        )
      ).toHaveLength(0);
    });

    it('opens the conversation once the host loads it', () => {
      const { rerender } = render(
        <SuperChatInbox
          conversations={conversations}
          currentParticipantId="u1"
          activeConversationId="c3"
        />
      );
      expect(screen.queryByRole('log', { name: 'Messages' })).toBeNull();
      rerender(
        <SuperChatInbox
          conversations={[
            ...conversations,
            {
              id: 'c3',
              title: 'Deep link',
              participants: [{ id: 'u1', kind: 'human', name: 'Alice Reyes' }],
              thread: [
                {
                  id: 'm3',
                  participantId: 'u1',
                  text: 'third conversation',
                  time: '2026-06-07T11:00:00Z',
                },
              ],
            },
          ]}
          currentParticipantId="u1"
          activeConversationId="c3"
        />
      );
      expect(
        within(screen.getByRole('log', { name: 'Messages' })).getByText(
          'third conversation'
        )
      ).toBeInTheDocument();
      expect(screen.queryByText('No conversation selected')).toBeNull();
    });

    it('still falls back to the first conversation when uncontrolled', () => {
      renderInbox({ defaultActiveConversationId: 'not-loaded' });
      expect(
        within(screen.getByRole('log', { name: 'Messages' })).getByText(
          'first conversation'
        )
      ).toBeInTheDocument();
      expect(
        document.querySelectorAll(
          '[data-slot="superchat-conversations"] [aria-current]'
        )
      ).toHaveLength(1);
    });
  });
});
