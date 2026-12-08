import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { SuperChat } from './index';
import {
  createCodePlugin,
  createMathPlugin,
  createGenUIPlugin,
  createMermaidPlugin,
  createImagePlugin,
  createNitroTablePlugin,
  createAttachmentPlugin,
  createReferencesPlugin,
  attachmentMarkdown,
  attachmentCache,
} from './plugins';
import {
  PersonIcon,
  samplePeople,
  sampleTriggers,
} from '../ReferenceChip/storyData';
import type { SuperChatConversation } from './index';
import { conversation, richConversation, registry } from './storyData';
import { markdownShowcaseConversation } from './storyData';
import { threadedConversation } from './storyData';
import { fullHeightChat } from '../../../.storybook/full-height';
import { MotionProvider } from '../../motion/MotionProvider';
import { Button } from '../Button';
import 'katex/dist/katex.min.css';

// ============================================================================
// Meta
// ============================================================================

const meta: Meta<typeof SuperChat> = {
  id: 'superchat-superchat-panel',
  title: 'Modules/SuperChat/SuperChat (Panel)',
  component: SuperChat,
  tags: ['autodocs', 'scope:general-purpose', 'maturity:stable'],
  // Every story is a page-level panel: fill the canvas height (#504).
  decorators: [fullHeightChat],
  argTypes: {
    view: {
      control: 'inline-radio',
      options: ['thread', 'media'],
      description:
        "Controlled view: the message thread, or the conversation's media (every picture and clip in time order). Omit to let an attachment open the media view and Back return to the thread.",
      table: { category: 'Behavior' },
    },
    defaultView: {
      control: 'inline-radio',
      options: ['thread', 'media'],
      description: "Uncontrolled initial view (default `'thread'`).",
      table: { category: 'Behavior' },
    },
    onViewChange: {
      control: false,
      description:
        'Fired with `(view, { conversation })` when the reader opens the media view or goes back.',
      table: { category: 'Callbacks' },
    },
    mediaFeedProps: {
      control: false,
      description:
        "The media view's MediaFeed behaviour, labels and action slots; the conversation supplies its items. `layout: 'overlay'` makes it mobile-first (full screen on a phone, as a dialog) and needs `useKeyboardInset()` mounted in the app shell.",
      table: { category: 'Slots' },
    },
    mediaLabels: {
      control: false,
      description:
        'Localized media wording: Back, open/play and their named forms (`openMediaNamed`, `playMediaNamed`), the gallery and its "+N" cell (`gallery`, `moreMedia`), "Sending…" (`sending`, `sendingProgress`), a tile that didn\'t load (`mediaUnavailable`), the editor\'s attachments (`editAttachments`, `removeAttachment`, `attachmentName`) and `unknownAuthor`. English by default.',
      table: { category: 'Rendering' },
    },
    mediaMaxSize: {
      control: 'text',
      description:
        "The box an attachment card in the thread fits in, both ways: a pixel number or any CSS length (default `'18rem'`). The built-in card is this wide; a host card gets it as `maxSize`. Cards shrink to fit a narrower message.",
      table: { category: 'Appearance' },
    },
    renderMessageMedia: {
      control: false,
      description:
        "The host's card for an attachment in the thread, in place of the built-in one. Receives `{ message, attachment, open, launchId, maxSize }`; put `launchId` on the card's control as `data-media-launch-id`, and draw it disabled while `open` is undefined (the message is being edited). Return `null` to keep the built-in card.",
      table: { category: 'Slots' },
    },
    acceptedFileTypes: {
      control: false,
      description:
        "Kinds of file the composer takes (`image`, `video`, `audio`, `pdf`, `document`); default `['image', 'video', 'audio', 'pdf']`.",
      table: { category: 'Behavior' },
    },
    maxFileSize: {
      control: 'number',
      description:
        'Largest file the composer takes, in bytes (default 25 MB); a larger one is refused through `onComposerError`.',
      table: { category: 'Behavior' },
    },
    onComposerError: {
      control: false,
      description:
        "Fired with `(message, context?)` when the composer refuses a file (too large, a type not accepted, over the attachment limit) or a send fails. `message` is English; word it yourself from `context.reason` (e.g. `'send-failed'`).",
      table: { category: 'Callbacks' },
    },
    readOnly: {
      control: 'boolean',
      description: 'Disable the composer.',
      table: { category: 'Behavior' },
    },
    trustedContent: {
      control: 'boolean',
      description: 'Skip sanitization — only for host-authored content.',
      table: { category: 'Behavior' },
    },
    order: {
      control: 'inline-radio',
      options: ['asc', 'desc'],
      description:
        "Thread ordering: 'asc' (oldest→newest, messenger style) or 'desc' (newest→oldest, feed style).",
      table: { category: 'Behavior' },
    },
    virtualized: {
      control: 'boolean',
      description:
        'Windowed rendering — only mount rows near the viewport. Recommended for long threads.',
      table: { category: 'Behavior' },
    },
    threaded: {
      control: 'boolean',
      description:
        'Render replies (messages with `parentId`) as an indented, collapsible tree. Auto-enables when the thread contains replies.',
      table: { category: 'Behavior' },
    },
    defaultCollapsed: {
      control: 'boolean',
      description: 'Collapse every thread with replies on first render.',
      table: { category: 'Behavior' },
    },
    threadLabels: {
      control: false,
      description:
        'Localized reply toggle, replies pill, "reply to" and "New reply" text. Count and author entries are functions for pluralization.',
      table: { category: 'Rendering' },
    },
    currentParticipantId: {
      control: 'select',
      options: ['u1', 'u2', 'a1', 'a2'],
      description: 'The local user id (drives alignment + compose identity).',
      table: { category: 'Identity' },
    },
    // Complex/object + callback props are wired in code, not via controls.
    conversation: { control: false, table: { category: 'Data' } },
    renderPlugins: { control: false, table: { category: 'Rendering' } },
    renderTextContent: { control: false, table: { category: 'Rendering' } },
    linkBuilder: { control: false, table: { category: 'Rendering' } },
    className: { control: false },
    onMessageSent: {
      control: false,
      description:
        "Fired with `(text, { conversation, mentions, attachments })` on send. Return a promise to keep the send button busy (`isSending`, per conversation) until it settles; if it rejects, the text and files go back into the composer and `onComposerError` hears `'send-failed'`.",
      table: { category: 'Callbacks' },
    },
    onMessageEdited: {
      control: false,
      description:
        'Enables Edit on your own text messages. Fired with `(messageId, text, { conversation, removedMedia, removedFiles })`: the new text and the ids of the attachments the author removed in the editor.',
      table: { category: 'Callbacks' },
    },
    onConversationClosed: { control: false, table: { category: 'Callbacks' } },
    onReferenceClick: { control: false, table: { category: 'Callbacks' } },
  },
  parameters: {
    layout: 'fullscreen',
    githubSourceFooter: false,
    docs: {
      description: {
        component: `### What it's for

**The single-conversation panel of SuperChat: header (title, participant face-pile, optional back/close), a \`role="log"\` thread ordered by \`time\`, and a mention-aware composer — rendering exactly one \`conversation\` the host owns.** \`SuperChat\` takes \`conversation: SuperChatConversation\` (\`participants: Participant[]\` with \`kind\` \`human\` | \`agent\` | \`system\`, \`color\`, \`avatar\`; \`thread: SuperChatMessage[]\` with \`participantId\`, \`text\` and/or \`content\` blocks, \`time\`, \`status\`, \`editedAt\`, \`scheduledFor\` (a pending, dashed bubble with a "Scheduled · {time}" indicator — prefix via \`messageLabels\`), \`ref\`), \`currentParticipantId\` (drives alignment and compose identity), \`renderPlugins?: SuperChatRenderPlugin[]\` (composed by \`createMarkdownRenderer\` into one \`renderTextContent\`: GFM Markdown + \`rehype-sanitize\` by default), \`renderTextContent\` (replace the renderer entirely), \`trustedContent\` (skip sanitisation), \`readOnly\`, \`order\` \`asc\` | \`desc\`, \`virtualized\` (windowed rows via \`@tanstack/react-virtual\`), \`acceptedFileTypes: AttachmentKind[]\`, \`linkBuilder(ref)\`, and callbacks \`onMessageSent(text, { conversation, mentions, attachments, sendOption })\` (\`sendOption\`: the id of the \`composerProps.sendOptions\` entry the user sent with), \`onMessageEdited(messageId, text, { conversation, removedMedia, removedFiles })\` (enables inline Edit on your own text messages; the editor can also take attachments off), \`onConversationClosed\`, \`onReferenceClick\`, \`onBack\`. A message's \`media\` (pictures, clips, recordings) and \`files\` (documents) follow its text as tiles on the author's side, each fitting \`mediaMaxSize\` (\`renderMessageMedia\` draws your own card); opening one switches to the media view (\`view\`, \`defaultView\`, \`onViewChange\`, \`mediaFeedProps\`, \`mediaLabels\`). See the Inbox [Attachment groups](?path=/story/superchat-inbox--attachment-groups), [Attachments sending](?path=/story/superchat-inbox--attachments-sending) and [Editing attachments](?path=/story/superchat-inbox--editing-attachments) stories. Each message is an \`article\` with a Copy menu (rich + Markdown / Markdown / plain), speaker colour accent via \`ChatBubble\`, and \`MCPToolCallDisplay\` for tool blocks. Also exported from the same entry: \`SuperChatConversations\`, \`SuperChatInbox\`, \`createMarkdownRenderer\`, \`MarkdownLink\` (the default link, for a plugin that overrides \`a\` for only some links), \`TextRenderContext\` / \`useTextRenderContext\`; rich plugins live in \`@mieweb/ui/components/SuperChat/plugins\` — among them \`createReferencesPlugin({ triggers })\`, which draws links to people and tickets as \`ReferenceChip\`s (see the **References** story).

### Use it when

- You already know which conversation to show (a patient's thread on their chart, a case page) or you build your own list/panel layout — pair with \`SuperChatConversations\`.
- Several **agents and humans** share one thread, replies interleave by timestamp, and users address agents with \`@\`; \`mentions\` in \`onMessageSent\` tells your router who was asked.
- Messages are **Markdown** and you want opt-in code / math / Mermaid / GenUI / NITRO-table / image / attachment rendering without writing a renderer.

### Don't use it when

- You want the list and the panel together with selection handled — \`SuperChatInbox\`.
- One user talks to one assistant and you do not need Markdown, participants or a conversation model — \`AIChat\` is lighter (no \`react-markdown\` peers).
- Plain human-to-human messaging with delivery states and read receipts — the Messaging module; SuperChat has no \`status\` icons or read receipts.
- The messages are rows in a DataVis view (an exported thread, an audit log) that users only read — [DataVisNitroChat](?path=/docs/grids-datavis-chat--docs) maps sender / message / time columns onto this panel in read-only mode, alongside the NITRO grid over the same view.
- The host cannot install the Markdown-core peers (\`react-markdown\`, \`remark-gfm\`, \`rehype-sanitize\`) — they are required for the default renderer.

### Example

\`\`\`tsx
import { SuperChat } from '@mieweb/ui/components/SuperChat';
import { createCodePlugin, createMathPlugin } from '@mieweb/ui/components/SuperChat/plugins';
import 'katex/dist/katex.min.css';

const plugins = useMemo(() => [createCodePlugin(), createMathPlugin()], []);
const [conversation, setConversation] = useState<SuperChatConversation>(initial);
const append = (m: SuperChatMessage) =>
  setConversation((c) => ({ ...c, thread: [...c.thread, m], lastActivity: m.time }));

<div style={{ height: 520, display: 'flex' }}>
  <SuperChat
    conversation={conversation}
    currentParticipantId={me.id}
    renderPlugins={plugins}
    virtualized={conversation.thread.length > 200}
    linkBuilder={(ref) => \`/records/\${ref.refType}/\${ref.refId}\`}
    onMessageSent={(text, { mentions }) => {
      append({ id: crypto.randomUUID(), participantId: me.id, text, time: new Date().toISOString() });
      mentions.forEach((agentId) => agents.ask(agentId, conversation.id, text)); // host routes to its backend
    }}
    onMessageEdited={(id, text) =>
      setConversation((c) => ({ ...c, thread: c.thread.map((m) => m.id === id ? { ...m, text, editedAt: new Date().toISOString() } : m) }))}
  />
</div>
\`\`\`

### Limitations

- **Accessibility as implemented:** panel is a \`section role="group"\` labelled by its \`<h2>\`; the thread is \`role="log" aria-label="Messages" aria-live="polite"\` and focusable; each message is \`role="article"\` named "author, time"; system messages are \`role="status"\`. The composer is the shared \`ChatComposer\` (textarea "Message", mention listbox "Mention", Enter sends; attachments live behind the \`+\` menu "Add to message" → "Attach files"; internals expose \`chat-composer-*\` data-slots). Copy / Edit / Close / Back are icon buttons with English \`aria-label\`s; the Copy menu appears on hover **or** focus. Nothing moves focus after send.
- **Security is shared.** Default rendering sanitises with \`rehype-sanitize\`; \`trustedContent\`, a custom \`renderTextContent\`, the Mermaid plugin (\`dangerouslySetInnerHTML\` under \`securityLevel: 'strict'\`) and any plugin's \`sanitizeSchema\` widen the trust boundary — you own it. GenUI widgets render only host-registered, schema-validated components.
- Copy uses \`navigator.clipboard.write\` (secure context; plain-text fallback). Attachments reach the host as base64 \`dataUrl\`s plus the picked \`file\`. To upload, set \`attachmentDataUrls={false}\` (no base64 read; \`dataUrl\` is empty), upload \`attachment.file\` and put the hosted URL in the message, and raise \`maxFileSize\` (25 MB by default; a function sets it per file) — see the README's [Attaching files](https://github.com/mieweb/ui/blob/main/src/components/SuperChat/README.md#attaching-files). \`attachmentCache\` (IndexedDB) is opt-in.
- **Overlay media view** (\`mediaFeedProps.layout: 'overlay'\`): on a screen under 40rem wide, or under 30rem tall and sideways, the whole panel is \`position: fixed\` over the screen, inside the safe areas (\`--mieweb-safe-area-top/right/bottom/left\` override \`env()\` for native shells): the header hides, the media fills the space and the message box stays at the bottom. There it is a \`role="dialog"\` with \`aria-modal\`, labelled by the conversation title; Tab stays inside, and Escape goes back unless another dialog or menu is open. The media view is dark in every theme (\`data-theme="dark"\`), so host actions should use library components or theme tokens. Inside a transformed ancestor (a Motion sheet) \`fixed\` can't cover the screen; render SuperChat outside it. In both layouts, a clip floating in picture in picture keeps the media view mounted but hidden after Back, until its window closes. For the layouts themselves (\`stacked\` cards or \`overlay\` edge to edge) and their controls, see [MediaFeed](?path=/docs/media-mediafeed--docs). For a thread card of your own, with \`launchId\` returning focus on Back, see the Inbox [Host media card](?path=/story/superchat-inbox--host-media-card) story.
- **Layout.** Fills its flex parent (\`h-full\`); you must give it a bounded height. Non-virtualised threads render every row (rows are \`React.memo\`; keep message objects referentially stable). \`order="desc"\` anchors to the top.
- i18n: "Messages", "Participants", "Send message", "Copy message", "Edit message", "(edited)" and time via \`toLocaleTimeString\` are English/locale-default. RTL: alignment is flex-based, the speaker accent is a logical \`borderInlineStart\`, and the Copy control follows the author's side via flex order and logical Dropdown placements — all flip with \`dir\`.
- Peers: \`react-markdown\`, \`remark-gfm\`, \`rehype-sanitize\` (core); \`rehype-highlight\`, \`remark-math\` + \`rehype-katex\` + \`katex\`, \`mermaid\`, \`@mieweb/datavis\` per plugin — all optional in \`package.json\`. Not in the main barrel: import from \`@mieweb/ui/components/SuperChat\`.

### Motion

An app that opts into [\`@mieweb/ui/motion\`](?path=/docs/foundations-motion--docs) gets a fade on the jump-to-bottom button as it appears and disappears, and the message action menus inherit Dropdown's menu animation. Nothing changes at the call site; see the **Motion** story. Message rows deliberately do **not** animate in — see the module MAINTAINERS for why.`,
      },
    },
    catalog: {
      entry: '@mieweb/ui/components/SuperChat',
      peers: ['react-markdown', 'remark-gfm', 'rehype-sanitize'],
      relationships: [
        {
          type: 'composes with',
          target: 'editors-referencechip',
          why: '`createReferencesPlugin({ triggers })` goes in `renderPlugins` and draws the links a trigger claims in message text as ReferenceChips; use ReferenceChip directly to show a reference outside a message.',
        },
        {
          type: 'alternative to',
          target: 'chat-aichat',
          why: 'AIChat is one user ↔ one assistant with plain text by default; SuperChat is multi-participant with a Markdown plugin pipeline.',
        },
        {
          type: 'composes with',
          target: 'superchat-conversations-list',
          why: 'Pair the list with the panel to build a custom inbox layout; SuperChatInbox does exactly this.',
        },
        {
          type: 'uses',
          target: 'chat-aimessage',
          why: 'Message rows reuse ChatBubble (with a per-speaker accent) and AITypingIndicator from the AI module.',
        },
        {
          type: 'uses',
          target: 'chat-chatcomposer',
          why: 'The compose box is the shared ChatComposer (attachments behind its `+` menu, `chat-composer-*` data-slots) with mentionOptions built from the participants.',
        },
        {
          type: 'composes with',
          target: 'media-dictationbutton',
          why: 'The `dictation` prop puts DictationButton in the composer and appends its transcript to the draft; use DictationButton directly only for host-owned inputs.',
        },
        {
          type: 'composes with',
          target: 'foundations-motion',
          why: 'MotionProvider fades the jump-to-bottom button in and out, which the CSS path cannot do because the button unmounts once the thread is back at the bottom.',
        },
      ],
    },
  },
};

