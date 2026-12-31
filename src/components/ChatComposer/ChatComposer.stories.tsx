import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { AudioWaveform } from 'lucide-react';
import {
  ChatComposer,
  type ChatComposerHandle,
  type ChatComposerAgentOption,
  type ChatComposerMenuItem,
} from './ChatComposer';
import { useChatTimelineSwipe } from './useChatTimelineSwipe';
import type { ProviderModelValue } from '../AI/ComposerModelSelector';
import {
  HeyOzwellSelector,
  type HeyOzwellSelectorPhase,
} from '../AI/HeyOzwell/HeyOzwellSelector';
import { RecordButton } from '../RecordButton';
import {
  useKeyboardInset,
  type KeyboardInsetSource,
} from '../../hooks/useKeyboardInset';
import { CameraIcon, FileTextIcon, GlobeIcon } from '../Icons';
import { ReferenceChip } from '../ReferenceChip';
import { sampleTriggers } from '../ReferenceChip/storyData';
import type { NewMessage } from '../Messaging/types';
import { MessagesProvider } from '../../utils/messages';

const sampleAgents: ChatComposerAgentOption[] = [
  { id: 'general', label: 'General assistant' },
  { id: 'coder', label: 'Code helper', description: 'Optimized for code' },
  { id: 'scribe', label: 'Clinical scribe', description: 'Documentation' },
];

const sampleModels = [
  {
    provider: 'openai',
    providerLabel: 'OpenAI',
    model: 'gpt-5',
    label: 'GPT-5',
  },
  {
    provider: 'openai',
    providerLabel: 'OpenAI',
    model: 'gpt-5-mini',
    label: 'GPT-5 mini',
  },
  {
    provider: 'anthropic',
    providerLabel: 'Anthropic',
    model: 'claude-sonnet-4-5',
    label: 'Claude Sonnet 4.5',
  },
];

const sampleMenuItems: ChatComposerMenuItem[] = [
  {
    id: 'photo',
    label: 'Take photo',
    icon: <CameraIcon className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: 'template',
    label: 'Insert template',
    icon: <FileTextIcon className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: 'web',
    label: 'Search the web',
    icon: <GlobeIcon className="h-4 w-4" aria-hidden="true" />,
    checked: true,
  },
];

