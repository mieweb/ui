import * as React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DictationButtonProps } from '../DictationButton';
import { SuperChat } from './SuperChat';
import type { SuperChatConversation } from './types';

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
});
const start = () => act(() => mic.onRecordingStart?.());
const partial = (text: string) => act(() => mic.onPartialText?.(text));
const final = (text: string) =>
  act(() => {
    mic.onText(text);
    mic.onRecordingEnd?.();
  });

describe('SuperChat dictation draft', () => {
  it.each(['removed', 'readOnly'] as const)(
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
        />
      );
      rerender(<SuperChat conversation={conversation} dictation />);
      expect(screen.getByRole('textbox')).toHaveValue('Committed');
    }
  );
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