export default meta;
type Story = StoryObj<typeof SuperChat>;

// ============================================================================
// Stateful demo wrapper
// ============================================================================
// SuperChat is controlled (the host owns conversation state). This wrapper
// shows the expected host wiring: append the sent message to the conversation's
// thread, and simulate a reply from any @-mentioned agent.

function InteractivePanel(
  props: Omit<React.ComponentProps<typeof SuperChat>, 'conversation'> & {
    initial: SuperChatConversation;
  }
) {
  const { initial, ...rest } = props;
  const [convo, setConvo] = React.useState(initial);

  const appendMessage = (message: SuperChatConversation['thread'][number]) => {
    setConvo((prev) => ({
      ...prev,
      thread: [...prev.thread, message],
      lastActivity: message.time,
    }));
  };

  return (
    <SuperChat
      {...rest}
      conversation={convo}
      onMessageEdited={(messageId, text) => {
        setConvo((prev) => ({
          ...prev,
          thread: prev.thread.map((m) =>
            m.id === messageId
              ? { ...m, text, editedAt: new Date().toISOString() }
              : m
          ),
        }));
      }}
      onMessageSent={(text, meta) => {
        const images = meta.attachments
          .filter((att) => att.type.startsWith('image/'))
          .map((att) => `![${att.name}](${att.dataUrl})`)
          .join('\n\n');
        // Non-image files: cache the bytes for offline use, then embed an
        // attachment block that renders an inline player from the cached id.
        const files = meta.attachments
          .filter((att) => !att.type.startsWith('image/'))
          .map((att) => {
            void attachmentCache.put({
              id: att.id,
              name: att.name,
              type: att.type,
              dataUrl: att.dataUrl,
            });
            return attachmentMarkdown({
              id: att.id,
              type: att.type,
              name: att.name,
              src: att.dataUrl,
            });
          })
          .join('\n\n');
        const body = [text, images, files].filter(Boolean).join('\n\n');
        appendMessage({
          id: `m-${Date.now()}`,
          participantId: props.currentParticipantId ?? 'u1',
          text: body,
          time: new Date().toISOString(),
          // The ScheduledMessages story's "Send later…" holds it for an hour.
          ...(meta.sendOption === 'later'
            ? { scheduledFor: new Date(Date.now() + 3_600_000).toISOString() }
            : {}),
        });
        meta.conversation.participants
          .filter((p) => p.kind === 'agent' && meta.mentions.includes(p.id))
          .forEach((agent, i) => {
            window.setTimeout(
              () =>
                appendMessage({
                  id: `a-${Date.now()}-${agent.id}`,
                  participantId: agent.id,
                  text: `On it — responding to **${text.slice(0, 40)}**.`,
                  time: new Date().toISOString(),
                }),
              500 * (i + 1)
            );
          });
      }}
    />
  );
}

