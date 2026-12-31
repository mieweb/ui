import { useEffect, useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { DraftSummary, PulseClient } from '@mieweb/pulse-embed';
import '@mieweb/ui/kerebron.css';

import { useMessages } from '../../utils/messages';
import { Button } from '../Button';
import { ChatComposer, type ChatComposerHandle } from '../ChatComposer';
import type { RichEditorHandle } from '../RichEditor';
import { RichMediaCaptureEditor } from '../RichMediaCaptureEditor';
import {
  createPulseAppCaptureAction,
  PulseDrafts,
  PulseEditor,
  PulsePlayer,
  PulseRecorder,
  usePulseCapture,
} from './index';
import { context, samplePoster, useStoryHost } from './storyData';

const meta: Meta<typeof PulseRecorder> = {
  id: 'editors-pulse',
  title: 'Modules/Editors/Pulse',
  component: PulseRecorder,
  tags: ['autodocs', 'scope:general-purpose', 'maturity:experimental'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component: `### What it's for

Open the native PulseKit camera from a Capacitor or Cordova app. \`PulseRecorder\` records for a host context, \`PulseDrafts\` lists saved takes, and \`PulseEditor\` opens a selected draft. \`PulsePlayer\` previews an export. \`usePulseCapture\` puts a recording action in an existing composer or editor.

### Use it when

A video belongs to a ticket, conversation or other stable record. Pass its context to the recorder and filter drafts by the same \`contextKey\`. Use the host's file mode to stage the MP4 as an attachment.

### Don't use it when

Use [MediaPlayer](?path=/docs/media-mediaplayer--docs) for a video URL you already have, or [MediaEditor](?path=/docs/media-mediaeditor--docs) for word-level transcript editing. For browser screen recording, use the built-in actions in [ChatComposer](?path=/docs/chat-chatcomposer--docs) or [RichMediaCaptureEditor](?path=/docs/editors-richmediacaptureeditor--docs).

### Example

Follow the [PulseKit host setup](https://github.com/mieweb/pulse/tree/main/docs/embedding) to install a matching native plugin. On each page load, configure the client with \`uploadMode: 'file'\`, set the signed-in account, then mount the controls. Route the open promise (via \`onComplete\`), \`flowResult\` events and \`pendingResults()\` through one handler.

\`\`\`tsx
// In the host, after sign-in. Unsubscribe when the page closes.
const unsubscribe = client.on('flowResult', handleResult);
for (const result of await client.pendingResults()) await handleResult(result);

<PulseRecorder client={client} context={ticket} onComplete={handleResult}
  onError={showError} fallback={<VideoPicker />} />
\`\`\`

### Capture ribbons

Try both paths in [Chat Attachment](?path=/story/editors-pulse--chat-attachment). **Record video** uses the embedded camera to stage a clip. **Open Pulse app** hands off to the standalone app so someone can continue an existing project. Both stay on the compact ribbon and move into **+** when undocked.

\`\`\`tsx
const camera = usePulseCapture({
  client, context: conversation, onComplete: handleResult, onError: showError,
});
const app = createPulseAppCaptureAction({
  label: t('openPulseApp'), run: openAppOrShowPairingCode, disabled: reserving,
});
const extraCaptures = [...camera.extraCaptures, app];
<ChatComposer captureRibbon={{ defaultMode: 'docked', extraCaptures }} />
\`\`\`

Import both helpers from \`@mieweb/ui/pulse\`. The app action works by itself when the host has a pairing flow but no native recorder. Its localized label names the button and menu item. Pass an optional decorative \`icon\` to replace the external-link glyph. The host owns the app link, pairing code, upload state and destination. Keep them outside the toolbar so undocking preserves any pending handoff.

SuperChat forwards \`composerProps.captureRibbon\`. For [document capture](?path=/story/editors-pulse--document-video), pass \`extraCaptures\` directly to \`RichMediaCaptureEditor\`. For a standalone \`CaptureRibbon\`, include these actions in \`captures\`. Supply the action once per surface. Reserve \`addMenuItems\` for a separate menu.

Hosts that manage their own PulseKit permission and recording flow can wrap it with \`createPulseCaptureAction({ label, run })\` from \`@mieweb/ui/pulse\`. Offer the action only when supported. Keep the original destination when a recording completes. Stage a file only if the active editor still owns it. A host that posts directly through the native upload queue should leave the message draft untouched.

Key your video controls and preview state by the namespace returned from \`setAccount()\`. Unmount them on sign-out so another person never sees cached drafts or previews.

Deduplicate by request ID and status. A later result can update an interrupted flow. Handle cancellations and failures too. Acknowledge each result once processing succeeds. For file results, save or upload the MP4 first. Staging an attachment alone leaves the host responsible for delivery. Acknowledgment removes the inbox file, so switch playback to your saved URL first.

### Limitations

- These stories use \`createFakePulse\` and a local silent video. Native camera permissions, editing and upload require host testing. The web fallback is supplied by the host.
- Only one native flow can run at a time. Await its result for dismissal. A photo awaiting review can keep the recorder open after a close request.
- The host buttons and draft list follow your theme and reading direction. Draft loading and empty states use status messages and errors use alerts. Supply translated children, draft labels and a capture label, or set defaults with \`MessagesProvider\`. Native screens use PulseKit's own presentation.`,
      },
    },
    catalog: {
      entry: '@mieweb/ui/pulse',
      peers: ['@mieweb/pulse-embed'],
      relationships: [
        {
          type: 'composes with',
          target: 'chat-chatcomposer',
          why: 'Offer the standalone app and embedded camera together in captureRibbon. Only the camera example stages a file through addFiles.',
        },
        {
          type: 'composes with',
          target: 'editors-richmediacaptureeditor',
          why: 'Pass extraCaptures to the ribbon and insert the exported video into the document with insertFiles.',
        },
        {
          type: 'composes with',
          target: 'media-mediaplayer',
          why: 'PulsePlayer uses MediaPlayer controls for the WebView URL on a PulseKit export.',
        },
      ],
    },
  },
  argTypes: {
    context: {
      control: false,
      description: 'The host record that owns the video.',
    },
    client: {
      control: false,
      description:
        'Configured client for this account. Defaults to the page client.',
    },
    onComplete: {
      control: false,
      description:
        'Handles each resolved outcome, including canceled, closed and failed flows.',
    },
    onError: {
      control: false,
      description: 'Handles rejected calls and errors from onComplete.',
    },
    children: {
      control: 'text',
      description: 'Translated text for the recording button.',
    },
    fallback: {
      control: false,
      description: 'Host UI for a missing or unsupported native recorder.',
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

function VideoDemo({
  edit = false,
  label,
}: {
  edit?: boolean;
  label?: React.ReactNode;
}) {
  const { client, file, onComplete, onError, error } = useStoryHost();
  const [selected, setSelected] = useState<DraftSummary>();
  const flow = { client, onComplete, onError };
  return (
    <div className="grid max-w-lg gap-3">
      <p className="text-muted-foreground text-sm">
        {edit
          ? 'Select a saved take, then edit it to preview the export.'
          : 'Try recording for the monitor walkthrough. The demo returns an eight-second sample without opening your camera.'}
      </p>
      {client &&
        (edit ? (
          <>
            <PulseDrafts
              client={client}
              filter={{ contextKey: context.key }}
              labels={{ list: 'Monitor walkthrough drafts' }}
              onSelect={setSelected}
            />
            {selected && (
              <PulseEditor {...flow} draftId={selected.id}>
                Edit {selected.name}
              </PulseEditor>
            )}
          </>
        ) : (
          <PulseRecorder {...flow} context={context}>
            {label}
          </PulseRecorder>
        ))}
      {error && <p role="alert">{error}</p>}
      {file && (
        <>
          <p role="status">Export ready for preview</p>
          <PulsePlayer
            file={file}
            poster={samplePoster}
            aria-label="Monitor walkthrough"
            controlsStyle="overlay"
          />
        </>
      )}
    </div>
  );
}

export const RecordAndPlay: Story = {
  args: { children: 'Record video' },
  render: ({ children }) => <VideoDemo label={children} />,
};

export const DraftsAndEdit: Story = {
  render: () => <VideoDemo edit />,
};

type StoryHost = ReturnType<typeof useStoryHost>;

function CaptureDemo({ document }: { document: boolean }) {
  const host = useStoryHost();
  const m = useMessages();
  return (
    <div className="grid max-w-2xl gap-3">
      <p className="text-muted-foreground text-sm">
        {document
          ? 'Choose Record video on the ribbon to insert the sample at the cursor.'
          : m(
              'Choose Record video to attach a sample, or Open Pulse app to simulate a handoff. Undock the ribbon to find both under +. Nothing leaves this demo.'
            )}
      </p>
      {host.client && (
        <CaptureTarget {...host} client={host.client} document={document} />
      )}
      {host.error && <p role="alert">{host.error}</p>}
    </div>
  );
}

function CaptureTarget({
  client,
  onComplete,
  onError,
  file,
  document,
}: StoryHost & { client: PulseClient; document: boolean }) {
  const composer = useRef<ChatComposerHandle>(null);
  const editor = useRef<RichEditorHandle>(null);
  const [message, setMessage] = useState('');
  const [handoff, setHandoff] = useState(false);
  const m = useMessages();
  const capture = usePulseCapture({ client, context, onComplete, onError });
  const app = createPulseAppCaptureAction({
    label: m('Open Pulse app'),
    run: () => setHandoff(true),
    disabled: handoff,
  });

  useEffect(() => {
    if (!file) return;
    const controller = new AbortController();
    setMessage('');
    async function attach(url: string) {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error('Could not read the exported video.');
      const video = new File([await res.blob()], 'walkthrough.mp4', {
        type: 'video/mp4',
      });
      if (controller.signal.aborted) return;
      if (document) {
        const inserted = await editor.current?.insertFiles?.([video]);
        if (!inserted?.inserted.length)
          throw new Error('Could not insert the video.');
        setMessage('Sample video inserted.');
      } else {
        composer.current?.addFiles([video]);
      }
    }
    void attach(file.webUrl).catch((error) => {
      if (!controller.signal.aborted) onError(error);
    });
    return () => controller.abort();
  }, [document, file, onError]);

  return (
    <>
      {document ? (
        <RichMediaCaptureEditor
          ref={editor}
          aria-label="Walkthrough notes"
          value={'# Monitor walkthrough\n\n'}
          extraCaptures={capture.extraCaptures}
        />
      ) : (
        <ChatComposer
          ref={composer}
          captureRibbon={{
            defaultMode: 'docked',
            extraCaptures: [...capture.extraCaptures, app],
          }}
          onSend={({ attachments }) =>
            setMessage(
              attachments?.length
                ? 'Demo message sent locally with video.'
                : 'Demo message sent locally.'
            )
          }
          onError={setMessage}
        />
      )}
      {handoff && (
        <div className="flex flex-wrap items-center gap-2">
          <span role="status">
            {m('Simulating a handoff to Pulse for {label}.', {
              label: context.label,
            })}
          </span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setHandoff(false)}
          >
            {m('Return from Pulse')}
          </Button>
        </div>
      )}
      <p role="status">{capture.isOpen ? 'Opening video…' : message}</p>
    </>
  );
}

export const ChatAttachment: Story = {
  render: () => <CaptureDemo document={false} />,
};

export const DocumentVideo: Story = {
  render: () => <CaptureDemo document />,
};

export const WebFallback: Story = {
  render: function WebFallbackDemo() {
    const { client, onComplete, onError, error } = useStoryHost(true);
    if (error) return <p role="alert">{error}</p>;
    return client ? (
      <PulseRecorder
        client={client}
        context={context}
        onComplete={onComplete}
        onError={onError}
        fallback={
          <label className="grid gap-2">
            Choose a video from this device
            <input type="file" accept="video/*" />
          </label>
        }
      />
    ) : (
      <span role="status">Checking video availability…</span>
    );
  },
};