function ChatComposerDemo(
  props: React.ComponentProps<typeof ChatComposer> & {
    stagedFiles?: File[];
  }
) {
  const { stagedFiles, ...rest } = props;
  const ref = React.useRef<ChatComposerHandle>(null);
  const [model, setModel] = React.useState<ProviderModelValue | null>(
    props.showModelSelector ? { provider: 'openai', model: 'gpt-5' } : null
  );
  const [agent, setAgent] = React.useState<string | null>(
    props.showAgentSelector ? 'general' : null
  );

  React.useEffect(() => {
    if (stagedFiles?.length) ref.current?.addFiles(stagedFiles);
    // Stage once on mount for the story.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="w-[560px] max-w-full">
      <ChatComposer
        ref={ref}
        {...rest}
        selectedAgent={agent}
        onAgentChange={setAgent}
        modelSelectorProps={
          rest.showModelSelector
            ? {
                models: sampleModels,
                value: model,
                onChange: setModel,
              }
            : undefined
        }
      />
    </div>
  );
}

const meta = {
  id: 'chat-chatcomposer',
  title: 'Modules/Chat/ChatComposer',
  component: ChatComposer,
  tags: ['autodocs', 'scope:general-purpose', 'maturity:beta'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `### What it's for

**The standardized chat input.** At \`md+\` \`ChatComposer\` renders as a single-row pill: a \`+\` menu (built-in "Attach files" plus host-supplied \`addMenuItems\`), an auto-growing textarea, an optional mic, and a send button that swaps to **stop** while \`isStreaming\`, side by side with the icon actions pinned to the bottom as the input grows. Below the \`md\` breakpoint, the resting composer shows the draft’s first line beside the controls. Focusing the input opens the full draft above the controls. Long drafts scroll inside the input once it reaches its maximum height. Open composer menus keep the controls in place. Use \`layout="stacked"\` to retain two rows at every width. An optional row below the card holds an **agent selector** (\`showAgentSelector\` + \`agents\`) and a **model selector** (\`showModelSelector\` + \`modelSelectorProps\`, an embedded \`ComposerModelSelector\` rendered with \`variant="ghost"\` so it matches the agent selector: override via \`modelSelectorProps.variant\`), and host content at its end (\`selectorsEndSlot\`, e.g. a voice-activation selector), rendered as quiet text on the page background. No large filled buttons: every control is a small ghost icon; the send button fills with the primary color only when there is content to send (or always, with \`canSendWhenEmpty\`, see below).

Sending: on devices with a mouse or trackpad Enter sends and Shift+Enter inserts a newline; on touch devices Return inserts a newline and only the send button sends (\`submitOnEnter\`: \`'desktop'\` default, \`'always'\`, \`'never'\`). Enter never sends while an IME composition (CJK input) is in progress. \`onSend({ content, attachments })\` receives the trimmed text and staged \`File\`s (the \`NewMessage\` shape from the Messaging module, so hosts can migrate mechanically). \`onSend\` may return a promise — the draft clears optimistically and a rejection is reported through \`onError\` with \`reason: 'send-failed'\` (hosts own retry/restore). \`replyTo\` (\`{ id, content, senderName }\`) renders a dismissible preview row at the top of the card, focuses the input, and stamps \`replyToId\` onto the sent message; the host owns the state — clear it in \`onSend\`, and \`onCancelReply\` fires from the row's close button. Attachments arrive from the \`+\` menu picker, paste, drag-and-drop onto the card, or the imperative \`ChatComposerHandle.addFiles()\` (for page-level drop zones); they are validated against \`acceptedFileTypes\` / \`maxFileSize\` / \`maxAttachments\` with failures reported through \`onError(message, { reason, file })\`. \`mentionOptions\` enables the built-in \`@mention\` autocomplete — the shared Messaging mention module (typing \`@\` opens a filtered listbox; arrows navigate, Enter/Tab insert, Escape dismisses). \`readOnly\` replaces the whole composer with a notice (\`readOnlyMessage\`). The value is controlled (\`value\` + \`onValueChange\`) or uncontrolled. The textarea auto-grows up to \`maxHeight\` (default 160px; any CSS length works — prefer small-viewport units such as \`'30svh'\`, since on iOS \`vh\` ignores the on-screen keyboard).

Mobile keyboard: the input uses a 16px font below \`sm\` (no iOS zoom-on-focus), \`dir="auto"\`, sentence autocapitalization and an \`enterKeyHint\` matching \`submitOnEnter\`. Tapping send or stop keeps focus in the input so the keyboard stays open, tapping empty parts of the card focuses the input, and \`autoFocus\` is ignored on touch devices so navigating to a chat does not pop the keyboard. iOS Safari and WKWebView do not resize the page for the keyboard — mount \`useKeyboardInset()\` once in the app shell and size the shell from \`--mieweb-visual-viewport-height\` so the composer sits on top of the keyboard. In Cordova/Capacitor apps use \`useKeyboardInset({ source: 'native' })\` instead and move only the composer dock (see the *Mobile Keyboard Shell* story).

Host integration escape hatches: \`textareaProps\` spreads extra props onto the underlying textarea — host \`onKeyDown\` / \`onPaste\` / \`onChange\` run **before** the built-in handlers, and calling \`event.preventDefault()\` claims that event (e.g. a custom autocomplete overlay's arrow/Enter navigation — host key handling takes priority over the built-in mention menu and Enter-to-send — or opting out of paste-to-attach). \`ChatComposerHandle.getTextarea()\` returns the textarea element for caret work (\`setSelectionRange\` after inserting into the text). \`canSendWhenEmpty\` keeps send enabled while the composer is empty — for hosts that stage attachments outside the composer; \`onSend\` then receives \`{ content: '', attachments: [] }\` and the host owns any further guarding. \`sendOptions\` (\`{ id, label, icon?, disabled? }[]\`) adds a chevron beside send with other ways to send the draft ("Send later…", "Send without notifying"): choosing one sends exactly like the send button and calls \`onSend(message, { sendOption: id })\` — the host decides what the option means; Enter and the send button still do a plain send, with no second argument. Label the trigger with \`sendOptionsLabel\`.

### Capture attachments

Drag a staged image's corner handle to resize its draft preview while preserving its aspect ratio. Arrow keys resize in steps; Home selects the minimum and End fits the available width. This is preview-only: the original file and sent attachment layout do not change.

Staged images have an **Edit image** pencil action that opens the shared annotation dialog, regardless of whether the message input is plain or rich. Save flattens annotations to PNG and replaces the attachment in place; an existing upload is cancelled/discarded and the edited image uploads normally. Cancel keeps the original. Edited PNGs must still satisfy the host's file-type and size rules. This edits draft attachments, not images in messages already sent. For images embedded at a document caret, use [RichMediaCaptureEditor](?path=/docs/editors-richmediacaptureeditor--docs).

The docked ribbon stays on one row. When its available width cannot fit all actions, **Capture image** and **Attach files** stay inline and the remaining actions move into **More capture actions**. Active recording controls stay inline until stopped, and the undock button remains visible. This responds to the ribbon's width, including narrow desktop panels, rather than a device breakpoint.

The \`+\` menu offers all supported capture actions by default, including in surfaces that embed ChatComposer. Users can choose **Dock capture ribbon** to move them into the card above the input, or undock them back into the menu. Pass \`captureRibbon={{ defaultMode: 'docked' }}\` to start docked, or \`captureRibbon={false}\` to keep **Attach files** and host menu items without built-in capture or docking. Use \`actions\` to choose a subset: \`record-audio\`, \`record-screen\`, \`image\`, \`screenshot\`, \`file\`, and \`document\`. Omitting \`file\` from the subset hides the regular file picker in both placements; paste and drop still follow \`allowAttachments\`.

\`\`\`tsx
<ChatComposer
  captureRibbon={{ defaultMode: 'docked', actions: ['image', 'file', 'document'] }}
  onSend={sendMessage}
/>
\`\`\`

Captures stage files under the usual attachment rules and use \`uploadAttachment\` if provided. Audio recording makes a file; keep live dictation on \`micSlot\`. Screen actions need browser display sharing (and screen recording also needs \`MediaRecorder\`); audio recording needs a microphone API and \`MediaRecorder\`. Browser permissions and embedding policy still apply. For sensitive screens, \`confirmScreenCapture\` can decline either screen action before sharing; use a synchronous check if a browser requires transient user activation. For an asynchronous notice, present it before opening the capture flow and let the next capture click open the browser picker.

\`document\` uses the native Capacitor/Cordova scanner when detected, or your \`scanDocument\` adapter producing \`File[]\`; pass \`null\` to hide it. Native plugins and platform permissions are host-owned. The document story mocks the adapter; bundled plugin detection has not been validated on devices. Use [DocumentScanner](?path=/docs/files-documentscanner--docs) for a web workflow that extracts fields, or [RichMediaCaptureEditor](?path=/docs/editors-richmediacaptureeditor--docs) to insert media at a document's caret instead of attaching it to a message.

Pass host actions through \`captureRibbon.extraCaptures\` to make them follow the ribbon between the menu and dock. [Pulse Chat Attachment](?path=/story/editors-pulse--chat-attachment) pairs the embedded camera with a standalone app shortcut from \`createPulseAppCaptureAction\`. Both stay on the compact ribbon with \`keepVisible\`. Use \`leadingSlot\` for controls that should stay beside the input when the ribbon is undocked.

Give each action a unique ID and a localized label. Set \`disabled\` while an action is busy or \`available: false\` to omit it entirely. The host owns completion and must check the original destination before attaching a result.

SuperChat gets the default menu without configuration. To customize it, pass \`composerProps.captureRibbon\` as in the [SuperChat Inbox example](?path=/story/superchat-inbox--with-capture-ribbon). Hosts can keep \`headerSlot\`, \`addMenuItems\`, and \`ref.addFiles()\`. Remove now-duplicated host capture controls to use the built-in ones, or pass \`captureRibbon={false}\` to keep a custom capture workflow. \`allowAttachments={false}\` hides all built-in attachment controls without changing the imperative host path. Capture text is localized through \`MessagesProvider\` (the existing \`attachFilesLabel\` still overrides the file action).

### Inline references and the rich input

\`triggers\` extend the mention picker with records such as \`@\` people and \`#\` tickets. A selection inserts a Markdown link (\`[@Ann Lee](/people/u-ann)\`) in the default textarea or a chip with \`editor="rich"\` (**experimental**). \`onSend\` receives the Markdown and the mentioned records. The \`references\` field contains the record links recognized by the triggers. See the [trigger contract](?path=/docs/editors-referencechip--docs).

\`editor="rich"\` needs RichEditor's setup in the host, as the [RichEditor docs](?path=/docs/editors-richeditor--docs) describe: the \`@kerebron/*\` peers (and the Kerebron patches listed there), \`@mieweb/ui/kerebron.css\` beside \`@mieweb/ui/styles.css\`, and \`@kerebron/wasm\`'s \`assets/\` served at \`/kerebron-wasm\`. Without the CSS the editor is unstyled; without the WASM it does not start. The editor is lazy-loaded, so a composer without \`editor="rich"\` never downloads Kerebron. Not yet in rich mode: \`mentionOptions\` and paste-to-attach.

In this Storybook, composers that do not set \`editor\` (including the ones inside SuperChat and MessageThread) show the rich input; use the **Chat composer input** toolbar control to compare with the textarea. The package default is still \`'plain'\`. Stories that demonstrate textarea-only behavior (\`mentionOptions\`, plain-text \`triggers\`, the mobile keyboard shell) stay on the textarea.

Choose the **rich composer** for a chat message that is sent and cleared: Enter sends outside list items, and the formatting toolbar stays hidden until the writer picks **Show formatting toolbar** from \`+\`. Enter continues a populated bullet or numbered item; Enter on an empty item exits the list without sending, then another Enter sends according to \`submitOnEnter\`. Shift+Enter starts a plain paragraph outside headings and lists, clearing inline formatting without sending. Attachments, send options and the selector rows still apply. Choose **RichEditor** itself for a document that is written and saved: a toolbar always in view, tables, live collaboration. Its Shift+Enter remains a hard line break within the current formatting.

### Use it when

- Building **any new chat surface** — AI assistants, patient messaging, support chat. This is the canonical composer (the legacy \`MessageComposer\` was retired in 0.10.0 — see \`MIGRATION.md#chat-composer\`).
- The surface needs per-message **agent or model choice** (AI chat), a \`+\` action menu, or voice input (\`onMicClick\` for a simple hook, \`micSlot\` to embed \`RecordButton\` for real recording, or \`leadingSlot\` for a host-owned control before the \`+\` menu).
- A host control belongs **next to the model selector** below the card (e.g. a wake-word on/off selector) — pass it as \`selectorsEndSlot\` (see *With Selectors End Slot*).

### Don't use it when

- You want the **complete multi-participant chat surface** — \`SuperChat\` mounts this composer internally (participants become \`mentionOptions\`, attachments reach the host as the picked \`File\`, plus a base64 \`dataUrl\` unless \`attachmentDataUrls={false}\`) and adds the thread, header, and Markdown pipeline.
- You want a **complete AI assistant surface** — \`AIChat\` mounts this composer internally (legacy \`MessageComposer\`-style \`composerProps\` keys are mapped for compatibility) and adds the message thread, streaming/generating states, and suggestion chips.
- You want a **human-to-human messaging thread** — \`MessageThread\` mounts this composer internally and adds the conversation header, message list, typing-callback emulation and lightbox.
- A single-line command input fits better — \`CommandPalette\` or a plain \`Input\`.

### Example

\`\`\`tsx
const composerRef = useRef<ChatComposerHandle>(null);

<ChatComposer
  ref={composerRef} // page drop zone calls composerRef.current.addFiles(files)
  onSend={({ content, attachments }) => sendMessage(content, attachments)}
  isStreaming={isGenerating}
  onStop={cancelGeneration}
  onMicClick={openVoiceInput}
  micBehavior="whenEmpty"
  leadingSlot={<VoiceActivationToggle disabled={isGenerating} />}
  addMenuItems={[
    { id: 'photo', label: t('chat.takePhoto'), icon: <CameraIcon />, onSelect: openCamera },
  ]}
  showAgentSelector
  agents={agents}
  selectedAgent={agentId}
  onAgentChange={setAgentId}
  showModelSelector
  modelSelectorProps={{ models, value: model, onChange: setModel }}
  placeholder={t('chat.placeholder')}
/>
\`\`\`

### Limitations

- The plain input uses at least 16px text on touch devices, including in landscape, to avoid iOS focus zoom without disabling pinch zoom. Host \`textareaProps\` styles can override this safeguard.
- The mic button is a hook, not a recorder: \`onMicClick\` only fires a callback. For actual audio capture pass \`micSlot={<RecordButton … />}\`. Use \`leadingSlot\` for a host control before the \`+\` menu. Both slots are constrained to a 32px-tall row so they line up with the other controls; taller content (like \`RecordButton\`) overflows and stays vertically centered without inflating the composer. \`selectorsEndSlot\` renders after the model selector in the row below the card and shows that row on its own. Interaction state is yours — disable your own control when the composer is \`disabled\`.
- Attachments are handed over on send as \`File[]\`, unless the host passes \`uploadAttachment(file, { signal, onProgress })\`: then each file uploads as it's attached, with progress on its tile, cancel on remove, Retry on failure, and Send waits for the rest (see *Upload On Attach*). The lifecycle is exported as \`useAttachmentUploads\`, its announcements as \`UploadAnnouncer\`.
- i18n: all strings are props with English defaults (\`placeholder\`, \`inputLabel\`, \`addMenuLabel\`, \`attachFilesLabel\`, \`micLabel\`, \`sendLabel\`, \`sendingLabel\`, \`stopLabel\`, \`agentSelectorLabel\`, \`readOnlyMessage\`, \`attachmentLimitLabel\`, \`sendFailedLabel\`, \`mentionListLabel\`, \`dropFilesLabel\`, \`replyingToLabel\`, \`cancelReplyLabel\`); file-validation messages from \`onError\` carry a machine-readable \`context.reason\` so hosts can substitute localized copy. RTL: uses logical properties (\`ms-auto\`, \`pe-*\`, the reply preview's \`border-s-4\` accent) throughout.
- Accessibility: every icon button has an \`aria-label\`; the \`+\` and agent menus close on selection. With menu captures enabled, open \`+\` with Enter, Space or an arrow key, navigate with Up/Down, and close with Escape. The docked toolbar supports Left/Right in reading order. \`addMenuItems\` with \`checked\` render as \`menuitemcheckbox\`, agent options as \`menuitemradio\`; the send button exposes \`aria-busy\` while \`isSending\`; the character counter is \`aria-live="polite"\`. The textarea is labelled via \`inputLabel\`; with \`mentionOptions\` it gains \`aria-autocomplete="list"\` plus \`aria-controls\` / \`aria-activedescendant\` into the mention \`listbox\` (labelled via \`mentionListLabel\`).
- Types exported: \`ChatComposerProps\`, \`ChatComposerHandle\`, \`ChatComposerError\`, \`ChatComposerMenuItem\`, \`ChatComposerAgentOption\`, \`MentionOption\` (shared with Messaging); the send payload reuses \`NewMessage\` from the Messaging module. Entry \`@mieweb/ui\`.`,
      },
    },
    catalog: {
      entry: '@mieweb/ui',
      relationships: [
        {
          type: 'composes with',
          target: 'editors-pulse',
          why: 'Pass usePulseCapture().extraCaptures to captureRibbon for native video in the menu or dock. Pass the exported file to the composer’s addFiles handle.',
        },
        {
          type: 'composes with',
          target: 'editors-richeditor',
          why: 'editor="rich" (experimental) swaps the textarea for a compact, lazy-loaded RichEditor and needs its peers, CSS and WASM setup. Use the composer for a message that is sent and cleared; RichEditor for a document with a toolbar that is saved.',
        },
        {
          type: 'composes with',
          target: 'editors-referencechip',
          why: 'ChatComposer uses ReferenceTrigger to insert linked mentions and reports them in onSend. ReferenceChip renders each mentioned record as a link.',
        },
        {
          type: 'alternative to',
          target: 'chat-messaging',
          why: 'ChatComposer is the standardized input (+ menu, mic, stop, drag-and-drop, agent/model selector rows) that MessageThread mounts; the Messaging kit supplies the thread primitives around it. The legacy MessageComposer was retired in 0.10.0 (see MIGRATION.md#chat-composer); ChatComposer reuses the Messaging mention module and NewMessage shape.',
        },
        {
          type: 'composes with',
          target: 'chat-composermodelselector',
          why: 'showModelSelector embeds ComposerModelSelector in the bottom selector row via modelSelectorProps.',
        },
        {
          type: 'composes with',
          target: 'choice-inputs-dropdown',
          why: 'The + menu and agent selector are Dropdown menus opening above the composer.',
        },
        {
          type: 'composes with',
          target: 'voice-hey-ozwell-selector',
          why: 'HeyOzwellSelector is the wake-word on/off menu for selectorsEndSlot.',
        },
        {
          type: 'composes with',
          target: 'media-dictationbutton',
          why: 'Put DictationButton in micSlot as the only mic for voice typing; its onText appends to the controlled value and the user still presses Send.',
        },
        {
          type: 'alternative to',
          target: 'files-documentscanner',
          why: 'ChatComposer stages native document scans as message attachments; use DocumentScanner for a web capture, preview and field extraction flow.',
        },
        {
          type: 'alternative to',
          target: 'editors-richmediacaptureeditor',
          why: 'Use captureRibbon for message attachments. RichMediaCaptureEditor instead inserts media into a persistent Markdown document.',
        },
        {
          type: 'composes with',
          target: 'superchat-inbox',
          why: 'The inbox passes composerProps.captureRibbon through to its ChatComposer and keeps dictation and model choice separate from capture.',
        },
      ],
    },
  },
  argTypes: {
    onSend: { table: { disable: true } },
    leadingSlot: { table: { disable: true } },
    micSlot: { table: { disable: true } },
    selectorsEndSlot: { table: { disable: true } },
    modelSelectorProps: { table: { disable: true } },
  },
} satisfies Meta<typeof ChatComposer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => <ChatComposerDemo onSend={() => {}} onMicClick={() => {}} />,
};