// ============================================================================
// Long-thread fixture (synthetic)
// ============================================================================
// Builds a conversation with `count` messages to exercise rendering on very
// long threads (memoized rows, scroll anchoring, asc/desc ordering). The
// participants rotate and each message gets a monotonically increasing time so
// the thread has a stable order.

function makeLongConversation(
  count: number,
  id = 'long'
): SuperChatConversation {
  const speakers = [
    {
      id: 'u1',
      kind: 'human' as const,
      name: 'Dr. Alice Reyes',
      color: '#0e7490',
    },
    { id: 'u2', kind: 'human' as const, name: 'Sam Carter', color: '#9333ea' },
    {
      id: 'a1',
      kind: 'agent' as const,
      name: 'Triage Agent',
      color: '#2563eb',
    },
    {
      id: 'a2',
      kind: 'agent' as const,
      name: 'Coding Agent',
      color: '#16a34a',
    },
  ];
  const samples = [
    'Reviewing the latest vitals now.',
    'BP is **128/82**, HR 76 — within range.',
    'Can you pull the most recent `CBC` panel?',
    'Potassium trended down to 4.6 after the second draw.',
    'Here is the summary:\n\n- Stable overnight\n- No new orders\n- Follow-up in AM',
    'Flagging for coding review — see `99213` vs `99214`.',
    'Agreed, the documentation supports the higher level.',
    'Patient reports improved symptoms since the last visit.',
    'Scheduling a follow-up for next Tuesday.',
    'Note added to the chart.',
  ];
  const start = new Date('2026-06-01T08:00:00Z').getTime();
  const thread = Array.from({ length: count }, (_, i) => {
    const speaker = speakers[i % speakers.length];
    return {
      id: `lm-${i}`,
      participantId: speaker.id,
      text: `${samples[i % samples.length]} _(message ${i + 1} of ${count})_`,
      time: new Date(start + i * 60_000).toISOString(),
    };
  });
  return {
    id,
    title: `Long thread — ${count} messages`,
    reference_id: 'patient/4821',
    unread: 0,
    participants: speakers,
    thread,
  };
}

