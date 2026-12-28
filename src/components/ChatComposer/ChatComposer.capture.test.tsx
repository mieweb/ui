import * as React from 'react';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { ChatComposer, type ChatComposerHandle } from './ChatComposer';

const scan = () => new File(['mock scan'], 'page.jpg', { type: 'image/jpeg' });
const dockedDocument = {
  defaultMode: 'docked',
  actions: ['document'],
} as const;
const ribbon = () =>
  screen.getByRole('toolbar', { name: 'Record and capture' });
const addButton = (container: HTMLElement) =>
  container.querySelector<HTMLButtonElement>(
    '[data-slot="chat-composer-add-button"]'
  )!;

class TestRecorder {
  state: 'inactive' | 'recording' = 'inactive';
  mimeType = 'audio/webm';
  ondataavailable?: (event: { data: Blob }) => void;
  onstop?: () => void;

  start() {
    this.state = 'recording';
  }

  stop() {
    this.state = 'inactive';
    queueMicrotask(() => {
      this.ondataavailable?.({ data: new Blob(['recording']) });
      this.onstop?.();
    });
  }
}

function mockMedia() {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }], getVideoTracks: () => [] };
  const getUserMedia = vi.fn(async () => stream);
  const getDisplayMedia = vi.fn(async () => stream);
  vi.stubGlobal('MediaRecorder', TestRecorder);
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia, getDisplayMedia },
  });
  return { stop, stream, getUserMedia, getDisplayMedia };
}

afterEach(() => vi.unstubAllGlobals());

