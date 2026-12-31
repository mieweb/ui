import { createRef } from 'react';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createFakePulse, FAKE_ACCOUNT } from '@mieweb/pulse-embed/testing';
import { createPulseClient, type FlowResult } from '@mieweb/pulse-embed';

import { MessagesProvider } from '../../utils/messages';
import type { MediaPlayerRef } from '../MediaPlayer';
import { ChatComposer } from '../ChatComposer';
import {
  createPulseAppCaptureAction,
  createPulseCaptureAction,
  PulseDrafts,
  PulseEditor,
  PulsePlayer,
  PulseRecorder,
  usePulseCapture,
} from '../../pulse';

const context = {
  key: 'ticket:295',
  kind: 'ticket',
  id: '295',
  label: 'Shift handoff',
};

describe('Pulse flows', () => {
  it('uses the browser fallback without a plugin and hides unsupported actions', async () => {
    const props = { context, onComplete: vi.fn(), onError: vi.fn() };
    render(
      <PulseRecorder {...props} fallback={<button>Upload video</button>} />
    );
    expect(
      await screen.findByRole('button', { name: 'Upload video' })
    ).toBeEnabled();
    const client = createPulseClient();
    const { result } = renderHook(() => usePulseCapture({ ...props, client }));
    await act(async () => {
      expect(await client.isAvailable()).toBe(false);
    });
    expect(result.current.addMenuItems).toEqual([]);
    expect(result.current.extraCaptures).toEqual([]);
  });

  it('checks each advertised entry and method before showing controls or reading drafts', async () => {
    const fake = createFakePulse({
      info: { entries: ['record'], methods: ['info', 'open'] },
    });
    const props = { client: fake.client, onComplete: vi.fn() };
    render(
      <>
        <PulseRecorder {...props} context={context} />
        <PulseEditor
          {...props}
          draftId="123"
          fallback={<span>Editor unavailable</span>}
        />
        <PulseDrafts
          client={fake.client}
          onSelect={vi.fn()}
          fallback={<span>Drafts unavailable</span>}
        />
      </>
    );
    expect(
      await screen.findByRole('button', { name: 'Record video' })
    ).toBeEnabled();
    expect(screen.getByText('Editor unavailable')).toBeInTheDocument();
    expect(screen.getByText('Drafts unavailable')).toBeInTheDocument();
    expect(fake.calls.some((c) => c.method === 'listDrafts')).toBe(false);
  });

  it('passes the original request and leaves the file in the result inbox for the host', async () => {
    const { client } = createFakePulse({ flows: [{ result: 'file' }] });
    await client.configure({ uploadMode: 'file' });
    const onComplete = vi.fn();
    const ref = createRef<HTMLButtonElement>();
    render(
      <MessagesProvider
        messages={{ labels: { 'Record video': 'تسجيل فيديو جديد للمحادثة' } }}
      >
        <PulseRecorder
          ref={ref}
          client={client}
          context={context}
          onComplete={onComplete}
        />
      </MessagesProvider>
    );
    const button = await screen.findByRole('button', {
      name: 'تسجيل فيديو جديد للمحادثة',
    });
    expect(ref.current).toBe(button);
    expect(button).toHaveAttribute('type', 'button');
    fireEvent.click(button);
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    const result = onComplete.mock.calls[0][0];
    expect(result).toMatchObject({
      entry: 'record',
      context,
      status: 'completed',
      mode: 'file',
    });
    expect(await client.pendingResults()).toEqual([result]);
  });

  it('refreshes scoped drafts on native changes and opens the selected draft in the editor', async () => {
    const { client } = createFakePulse({
      flows: [{ result: 'kept' }, { result: 'kept' }, { result: 'discarded' }],
    });
    const onSelect = vi.fn();
    const onComplete = vi.fn();
    const { rerender } = render(
      <PulseDrafts
        client={client}
        filter={{ contextKey: context.key }}
        onSelect={onSelect}
      />
    );
    expect(await screen.findByText('No video drafts yet.')).toBeInTheDocument();
    await act(async () => {
      await client.record({
        ...context,
        key: 'ticket:123',
        id: '123',
        label: 'Other ticket',
      });
      await client.record(context);
    });
    fireEvent.click(await screen.findByRole('button', { name: context.label }));
    expect(screen.queryByText('Other ticket')).not.toBeInTheDocument();
    const draft = onSelect.mock.calls[0][0];
    expect(draft.context).toEqual(context);
    rerender(
      <PulseEditor client={client} draftId={draft.id} onComplete={onComplete} />
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Edit video' }));
    await waitFor(() =>
      expect(onComplete).toHaveBeenCalledWith(
        expect.objectContaining({
          entry: 'edit',
          draftId: draft.id,
          status: 'canceled',
        })
      )
    );
  });

  it('clears cached draft titles when the host keys its subtree by account namespace', async () => {
    const { client } = createFakePulse({ flows: [{ result: 'kept' }] });
    await client.configure({ uploadMode: 'file' });
    const first = await client.setAccount(FAKE_ACCOUNT);
    await client.record(context);
    const list = (namespace: string | null) =>
      namespace && (
        <PulseDrafts key={namespace} client={client} onSelect={vi.fn()} />
      );
    const { rerender } = render(list(first.namespace));
    expect(await screen.findByText(context.label)).toBeVisible();
    await client.setAccount(null);
    const second = await client.setAccount({
      ...FAKE_ACCOUNT,
      userId: 'second',
    });
    rerender(list(second.namespace));
    expect(screen.queryByText(context.label)).not.toBeInTheDocument();
    expect(await screen.findByText('No video drafts yet.')).toBeVisible();
  });

  it('offers a translated retry after a draft read fails', async () => {
    const { client } = createFakePulse();
    vi.spyOn(client, 'listDrafts').mockRejectedValueOnce(new Error('offline'));
    render(
      <PulseDrafts
        client={client}
        labels={{ retry: 'Reintentar', empty: 'Sin borradores' }}
        onSelect={vi.fn()}
      />
    );
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Sin borradores')).toBeInTheDocument();
  });

  it('distinguishes a resolved failed flow from a rejected open and allows retry', async () => {
    const { client } = createFakePulse({
      flows: [{ result: 'failed', code: 'unknown' }],
    });
    const onComplete = vi.fn();
    const failure = new Error('bridge unavailable');
    vi.spyOn(client, 'open').mockRejectedValueOnce(failure);
    render(
      <PulseRecorder
        client={client}
        context={context}
        onComplete={onComplete}
      />
    );
    const button = await screen.findByRole('button', { name: 'Record video' });
    fireEvent.click(button);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onComplete).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() =>
      expect(onComplete).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'failed' })
      )
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('delegates a coordinator-owned recording to the host once', () => {
    const run = vi.fn();
    const action = createPulseCaptureAction({ label: 'Grabar vídeo', run });
    expect(action).toMatchObject({
      id: 'pulse-record',
      label: 'Grabar vídeo',
      group: 'record',
      keepVisible: true,
    });
    expect(run).not.toHaveBeenCalled();
    action.run();
    expect(run).toHaveBeenCalledOnce();
  });

  it('keeps the standalone app distinct from embedded recording across docking and a pending handoff', async () => {
    const run = vi.fn();
    const record = vi.fn();
    const label = 'Abrir la aplicación Pulse en otro dispositivo';
    const camera = createPulseCaptureAction({
      label: 'Grabar vídeo',
      run: record,
    });
    const composer = (disabled: boolean) => (
      <ChatComposer
        captureRibbon={{
          defaultMode: 'docked',
          actions: [],
          extraCaptures: [
            createPulseAppCaptureAction({ label, run, disabled }),
            camera,
          ],
        }}
      />
    );
    const { rerender } = render(composer(false));
    const app = screen.getByRole('button', { name: label });
    expect(app).toHaveAttribute('data-capture-action', 'pulse-app');
    expect(app.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(app);
    expect(run).toHaveBeenCalledOnce();
    expect(record).not.toHaveBeenCalled();

    rerender(composer(true));
    expect(app).toBeDisabled();
    fireEvent.click(app);
    fireEvent.click(
      screen.getByRole('button', { name: 'Undock capture ribbon' })
    );
    const add = screen.getByRole('button', { name: 'Add to message' });
    fireEvent.keyDown(add, { key: 'ArrowDown' });
    const item = await screen.findByRole('menuitem', { name: label });
    expect(item).toBeDisabled();
    await waitFor(() =>
      expect(screen.getByRole('menuitem', { name: camera.label })).toHaveFocus()
    );
    fireEvent.click(item);
    expect(run).toHaveBeenCalledOnce();

    rerender(composer(false));
    fireEvent.click(screen.getByRole('menuitem', { name: label }));
    expect(run).toHaveBeenCalledTimes(2);
    expect(record).not.toHaveBeenCalled();
    expect(add).toHaveFocus();
  });

  it('accepts a host logo and keeps the app shortcut on narrow ribbons', () => {
    const icon = <img alt="" src="pulse.svg" />;
    const action = createPulseAppCaptureAction({
      label: 'Open Pulse app',
      icon,
      run: vi.fn(),
    });
    expect(action).toMatchObject({ keepVisible: true, icon });
  });

  it('offers both capture surfaces, prevents duplicate delivery and reports handler errors', async () => {
    const { client } = createFakePulse({ flows: [{ result: 'kept' }] });
    const onError = vi.fn();
    const error = new Error('upload failed');
    const onComplete = vi
      .fn<(result: FlowResult) => Promise<void>>()
      .mockRejectedValueOnce(error)
      .mockResolvedValue(undefined);
    const { result } = renderHook(() =>
      usePulseCapture({
        client,
        context,
        onComplete,
        onError,
        label: 'Record handoff',
      })
    );
    await waitFor(() => expect(result.current.addMenuItems).toHaveLength(1));
    const { addMenuItems, extraCaptures } = result.current;
    expect(extraCaptures[0]).toMatchObject({
      group: 'record',
      keepVisible: true,
      label: 'Record handoff',
    });
    act(() => {
      addMenuItems[0].onSelect?.();
      extraCaptures[0].run();
    });
    expect(result.current.isOpen).toBe(true);
    expect(result.current.addMenuItems[0].disabled).toBe(true);
    await waitFor(() => expect(onError).toHaveBeenCalledWith(error));
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(await client.pendingResults()).toHaveLength(1);
    act(() => result.current.extraCaptures[0].run());
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(2));
    expect(onError).toHaveBeenCalledTimes(1);
  });
});

it('plays only the WebView URL as video and forwards controls, captions and the player ref', () => {
  const file = {
    webUrl: 'https://localhost/results/one?v=42',
    path: '/private/native/path.mp4',
  };
  const ref = createRef<MediaPlayerRef>();
  render(
    <PulsePlayer ref={ref} file={file} aria-label="Handoff preview" muted>
      <track kind="captions" srcLang="en" src="handoff.vtt" />
    </PulsePlayer>
  );
  const video = screen.getByLabelText('Handoff preview');
  expect(video.tagName).toBe('VIDEO');
  expect(video).toHaveAttribute('src', file.webUrl);
  expect(video.querySelector('track')).toHaveAttribute('src', 'handoff.vtt');
  expect(ref.current?.mediaElement).toBe(video);
});

it('does not expose a native file path when the adapter cannot provide a WebView URL', () => {
  const file = { webUrl: '', path: '/private/native/path.mp4' };
  const { container } = render(
    <PulsePlayer file={file} labels={{ error: 'Cannot preview this file' }} />
  );
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Cannot preview this file'
  );
  expect(container.querySelector('video')).toBeNull();
  expect(container.innerHTML).not.toContain(file.path);
});