const longConversation = makeLongConversation(300, 'long');

// ============================================================================
// Stories
// ============================================================================

export const Playground: Story = {
  args: {
    currentParticipantId: 'u1',
    readOnly: false,
    trustedContent: false,
  },
  render: (args) => (
    <InteractivePanel
      {...args}
      initial={richConversation}
      renderPlugins={[
        createCodePlugin(),
        createMathPlugin(),
        createGenUIPlugin(registry),
        createMermaidPlugin(),
        createImagePlugin(),
        createNitroTablePlugin(),
        createAttachmentPlugin(),
      ]}
      onReferenceClick={(ref) => console.log('ref', ref)}
      linkBuilder={(ref) => `#/${ref.refType}/${ref.refId}`}
    />
  ),
};

// Reverse (newest-first, social-feed style) ordering. Same conversation and
// plugins as the Playground, but `order="desc"` flips the thread and anchors
// scroll to the top so the freshest message leads.
export const Reverse: Story = {
  args: {
    currentParticipantId: 'u1',
    readOnly: false,
    trustedContent: false,
    order: 'desc',
  },
  parameters: {
    docs: {
      description: {
        story: [
          'Newest-first ordering via `order="desc"` — a social-feed layout where',
          'the most recent message leads and older messages trail below. The thread',
          'anchors scroll to the **top** (rather than the bottom) when new messages',
          'arrive. Useful for activity feeds or when the latest update matters most.',
        ].join('\n'),
      },
    },
  },
  render: (args) => (
    <InteractivePanel
      {...args}
      initial={richConversation}
      renderPlugins={[
        createCodePlugin(),
        createMathPlugin(),
        createGenUIPlugin(registry),
        createMermaidPlugin(),
        createImagePlugin(),
        createNitroTablePlugin(),
        createAttachmentPlugin(),
      ]}
      onReferenceClick={(ref) => console.log('ref', ref)}
      linkBuilder={(ref) => `#/${ref.refType}/${ref.refId}`}
    />
  ),
};

