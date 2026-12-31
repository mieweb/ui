/**
 * `mediaCapture` opt-in on the REAL Kerebron TextAreaRich surface
 * (mieweb/ui#734).
 *
 * Unit suites normally see the legacy-backed stub (vitest.config.ts aliases
 * every `…/TextAreaRichKerebron` import), so this suite dodges the alias with
 * a Vite query suffix, as the variables suite does. RichEditor itself is
 * mocked (no Kerebron/WASM under jsdom) — the point here is the wiring:
 * default-off renders the unchanged field, opt-in attaches the ribbon inside
 * the field and funnels captures through `RichEditorHandle.insertFiles`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as React from 'react';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { renderWithTheme } from '../../test/test-utils';
import type { RichEditorHandle, InsertFilesResult } from '../RichEditor';
import type { TextAreaRichKerebronProps } from './TextAreaRichKerebron';

const { insertFiles } = vi.hoisted(() => ({
  insertFiles: vi.fn(
    async (files: File[]): Promise<InsertFilesResult> => ({
      inserted: files,
      skipped: [],
    })
  ),
}));
vi.mock('../RichEditor', () => ({
  RichEditor: React.forwardRef<RichEditorHandle, object>(
    function MockRichEditor(_props, ref) {
      React.useImperativeHandle(ref, () => ({
        getContent: async () => '<p>doc</p>',
        focus: () => {},
        insertFiles,
      }));
      return <div data-testid="rich-editor" />;
    }
  ),
}));

// @ts-expect-error — the `?real` query dodges the vitest stub alias (it only
// matches specifiers *ending* in /TextAreaRichKerebron); Vite resolves the
// query to the real module.
const kerebronModule = (await import('./TextAreaRichKerebron?real')) as {
  TextAreaRichKerebron: React.ForwardRefExoticComponent<
    TextAreaRichKerebronProps & React.RefAttributes<HTMLDivElement>
  >;
};
const { TextAreaRichKerebron } = kerebronModule;

const png = () => new File(['x'], 'photo.png', { type: 'image/png' });
const noop = () => {};

class TestRecorder {
  state: 'inactive' | 'recording' = 'inactive';
  mimeType = '';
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

// Defined on the jsdom navigator itself: replacing the whole object would
// drop the userAgent/platform getters the editor reads.
function mockMedia() {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }], getVideoTracks: () => [] };
  const getUserMedia = vi.fn(async () => stream);
  const getDisplayMedia = vi.fn(async () => stream);
  vi.stubGlobal('MediaRecorder', TestRecorder);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia, getDisplayMedia },
  });
  return { stop, getDisplayMedia };
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('TextAreaRichKerebron mediaCapture', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('is off by default: the field is the root element, with no ribbon or inputs', () => {
    const { container } = renderWithTheme(
      <TextAreaRichKerebron value="" onChange={noop} />
    );
    // No CaptureDock wrapper: the field wrapper itself is the root, exactly
    // the pre-#734 tree.
    expect(container.firstElementChild?.getAttribute('data-slot')).toBe(
      'textarea-rich'
    );
    expect(container.querySelector('[data-slot="capture-ribbon"]')).toBeNull();
    expect(container.querySelector('input[type="file"]')).toBeNull();
  });

  it('mediaCapture docks the ribbon and inserts picked files through the editor handle', async () => {
    const { container } = renderWithTheme(
      <TextAreaRichKerebron value="" onChange={noop} mediaCapture />
    );
    expect(
      container.querySelector('[data-slot="capture-ribbon"]')
    ).toBeInTheDocument();

    const fileInput =
      container.querySelectorAll<HTMLInputElement>('input[type="file"]')[1]; // [0] is the image input (accept="image/*")
    const file = png();
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => expect(insertFiles).toHaveBeenCalledWith([file]));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Attached')
    );
  });

  it('passes MediaCaptureOptions through (scanDocument)', async () => {
    const page = png();
    renderWithTheme(
      <TextAreaRichKerebron
        value=""
        onChange={noop}
        mediaCapture={{ scanDocument: async () => [page] }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Scan document' }));

    await waitFor(() => expect(insertFiles).toHaveBeenCalledWith([page]));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Scanned 1 page(s)')
    );
  });

  it.each([{ disabled: true }, { readOnly: true }])(
    'hides the ribbon while the field is locked (%o)',
    (lockProps) => {
      renderWithTheme(
        <TextAreaRichKerebron
          value=""
          onChange={noop}
          mediaCapture
          {...lockProps}
        />
      );
      expect(
        screen.queryByRole('button', { name: 'Capture image' })
      ).toBeNull();
      expect(screen.queryByRole('button', { name: 'Attach files' })).toBeNull();
    }
  );

  it('docks and undocks the ribbon from the block menu', async () => {
    const { container } = renderWithTheme(
      <TextAreaRichKerebron value="" onChange={noop} mediaCapture />
    );
    const ribbon = () =>
      container.querySelector('[data-slot="capture-ribbon"]');
    expect(ribbon()).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Block menu' }));
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Undock capture ribbon' })
    );
    expect(ribbon()).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Block menu' }));
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Dock capture ribbon' })
    );
    expect(ribbon()).toBeInTheDocument();
  });

  it('lists the captures in the block menu only while the ribbon is undocked', async () => {
    const page = png();
    const busy = {
      id: 'app',
      label: 'Open app',
      icon: null,
      disabled: true,
      run: vi.fn(),
    };
    renderWithTheme(
      <TextAreaRichKerebron
        value=""
        onChange={noop}
        mediaCapture={{
          scanDocument: async () => [page],
          extraCaptures: [busy],
        }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Block menu' }));
    await screen.findByRole('menuitem', { name: 'Undock capture ribbon' });
    expect(
      screen.queryByRole('menuitem', { name: 'Scan document' })
    ).toBeNull();
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Undock capture ribbon' })
    );

    fireEvent.click(screen.getByRole('button', { name: 'Block menu' }));
    for (const name of ['Capture image', 'Attach files']) {
      expect(await screen.findByRole('menuitem', { name })).toBeInTheDocument();
    }
    const app = screen.getByRole('menuitem', { name: busy.label });
    expect(app).toBeDisabled();
    fireEvent.click(app);
    expect(busy.run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Scan document' }));

    await waitFor(() => expect(insertFiles).toHaveBeenCalledWith([page]));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Scanned 1 page(s)')
    );
  });

  it('offers no capture-ribbon toggle when mediaCapture is off', async () => {
    renderWithTheme(<TextAreaRichKerebron value="" onChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Block menu' }));
    await screen.findByRole('menuitem', { name: 'Show formatting toolbar' });
    expect(
      screen.queryByRole('menuitem', { name: /capture ribbon/i })
    ).toBeNull();
  });

  it('attaches the ribbon inside the field, and its pin undocks it', async () => {
    const { container } = renderWithTheme(
      <TextAreaRichKerebron value="" onChange={noop} mediaCapture />
    );
    const field = container.querySelector('[data-slot="textarea-rich"]')!;
    expect(field.firstElementChild).toHaveAttribute(
      'data-slot',
      'capture-ribbon'
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Undock capture ribbon' })
    );
    expect(container.querySelector('[data-slot="capture-ribbon"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Block menu' }));
    expect(
      await screen.findByRole('menuitem', { name: 'Dock capture ribbon' })
    ).toBeInTheDocument();
  });

  it('starts without a divider when only the Capture group is offered', () => {
    renderWithTheme(
      <TextAreaRichKerebron value="" onChange={noop} mediaCapture />
    );
    const ribbon = screen.getByRole('toolbar', { name: 'Record and capture' });
    const groups = within(ribbon).getAllByRole('group');
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual([
      'Capture',
    ]);
    expect(groups[0].className).not.toContain('border-s');
  });

  it('moves between ribbon buttons with arrow keys, Home, and End', () => {
    renderWithTheme(
      <TextAreaRichKerebron value="" onChange={noop} mediaCapture />
    );
    const ribbon = screen.getByRole('toolbar', { name: 'Record and capture' });
    const buttons = within(ribbon).getAllByRole('button');
    act(() => buttons[0].focus());

    fireEvent.keyDown(buttons[0], { key: 'ArrowRight' });
    expect(buttons[1]).toHaveFocus();
    fireEvent.keyDown(buttons[1], { key: 'End' });
    expect(buttons.at(-1)).toHaveFocus();
    fireEvent.keyDown(buttons.at(-1)!, { key: 'ArrowRight' });
    expect(buttons[0]).toHaveFocus();
    fireEvent.keyDown(buttons[0], { key: 'ArrowLeft' });
    expect(buttons.at(-1)).toHaveFocus();
    fireEvent.keyDown(buttons.at(-1)!, { key: 'Home' });
    expect(buttons[0]).toHaveFocus();
  });

  it('records the screen into the document; audio is not offered', async () => {
    const { getDisplayMedia } = mockMedia();
    renderWithTheme(
      <TextAreaRichKerebron value="" onChange={noop} mediaCapture />
    );
    expect(screen.queryByRole('button', { name: 'Record audio' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Record screen' }));
    fireEvent.click(
      await screen.findByRole('button', { name: /Stop screen recording/ })
    );

    await waitFor(() => expect(insertFiles).toHaveBeenCalledTimes(1));
    const [[clip]] = insertFiles.mock.calls[0];
    expect(clip.type).toBe('video/webm');
    expect(getDisplayMedia).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Attached')
    );
  });

  it('keeps a screen recording running when the ribbon is undocked; the block menu stops it', async () => {
    const { stop } = mockMedia();
    renderWithTheme(
      <TextAreaRichKerebron value="" onChange={noop} mediaCapture />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Record screen' }));
    await screen.findByRole('button', { name: /Stop screen recording/ });

    fireEvent.click(
      screen.getByRole('button', { name: 'Undock capture ribbon' })
    );
    expect(stop).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Block menu' }));
    fireEvent.click(
      await screen.findByRole('menuitem', { name: /Stop screen recording/ })
    );

    await waitFor(() => expect(insertFiles).toHaveBeenCalledTimes(1));
    expect(stop).toHaveBeenCalled();
  });

  it('discards a screen recording when the field locks', async () => {
    const { stop } = mockMedia();
    const { rerender } = renderWithTheme(
      <TextAreaRichKerebron value="" onChange={noop} mediaCapture />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Record screen' }));
    await screen.findByRole('button', { name: /Stop screen recording/ });

    rerender(
      <TextAreaRichKerebron value="" onChange={noop} mediaCapture disabled />
    );

    await waitFor(() => expect(stop).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(insertFiles).not.toHaveBeenCalled();
  });
});