export const CaptureMenu: Story = {
  render: (args) => <ChatComposerDemo {...args} />,
};

export const CaptureDocked: Story = {
  args: { captureRibbon: { defaultMode: 'docked' } },
  render: (args) => <ChatComposerDemo {...args} />,
};

export const CaptureDocument: Story = {
  args: {
    captureRibbon: {
      defaultMode: 'docked',
      scanDocument: async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 425;
        canvas.height = 550;
        const context = canvas.getContext('2d');
        if (context) {
          context.fillStyle = '#fff';
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.fillStyle = '#111';
          context.font = '24px sans-serif';
          context.fillText('Example scanned document', 30, 60);
        }
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/jpeg')
        );
        return blob
          ? [new File([blob], 'scanned-page.jpg', { type: blob.type })]
          : [];
      },
    },
  },
  parameters: {
    docs: {
      description: {
        story:
          'Mock native scanner: Scan document stages an example page. No plugin or permission is needed in this story.',
      },
    },
  },
  render: (args) => <ChatComposerDemo {...args} />,
};

export const CaptureTranslated: Story = {
  args: {
    captureRibbon: { defaultMode: 'docked', actions: ['image', 'file'] },
  },
  render: (args) => (
    <MessagesProvider
      messages={{
        labels: {
          'Capture:': 'Medien und Dokumente erfassen:',
          'Capture image': 'Bild als Nachrichtenanhang erfassen',
          'Attach files': 'Dateien zur Nachricht hinzufügen',
          'Undock capture ribbon': 'Aufnahmeleiste vom Nachrichtenfeld lösen',
        },
      }}
    >
      <ChatComposerDemo {...args} />
    </MessagesProvider>
  ),
};