// Threaded replies: `parentId` links messages into a collapsible tree. Same
// native bubbles/avatars/copy actions — only indentation and the collapse
// toggle are added.
export const Threaded: Story = {
  args: {
    currentParticipantId: 'u1',
    readOnly: false,
    trustedContent: false,
    threaded: true,
  },
  parameters: {
    docs: {
      description: {
        story: [
          'Replies carry a `parentId`, so the thread renders as an indented,',
          'collapsible tree. Messages that share a parent stay ordered by `time`,',
          'exactly like the flat view. Click the chevron next to an author to',
          'collapse or expand that reply subtree. Bubbles, avatars, speaker-colour',
          'accents, and the per-message Copy menu are the native SuperChat pieces —',
          'only the indentation and collapse control are added.',
        ].join('\n'),
      },
    },
  },
  render: (args) => (
    <InteractivePanel {...args} initial={threadedConversation} />
  ),
};

// The same threaded conversation, collapsed on first render.
export const ThreadedCollapsed: Story = {
  args: {
    currentParticipantId: 'u1',
    readOnly: false,
    trustedContent: false,
    threaded: true,
    defaultCollapsed: true,
  },
  parameters: {
    docs: {
      description: {
        story: [
          'The same threaded conversation with `defaultCollapsed`, so every thread',
          'that has replies starts collapsed — each root shows a "N replies" pill.',
          'Useful for long histories where readers scan roots first and expand the',
          'threads they care about.',
        ].join('\n'),
      },
    },
  },
  render: (args) => (
    <InteractivePanel {...args} initial={threadedConversation} />
  ),
};

// A 300-message thread (oldest→newest, bottom-anchored). Exercises rendering
// and scroll behavior on long histories; each row is memoized so only changed
// rows re-render.
export const Long: Story = {
  args: {
    currentParticipantId: 'u1',
    readOnly: false,
    trustedContent: false,
    order: 'asc',
    virtualized: true,
  },
  parameters: {
    docs: {
      description: {
        story: [
          'A **300-message** conversation in the default `order="asc"` (oldest→newest)',
          'layout, anchored to the bottom. Rendered with `virtualized` so only the',
          'rows near the viewport are mounted — scroll to see rows window in and out.',
          'For very large histories, hosts can additionally cap/paginate `thread`',
          '(see the README **Performance & long conversations** section).',
        ].join('\n'),
      },
    },
  },
  render: (args) => <InteractivePanel {...args} initial={longConversation} />,
};

// The same 300-message thread, newest-first (social-feed style, top-anchored).
export const LongReverse: Story = {
  args: {
    currentParticipantId: 'u1',
    readOnly: false,
    trustedContent: false,
    order: 'desc',
    virtualized: true,
  },
  parameters: {
    docs: {
      description: {
        story: [
          'The same **300-message** thread as **Long**, but `order="desc"` —',
          'newest-first, top-anchored social-feed layout, also `virtualized`.',
        ].join('\n'),
      },
    },
  },
  render: (args) => <InteractivePanel {...args} initial={longConversation} />,
};

// ============================================================================
// Motion
// ============================================================================

/**
 * A/B harness for the motion opt-in. Uses the long thread so there is room to
 * scroll away from the bottom and summon the jump-to-bottom button.
 */
function MotionDemo() {
  const [motionEnabled, setMotionEnabled] = React.useState(true);

  return (
    <MotionProvider disabled={!motionEnabled}>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-neutral-200 p-3 dark:border-neutral-700">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setMotionEnabled((enabled) => !enabled)}
            aria-pressed={motionEnabled}
          >
            Motion: {motionEnabled ? 'on' : 'off'}
          </Button>
          <p className="text-muted-foreground text-xs">
            Scroll up, then jump back down, with the switch set each way.
          </p>
        </div>
        <InteractivePanel
          currentParticipantId="u1"
          initial={longConversation}
          className="min-h-0"
        />
      </div>
    </MotionProvider>
  );
}

export const Motion: Story = {
  render: () => <MotionDemo />,
  parameters: {
    docs: {
      description: {
        story:
          'SuperChat under `@mieweb/ui/motion`. With motion on, the jump-to-bottom button fades in when you scroll away from the newest message and fades out when you return; with it off the button appears and disappears instantly, because it unmounts. Hover a message and open its ⋯ menu to see the Dropdown menu animation it inherits. Opacity survives `reducedMotion="user"`, so the fade still runs with the OS setting on. The provider is normally mounted once at the app root; it is local here so the comparison can be toggled.',
      },
    },
  },
};