describe('ChatComposer capture ribbon', () => {
  it('preserves file picking, host slots, and imperative staging when capture is off', async () => {
    const ref = React.createRef<ChatComposerHandle>();
    const choice = vi.fn();
    const { container } = renderWithTheme(
      <ChatComposer
        ref={ref}
        onSend={vi.fn()}
        captureRibbon={false}
        headerSlot={<span>Host header</span>}
        micSlot={<button type="button">Host microphone</button>}
        addMenuItems={[
          { id: 'template', label: 'Choose template', onSelect: choice },
        ]}
      />
    );
    fireEvent.click(addButton(container));
    expect(
      await screen.findByRole('menuitem', { name: 'Attach files' })
    ).toBeVisible();
    expect(
      screen.queryByRole('menuitem', { name: 'Dock capture ribbon' })
    ).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Choose template' }));
    expect(choice).toHaveBeenCalledOnce();
    expect(screen.getByText('Host header')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Host microphone' })
    ).toBeVisible();
    act(() => {
      expect(ref.current?.addFiles([scan()])).toBeUndefined();
    });
    expect(screen.getByText('page.jpg')).toBeVisible();
  });

  it('moves a host video action between the dock and menu, leaving the app shortcut separate', async () => {
    const record = vi.fn();
    const external = vi.fn();
    const video = {
      id: 'host-video',
      label: 'Record video',
      icon: <span aria-hidden>V</span>,
      run: record,
    };
    const { container } = renderWithTheme(
      <ChatComposer
        leadingSlot={
          <button type="button" onClick={external}>
            Open video app
          </button>
        }
        captureRibbon={{
          defaultMode: 'docked',
          actions: ['file'],
          extraCaptures: [
            video,
            { ...video, label: 'Duplicate' },
            { ...video, id: 'file', label: 'Reserved' },
            { ...video, id: 'hidden', available: false },
          ],
        }}
      />
    );
    fireEvent.click(
      within(ribbon()).getByRole('button', { name: 'Record video' })
    );
    expect(record).toHaveBeenCalledOnce();
    expect(external).not.toHaveBeenCalled();
    expect(screen.queryByText('Duplicate')).toBeNull();
    expect(
      within(ribbon()).getByRole('button', { name: 'Attach files' })
    ).toBeVisible();
    fireEvent.click(
      screen.getByRole('button', { name: 'Undock capture ribbon' })
    );
    fireEvent.click(addButton(container));
    expect(
      screen.queryByRole('menuitem', { name: /Reserved|Duplicate/ })
    ).toBeNull();
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Record video' })
    );
    expect(addButton(container)).toHaveFocus();
    expect(record).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: 'Open video app' }));
    expect(external).toHaveBeenCalledOnce();
    expect(record).toHaveBeenCalledTimes(2);
  });

  it('removes host captures when unavailable, disabled, read-only or attachments are off', () => {
    const video = {
      id: 'host-video',
      label: 'Record video',
      icon: <span aria-hidden>V</span>,
      run: vi.fn(),
    };
    const options = {
      defaultMode: 'docked',
      actions: [],
      extraCaptures: [video],
    } as const;
    const { rerender } = renderWithTheme(
      <ChatComposer captureRibbon={options} />
    );
    expect(ribbon()).toBeVisible();
    for (const props of [
      { disabled: true },
      { readOnly: true },
      { allowAttachments: false },
    ]) {
      rerender(<ChatComposer {...props} captureRibbon={options} />);
      expect(screen.queryByRole('toolbar')).toBeNull();
    }
    rerender(
      <ChatComposer
        captureRibbon={{
          ...options,
          extraCaptures: [{ ...video, available: false }],
        }}
      />
    );
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(video.run).not.toHaveBeenCalled();
  });

  it('omits unsupported actions without leaving an empty dock or + menu', () => {
    const { container } = renderWithTheme(
      <ChatComposer
        onSend={vi.fn()}
        captureRibbon={{
          defaultMode: 'docked',
          actions: ['record-audio', 'record-screen', 'screenshot', 'document'],
          scanDocument: null,
        }}
      />
    );
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(addButton(container)).toBeNull();
  });

  it('reaches checked host items with arrow keys in the + menu', async () => {
    const { container } = renderWithTheme(
      <ChatComposer
        onSend={vi.fn()}
        addMenuItems={[{ id: 'web', label: 'Search the web', checked: true }]}
      />
    );
    fireEvent.keyDown(addButton(container), { key: 'ArrowDown' });
    const menu = await screen.findByRole('menu');
    const items = Array.from(
      menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')
    );
    expect(items).toContain(
      screen.getByRole('menuitemcheckbox', { name: 'Search the web' })
    );
    await waitFor(() => expect(items[0]).toHaveFocus());
    for (const item of items.slice(1)) {
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
      expect(item).toHaveFocus();
    }
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(items.at(-1)).toHaveFocus();
  });

  it('reuses the composer file picker, honoring accept and a custom label', async () => {
    const { container } = renderWithTheme(
      <ChatComposer
        onSend={vi.fn()}
        acceptedFileTypes={['application/pdf']}
        attachFilesLabel="Select PDF"
        captureRibbon={{ defaultMode: 'docked', actions: ['file'] }}
      />
    );
    const inputs = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="file"]')
    );
    const pdfInput = inputs.find(
      (input) => input.accept === 'application/pdf'
    )!;
    expect(inputs.filter((input) => input.accept !== 'image/*')).toEqual([
      pdfInput,
    ]);
    const click = vi.spyOn(pdfInput, 'click');
    fireEvent.click(
      within(ribbon()).getByRole('button', { name: 'Select PDF' })
    );
    expect(click).toHaveBeenCalledOnce();
    fireEvent.change(pdfInput, {
      target: {
        files: [new File(['pdf'], 'report.pdf', { type: 'application/pdf' })],
      },
    });
    expect(await screen.findByText('report.pdf')).toBeVisible();
  });

  it('stages and uploads a menu scan, then sends it through the ordinary send path', async () => {
    const file = scan();
    const onSend = vi.fn();
    const uploadAttachment = vi.fn(async () => ({ id: 'page' }));
    const { container } = renderWithTheme(
      <ChatComposer
        onSend={onSend}
        uploadAttachment={uploadAttachment}
        captureRibbon={{
          actions: ['document'],
          scanDocument: async () => [file],
        }}
      />
    );
    fireEvent.click(addButton(container));
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Scan document' })
    );
    expect(await screen.findByText('Capture files attached: 1')).toBeVisible();
    expect(uploadAttachment).toHaveBeenCalledWith(
      file,
      expect.objectContaining({ signal: expect.anything() })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() =>
      expect(onSend.mock.calls[0]?.[0]).toMatchObject({ attachments: [file] })
    );
  });

  it('reports validation rejection rather than announcing a completed attachment', async () => {
    const onError = vi.fn();
    renderWithTheme(
      <ChatComposer
        onSend={vi.fn()}
        onError={onError}
        acceptedFileTypes={['pdf']}
        captureRibbon={{
          ...dockedDocument,
          scanDocument: async () => [scan()],
        }}
      />
    );
    fireEvent.click(
      within(ribbon()).getByRole('button', { name: 'Scan document' })
    );
    expect(await screen.findByText('No capture files attached')).toBeVisible();
    expect(onError).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ reason: 'file-type' })
    );
    expect(screen.queryByText('page.jpg')).toBeNull();
  });

  it('auto-detects the native document action and honors an explicit opt-out', async () => {
    const scanDocument = vi.fn(async () => ({
      scannedImages: ['data:image/jpeg;base64,cGFnZQ=='],
    }));
    vi.stubGlobal('Capacitor', {
      isNativePlatform: () => true,
      Plugins: { DocumentScanner: { scanDocument } },
    });
    const { rerender } = renderWithTheme(
      <ChatComposer onSend={vi.fn()} captureRibbon={dockedDocument} />
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Scan document' })
    );
    expect(await screen.findByText('Capture files attached: 1')).toBeVisible();
    expect(scanDocument).toHaveBeenCalledWith({ responseType: 'base64' });
    rerender(
      <ChatComposer
        onSend={vi.fn()}
        captureRibbon={{ ...dockedDocument, scanDocument: null }}
      />
    );
    expect(screen.queryByRole('button', { name: 'Scan document' })).toBeNull();
  });

  it('re-announces identical scan confirmations without an upload handler', async () => {
    const ref = React.createRef<ChatComposerHandle>();
    let page = 0;
    const scanDocument = async () => [
      new File(['mock scan'], `page-${++page}.jpg`, { type: 'image/jpeg' }),
    ];
    renderWithTheme(
      <ChatComposer
        ref={ref}
        onSend={vi.fn()}
        captureRibbon={{ ...dockedDocument, scanDocument }}
      />
    );
    const scanButton = await screen.findByRole('button', {
      name: 'Scan document',
    });
    const confirmation = 'Capture files attached: 1';
    fireEvent.click(scanButton);
    const region = await screen.findByText(confirmation);
    expect(region).toHaveAttribute('aria-live', 'polite');

    vi.useFakeTimers();
    try {
      await act(async () => fireEvent.click(scanButton));
      expect(screen.getByText('page-1.jpg')).toBeVisible();
      expect(screen.getByText('page-2.jpg')).toBeVisible();
      expect(region).toBeEmptyDOMElement();
      act(() => vi.advanceTimersByTime(50));
      expect(screen.getByText(confirmation)).toBe(region);

      await act(async () => fireEvent.click(scanButton));
      expect(screen.getByText('page-3.jpg')).toBeVisible();
      act(() => ref.current?.clearStaged());
      act(() => vi.runOnlyPendingTimers());
      expect(region).toBeEmptyDOMElement();
    } finally {
      vi.useRealTimers();
    }
  });

  it('can stop a recording from the menu after undocking and stages the clip', async () => {
    const { stop } = mockMedia();
    const { container } = renderWithTheme(
      <ChatComposer
        onSend={vi.fn()}
        captureRibbon={{ defaultMode: 'docked', actions: ['record-audio'] }}
      />
    );
    fireEvent.click(
      within(ribbon()).getByRole('button', { name: 'Record audio' })
    );
    await screen.findByRole('button', { name: /stop audio recording/i });
    fireEvent.click(
      within(ribbon()).getByRole('button', { name: 'Undock capture ribbon' })
    );
    expect(addButton(container)).toHaveFocus();
    fireEvent.click(addButton(container));
    fireEvent.click(
      await screen.findByRole('menuitem', { name: /stop audio recording/i })
    );
    expect(await screen.findByText('Capture files attached: 1')).toBeVisible();
    expect(screen.getByText(/^audio-\d+\.webm$/)).toBeVisible();
    expect(stop).toHaveBeenCalledOnce();
  });

  it.each(['remove', 'replace', 'disable'] as const)(
    'discards a pending scan when hosts %s the adapter without stopping an audio recording',
    async (change) => {
      const { stop } = mockMedia();
      let finish!: (files: File[]) => void;
      const pendingScan = () =>
        new Promise<File[]>((resolve) => {
          finish = resolve;
        });
      const replacement = vi.fn(async () => [scan()]);
      const uploadAttachment = vi.fn(async () => ({ id: 'attachment' }));
      const composer = (scanDocument?: typeof pendingScan | null) => (
        <ChatComposer
          onSend={vi.fn()}
          uploadAttachment={uploadAttachment}
          captureRibbon={{
            defaultMode: 'docked',
            actions: ['document', 'record-audio'],
            scanDocument,
          }}
        />
      );
      const { rerender } = renderWithTheme(composer(pendingScan));
      fireEvent.click(screen.getByRole('button', { name: 'Record audio' }));
      await screen.findByRole('button', { name: /stop audio recording/i });
      fireEvent.click(screen.getByRole('button', { name: 'Scan document' }));

      const nextScanner = {
        remove: undefined,
        replace: replacement,
        disable: null,
      }[change];
      rerender(composer(nextScanner));
      await act(async () => finish([scan()]));

      expect(uploadAttachment).not.toHaveBeenCalled();
      expect(screen.queryByText('page.jpg')).toBeNull();
      expect(stop).not.toHaveBeenCalled();
      expect(
        screen.getByRole('button', { name: /stop audio recording/i })
      ).toBeVisible();
      if (change === 'replace') {
        fireEvent.click(screen.getByRole('button', { name: 'Scan document' }));
        expect(await screen.findByText('page.jpg')).toBeVisible();
        expect(replacement).toHaveBeenCalledOnce();
      } else {
        expect(
          screen.queryByRole('button', { name: 'Scan document' })
        ).toBeNull();
      }
    }
  );

  it('keeps a recording when hosts change other actions, and stops it when its action is removed', async () => {
    const { stop } = mockMedia();
    const composer = (actions: ('record-audio' | 'file' | 'image')[]) => (
      <ChatComposer
        onSend={vi.fn()}
        captureRibbon={{ defaultMode: 'docked', actions }}
      />
    );
    const { rerender } = renderWithTheme(composer(['record-audio', 'file']));
    fireEvent.click(
      within(ribbon()).getByRole('button', { name: 'Record audio' })
    );
    await screen.findByRole('button', { name: /stop audio recording/i });

    rerender(composer(['record-audio', 'image']));
    expect(stop).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: /stop audio recording/i })
    ).toBeVisible();

    rerender(composer(['file']));
    await act(async () => {});
    expect(stop).toHaveBeenCalledOnce();
    expect(
      screen.queryByRole('button', { name: /stop audio recording/i })
    ).toBeNull();
    expect(screen.queryByText(/^audio-\d+\.webm$/)).toBeNull();
  });

  it('releases a microphone granted after clearStaged without staging a recording', async () => {
    const { getUserMedia, stream, stop } = mockMedia();
    let grant!: (media: typeof stream) => void;
    getUserMedia.mockImplementation(
      () =>
        new Promise((resolve) => {
          grant = resolve;
        })
    );
    const ref = React.createRef<ChatComposerHandle>();
    renderWithTheme(
      <ChatComposer
        ref={ref}
        onSend={vi.fn()}
        captureRibbon={{ defaultMode: 'docked', actions: ['record-audio'] }}
      />
    );
    fireEvent.click(
      within(ribbon()).getByRole('button', { name: 'Record audio' })
    );
    act(() => ref.current?.clearStaged());
    await act(async () => grant(stream));
    expect(stop).toHaveBeenCalledOnce();
    expect(
      screen.queryByRole('button', { name: /stop audio recording/i })
    ).toBeNull();
    expect(screen.queryByText(/^audio-\d+\.webm$/)).toBeNull();
  });

  it('does not open a display picker when confirmation declines either screen action', async () => {
    const { getDisplayMedia } = mockMedia();
    const confirmScreenCapture = vi.fn(() => false);
    renderWithTheme(
      <ChatComposer
        onSend={vi.fn()}
        captureRibbon={{
          defaultMode: 'docked',
          actions: ['record-screen', 'screenshot'],
          confirmScreenCapture,
        }}
      />
    );
    await act(async () => {
      fireEvent.click(
        within(ribbon()).getByRole('button', { name: 'Record screen' })
      );
      fireEvent.click(
        within(ribbon()).getByRole('button', { name: 'Capture screen' })
      );
    });
    expect(confirmScreenCapture).toHaveBeenCalledTimes(2);
    expect(getDisplayMedia).not.toHaveBeenCalled();
  });

  it.each(['clear', 'disable', 'opt out', 'unmount'] as const)(
    'discards late native results after %s',
    async (transition) => {
      const ref = React.createRef<ChatComposerHandle>();
      let finish!: (files: File[]) => void;
      const scanDocument = () =>
        new Promise<File[]>((resolve) => {
          finish = resolve;
        });
      const captureRibbon = { ...dockedDocument, scanDocument };
      const uploadAttachment = vi.fn(async () => ({ id: 'page' }));
      const composer = (disabled?: boolean, optedOut?: boolean) => (
        <ChatComposer
          ref={ref}
          onSend={vi.fn()}
          disabled={disabled}
          uploadAttachment={uploadAttachment}
          captureRibbon={optedOut ? false : captureRibbon}
        />
      );
      const { rerender, unmount } = renderWithTheme(composer());
      fireEvent.click(
        within(ribbon()).getByRole('button', { name: 'Scan document' })
      );
      if (transition === 'clear') act(() => ref.current?.clearStaged());
      else if (transition === 'unmount') unmount();
      else {
        rerender(composer(transition === 'disable', transition === 'opt out'));
        rerender(composer());
      }
      await act(async () => finish([scan()]));
      expect(uploadAttachment).not.toHaveBeenCalled();
      expect(screen.queryByText('page.jpg')).toBeNull();
    }
  );
});