export const WithSelectors: Story = {
  render: () => (
    <ChatComposerDemo
      onSend={() => {}}
      onMicClick={() => {}}
      addMenuItems={sampleMenuItems}
      showAgentSelector
      agents={sampleAgents}
      showModelSelector
    />
  ),
};

export const AgentSelectorOnly: Story = {
  render: () => (
    <ChatComposerDemo
      onSend={() => {}}
      showAgentSelector
      agents={sampleAgents}
    />
  ),
};

export const WithAttachments: Story = {
  render: () => (
    <ChatComposerDemo
      onSend={() => {}}
      stagedFiles={[
        new File(['report'], 'lab-results.pdf', { type: 'application/pdf' }),
        new File(['notes'], 'visit-notes.txt', { type: 'text/plain' }),
      ]}
    />
  ),
};

/**
 * `uploadAttachment` uploads each file as it's attached. This fake takes about
 * four seconds and fails any file named `fail…`: attach one, press Send early,
 * remove a tile mid-upload, or Retry a failed one.
 */
export const UploadOnAttach: Story = {
  render: () => (
    <ChatComposerDemo
      onSend={() => {}}
      uploadAttachment={(file, { signal, onProgress }) =>
        new Promise((resolve, reject) => {
          let sent = 0;
          const tick = window.setInterval(() => {
            sent = Math.min(1, sent + 0.05);
            onProgress(sent);
            if (sent < 1) return;
            window.clearInterval(tick);
            window.setTimeout(() => {
              if (file.name.startsWith('fail'))
                reject(new Error('The server said no.'));
              else resolve({ id: file.name });
            }, 800);
          }, 160);
          signal.addEventListener('abort', () => window.clearInterval(tick));
        })
      }
    />
  ),
};