// The only plugin-less example. Math (`$$ … $$`, `$x$`) and the ```genui``` block
// in the sample thread intentionally render as raw text here — see the note.
export const ScheduledMessages: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'A message with `scheduledFor` is drawn as pending — a dashed, unfilled bubble with a "Scheduled · {time}" indicator (prefix via `messageLabels.scheduled`). The host owns delivery and clears `scheduledFor` once the message goes out. Here `composerProps.sendOptions` adds a "Send later…" entry beside the send button; `onMessageSent` receives its id as `meta.sendOption`, and this demo schedules such a message an hour ahead.',
      },
    },
  },
  render: () => (
    <InteractivePanel
      initial={{
        ...conversation,
        thread: [
          ...conversation.thread,
          {
            id: 'scheduled-1',
            participantId: 'u1',
            text: 'Reminder: retro notes are due before standup.',
            time: new Date().toISOString(),
            scheduledFor: new Date(Date.now() + 18 * 3_600_000).toISOString(),
          },
        ],
      }}
      currentParticipantId="u1"
      composerProps={{
        sendOptions: [{ id: 'later', label: 'Send later…' }],
      }}
    />
  ),
};

// The only plugin-less example. Math (`$$ … $$`, `$x$`) and the ```genui``` block
// in the sample thread intentionally render as raw text here — see the note.
export const CoreNoPlugins: Story = {
  parameters: {
    docs: {
      description: {
        story: [
          'This panel renders with **no plugins** — Markdown core (GFM) only.',
          '',
          'Because the `math` and `genui` plugins are not enabled, the sample',
          "thread's `$$ … $$` / `$x > 0.7$` math and the ```genui``` block",
          '**intentionally appear as raw text** rather than rendered output. This is',
          'the expected baseline — enable the matching plugins (see the',
          '**Playground** story) to render math, code, GenUI, mermaid, images, and',
          'tables.',
        ].join('\n'),
      },
    },
  },
  render: () => (
    <InteractivePanel
      initial={conversation}
      currentParticipantId="u1"
      onReferenceClick={(ref) => console.log('ref', ref)}
      linkBuilder={(ref) => `#/${ref.refType}/${ref.refId}`}
    />
  ),
};

// A single post exercising every core/GFM markdown element, so the renderer's
// styling (headings, lists, tables, quotes, code, hr, …) can be inspected in
// one place. The code plugin is enabled so the fenced block is highlighted.
export const MarkdownShowcase: Story = {
  args: {
    currentParticipantId: 'u1',
    readOnly: false,
    trustedContent: false,
  },
  parameters: {
    docs: {
      description: {
        story: [
          'A single message containing **one of each** core/GFM markdown element —',
          'headings, emphasis, lists, task lists, blockquotes, inline + fenced code,',
          'a table, links, and a horizontal rule. Use it to verify the renderer',
          'styles every element correctly without the `@tailwindcss/typography`',
          'plugin.',
        ].join('\n'),
      },
    },
  },
  render: (args) => (
    <InteractivePanel
      {...args}
      initial={markdownShowcaseConversation}
      renderPlugins={[createCodePlugin()]}
      linkBuilder={(ref) => `#/${ref.refType}/${ref.refId}`}
    />
  ),
};

// ============================================================================
// References (people and tickets named in a message)
// ============================================================================

const referencesConversation: SuperChatConversation = {
  id: 'references',
  title: 'Daily plan',
  unread: 0,
  participants: [
    { id: 'u1', kind: 'human', name: 'Ann Lee', color: '#0e7490' },
    { id: 'u2', kind: 'human', name: 'Raj Patel', color: '#9333ea' },
  ],
  thread: [
    {
      id: 'r1',
      participantId: 'u2',
      text: [
        'Today I’ll take:',
        '',
        '- [ ] [TH-12: Fix login on phones](/tickets/t-12)',
        '- [ ] [TH-15: Quarterly fire-safety check](/tickets/t-15)',
        '',
        '[@Ann Lee](/people/u-ann) can you review TH-12 after lunch? Notes are in [the wiki](https://example.com/wiki).',
      ].join('\n'),
      time: '2026-06-07T09:01:00Z',
    },
    {
      id: 'r2',
      participantId: 'u1',
      text: 'Sure — I’ll pair with [@Sofía Martínez](/people/u-sofia) on [TH-21: Update the catalog page with this year’s paper prices](/tickets/t-21) first.',
      time: '2026-06-07T09:03:00Z',
    },
  ],
};

const personIcon = (reference: { kind: string; id: string }) => {
  const person = samplePeople.find((p) => p.id === reference.id);
  return reference.kind === 'person' && person ? (
    <PersonIcon name={person.name} />
  ) : null;
};

/**
 * `createReferencesPlugin` draws the links a trigger claims as chips — the
 * same `ReferenceTrigger`s RichEditor inserts them with — and leaves other
 * links alone. `onOpen` routes a click in a single-page app.
 */
export const References: Story = {
  parameters: {
    docs: {
      description: {
        story: [
          'Messages name people and tickets as plain Markdown links;',
          '`createReferencesPlugin({ triggers, onOpen, icon })` draws each link a',
          'trigger claims as a [`ReferenceChip`](?path=/docs/editors-referencechip--docs).',
          '“the wiki” is an ordinary link and stays one. Without the plugin the same',
          'text shows working links. The plugin belongs in `renderPlugins`; to show a',
          'reference outside a message, render `ReferenceChip` directly.',
          '',
          'This only draws sent messages; the message box picks references through',
          'the existing `@mention` list, extended with triggers (ChatComposer',
          '`triggers`), so the composer here still types plain text. `@mention`',
          '(`mentionOptions`) keeps addressing participants (`mentions`); a',
          'reference links to a record.',
        ].join('\n'),
      },
    },
  },
  render: () => (
    <InteractivePanel
      initial={referencesConversation}
      currentParticipantId="u1"
      renderPlugins={[
        createReferencesPlugin({
          triggers: sampleTriggers,
          icon: personIcon,
          onOpen: (reference) => console.log('open', reference),
        }),
      ]}
    />
  ),
};

