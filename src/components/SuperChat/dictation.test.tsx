import * as React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DictationButtonProps } from '../DictationButton';
import { SuperChat, type SuperChatComposerHandle } from './SuperChat';
import type { SuperChatConversation } from './types';
import type {
  RichEditorHandle,
  RichEditorProps,
} from '../RichEditor/RichEditor';

const rich = vi.hoisted(() => ({
  props: null as RichEditorProps | null,
  reading: null as Promise<void> | null,
  strict: false,
  document: '',
  serialized: '',
  read: vi.fn(),
}));
vi.mock('../RichEditor/RichEditor', async () => {
  const React = await import('react');
  return {
    RichEditor: React.forwardRef<RichEditorHandle, RichEditorProps>(
      function Editor(props, ref) {
        rich.props = props;
        React.useEffect(() => {
          if (
            rich.strict &&
            props.strictValue &&
            props.value !== rich.serialized
          ) {
            rich.document = props.value ?? '';
            rich.serialized = rich.document;
          }
        });
        React.useImperativeHandle(ref, () => ({
          getContent: async () => {
            rich.read();
            if (rich.reading) await rich.reading;
            if (rich.strict) {
              rich.serialized = rich.document;
              return rich.document;
            }
            return props.value ?? '';
          },
          focus: vi.fn(),
        }));
        return <div role="textbox" aria-label={props['aria-label']} />;
      }
    ),
  };
});

let mic: DictationButtonProps;
vi.mock('../DictationButton', () => ({
  DictationButton: (props: DictationButtonProps) => {
    mic = props;
    return <button type="button" aria-label="Start dictation" />;
  },
}));
// Use the real ChatComposer so slot visibility and draft reconciliation are exercised together.

const conversation: SuperChatConversation = {
  id: 'one',
  title: 'Dictation',
  participants: [{ id: 'me', kind: 'human', name: 'Me' }],
  thread: [],
};
beforeEach(() => {
  vi.clearAllMocks();
  rich.reading = null;
  rich.strict = false;
  rich.document = '';
  rich.serialized = '';
});
const start = () => act(() => mic.onRecordingStart?.());
const partial = (text: string) => act(() => mic.onPartialText?.(text));
const final = (text: string) =>
  act(() => {
    mic.onText(text);
    mic.onRecordingEnd?.();
  });

