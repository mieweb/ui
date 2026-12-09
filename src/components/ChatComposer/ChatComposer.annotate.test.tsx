import * as React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { ChatComposer, type ChatComposerHandle } from './ChatComposer';

const edited = new File(['edited PNG'], 'annotated.png', { type: 'image/png' });
vi.mock('../RichMediaCaptureEditor/AnnotateImageDialog', () => ({
  AnnotateImageDialog: ({
    onSave,
    onClose,
  }: {
    onSave: (file: File) => void;
    onClose: () => void;
  }) => (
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
  ),
}));

describe('ChatComposer image annotation', () => {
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
