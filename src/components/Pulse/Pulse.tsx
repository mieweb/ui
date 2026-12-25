'use client';

import * as React from 'react';
import type {
  FlowResult,
  OpenRequest,
  PulseClient,
  PulseContext,
} from '@mieweb/pulse-embed';
import { getPulse } from '@mieweb/pulse-embed';
import { usePulseAvailability } from '@mieweb/pulse-embed/react';
import { Pencil, Video } from 'lucide-react';

import { useMessages } from '../../utils/messages';
import { Button, type ButtonProps } from '../Button';
import type { ChatComposerMenuItem } from '../ChatComposer';
import type { CaptureAction } from '../RichMediaCaptureEditor/captureCore';

interface FlowOptions {
  /** A configured client. Defaults to the host's page-wide getPulse(). */
  client?: PulseClient;
  /** Handle every resolved flow, including cancellation and failure. The host owns acknowledgment. */
  onComplete: (result: FlowResult) => void | Promise<void>;
  /** A rejected open or result handler. A resolved failed result goes to onComplete. */
  onError?: (error: unknown) => void;
}

function usePulseFlow(
  request: OpenRequest,
  { client = getPulse(), onComplete, onError }: FlowOptions
) {
  const { available, info, loading } = usePulseAvailability(client);
  const supported =
    available &&
    info?.entries.includes(request.entry) &&
    info.methods.includes('open');
  const launching = React.useRef(false);
  const [status, setStatus] = React.useState<'idle' | 'busy' | 'failed'>(
    'idle'
  );

  async function launch() {
    // Two action surfaces can run in the same tick, before the disabled state renders.
    if (!supported || launching.current) return;
    launching.current = true;
    setStatus('busy');
    try {
      const result = await client.open(request);
      await onComplete(result);
      setStatus('idle');
    } catch (error) {
      setStatus('failed');
      onError?.(error);
    } finally {
      launching.current = false;
    }
  }

  return {
    supported,
    loading,
    isOpen: status === 'busy',
    launch,
    failed: status === 'failed',
  };
}

interface TriggerProps
  extends
    FlowOptions,
    Omit<ButtonProps, 'onClick' | 'onError' | 'isLoading' | 'type'> {
  /** Host control to show when the native entry is unavailable. Defaults to hidden. */
  fallback?: React.ReactNode;
}

const PulseTrigger = React.forwardRef<
  HTMLButtonElement,
  TriggerProps & { request: OpenRequest }
>(function PulseTrigger(
  { request, client, onComplete, onError, fallback, ...button },
  ref
) {
  const m = useMessages();
  const { supported, loading, isOpen, launch, failed } = usePulseFlow(request, {
    client,
    onComplete,
    onError,
  });
  if (loading) return null;
  if (!supported) return <>{fallback}</>;
  return (
    <>
      <Button
        {...button}
        ref={ref}
        type="button"
        isLoading={isOpen}
        onClick={() => void launch()}
      />
      {failed && !onError && (
        <span role="alert">
          {m('Could not complete the video request. Try again.')}
        </span>
      )}
    </>
  );
});

export interface PulseRecorderProps extends TriggerProps {
  /** The place this video belongs to, including the stable key used to look up drafts. */
  context: PulseContext;
}

/** Open the native recorder for a ticket, conversation or other host context. */
export const PulseRecorder = React.forwardRef<
  HTMLButtonElement,
  PulseRecorderProps
>(function PulseRecorder({ context, children, ...props }, ref) {
  const m = useMessages();
  return (
    <PulseTrigger
      leftIcon={<Video aria-hidden size={18} />}
      {...props}
      ref={ref}
      request={{ entry: 'record', context }}
    >
      {children ?? m('Record video')}
    </PulseTrigger>
  );
});

PulseRecorder.displayName = 'PulseRecorder';

export interface PulseEditorProps extends TriggerProps {
  /** Identifier of an editable draft belonging to the current account. */
  draftId: string;
}

/** Open the native editor on an existing Pulse draft. */
export const PulseEditor = React.forwardRef<
  HTMLButtonElement,
  PulseEditorProps
>(function PulseEditor({ draftId, children, ...props }, ref) {
  const m = useMessages();
  return (
    <PulseTrigger
      leftIcon={<Pencil aria-hidden size={18} />}
      {...props}
      ref={ref}
      request={{ entry: 'edit', draftId }}
    >
      {children ?? m('Edit video')}
    </PulseTrigger>
  );
});

PulseEditor.displayName = 'PulseEditor';

export interface PulseCaptureOptions extends FlowOptions {
  context: PulseContext;
  /** Translated menu item and ribbon label. */
  label?: string;
  /** Display errors in the host's status area. */
  onError: (error: unknown) => void;
}

/** Attach the same native recording action to a ChatComposer or RichMediaCaptureEditor. */
export function usePulseCapture({
  context,
  label,
  ...options
}: PulseCaptureOptions): {
  addMenuItems: ChatComposerMenuItem[];
  extraCaptures: CaptureAction[];
  isOpen: boolean;
} {
  const m = useMessages();
  const { supported, isOpen, launch } = usePulseFlow(
    { entry: 'record', context },
    options
  );
  if (!supported) return { addMenuItems: [], extraCaptures: [], isOpen };
  const action = {
    id: 'pulse-record',
    label: label ?? m('Record video'),
    icon: <Video aria-hidden size={18} />,
  };
  return {
    addMenuItems: [
      { ...action, onSelect: () => void launch(), disabled: isOpen },
    ],
    extraCaptures: [
      {
        ...action,
        group: 'record',
        run: () => void launch(),
      },
    ],
    isOpen,
  };
}
