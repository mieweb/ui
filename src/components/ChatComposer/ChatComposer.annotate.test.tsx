import * as React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { ChatComposer, type ChatComposerHandle } from './ChatComposer';

const edited = new File(['edited PNG'], 'annotated.png', { type: 'image/png' });
const annotationCallbacks = vi.hoisted(() => ({
  current: undefined as
    | undefined
    | {
        onSave: (file: File) => void;
        onClose: () => void;
      },
}));
vi.mock('../RichMediaCaptureEditor/AnnotateImageDialog', () => ({
  AnnotateImageDialog: ({
    onSave,
    onClose,
  }: {
    onSave: (file: File) => void;
    onClose: () => void;
  }) => {
    annotationCallbacks.current = { onSave, onClose };
    return (
      <div role="dialog" aria-label="Annotate image">
        <button
          onClick={() => {
            try {
              onSave(edited);
              onClose();
            } catch {
              /* Validation keeps the dialog open. */
            }
          }}
        >
          Save mock annotation
        </button>
        <button onClick={onClose}>Cancel mock annotation</button>
      </div>
    );
  },
}));

describe('ChatComposer image annotation', () => {
  it('disables pointer resize controls when the composer is locked', () => {
    const ref = React.createRef<ChatComposerHandle>();
    const { rerender } = renderWithTheme(<ChatComposer ref={ref} />);
    act(() =>
      ref.current?.addFiles([
        new File(['image'], 'page.png', { type: 'image/png' }),
      ])
    );
    const smaller = screen.getByRole('button', {
      name: 'Make preview smaller page.png',
    });
    const larger = screen.getByRole('button', {
      name: 'Make preview larger page.png',
    });
    Object.defineProperty(
      larger.closest('[data-slot="attachment-preview"]')!.parentElement,
      'clientWidth',
      { value: 300 }
    );
    fireEvent.click(larger);
    expect(larger.closest('[data-slot="attachment-preview"]')).toHaveStyle({
      width: '176px',
    });
    rerender(<ChatComposer ref={ref} disabled />);
    expect(smaller).toBeDisabled();
    expect(larger).toBeDisabled();
    fireEvent.click(smaller);
    expect(larger.closest('[data-slot="attachment-preview"]')).toHaveStyle({
      width: '176px',
    });
  });
  it('keeps each resizable image frame aligned to its own height', () => {
    const ref = React.createRef<ChatComposerHandle>();
    renderWithTheme(<ChatComposer ref={ref} />);
    act(() =>
      ref.current?.addFiles([
        new File(['portrait'], 'portrait.png', { type: 'image/png' }),
        new File(['landscape'], 'landscape.png', { type: 'image/png' }),
      ])
    );
    for (const name of ['portrait.png', 'landscape.png']) {
      expect(
        screen
          .getByRole('img', { name })
          .closest('[data-slot="attachment-preview"]')
      ).toHaveStyle({ alignSelf: 'flex-start' });
    }
  });

  it.each(['disabled', 'readOnly', 'isSending', 'isStreaming', 'cancel'])(
    'ignores abandoned exports after %s and reopening the same image',
    (reason) => {
      const ref = React.createRef<ChatComposerHandle>();
      const changed = vi.fn();
      const show = (locked = false) => (
        <ChatComposer
          ref={ref}
          onAttachmentsChange={changed}
          {...(locked && reason !== 'cancel' ? { [reason]: true } : {})}
        />
      );
      const { rerender } = renderWithTheme(show());
      act(() =>
        ref.current?.addFiles([
          new File(['original'], 'camera.jpg', { type: 'image/jpeg' }),
        ])
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'Edit image camera.jpg' })
      );
      const abandoned = annotationCallbacks.current!;
      if (reason === 'cancel')
        fireEvent.click(screen.getByText('Cancel mock annotation'));
      else rerender(show(true));
      rerender(show());
      fireEvent.click(
        screen.getByRole('button', { name: 'Edit image camera.jpg' })
      );
      changed.mockClear();
      act(() => {
        abandoned.onSave(edited);
        abandoned.onClose();
      });
      expect(changed).not.toHaveBeenCalled();
      expect(screen.getByRole('dialog')).toBeVisible();
      expect(
        screen.getByRole('button', { name: 'Edit image camera.jpg' })
      ).toBeVisible();
      fireEvent.click(screen.getByText('Save mock annotation'));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(
        screen.getByRole('button', { name: 'Edit image camera.png' })
      ).toBeVisible();
    }
  );

  it.each([false, true])(
    'honors aggregate resolver limits (reject: %s) without double-counting the original',
    async (reject) => {
      const ref = React.createRef<ChatComposerHandle>();
      const upload = vi.fn(async (file: File) => file.name);
      const discard = vi.fn();
      const changed = vi.fn();
      const original = new File(['old'], 'camera.jpg', { type: 'image/jpeg' });
      const other = new File(['other'], 'other.png', { type: 'image/png' });
      const limit = other.size + (reject ? edited.size - 1 : edited.size);
      const resolve = vi.fn((incoming: File[], staged: File[]) => {
        const candidates = [...staged, ...incoming];
        return candidates.reduce((size, file) => size + file.size, 0) <= limit
          ? candidates
          : staged;
      });
      renderWithTheme(
        <ChatComposer
          ref={ref}
          uploadAttachment={upload}
          discardAttachment={discard}
          resolveAttachments={resolve}
          onAttachmentsChange={changed}
          maxAttachments={2}
        />
      );
      act(() => {
        ref.current?.addFiles([original, other]);
      });
      await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
      changed.mockClear();
      fireEvent.click(
        screen.getByRole('button', { name: 'Edit image camera.jpg' })
      );
      fireEvent.click(screen.getByText('Save mock annotation'));
      expect(resolve).toHaveBeenLastCalledWith(
        [expect.objectContaining({ name: 'camera.png' })],
        [other]
      );
      if (reject) {
        expect(screen.getByRole('dialog')).toBeVisible();
        expect(upload).toHaveBeenCalledTimes(2);
        expect(discard).not.toHaveBeenCalled();
        expect(changed).not.toHaveBeenCalled();
        expect(
          screen.getByRole('button', { name: 'Edit image camera.jpg' })
        ).toBeVisible();
      } else {
        await waitFor(() => expect(upload).toHaveBeenCalledTimes(3));
        expect(changed).toHaveBeenLastCalledWith([
          expect.objectContaining({ name: 'camera.png' }),
          other,
        ]);
        expect(discard).toHaveBeenCalledWith(original.name, original);
      }
    }
  );

  it('reconciles other files removed by the annotation resolver', async () => {
    const ref = React.createRef<ChatComposerHandle>();
    const discard = vi.fn();
    const original = new File(['old'], 'camera.jpg', { type: 'image/jpeg' });
    const other = new File(['other'], 'other.png', { type: 'image/png' });
    const changed = vi.fn();
    renderWithTheme(
      <ChatComposer
        ref={ref}
        uploadAttachment={async (file) => file.name}
        discardAttachment={discard}
        onAttachmentsChange={changed}
        resolveAttachments={(incoming, staged) =>
          incoming.some((file) => file.name === 'camera.png')
            ? incoming
            : [...staged, ...incoming]
        }
      />
    );
    act(() => {
      ref.current?.addFiles([original, other]);
    });
    await waitFor(() => expect(changed).toHaveBeenCalled());
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit image camera.jpg' })
    );
    fireEvent.click(screen.getByText('Save mock annotation'));
    await waitFor(() =>
      expect(discard).toHaveBeenCalledWith(other.name, other)
    );
    expect(changed).toHaveBeenLastCalledWith([
      expect.objectContaining({ name: 'camera.png' }),
    ]);
  });

  it('replaces an uploaded image at the attachment limit and sends the edited file/result', async () => {
    const ref = React.createRef<ChatComposerHandle>();
    const onSend = vi.fn();
    const discard = vi.fn();
    const upload = vi.fn(async (file: File) => ({
      name: file.name,
      size: file.size,
    }));
    const original = new File(['original'], 'camera.jpg', {
      type: 'image/jpeg',
    });
    renderWithTheme(
      <ChatComposer
        ref={ref}
        onSend={onSend}
        maxAttachments={1}
        uploadAttachment={upload}
        discardAttachment={discard}
      />
    );
    act(() => {
      ref.current?.addFiles([original]);
    });
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit image camera.jpg' })
    );
    expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled();
    fireEvent.click(screen.getByText('Save mock annotation'));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(discard).toHaveBeenCalledWith(
        { name: 'camera.jpg', size: original.size },
        original
      )
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() => expect(onSend).toHaveBeenCalledOnce());
    const message = onSend.mock.calls[0][0];
    expect(message.attachments).toHaveLength(1);
    expect(message.attachments[0]).toMatchObject({
      name: 'camera.png',
      type: 'image/png',
      size: edited.size,
    });
    expect(message.uploads[0].result).toEqual({
      name: 'camera.png',
      size: edited.size,
    });
  });

  it('keeps the original when PNG validation fails or annotation is cancelled', async () => {
    const ref = React.createRef<ChatComposerHandle>();
    const onError = vi.fn();
    const original = new File(['original'], 'camera.jpg', {
      type: 'image/jpeg',
    });
    renderWithTheme(
      <ChatComposer
        ref={ref}
        onSend={vi.fn()}
        acceptedFileTypes={['image/jpeg']}
        onError={onError}
      />
    );
    act(() => {
      ref.current?.addFiles([original]);
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit image camera.jpg' })
    );
    fireEvent.click(screen.getByText('Save mock annotation'));
    expect(onError).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ reason: 'file-type' })
    );
    expect(screen.getByRole('dialog')).toBeVisible();
    fireEvent.click(screen.getByText('Cancel mock annotation'));
    expect(
      screen.getByRole('button', { name: 'Edit image camera.jpg' })
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Edit image camera.png' })
    ).toBeNull();
  });

  it('removes annotation access when disabled and does not reopen on unlock', () => {
    const ref = React.createRef<ChatComposerHandle>();
    const onSend = vi.fn();
    const { rerender } = renderWithTheme(
      <ChatComposer ref={ref} onSend={onSend} />
    );
    act(() => {
      ref.current?.addFiles([
        new File(['image'], 'image.png', { type: 'image/png' }),
      ]);
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit image image.png' })
    );
    rerender(<ChatComposer ref={ref} onSend={onSend} disabled />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Edit image image.png' })
    ).toBeNull();
    rerender(<ChatComposer ref={ref} onSend={onSend} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