export const WithMentions: Story = {
  render: () => (
    <ChatComposerDemo
      onSend={() => {}}
      placeholder="Type @ to mention a participant…"
      mentionOptions={[
        {
          id: 'a1',
          label: 'Triage Agent',
          description: 'agent',
          meta: 'AI',
        },
        { id: 'u1', label: 'Dr. Sarah Chen', description: 'physician' },
        { id: 'u2', label: 'Tom Rivera', description: 'nurse' },
      ]}
    />
  ),
  parameters: {
    // `mentionOptions` is textarea-only for now.
    composerEditor: 'plain',
    docs: {
      description: {
        story:
          'Type `@` to open the mention picker. Use the arrow keys to navigate, Enter or Tab to insert, and Escape to dismiss. Picking Tom Rivera inserts `@Tom Rivera`. Set an option’s `value` to insert a custom handle.',
      },
    },
  },
};

function RichReferencesDemo() {
  const [sent, setSent] = React.useState<NewMessage | null>(null);
  return (
    <div className="w-[560px] max-w-full space-y-3">
      <ChatComposerDemo
        editor="rich"
        triggers={sampleTriggers}
        placeholder="Type @ for people or # for tickets…"
        onSend={setSent}
      />
      {sent && (
        <div
          data-slot="story-sent"
          className="rounded-lg border border-neutral-200 p-3 text-sm dark:border-neutral-700"
        >
          <p className="font-mono text-xs break-all">{sent.content}</p>
          <p className="mt-2 flex flex-wrap gap-1">
            {sent.mentions?.map((r) => (
              <ReferenceChip
                key={`${r.kind}:${r.id}`}
                kind={r.kind}
                label={r.label}
                href={r.href}
              />
            ))}
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * `triggers` in the plain textarea: `#` searches tickets, and a pick goes in
 * as a Markdown link. `@` still lists `mentionOptions`.
 */
export const ReferenceTriggers: Story = {
  render: () => (
    <ChatComposerDemo
      onSend={() => {}}
      placeholder="Type @ to mention, # for a ticket…"
      mentionOptions={[
        { id: 'u1', label: 'Dr. Sarah Chen', description: 'physician' },
        { id: 'u2', label: 'Tom Rivera', description: 'nurse' },
      ]}
      triggers={sampleTriggers.filter((t) => t.char === '#')}
    />
  ),
  parameters: {
    // Demonstrates triggers in the textarea, plus textarea-only `mentionOptions`.
    composerEditor: 'plain',
    docs: {
      description: {
        story:
          '`triggers` work in the plain textarea too: typing `#` searches tickets (async) and a pick is inserted as a Markdown link `[TH-12: …](/tickets/t-12)`, which SuperChat’s references plugin shows as a chip once sent. `@` keeps listing `mentionOptions`.',
      },
    },
  },
};

/**
 * Experimental: `editor="rich"` swaps the textarea for a compact RichEditor
 * in which `triggers` insert references as chips. Enter sends; the message
 * carries `references`.
 */
export const RichReferences: Story = {
  render: () => <RichReferencesDemo />,
  parameters: {
    docs: {
      description: {
        story:
          'Experimental. `editor="rich"` loads a compact RichEditor (Kerebron) on first use. Type `@` for people or `#` for tickets to insert linked mentions as atomic chips. Enter selects an open suggestion, continues a nonempty bullet or numbered list item, or exits an empty item. In a normal paragraph, Enter sends according to `submitOnEnter`. Shift+Enter starts a plain paragraph outside headings and lists and clears inline formatting. The example shows the records in `message.mentions` alongside the saved Markdown. The `references` field contains the linked subset. Rich mode supports triggers. Static `mentionOptions` and paste-to-attach require the plain textarea.',
      },
    },
  },
};

export const Streaming: Story = {
  render: () => (
    <ChatComposerDemo onSend={() => {}} isStreaming onStop={() => {}} />
  ),
};

function ReplyToDemo() {
  const [replyTo, setReplyTo] = React.useState<{
    id: string;
    content: string;
    senderName: string;
  } | null>({
    id: 'msg-42',
    content: 'Can you resend the lab results from last week?',
    senderName: 'Dr. Sarah Chen',
  });

  return (
    <div className="w-[560px] max-w-full">
      <ChatComposer
        onSend={() => setReplyTo(null)}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
        placeholder="Write a reply…"
      />
    </div>
  );
}

export const WithReplyTo: Story = {
  render: () => <ReplyToDemo />,
  parameters: {
    docs: {
      description: {
        story:
          'The `replyTo` / `onCancelReply` state is host-owned: the ✕ button calls `onCancelReply`, sending stamps `replyToId` onto the message, and the host clears the reply in `onSend`.',
      },
    },
  },
};

export const WithRecordButton: Story = {
  render: () => (
    <ChatComposerDemo
      onSend={() => {}}
      micSlot={
        <RecordButton
          variant="minimal"
          size="sm"
          onRecordingComplete={() => {}}
        />
      }
    />
  ),
};

export const WithSendOptions: Story = {
  render: () => (
    <ChatComposerDemo
      onSend={(message, meta) =>
        console.log('send', message.content, meta?.sendOption ?? 'now')
      }
      sendOptions={[
        { id: 'later', label: 'Send later…' },
        { id: 'quiet', label: 'Send without notifying' },
      ]}
    />
  ),
  parameters: {
    docs: {
      description: {
        story:
          'Use `sendOptions` for alternative ways to send the draft. The chevron beside send opens them; the chosen id reaches `onSend` as `meta.sendOption`, and the host decides what it means (e.g. open a time picker for "Send later…"). Inside `SuperChat`, a rejected `onMessageSent` puts the draft back for you, so a host whose picker cancels a send just rejects: the **text** returns unless a newer draft has been typed, and the attachments are staged again, checked against the current file limits. Both come back only while that conversation is still open. Do not restore the files yourself, or they are staged twice.',
      },
    },
  },
};

export const WithLeadingSlot: Story = {
  render: () => (
    <ChatComposerDemo
      onSend={() => {}}
      leadingSlot={
        <button
          type="button"
          aria-label="Toggle voice activation"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 transition-colors duration-150 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-white"
        >
          <AudioWaveform className="h-4 w-4" aria-hidden="true" />
        </button>
      }
    />
  ),
  parameters: {
    docs: {
      description: {
        story:
          'Use `leadingSlot` for a host-owned control before the `+` menu. The host owns interaction state, including disabling the control when the composer is disabled.',
      },
    },
  },
};

function WakeWordSelectorDemo() {
  const [phase, setPhase] = React.useState<HeyOzwellSelectorPhase>('listening');
  return (
    <HeyOzwellSelector
      phase={phase}
      onChange={(active) => setPhase(active ? 'listening' : 'off')}
    />
  );
}

export const WithSelectorsEndSlot: Story = {
  render: () => (
    <ChatComposerDemo
      onSend={() => {}}
      showModelSelector
      selectorsEndSlot={<WakeWordSelectorDemo />}
    />
  ),
  parameters: {
    docs: {
      description: {
        story:
          '`selectorsEndSlot` places a host control after the model selector in the row below the card — here `HeyOzwellSelector` (see [Hey Ozwell Selector](?path=/docs/voice-hey-ozwell-selector--docs)). The host owns its state and disabled handling; the slot accepts any node.',
      },
    },
  },
};

export const MicOnlyWhenEmpty: Story = {
  render: () => (
    <ChatComposerDemo
      onSend={() => {}}
      onMicClick={() => {}}
      micBehavior="whenEmpty"
      placeholder="Type to hide the mic…"
    />
  ),
};

export const CharacterLimit: Story = {
  render: () => (
    <ChatComposerDemo
      onSend={() => {}}
      maxLength={200}
      showCharacterCount
      placeholder="Type to see the character counter…"
    />
  ),
};

export const ReadOnly: Story = {
  render: () => <ChatComposerDemo readOnly />,
};

export const SubmitOnEnter: Story = {
  args: { submitOnEnter: 'always' },
  render: (args) => (
    <ChatComposerDemo
      onSend={() => {}}
      submitOnEnter={args.submitOnEnter}
      placeholder="Press Enter…"
    />
  ),
  argTypes: {
    submitOnEnter: {
      control: 'inline-radio',
      options: ['desktop', 'always', 'never'],
    },
  },
  parameters: {
    docs: {
      description: {
        story:
          "`'desktop'` (default) sends on Enter only with a mouse or trackpad — on touch devices Return inserts a newline. `'always'` restores Enter-to-send everywhere; `'never'` makes the send button the only way to send.",
      },
    },
  },
};

function MobileKeyboardShellDemo({ source }: { source: KeyboardInsetSource }) {
  const timelineSwipe = useChatTimelineSwipe();
  const { keyboardInset, isKeyboardOpen } = useKeyboardInset({ source });
  const native = source === 'native';
  return (
    <div
      data-mieweb-chat=""
      className="flex flex-col bg-neutral-50 dark:bg-neutral-900"
      style={
        native
          ? { height: '100dvh' }
          : {
              height: 'var(--mieweb-visual-viewport-height, 100dvh)',
              transform:
                'translateY(var(--mieweb-visual-viewport-offset-top, 0px))',
            }
      }
    >
      <header className="shrink-0 border-b border-neutral-200 px-4 py-3 text-sm font-medium dark:border-neutral-700">
        {native
          ? `Keyboard ${isKeyboardOpen ? `open (${keyboardInset}px)` : 'closed'}`
          : `Viewport inset: ${keyboardInset}px`}
      </header>
      <div
        {...timelineSwipe}
        className="min-h-0 flex-1 overflow-y-auto p-4 text-sm text-neutral-600 dark:text-neutral-300"
        // tabIndex makes this scrollable region keyboard-accessible (axe: scrollable-region-focusable)
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        role="region"
        aria-label="Messages"
      >
        {Array.from({ length: 30 }, (_, index) => (
          <p key={index} className="py-1">
            Message {index + 1}
          </p>
        ))}
      </div>
      <div
        className="shrink-0 px-3 pt-2"
        style={{
          paddingBottom: !isKeyboardOpen
            ? 'max(1rem, env(safe-area-inset-bottom))'
            : native
              ? 'calc(var(--mieweb-keyboard-inset, 0px) + 0.5rem)'
              : '0.5rem',
          transition: native ? 'padding-bottom 250ms ease' : undefined,
        }}
      >
        <ChatComposer
          onSend={() => {}}
          onMicClick={() => {}}
          maxHeight="30svh"
        />
      </div>
    </div>
  );
}

export const MobileKeyboardShell: StoryObj<typeof MobileKeyboardShellDemo> = {
  render: (args) => <MobileKeyboardShellDemo {...args} />,
  args: { source: 'visual-viewport' },
  argTypes: {
    source: {
      control: 'inline-radio',
      options: ['visual-viewport', 'native'],
    },
  },
  parameters: {
    layout: 'fullscreen',
    mobilePreview: { mode: 'standalone' },
    githubSourceFooter: false,
    // Reference wiring for the keyboard inset, verified against the textarea.
    composerEditor: 'plain',
    docs: {
      description: {
        story:
          'For a custom chat layout, import `useChatTimelineSwipe` and `ChatComposer` from `@mieweb/ui/components/ChatComposer`. Call the hook once per chat, put `data-mieweb-chat=""` on a container shared by the timeline and composer, and spread the returned handlers onto the scrollable timeline. Without that shared marker, swipe dismissal does nothing. SuperChat (including virtualized timelines), AIChat and MessageThread already wire this automatically; use the hook only when composing your own layout.\n\n' +
          "Reference wiring for mobile hosts. With `source: 'visual-viewport'` (browsers), `useKeyboardInset()` publishes the visible viewport on `<html>`; the shell sizes itself from `--mieweb-visual-viewport-height` and follows iOS panning via `--mieweb-visual-viewport-offset-top`, so on iOS the composer sits directly on the keyboard, and drops the home-indicator padding when a keyboard inset is detected. If the browser already shrinks its layout viewport, the remaining inset can be 0px with the keyboard open; the shell still tracks the visible height. iOS only reports the visual viewport after the keyboard finishes animating, so this path snaps into place. With `source: 'native'` (Cordova/Capacitor with a keyboard plugin and WebView resizing disabled), the shell keeps its full height and only the composer dock pads up by `--mieweb-keyboard-inset`, animating alongside the keyboard; it needs the plugin's `keyboardWillShow` events, so it does nothing in a plain browser. Focus the composer on a phone, type a draft, then swipe the message history. The same swipe dismisses the keyboard and scrolls the messages. Use the Dismiss keyboard button in the composer for a single-tap alternative.",
      },
    },
  },
};

export const Disabled: Story = {
  render: () => (
    <ChatComposerDemo
      onSend={() => {}}
      onMicClick={() => {}}
      disabled
      showAgentSelector
      agents={sampleAgents}
      showModelSelector
    />
  ),
};