// ============================================================================
// Streaming response (scroll anchoring + jump to bottom)
// ============================================================================
// A long AI answer streams in chunk by chunk. While the user is at the bottom
// the thread follows the stream; the moment they scroll up to read, their
// position is preserved and the floating ↓ button appears. A follow-up
// message lands after the stream completes, so scrolling up also demos the
// "New messages" hint on the button.

const streamParticipants = [
  {
    id: 'u1',
    kind: 'human' as const,
    name: 'Dr. Alice Reyes',
    color: '#0e7490',
  },
  { id: 'a1', kind: 'agent' as const, name: 'Summary Agent', color: '#2563eb' },
];

const streamedAnswer = `Here is the **full visit summary** — no detail spared.

## Presenting concerns

The patient presented with a two-week history of intermittent palpitations, most noticeable in the evening and after caffeine. No syncope, no chest pain, no dyspnea on exertion. Symptoms are non-positional and resolve spontaneously within minutes.

## History

- Hypertension, well controlled on lisinopril 10 mg daily
- No prior arrhythmia, no structural heart disease on last echo (2024)
- Family history: father with atrial fibrillation at age 62
- Social: two espressos daily, no tobacco, alcohol 2–3 drinks/week

## Examination

Vitals today: BP **128/82**, HR 76 regular, afebrile. Cardiac exam unremarkable — no murmurs, rubs, or gallops. Lungs clear bilaterally. No peripheral edema.

## Data review

| Study | Date | Result |
| --- | --- | --- |
| 12-lead ECG | today | Normal sinus rhythm, no ectopy |
| CBC | last week | Within normal limits |
| TSH | last week | 2.1 mIU/L (normal) |
| Potassium | today | 4.6 mmol/L |

## Assessment

Palpitations, most consistent with benign premature beats provoked by caffeine. Low suspicion for sustained arrhythmia given the normal ECG, normal thyroid function, and absence of red-flag features. Family history of AF warrants a documented rhythm before fully closing the loop.

## Plan

1. 14-day ambulatory rhythm monitor to capture a symptomatic episode
2. Trial of caffeine reduction (one espresso daily) with a symptom diary
3. Continue lisinopril unchanged; recheck BP at follow-up
4. Return precautions reviewed — syncope, chest pain, or sustained rapid palpitations prompt urgent evaluation
5. Follow-up visit in three weeks to review the monitor data

The rhythm monitor referral has been queued and the symptom diary template added to the patient portal. All of today's findings are documented in the encounter note.`;

/** Sentence-ish chunks so the stream reads naturally. */
const streamChunks = streamedAnswer.match(/[^ ]+( |$)/g) ?? [streamedAnswer];

const streamingInitial: SuperChatConversation = {
  id: 'streaming-demo',
  title: 'Visit summary',
  reference_id: 'patient/4821',
  participants: streamParticipants,
  thread: [
    {
      id: 'sm-1',
      participantId: 'a1',
      text: 'The encounter note is ready for review. Want the highlights or the full summary?',
      time: '2026-06-01T09:00:00Z',
    },
    {
      id: 'sm-2',
      participantId: 'u1',
      text: '@Summary give me the **full** summary — don’t spare any detail.',
      time: '2026-06-01T09:00:30Z',
    },
  ],
};

function StreamingPanel(
  props: Partial<React.ComponentProps<typeof SuperChat>>
) {
  const [convo, setConvo] = React.useState(streamingInitial);
  const intervalRef = React.useRef<number | undefined>(undefined);
  const timeoutsRef = React.useRef<number[]>([]);

  const streamResponse = React.useCallback(() => {
    const messageId = `stream-${Date.now()}`;
    setConvo((prev) => ({
      ...prev,
      thread: [
        ...prev.thread,
        {
          id: messageId,
          participantId: 'a1',
          text: '',
          status: 'streaming' as const,
          time: new Date().toISOString(),
        },
      ],
    }));
    let cursor = 0;
    window.clearInterval(intervalRef.current);
    intervalRef.current = window.setInterval(() => {
      // A few words per tick ≈ token streaming.
      cursor = Math.min(cursor + 4, streamChunks.length);
      const done = cursor >= streamChunks.length;
      const text = streamChunks.slice(0, cursor).join('');
      setConvo((prev) => ({
        ...prev,
        thread: prev.thread.map((m) =>
          m.id === messageId
            ? { ...m, text, status: done ? undefined : ('streaming' as const) }
            : m
        ),
      }));
      if (done) {
        window.clearInterval(intervalRef.current);
        // A trailing message a beat later — scrolled-up users get the
        // "New messages" hint on the jump-to-bottom button.
        timeoutsRef.current.push(
          window.setTimeout(() => {
            setConvo((prev) => ({
              ...prev,
              thread: [
                ...prev.thread,
                {
                  id: `after-${Date.now()}`,
                  participantId: 'a1',
                  text: 'Anything else you’d like me to pull from the chart?',
                  time: new Date().toISOString(),
                },
              ],
            }));
          }, 1200)
        );
      }
    }, 120);
  }, []);

  // Kick off the demo stream shortly after mount; clean up on unmount.
  React.useEffect(() => {
    const kickoff = window.setTimeout(streamResponse, 800);
    const timeouts = timeoutsRef.current;
    return () => {
      window.clearTimeout(kickoff);
      window.clearInterval(intervalRef.current);
      timeouts.forEach((t) => window.clearTimeout(t));
    };
  }, [streamResponse]);

  return (
    <SuperChat
      {...props}
      conversation={convo}
      currentParticipantId="u1"
      onMessageSent={(text) => {
        setConvo((prev) => ({
          ...prev,
          thread: [
            ...prev.thread,
            {
              id: `m-${Date.now()}`,
              participantId: 'u1',
              text,
              time: new Date().toISOString(),
            },
          ],
        }));
        // Every send triggers another long streamed answer.
        timeoutsRef.current.push(window.setTimeout(streamResponse, 600));
      }}
    />
  );
}

