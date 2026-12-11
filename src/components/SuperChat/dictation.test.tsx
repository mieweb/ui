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
// Keep this test focused on the controlled draft, independent of rich editor DOM behavior.
vi.mock('../ChatComposer', () => ({
  ChatComposer: React.forwardRef(function MockChatComposer(
    props: { value: string; onValueChange: (text: string) => void },
    _ref
  ) {
    return (
      <textarea
        aria-label="Message"
        value={props.value}
        onChange={(e) => props.onValueChange(e.target.value)}
      />
    );
  }),
}));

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