describe('SuperChat dictation draft', () => {
  it('appends final recognition to a base serialized in the same batch', async () => {
    render(
      <SuperChat
        conversation={conversation}
        dictation
        composerProps={{ editor: 'rich' }}
      />
    );
    await screen.findByRole('textbox');
    act(() => rich.props?.onEdit?.());
    start();
    act(() => {
      rich.props?.onChange?.('Earlier edit');
      mic.onText('Final words');
      mic.onRecordingEnd?.();
    });
    expect(rich.props?.value).toBe('Earlier edit Final words');
  });

  it.each([false, true])(
    'preserves pending rich text during upload (publishes before preflight resolves: %s)',
    async (publish) => {
      rich.strict = true;
      let finishUpload!: (value: unknown) => void;
      let release!: () => void;
      const uploadAttachment = vi.fn(
        () =>
          new Promise<unknown>((resolve) => {
            finishUpload = resolve;
          })
      );
      const composerRef = React.createRef<SuperChatComposerHandle>();
      const onMessageSent = vi.fn();
      const onSendRequested = vi.fn();
      render(
        <SuperChat
          conversation={conversation}
          dictation
          composerRef={composerRef}
          onMessageSent={onMessageSent}
          composerProps={{ editor: 'rich', uploadAttachment, onSendRequested }}
        />
      );
      await screen.findByRole('textbox');
      const file = new File(['pdf'], 'report.pdf', { type: 'application/pdf' });
      act(() => composerRef.current?.addFiles([file]));
      expect(uploadAttachment).toHaveBeenCalledTimes(1);
      expect(rich.props?.strictValue).toBe(true);
      act(() => rich.props?.onEdit?.());
      rich.document = 'My pending edit';
      rich.reading = new Promise<void>((resolve) => {
        release = resolve;
      });
      // This mock omits onReady, which rich Enter needs to inspect selection.
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      expect(rich.read).toHaveBeenCalledTimes(1);
      expect(onSendRequested).not.toHaveBeenCalled();
      if (publish)
        act(() => {
          rich.serialized = rich.document;
          rich.props?.onChange?.(rich.document);
        });
      await act(async () => release());
      expect(onSendRequested).toHaveBeenCalledTimes(1);
      expect(rich.props?.value).toBe('My pending edit');
      expect(rich.document).toBe('My pending edit');
      expect(rich.read).toHaveBeenCalledTimes(1);
      expect(onMessageSent).not.toHaveBeenCalled();
      await act(async () => finishUpload({ id: 'uploaded' }));
      await waitFor(() => expect(onMessageSent).toHaveBeenCalledTimes(1));
      expect(rich.read).toHaveBeenCalledTimes(2);
      expect(onMessageSent.mock.calls[0][0]).toBe('My pending edit');
      expect(onMessageSent.mock.calls[0][1].attachments).toEqual([
        expect.objectContaining({ file, result: { id: 'uploaded' } }),
      ]);
      expect(rich.props?.value).toBe('');
      expect(rich.document).toBe('');
    }
  );

  it('retains the take when a preview replaces the draft during rich send preflight', async () => {
    const onMessageSent = vi.fn();
    render(
      <SuperChat
        conversation={conversation}
        dictation
        onMessageSent={onMessageSent}
        composerProps={{ editor: 'rich' }}
      />
    );
    const input = await screen.findByRole('textbox');
    start();
    let release!: () => void;
    rich.reading = new Promise<void>((resolve) => {
      release = resolve;
    });
    fireEvent.keyDown(input, { key: 'Enter' });
    partial('new preview');
    await act(async () => release());
    expect(onMessageSent).not.toHaveBeenCalled();
    expect(rich.props?.value).toBe('new preview');
    final('Final words');
    expect(rich.props?.value).toBe('Final words');
  });
  it.each(['before', 'after'] as const)(
    'reconciles an earlier rich edit when final text arrives %s serialization',
    async (timing) => {
      render(
        <SuperChat
          conversation={conversation}
          dictation
          composerProps={{ editor: 'rich' }}
        />
      );
      await screen.findByRole('textbox');
      act(() => rich.props?.onEdit?.());
      start();
      partial('preview');
      expect(rich.props?.value).toBe('');
      if (timing === 'before') final('Final words');
      act(() => rich.props?.onChange?.('Earlier edit'));
      if (timing === 'after') {
        expect(rich.props?.value).toBe('Earlier edit preview');
        final('Final words');
      }
      expect(rich.props?.value).toBe('Earlier edit Final words');
    }
  );

  it('preserves a rich dictation take after empty Enter is rejected', async () => {
    const onMessageSent = vi.fn();
    render(
      <SuperChat
        conversation={conversation}
        dictation
        onMessageSent={onMessageSent}
        composerProps={{ editor: 'rich' }}
      />
    );
    const input = await screen.findByRole('textbox');
    start();
    await act(async () => fireEvent.keyDown(input, { key: 'Enter' }));
    partial('still recording');
    expect(rich.props?.value).toBe('still recording');
    final('Final words');
    expect(rich.props?.value).toBe('Final words');
    expect(onMessageSent).not.toHaveBeenCalled();
  });
  it('keeps a pending rich edit while serialization and dictation results race', async () => {
    const { rerender } = render(
      <SuperChat
        conversation={conversation}
        dictation
        composerProps={{ editor: 'rich' }}
      />
    );
    await screen.findByRole('textbox');
    start();
    partial('preview');
    let serialize!: () => void;
    const pending = new Promise<void>((resolve) => {
      serialize = resolve;
    });
    act(() => rich.props?.onEdit?.());
    const publish = pending.then(() =>
      rich.props?.onChange?.('My pending edit')
    );
    partial('late preview');
    final('late final');
    rerender(
      <SuperChat
        conversation={conversation}
        dictation
        composerProps={{ editor: 'rich' }}
      />
    );
    expect(rich.props?.value).toBe('preview');
    await act(async () => {
      serialize();
      await publish;
    });
    final('late final');
    expect(rich.props?.value).toBe('My pending edit');
  });
  it('sends the frozen visible draft when a preview arrives during upload', async () => {
    let finishUpload!: (value: unknown) => void;
    const uploadAttachment = vi.fn(
      () =>
        new Promise<unknown>((resolve) => {
          finishUpload = resolve;
        })
    );
    const composerRef = React.createRef<SuperChatComposerHandle>();
    const onMessageSent = vi.fn();
    render(
      <SuperChat
        conversation={conversation}
        dictation
        composerRef={composerRef}
        onMessageSent={onMessageSent}
        composerProps={{ uploadAttachment }}
      />
    );
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Keep' },
    });
    start();
    partial('preview');
    act(() =>
      composerRef.current?.addFiles([
        new File(['pdf'], 'report.pdf', { type: 'application/pdf' }),
      ])
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    partial('late preview');
    final('late final');
    expect(screen.getByRole('textbox')).toHaveValue('Keep preview');
    await act(async () => finishUpload({ id: 'uploaded' }));
    await waitFor(() => expect(onMessageSent).toHaveBeenCalledTimes(1));
    expect(onMessageSent.mock.calls[0][0]).toBe('Keep preview');
  });
  it.each(['removed', 'readOnly', 'composerReadOnly'] as const)(
    'clears provisional words when dictation is %s',
    (mode) => {
      const { rerender } = render(
        <SuperChat conversation={conversation} dictation />
      );
      fireEvent.change(screen.getByRole('textbox'), {
        target: { value: 'Committed' },
      });
      start();
      partial('provisional');
      rerender(
        <SuperChat
          conversation={conversation}
          dictation={mode !== 'removed'}
          readOnly={mode === 'readOnly'}
          composerProps={{ readOnly: mode === 'composerReadOnly' }}
        />
      );
      rerender(<SuperChat conversation={conversation} dictation />);
      expect(screen.getByRole('textbox')).toHaveValue('Committed');
    }
  );
  it('keeps dictation valid after Enter on an empty plain draft', () => {
    const onMessageSent = vi.fn();
    render(
      <SuperChat
        conversation={conversation}
        dictation
        onMessageSent={onMessageSent}
      />
    );
    start();
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    partial('still recording');
    expect(screen.getByRole('textbox')).toHaveValue('still recording');
    final('Final words');
    expect(screen.getByRole('textbox')).toHaveValue('Final words');
    expect(onMessageSent).not.toHaveBeenCalled();
  });
  it('respects caller disabled changes during a take', () => {
    const { rerender } = render(
      <SuperChat conversation={conversation} dictation={{ disabled: true }} />
    );
    expect(mic.disabled).toBe(true);
    rerender(
      <SuperChat conversation={conversation} dictation={{ disabled: false }} />
    );
    start();
    partial('preview');
    rerender(
      <SuperChat conversation={conversation} dictation={{ disabled: true }} />
    );
    expect(mic.disabled).toBe(true);
  });
  it('keeps a whenEmpty microphone mounted until final transcription ends', () => {
    render(
      <SuperChat
        conversation={conversation}
        dictation
        composerProps={{ micBehavior: 'whenEmpty' }}
      />
    );
    start();
    partial('preview');
    expect(
      screen.getByRole('button', { name: 'Start dictation' })
    ).toBeInTheDocument();
    act(() => mic.onText('final'));
    expect(
      screen.getByRole('button', { name: 'Start dictation' })
    ).toBeInTheDocument();
    act(() => mic.onRecordingEnd?.());
    expect(
      screen.queryByRole('button', { name: 'Start dictation' })
    ).not.toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('final');
  });
  it('uses pulse and waveform without a visible listening caption', () => {
    render(<SuperChat conversation={conversation} dictation />);
    expect(mic.showPulse).toBe(true);
    expect(mic.showWaveform).toBe(true);
    expect(mic.showStatus).toBeUndefined();
  });
  it('replaces progressive words and reconciles final text without duplicates or auto-send', () => {
    const onMessageSent = vi.fn();
    const onDraftChange = vi.fn();
    render(
      <SuperChat
        conversation={conversation}
        dictation
        onMessageSent={onMessageSent}
        onDraftChange={onDraftChange}
      />
    );
    const input = screen.getByRole('textbox', { name: 'Message' });
    fireEvent.change(input, { target: { value: 'Existing' } });
    start();
    partial('hello');
    partial('hello world');
    expect(input).toHaveValue('Existing hello world');
    expect(onDraftChange).toHaveBeenLastCalledWith('Existing hello world');
    final('Hello world.');
    expect(input).toHaveValue('Existing Hello world.');
    expect(onMessageSent).not.toHaveBeenCalled();
  });
  it('discards previews on cancel or empty result and retains the original draft', () => {
    render(<SuperChat conversation={conversation} dictation />);
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Keep me' } });
    start();
    partial('discard');
    act(() => mic.onRecordingEnd?.());
    expect(input).toHaveValue('Keep me');
  });
  it('protects user edits from late provisional and final text', () => {
    render(<SuperChat conversation={conversation} dictation />);
    const input = screen.getByRole('textbox');
    start();
    partial('hello');
    fireEvent.change(input, { target: { value: 'My edit' } });
    partial('late');
    final('late final');
    expect(input).toHaveValue('My edit');
  });
  it('rejects an old take after a conversation switch', () => {
    const { rerender } = render(
      <SuperChat conversation={conversation} dictation />
    );
    start();
    partial('old preview');
    const old = mic;
    rerender(
      <SuperChat conversation={{ ...conversation, id: 'two' }} dictation />
    );
    act(() => {
      old.onPartialText?.('late');
      old.onText('late final');
    });
    expect(screen.getByRole('textbox')).toHaveValue('');
  });
});