export const StreamingResponse: Story = {
  parameters: {
    docs: {
      description: {
        story: [
          'A long AI answer **streams in** while the user reads. Scroll behavior:',
          '',
          '- **Incoming streams never push the view** — when a reply starts',
          '  streaming, its first line is revealed and the scroll then holds; the',
          '  response fills below the fold under a ↓ arrow that upgrades to',
          '  **“New messages”** when it finishes. A short reply that fits resumes',
          '  normal pinning.',
          '- **Scrolled up** — the position is preserved exactly; nothing yanks the',
          '  reader down. A floating **↓ jump-to-bottom** button appears over the',
          '  thread (`data-slot="superchat-jump-to-bottom"`).',
          '- When messages arrive while scrolled up, the button grows a',
          '  **“New messages”** hint. Clicking it returns to the newest message and',
          '  resumes pinning.',
          '- **Sending your own message opens an anchored turn** (the',
          '  ChatGPT/Claude UX): your bubble scrolls to the **top** of the',
          '  viewport and the reply streams into reserved space below',
          '  (`data-slot="superchat-turn"`). The view stays put while you read — even',
          '  past the fold; jump-to-bottom or scrolling down yourself resumes',
          '  pinning.',
          '',
          'Try it: send a message and watch it anchor to the top. While the answer',
          'streams, scroll up — then click ↓. Sending any',
          'message triggers another long streamed answer. The same behavior is',
          'reusable via the exported `useStickToBottom` hook.',
        ].join('\n'),
      },
    },
  },
  render: (args) => <StreamingPanel {...args} />,
};

// Composer agent + model selectors. Host-owned state: the agent list, the
// models each agent allows, and the selection. Switching agents resets the
// model to that agent's default; a simulated reply streams with a stop button.
const selectorAgents = [
  { id: 'triage', label: 'Triage Agent', description: 'Intake and routing' },
  { id: 'scribe', label: 'Scribe', description: 'Visit notes' },
];

const selectorModels: Record<
  string,
  { provider: string; model: string; label: string }[]
> = {
  triage: [
    { provider: 'anthropic', model: 'claude-opus-5', label: 'claude-opus-5' },
    {
      provider: 'anthropic',
      model: 'claude-sonnet-5-5',
      label: 'claude-sonnet-5-5',
    },
  ],
  scribe: [{ provider: 'openai', model: 'gpt-5.2', label: 'gpt-5.2' }],
};

function ComposerSelectorsPanel() {
  const [convo, setConvo] = React.useState<SuperChatConversation>({
    id: 'selectors',
    title: 'Ask an agent',
    participants: [
      { id: 'u1', kind: 'human', name: 'Dr. Alice Reyes' },
      { id: 'triage', kind: 'agent', name: 'Triage Agent', color: '#2563eb' },
      { id: 'scribe', kind: 'agent', name: 'Scribe', color: '#0e7490' },
    ],
    thread: [
      {
        id: 'w1',
        participantId: 'triage',
        text: 'Pick an agent and model below, then ask a question.',
        time: '2026-06-07T09:00:00Z',
      },
    ],
  });
  const [agent, setAgent] = React.useState('triage');
  const [model, setModel] = React.useState(selectorModels.triage[0]);
  const [streaming, setStreaming] = React.useState(false);
  const timer = React.useRef<number | undefined>(undefined);
  const models = selectorModels[agent];

  const stop = () => {
    window.clearTimeout(timer.current);
    setStreaming(false);
    setConvo((prev) => ({
      ...prev,
      thread: prev.thread.map((m) =>
        m.status === 'streaming' ? { ...m, status: 'complete' } : m
      ),
    }));
  };

  return (
    <SuperChat
      conversation={convo}
      currentParticipantId="u1"
      placeholder="Ask the selected agent…"
      allowAttachments={false}
      agents={selectorAgents}
      selectedAgent={agent}
      onAgentChange={(id) => {
        setAgent(id);
        setModel(selectorModels[id][0]);
      }}
      modelSelectorProps={
        models.length > 1
          ? {
              models,
              value: model,
              onChange: (v) => setModel({ ...model, ...v }),
            }
          : undefined
      }
      isStreaming={streaming}
      onStop={stop}
      onMessageSent={(text) => {
        const now = Date.now();
        const replyId = `r-${now}`;
        setConvo((prev) => ({
          ...prev,
          thread: [
            ...prev.thread,
            {
              id: `u-${now}`,
              participantId: 'u1',
              text,
              time: new Date(now).toISOString(),
            },
            {
              id: replyId,
              participantId: agent,
              text: `Answering with **${model.model}**…`,
              status: 'streaming',
              time: new Date(now + 1).toISOString(),
            },
          ],
        }));
        setStreaming(true);
        timer.current = window.setTimeout(stop, 2500);
      }}
    />
  );
}

export const ComposerSelectors: Story = {
  render: () => <ComposerSelectorsPanel />,
};

const mockTranscribe = (_audio: Blob, signal: AbortSignal) =>
  new Promise<string>((resolve, reject) => {
    const timer = window.setTimeout(
      () => resolve('Please summarize my last visit.'),
      800
    );
    signal.addEventListener('abort', () => {
      window.clearTimeout(timer);
      reject(new Error('Dictation cancelled'));
    });
  });

export const Dictation: Story = {
  args: {
    currentParticipantId: 'u1',
    dictation: { transcribe: mockTranscribe },
  },
  render: (args) => <InteractivePanel {...args} initial={conversation} />,
  parameters: {
    docs: {
      description: {
        story:
          'Voice typing in the composer. Click the mic, speak, then click again: the transcript is appended to the draft for review and is never sent automatically. Escape discards the take. This story uses a mock `transcribe`; in an app pass a server provider (e.g. an OpenAI-compatible `/v1/audio/transcriptions` call). `dictation={true}` instead uses on-device, English-only Whisper with a large first-use model download. The browser asks for microphone permission; inside an iframe the host must also grant `allow="microphone"`. Denied permission and failures show a status message and leave the draft intact. See [DictationButton](?path=/docs/media-dictationbutton--docs).',
      },
    },
  },
};
