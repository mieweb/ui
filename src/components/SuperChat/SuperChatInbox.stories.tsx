import * as React from 'react';
import { DateTime } from 'luxon';
import {
  Hash,
  Heart,
  Link as LinkIcon,
  Pencil as PencilIcon,
  Play,
  Reply,
  Search,
  Trash2 as TrashIcon,
} from 'lucide-react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import {
  SuperChatInbox as SuperChatInboxComponent,
  applyMessageEdit,
  createMarkdownRenderer,
} from './index';
import {
  StorySuperChatInbox as SuperChatInbox,
  withSuperChatLayout,
} from './storyWorkspace';
import { fullHeightChat } from '../../../.storybook/full-height';
import {
  createCodePlugin,
  createMathPlugin,
  createGenUIPlugin,
  createMermaidPlugin,
  createImagePlugin,
  createNitroTablePlugin,
  createAttachmentPlugin,
  attachmentMarkdown,
  attachmentCache,
} from './plugins';
import type {
  MCPToolCall,
  SuperChatComposerHandle,
  SuperChatConversation,
  SuperChatMessage,
} from './index';
import { richConversation, secondConversation, registry } from './storyData';
import { Badge } from '../Badge';
import { Button } from '../Button';
import { ButtonGroup } from '../ButtonGroup';
import { DictationButton } from '../DictationButton';
import { Input } from '../Input';
import type { ProviderModelValue } from '../AI/ComposerModelSelector';
import {
  Modal,
  ModalBody,
  ModalClose,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from '../Modal';
import { getSampleVideo } from '../AudioPlayer/sampleVideo';
import { useKeyboardInset } from '../../hooks/useKeyboardInset';
import { createMediaConversations } from './mediaStoryData';
import type {
  SuperChatMediaAttachment,
  SuperChatMessageEdits,
  SuperChatMessageMediaRenderProps,
  SuperChatRenderMessageMedia,
  SuperChatView,
} from './types';
import 'katex/dist/katex.min.css';

// ============================================================================
// Meta
// ============================================================================

const meta: Meta<typeof SuperChatInboxComponent> = {
  id: 'superchat-inbox',
  title: 'Modules/SuperChat/Inbox',
  component: SuperChatInboxComponent,
  tags: ['autodocs', 'scope:general-purpose', 'maturity:stable'],
  decorators: [withSuperChatLayout],
  argTypes: {
    view: {
      control: 'inline-radio',
      options: ['thread', 'media'],
      description:
        'Controlled conversation view. Omit to let attachment playback open the media feed and Back return to the thread.',
      table: { category: 'Behavior' },
    },
    onViewChange: {
      control: false,
      description: 'Reports a requested thread/media view switch.',
      table: { category: 'Callbacks' },
    },
    defaultView: {
      control: 'select',
      options: ['thread', 'media'],
      description: 'Initial view when selection is uncontrolled.',
      table: { category: 'Behavior' },
    },
    mediaLabels: {
      control: false,
      description:
        'Localized media wording, for the panel and the list: Back, open/play and their named forms (`openMediaNamed`, `playMediaNamed`), the gallery and its "+N" cell (`gallery`, `moreMedia`), "Sending…" (`sending`, `sendingProgress`), a tile that didn\'t load (`mediaUnavailable`), the editor\'s attachments (`editAttachments`, `removeAttachment`, `attachmentName`), the list\'s preview of an attachment-only message (`attachmentsPreview`) and `unknownAuthor`. English by default.',
      table: { category: 'Rendering' },
    },
    mediaFeedProps: {
      control: false,
      description:
        "Optional media feed labels, actions and playback configuration for the active conversation. `layout: 'overlay'` makes the media view mobile-first: full screen on a phone, upright or sideways. It needs `useKeyboardInset()` mounted in the app shell, so the panel fits above the phone's keyboard.",
      table: { category: 'Slots' },
    },
    mediaMaxSize: {
      control: 'text',
      description:
        "The box an attachment card in the thread fits in, both ways: a pixel number or any CSS length (default `'18rem'`). The built-in card is this wide; a host card gets it as `maxSize`. Cards keep this size however long the message and shrink to fit a narrower one.",
      table: { category: 'Appearance' },
    },
    renderMessageMedia: {
      control: false,
      description:
        "The host's card for an attachment in the thread, in place of the built-in one. Receives `{ message, attachment, open, launchId, maxSize }`; put `launchId` on the card's control as `data-media-launch-id`, and fit the card in `maxSize` both ways at the clip's own shape.",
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
      description:
        'Disable composing, editing and reconfirming. Readers can still inspect revisions.',
      table: { category: 'Behavior' },
    },
    showSidebar: {
      control: 'boolean',
      description: 'Show the conversation list.',
      table: { category: 'Behavior' },
    },
    resizableSidebar: {
      control: 'boolean',
      description:
        'Drag the divider (or focus it and use the arrow keys) to resize the list; double-click restores the default width.',
      table: { category: 'Behavior' },
    },
    defaultSidebarWidth: {
      control: { type: 'number', min: 200, max: 480, step: 8 },
      description:
        'Starting list width in px, and the width a double-click restores.',
      table: { category: 'Behavior' },
    },
    sidebarWidth: { control: false, table: { category: 'Behavior' } },
    workspace: {
      control: false,
      description:
        'Opt into a compact rail with host-defined channel and DM groups. Does not provide membership or delivery.',
      table: { category: 'Appearance' },
    },
    onSidebarWidthChange: { control: false, table: { category: 'Callbacks' } },
    trustedContent: {
      control: 'boolean',
      description: 'Skip sanitization — only for host-authored content.',
      table: { category: 'Behavior' },
    },
    currentParticipantId: {
      control: 'select',
      options: ['u1', 'u2', 'a1', 'a2'],
      description: 'The local user id (drives alignment + compose identity).',
      table: { category: 'Identity' },
    },
    defaultActiveConversationId: {
      control: 'select',
      options: ['c1', 'c2'],
      description: 'Uncontrolled initial active conversation id.',
      table: { category: 'Selection' },
    },
    // Complex/object + callback props are wired in code, not via controls.
    conversations: { control: false, table: { category: 'Data' } },
    activeConversationId: { control: false, table: { category: 'Selection' } },
    renderPlugins: { control: false, table: { category: 'Rendering' } },
    renderTextContent: { control: false, table: { category: 'Rendering' } },
    linkBuilder: { control: false, table: { category: 'Rendering' } },
    listFooter: { control: false, table: { category: 'Behavior' } },
    className: { control: false },
    onMessageSent: {
      control: false,
      description:
        "Fired with `(text, { conversation, mentions, attachments })` on send. Return a promise to keep the send button busy (`isSending`, per conversation) until it settles; if it rejects, the text and files go back into the composer and `onComposerError` hears `'send-failed'`.",
      table: { category: 'Callbacks' },
    },
    messageLabels: {
      control: false,
      description:
        'Localized wording for scheduled messages, revision history and reply reconfirmation.',
      table: { category: 'Rendering' },
    },
    onMessageReconfirmed: {
      control: false,
      description:
        'Lets authors reconfirm one reply or all their affected replies. Each call supplies `(messageId, { conversation, replyVersion, edits })`. Save these versions with the confirmation time in `message.reconfirmation`.',
      table: { category: 'Callbacks' },
    },
    onMessageEdited: {
      control: false,
      description:
        'Enables Edit on your own messages. Pass the full metadata from `(messageId, text, meta)` to `applyMessageEdit` to preserve previous wording, remove discarded attachments and record which edits the author confirmed by saving.',
      table: { category: 'Callbacks' },
    },
    composerProps: { control: false, table: { category: 'Composer' } },
    onConversationOpened: { control: false, table: { category: 'Callbacks' } },
    onConversationClosed: { control: false, table: { category: 'Callbacks' } },
    onNewConversation: { control: false, table: { category: 'Callbacks' } },
    onReferenceClick: { control: false, table: { category: 'Callbacks' } },
  },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `### What it's for

**The complete multi-participant inbox: \`SuperChatConversations\` on the left, the active \`SuperChat\` panel on the right, with selection and the small-screen master/detail switch handled for you.** \`SuperChatInbox\` takes the full \`conversations: SuperChatConversation[]\`, resolves the active one from \`activeConversationId\` (controlled) or \`defaultActiveConversationId\` (uncontrolled; first conversation by default), and forwards every panel prop — \`currentParticipantId\`, \`renderPlugins\`, \`renderTextContent\`, \`trustedContent\`, \`readOnly\`, \`acceptedFileTypes\`, \`maxFileSize\`, \`onComposerError\`, \`mediaMaxSize\`, \`renderMessageMedia\`, \`order\`, \`virtualized\`, \`linkBuilder\`, \`onMessageSent\`, \`onMessageEdited\`, \`onMessageReconfirmed\`, \`onConversationClosed\`, \`onReferenceClick\` — plus the list's \`onConversationOpened\` and \`onNewConversation\`. \`showSidebar={false}\` hides the list. Below the \`sm\` breakpoint only one pane is visible: opening a conversation shows the panel, whose Back button (\`onBack\`) returns to the list. Root is \`div role="group" aria-label="Chat: <title>"\` (\`data-slot="superchat-inbox"\`), rounded and bordered, filling its container's height. It is the drop-in for the standalone \`mieweb/chat-component\` (same conversation/thread/\`linkBuilder\`/callback shape; \`senderId\` → \`participantId\`).

**Conversation actions** (rename, share, copy link, delete, a files toggle) go in \`headerActions\`: they sit at the end of the panel header before Close, and beside Back on small screens, so you add them without giving up the inbox's selection and mobile Back. Use \`composerProps.headerSlot\` instead for content above the message box (a reply quote, a status strip). Either way you supply accessible controls and implement what they do. See [Header actions](?path=/story/superchat-inbox--header-actions).

Messages can also carry explicit \`media: SuperChatMediaAttachment[]\` records (stable attachment ID, kind and source, with optional title/caption/poster). The thread opens by default. Press **Play** on an attachment to open that clip in the media feed; **Back to conversation** returns to the same reading position and draft. There is no header view toggle. \`view\` / \`onViewChange\` let the host control this navigation, and \`defaultView\` supplies the initial choice. The media view composes [MediaFeed](?path=/docs/media-mediafeed--docs), derives items through \`getConversationMediaItems\`, and keeps the conversation header and composer mounted (the header hides on a phone in the overlay layout). Both views address the same messages and participants. \`mediaFeedProps\` supplies feed playback configuration, labels, custom media and action slots; \`mediaLabels\` localizes the return control and attachment actions. Attachment upload and persistence still belong to the host. With \`mediaFeedProps.layout: 'overlay'\` the media view is mobile-first: each clip fills it edge to edge under touch-first controls, and on a phone, upright or sideways, it fills the screen above the message box, as a dialog (Escape goes back). Mount \`useKeyboardInset()\` once in the app shell for it: the panel sizes itself from the visible viewport that hook publishes, so the iOS keyboard doesn't cover the message box (with its \`native\` source, pad the composer by \`--mieweb-keyboard-inset\` as for any ChatComposer). \`renderMessageMedia\` lets the host draw its own card for an attachment in the thread. Open the **Media Conversation** stories for local examples, and **Attachment groups**, **Attachments sending** and **Editing attachments** for the thread's tiles: galleries, documents, labels, a message mid-send and taking attachments off in an edit.

**Revision history** works in the active conversation. Save edits with \`applyMessageEdit\` and supply \`onMessageReconfirmed\` so reply authors can confirm that their answer still applies. See the panel's [Revision History — Prevent Bait-and-Switch Gaslighting](?path=/story/superchat-superchat-panel--revision-history) example to try both sides of an exchange. [Reconfirming attachments](?path=/story/superchat-inbox--reconfirming-attachments) shows how to review replies that contain only a photo or file.

### Use it when

- You want a **finished inbox** for conversations that mix humans and AI agents — care-team threads with a triage agent, an admin console watching several agents — and are happy with list-left / panel-right.
- You are migrating from \`mieweb/chat-component\` and want the closest API.
- Messages are Markdown and may need code / math / Mermaid / GenUI / NITRO-table plugins; you install only the peers for the plugins you pass.
- A conversation includes explicit media attachments and people want to browse them one at a time while keeping the same conversation and composer.

### Don't use it when

- You need a different arrangement (list in a drawer, panel in a modal, two panels) — compose \`SuperChatConversations\` + \`SuperChat\` yourself.
- There is only ever one conversation on screen — \`SuperChat\` alone, or \`AIChat\` if it is one user and one assistant with plain text.
- Human-to-human messaging with delivery states, read receipts and typing indicators — Messaging's \`MessagingSplitView\` + \`MessageThread\`; SuperChat has none of those.

### Example

\`\`\`tsx
import { SuperChatInbox } from '@mieweb/ui/components/SuperChat';
import { createCodePlugin, createNitroTablePlugin } from '@mieweb/ui/components/SuperChat/plugins';

const plugins = useMemo(() => [createCodePlugin(), createNitroTablePlugin()], []);
const [conversations, setConversations] = useState<SuperChatConversation[]>([]);
useEffect(() => { api.listConversations().then(setConversations); }, []); // host transport + auth

<div style={{ height: 'calc(100vh - 120px)' }}>
  <SuperChatInbox
    conversations={conversations}
    currentParticipantId={me.id}
    renderPlugins={plugins}
    linkBuilder={(ref) => routes.record(ref)}
    onConversationOpened={(c) => setConversations((all) => all.map((x) => x.id === c.id ? { ...x, unread: 0 } : x))}
    onMessageSent={(text, { conversation, mentions, attachments }) => {
      const msg = { id: crypto.randomUUID(), participantId: me.id, text, time: new Date().toISOString() };
      setConversations((all) => all.map((x) => x.id === conversation.id
        ? { ...x, thread: [...x.thread, msg], lastActivity: msg.time } : x));
      void api.send(conversation.id, msg, attachments, mentions); // agents reply via your stream → append to thread
    }}
    onNewConversation={() => setConversations((all) => [newDraft(me), ...all])}
  />
</div>
\`\`\`

### Limitations

- **Accessibility as implemented:** the root \`role="group"\` is named after the active conversation; inner semantics come from the two children (\`aside\` "Conversations", \`section\` panel, \`role="log"\` thread, \`article\` messages). On small screens hidden panes are removed with \`hidden sm:flex\`, so they are not in the tab order; switching pane does **not** move focus to the newly shown pane. With no conversations it shows an unlabelled "No conversation selected" section.
- **Host owns everything mutable:** unread counts, appending sent messages, agent replies, edits (\`editedAt\` and \`revisions\`), reply confirmations (\`reconfirmation\`) and attachment upload (each attachment's \`file\`, plus a base64 \`dataUrl\` unless \`attachmentDataUrls={false}\`; see SuperChat's README, [Attaching files](https://github.com/mieweb/ui/blob/main/src/components/SuperChat/README.md#attaching-files)). Nothing here talks to a network.
- **Selection fallback:** only uncontrolled selection (\`defaultActiveConversationId\`, or none) falls back to the first conversation when its id is missing; the list highlight then follows the panel. A controlled \`activeConversationId\` that isn't in \`conversations\` (a deep link not loaded yet) leaves the panel empty and highlights no row until it arrives — see [Deep link not loaded](?path=/story/superchat-inbox--deep-link-not-loaded).
- **Overlay media view** (\`mediaFeedProps.layout: 'overlay'\`): on a screen under 40rem wide, or under 30rem tall and sideways, the whole panel is \`position: fixed\` over the screen, inside the safe areas (\`--mieweb-safe-area-top/right/bottom/left\` override \`env()\` for native shells): the header hides, the media fills the space and the message box stays at the bottom. There it is a \`role="dialog"\` with \`aria-modal\`, labelled by the conversation title; Tab stays inside, and Escape goes back unless another dialog or menu is open. The media view is dark in every theme (\`data-theme="dark"\`), so host actions should use library components or theme tokens. Inside a transformed ancestor (a Motion sheet) \`fixed\` can't cover the screen; render SuperChat outside it. In both layouts, a clip floating in picture in picture keeps the media view mounted but hidden after Back, until its window closes.
- Needs a bounded height (\`h-full\` root) and a flex-capable parent. The sidebar is \`w-64\` on \`sm\`+ and full-width below. RTL: the list divider (\`border-e\`) and message accents (\`borderInlineStart\`) are logical and flip with \`dir\`.
- i18n: "Conversations", "New conversation", "No conversation selected", "Chat: …" and the panel's strings default to English. Localize revision controls with \`messageLabels\`. Peers: \`react-markdown\`, \`remark-gfm\`, \`rehype-sanitize\` (core) plus per-plugin optional peers; import from \`@mieweb/ui/components/SuperChat\`.`,
      },
    },
    catalog: {
      entry: '@mieweb/ui/components/SuperChat',
      peers: ['react-markdown', 'remark-gfm', 'rehype-sanitize'],
      relationships: [
        {
          type: 'composes with',
          target: 'chat-chatcomposer',
          why: 'Pass composerProps.captureRibbon for built-in message captures, or keep host-owned composer slots for custom actions. See With Capture Ribbon.',
        },
        {
          type: 'composes with',
          target: 'media-mediafeed',
          why: 'The media view maps the active conversation’s explicit message attachments into MediaFeed, retaining participant identity, header and composer.',
        },
        {
          type: 'contains',
          target: 'superchat-superchat-panel',
          why: 'The inbox renders the active conversation with SuperChat and forwards every panel prop.',
        },
        {
          type: 'contains',
          target: 'superchat-conversations-list',
          why: 'The sidebar is SuperChatConversations, driven by the inbox’s resolved active id.',
        },
        {
          type: 'alternative to',
          target: 'chat-messaging',
          why: 'Messaging is a kit of human-to-human primitives you lay out yourself; SuperChatInbox is a finished multi-participant inbox with Markdown rendering.',
        },
      ],
    },
  },
};

export default meta;
type Story = StoryObj<typeof SuperChatInbox>;

// ============================================================================
// Stateful demo wrapper
// ============================================================================
// SuperChatInbox is controlled (the host owns conversation state). This wrapper
// shows the expected host wiring: append the sent message to the active
// conversation's thread, and simulate a reply from any @-mentioned agent.

function InteractiveInbox(
  props: Omit<React.ComponentProps<typeof SuperChatInbox>, 'conversations'> & {
    initial: SuperChatConversation[];
    renderHeaderActions?: (
      conversations: SuperChatConversation[]
    ) => React.ReactNode;
  }
) {
  const { initial, renderHeaderActions, ...rest } = props;
  const [conversations, setConversations] = React.useState(initial);

  const updateMessage = (
    conversationId: string,
    id: string,
    update: (message: SuperChatMessage) => SuperChatMessage
  ) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId
          ? { ...c, thread: c.thread.map((m) => (m.id === id ? update(m) : m)) }
          : c
      )
    );
  };

  const appendMessage = (conversationId: string, message: SuperChatMessage) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId
          ? { ...c, thread: [...c.thread, message], lastActivity: message.time }
          : c
      )
    );
  };

  return (
    <SuperChatInbox
      {...rest}
      conversations={conversations}
      headerActions={
        renderHeaderActions
          ? renderHeaderActions(conversations)
          : rest.headerActions
      }
      onMessageEdited={(id, text, meta) => {
        const time = DateTime.now().toJSDate();
        updateMessage(meta.conversation.id, id, (m) =>
          applyMessageEdit(m, text, time, meta)
        );
      }}
      onMessageReconfirmed={(id, { conversation, replyVersion, edits }) => {
        const time = DateTime.now().toJSDate();
        updateMessage(conversation.id, id, (m) => ({
          ...m,
          reconfirmation: { replyVersion, edits, time },
        }));
      }}
      onMessageSent={(text, meta) => {
        const now = new Date().toISOString();
        const images = meta.attachments
          .filter((att) => att.type.startsWith('image/'))
          .map((att) => `![${att.name}](${att.dataUrl})`)
          .join('\n\n');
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
        appendMessage(meta.conversation.id, {
          id: `m-${Date.now()}`,
          participantId: props.currentParticipantId ?? 'u1',
          text: body,
          time: now,
        });
        // Simulate each mentioned agent replying shortly after.
        meta.conversation.participants
          .filter((p) => p.kind === 'agent' && meta.mentions.includes(p.id))
          .forEach((agent, i) => {
            window.setTimeout(
              () =>
                appendMessage(meta.conversation.id, {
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
// Stories
// ============================================================================

export const Playground: Story = {
  args: {
    currentParticipantId: 'u1',
    showSidebar: true,
    resizableSidebar: true,
    readOnly: false,
    trustedContent: false,
    defaultActiveConversationId: 'c1',
  },
  // Page-level inbox: fill the canvas height (#504). SourcesAndGuards below is
  // a scrolling reference page, so the decorator is per-story, not meta-level.
  decorators: [fullHeightChat],
  parameters: {
    composerEditor: 'plain',
    githubSourceFooter: false,
    mobilePreview: { mode: 'standalone' },
  },
  render: (args) => (
    <InteractiveInbox
      {...args}
      className="w-full"
      initial={[richConversation, secondConversation]}
      renderPlugins={[
        createCodePlugin(),
        createMathPlugin(),
        createGenUIPlugin(registry),
        createMermaidPlugin(),
        createImagePlugin(),
        createNitroTablePlugin(),
        createAttachmentPlugin(),
      ]}
      linkBuilder={(ref) => `#/${ref.refType}/${ref.refId}`}
    />
  ),
};

const teamHubConversations: SuperChatConversation[] = [
  {
    id: 'general',
    title: 'general',
    participants: [{ id: 'u1', kind: 'human', name: 'Jamie Park' }],
    thread: [],
  },
  {
    id: 'project-updates',
    title: 'project-updates',
    participants: [
      { id: 'u1', kind: 'human', name: 'Jamie Park' },
      { id: 'u2', kind: 'human', name: 'Morgan Lee' },
    ],
    thread: [
      {
        id: 'kickoff',
        participantId: 'u2',
        text: 'The **workspace preview** is ready. Could you try switching between a channel and a direct message?',
        time: '2026-06-07T09:00:00Z',
      },
      {
        id: 'reply',
        participantId: 'u1',
        text: 'I’ll check the desktop and phone layouts before the demo.',
        time: '2026-06-07T09:04:00Z',
      },
    ],
  },
  {
    id: 'releases',
    title: 'releases',
    participants: [{ id: 'u1', kind: 'human', name: 'Jamie Park' }],
    thread: [],
    unread: 2,
  },
  {
    id: 'morgan',
    title: 'Morgan Lee',
    participants: [
      { id: 'u1', kind: 'human', name: 'Jamie Park' },
      { id: 'u2', kind: 'human', name: 'Morgan Lee' },
    ],
    thread: [
      {
        id: 'dm',
        participantId: 'u2',
        text: 'Do you have time to compare notes after the demo?',
        time: '2026-06-07T09:06:00Z',
      },
    ],
  },
];

function TeamHubExample(args: React.ComponentProps<typeof SuperChatInbox>) {
  const [query, setQuery] = React.useState('');
  const [channelsOnly, setChannelsOnly] = React.useState(false);
  const [active, setActive] = React.useState(
    args.defaultActiveConversationId ?? 'general'
  );
  const visible = teamHubConversations.filter(
    ({ id, title }) =>
      (!channelsOnly || id !== 'morgan') &&
      title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  );
  return (
    <InteractiveInbox
      {...args}
      initial={teamHubConversations}
      activeConversationId={active}
      onConversationOpened={(conversation) => setActive(conversation.id)}
      listConversations={query.trim() || channelsOnly ? visible : undefined}
      placeholder={
        active === 'morgan'
          ? 'Message Morgan Lee'
          : `Message #${active} — type @ to mention`
      }
      workspace={{
        getGroup: ({ id }) => (id === 'morgan' ? 'direct' : 'channel'),
        getCategory: ({ id }) => (id === 'general' ? 'TEAM' : 'PROJECTS'),
        getPanelDetails: ({ id, title }) => ({
          description:
            id === 'general'
              ? 'General team discussions and updates'
              : undefined,
          emptyState:
            id === 'morgan'
              ? undefined
              : {
                  title: `Welcome to #${title}!`,
                  description: `This is the beginning of the #${title} channel. Start the conversation by sending a message below.`,
                },
        }),
        footer: (
          <div className="space-y-2">
            <div className="bg-background text-foreground flex items-center gap-2 rounded p-2 text-sm">
              <span
                aria-hidden="true"
                className="bg-primary-600 flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
              >
                JP
              </span>
              <div className="min-w-0">
                <p className="truncate font-semibold">Jamie Park</p>
                <p className="text-muted-foreground text-xs">Online</p>
              </div>
            </div>
            <Input
              type="search"
              size="sm"
              label="Quick Switch"
              hideLabel
              placeholder="Quick Switch"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {(query || channelsOnly) && visible.length === 0 && (
              <p role="status" className="text-muted-foreground text-xs">
                No matching conversations
              </p>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="bg-primary-500/10 text-primary-500 w-full justify-start"
              leftIcon={<Hash aria-hidden="true" className="size-4" />}
              aria-pressed={channelsOnly}
              onClick={() => setChannelsOnly(!channelsOnly)}
            >
              Browse Channels
            </Button>
          </div>
        ),
      }}
      renderPlugins={[createAttachmentPlugin()]}
      renderHeaderActions={(conversations) => (
        <TeamHubMessageSearch
          key={active}
          messages={conversations.find(({ id }) => id === active)?.thread ?? []}
        />
      )}
    />
  );
}

function TeamHubMessageSearch({ messages }: { messages: SuperChatMessage[] }) {
  const [query, setQuery] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const results = messages.filter((message) =>
    message.text?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  );
  return (
    <>
      <form
        className="hidden items-center gap-1 sm:flex"
        onSubmit={(event) => {
          event.preventDefault();
          if (query.trim()) setOpen(true);
        }}
      >
        <Input
          size="sm"
          label="Search messages"
          hideLabel
          placeholder="Search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button
          type="submit"
          size="icon"
          variant="ghost"
          aria-label="Show message matches"
          disabled={!query.trim()}
        >
          <Search className="size-4" aria-hidden="true" />
        </Button>
      </form>
      <Modal open={open} onOpenChange={setOpen} size="sm">
        <ModalHeader>
          <ModalTitle>Message matches</ModalTitle>
          <ModalClose />
        </ModalHeader>
        <ModalBody>
          {results.length ? (
            <ul className="space-y-2">
              {results.map((message) => (
                <li className="break-words" key={message.id}>
                  {message.text}
                </li>
              ))}
            </ul>
          ) : (
            <p>No matching messages</p>
          )}
        </ModalBody>
      </Modal>
    </>
  );
}

export const WorkspaceRail: Story = {
  ...Playground,
  name: 'Team Hub (POC)',
  globals: { brand: 'waggleline', theme: 'dark' },
  args: {
    ...Playground.args,
    defaultActiveConversationId: 'general',
    defaultSidebarWidth: 240,
    listTitle: 'Team Hub',
    className: 'w-full',
  },
  render: (args) => <TeamHubExample {...args} />,
};

/** Keep rich formatting independent of the plain-input participant mention demo. */
export const RichComposer: Story = {
  ...Playground,
  parameters: {
    ...Playground.parameters,
    composerEditor: 'rich',
    docs: {
      description: {
        story:
          'Rich-text composing with Markdown shortcuts and the formatting toolbar. Participant mention autocomplete is currently available only in the plain-input Playground.',
      },
    },
  },
};

// ============================================================================
// Sources & Guards
// ============================================================================
// Documents, per visual, the exact Markdown *source* that produces it and the
// *guard* (trust boundary) that keeps untrusted model/agent output safe. The
// rendered column uses the real production renderer (`createMarkdownRenderer`)
// with every plugin enabled, so source → guard → output stays in sync with the
// code.

interface FeatureDemo {
  /** Plugin / feature name. */
  name: string;
  /** Raw Markdown exactly as it arrives in a message. */
  source: string;
  /** Where the guard lives + what it enforces. */
  guard: string;
}

const FEATURES: FeatureDemo[] = [
  {
    name: 'Markdown core (GFM)',
    source: [
      '**Chief complaint:** chest tightness on exertion',
      '',
      '- Duration: 3 days',
      '- Risk: family history of CAD',
      '',
      '> Recommend prioritizing an ECG.',
      '',
      '[ECG protocol](https://example.org/ecg)',
    ].join('\n'),
    guard:
      'rehype-sanitize allow-list (createMarkdownRenderer.tsx) strips scripts/unknown tags from untrusted output; links are forced to target="_blank" rel="noopener noreferrer".',
  },
  {
    name: 'code',
    source: [
      '```javascript',
      "const code = '93000';",
      'console.log(code);',
      '```',
    ].join('\n'),
    guard:
      'rehype-highlight emits .hljs-* token classes that the base schema explicitly allow-lists on code/pre/span; sanitize runs AFTER highlight so only those classes survive. Copy uses navigator.clipboard.',
  },
  {
    name: 'math (KaTeX)',
    source: [
      '$$ risk = \\beta_0 + \\beta_1 x + \\beta_2 x^2 $$',
      '',
      'Inline: $x > 0.7$.',
    ].join('\n'),
    guard:
      "math.tsx allow-lists KaTeX's HTML+MathML tags/attributes so its output survives sanitize; rehype-katex runs with throwOnError:false (malformed math degrades, never throws).",
  },
  {
    name: 'genui',
    source: [
      '```genui',
      '{ "widget": "kpi_card", "version": 1, "props": { "label": "Risk", "value": "High", "trend": "+12%" } }',
      '```',
    ].join('\n'),
    guard:
      'Widgets are host-registered, lazy, and schema-validated; the rehype transform allow-lists only the <genui-widget> tag. Unknown/invalid widgets degrade to an inert code block; mount + data fetch are gated on streaming.',
  },
  {
    name: 'mermaid',
    source: [
      '```mermaid',
      'graph TD',
      '  A[Intake] --> B{Chest pain?}',
      '  B -- Yes --> C[Order ECG]',
      '  B -- No --> D[Routine review]',
      '```',
    ].join('\n'),
    guard:
      "mermaid.tsx loads mermaid lazily and renders with securityLevel:'strict' (labels sanitized, scripts stripped). The SVG bypasses rehype-sanitize, so strict mode IS the trust boundary; rendering is gated on streaming.",
  },
  {
    name: 'image (lightbox)',
    source:
      '![12-lead ECG rhythm strip](https://placehold.co/640x320/png?text=ECG+rhythm+strip)',
    guard:
      'The image src/alt are already protocol-restricted by rehype-sanitize; image.tsx only adds the zoom affordance and portals the LightboxModal to document.body.',
  },
  {
    name: 'nitro-table',
    source: [
      '| Code | Description | Modifier |',
      '| --- | --- | --- |',
      '| 93000 | ECG, complete | — |',
      '| 93005 | ECG, tracing only | TC |',
    ].join('\n'),
    guard:
      'nitroTable.tsx lazy-loads the DataVis grid only when a table appears; a GridErrorBoundary degrades to the themed HTML table if datavis is unavailable or the grid throws.',
  },
];

const sourcesAndGuardsRenderer = createMarkdownRenderer({
  plugins: [
    createCodePlugin(),
    createMathPlugin(),
    createGenUIPlugin(registry),
    createMermaidPlugin(),
    createImagePlugin(),
    createNitroTablePlugin(),
    createAttachmentPlugin(),
  ],
});

function SourcesAndGuardsDemo() {
  return (
    <div className="space-y-6 p-6 text-neutral-900 dark:text-neutral-100">
      <header className="space-y-1">
        <h2 className="text-lg font-semibold">
          SuperChat — Sources &amp; Guards
        </h2>
        <p className="max-w-prose text-sm text-neutral-600 dark:text-neutral-400">
          Each visual below is produced from the raw Markdown{' '}
          <strong>source</strong> and protected by the <strong>guard</strong>{' '}
          noted underneath. The rendered column uses the production
          <code> createMarkdownRenderer</code> with every plugin enabled.
        </p>
      </header>

      {FEATURES.map((f) => (
        <section
          key={f.name}
          className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-700"
        >
          <h3 className="text-primary-800 dark:text-primary-300 mb-3 text-sm font-semibold tracking-wide">
            {f.name}
          </h3>

          <div className="mb-1 text-xs font-medium text-neutral-500 uppercase">
            Source
          </div>
          <pre className="mb-3 overflow-x-auto rounded-lg bg-neutral-900 p-3 text-xs whitespace-pre-wrap text-neutral-100 **:wrap-break-word dark:bg-neutral-950">
            <code>{f.source}</code>
          </pre>

          <div className="mb-1 text-xs font-medium text-neutral-500 uppercase">
            Rendered
          </div>
          <div className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-700">
            {sourcesAndGuardsRenderer(f.source, {
              messageId: `sg-${f.name}`,
              streaming: false,
              role: 'assistant',
            })}
          </div>

          <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <strong>Guard:</strong> {f.guard}
          </p>
        </section>
      ))}
    </div>
  );
}

// Host-supplied message box: `composerProps` reaches the panel's ChatComposer,
// so an app can add its own labelled buttons beside `+` (here a video recorder
// and a ticket picker, as TimeHuddle's Huddle does), keep the input on its own
// row at every width, and word the placeholder for its own domain.
export const CustomComposer: Story = {
  args: {
    currentParticipantId: 'u1',
    showSidebar: true,
    defaultActiveConversationId: 'c1',
  },
  decorators: [fullHeightChat],
  parameters: {
    githubSourceFooter: false,
    // Storybook's generated source can't print JSX nested in an object prop
    // (`composerProps.leadingSlot`): it throws "Invalid string length". Show
    // the story's code as written instead.
    docs: { source: { type: 'code' } },
  },
  render: (args) => (
    <InteractiveInbox
      {...args}
      className="w-full"
      initial={[richConversation, secondConversation]}
      composerProps={{
        layout: 'stacked',
        placeholder: 'Post an update to this thread…',
        mentionOptions: [],
        leadingSlot: (
          <>
            <button
              type="button"
              className="rounded-full border border-neutral-300 px-3 py-1 text-xs text-neutral-600 dark:border-neutral-600 dark:text-neutral-300"
              onClick={() => console.log('record video')}
            >
              Video
            </button>
            <button
              type="button"
              className="rounded-full border border-neutral-300 px-3 py-1 text-xs text-neutral-600 dark:border-neutral-600 dark:text-neutral-300"
              onClick={() => console.log('pick ticket')}
            >
              Ticket
            </button>
          </>
        ),
      }}
    />
  ),
};

function CaptureRibbonInbox(args: React.ComponentProps<typeof SuperChatInbox>) {
  const composerRef = React.useRef<SuperChatComposerHandle>(null);
  const [model, setModel] = React.useState<ProviderModelValue | null>({
    provider: 'openai',
    model: 'gpt-5-mini',
  });
  return (
    <InteractiveInbox
      {...args}
      className="w-full"
      initial={[richConversation, secondConversation]}
      composerRef={composerRef}
      composerProps={{
        captureRibbon: { defaultMode: 'docked' },
        micSlot: (
          <DictationButton
            showPulse={false}
            transcribe={async () => 'Please review the attached screenshot.'}
            onText={(text) => composerRef.current?.appendText(text)}
          />
        ),
        showModelSelector: true,
        modelSelectorProps: {
          models: [
            {
              provider: 'openai',
              providerLabel: 'OpenAI',
              model: 'gpt-5-mini',
              label: 'GPT-5 mini',
            },
            {
              provider: 'openai',
              providerLabel: 'OpenAI',
              model: 'gpt-5',
              label: 'GPT-5',
            },
          ],
          value: model,
          onChange: setModel,
        },
      }}
    />
  );
}

export const WithCaptureRibbon: Story = {
  args: {
    currentParticipantId: 'u1',
    showSidebar: true,
    defaultActiveConversationId: 'c1',
  },
  decorators: [fullHeightChat],
  parameters: {
    docs: {
      description: {
        story:
          'The inbox passes captureRibbon to ChatComposer. Record audio attaches a clip; the separate dictation mic uses a mock transcript and edits the draft. Model choice remains in the selector row.',
      },
    },
  },
  render: (args) => <CaptureRibbonInbox {...args} />,
};

// A directory the host searches on each `@query` (a server call in an app),
// including people outside the conversation.
const directory = [
  { id: 'u2', label: 'Sam Carter', description: 'In this conversation' },
  { id: 'a1', label: 'Triage Agent', description: 'In this conversation' },
  { id: 'u7', label: 'Jordan Lee', description: 'Cardiology' },
  { id: 'u8', label: 'Priya Shah', description: 'Pharmacy' },
];
const inConversation = new Set(['u2', 'a1']);

// One kind of attachment at a time: images stack, a document replaces
// whatever is staged.
function oneKindAtATime(incoming: File[], staged: File[]) {
  const isImage = (file: File) => file.type.startsWith('image/');
  const images = incoming.filter(isImage);
  if (images.length === 0) return incoming.slice(0, 1);
  return staged.length > 0 && staged.every(isImage)
    ? [...staged, ...images]
    : images;
}

function HostRulesInbox() {
  const composerRef = React.useRef<SuperChatComposerHandle>(null);
  const [pending, setPending] = React.useState<{
    name: string;
    answer: (add: boolean) => void;
  } | null>(null);
  const answer = (add: boolean) => {
    pending?.answer(add);
    setPending(null);
  };

  return (
    <>
      <InteractiveInbox
        className="w-full"
        initial={[richConversation, secondConversation]}
        currentParticipantId="u1"
        defaultActiveConversationId="c1"
        composerRef={composerRef}
        composerProps={{
          placeholder: 'Type @ to mention anyone in the directory…',
          onMentionSearch: (query) =>
            new Promise((resolve) =>
              setTimeout(
                () =>
                  resolve(
                    directory.filter((person) =>
                      person.label.toLowerCase().includes(query.toLowerCase())
                    )
                  ),
                250
              )
            ),
          onMentionSelect: (option) =>
            inConversation.has(option.id) ||
            new Promise<boolean>((resolve) =>
              setPending({ name: option.label, answer: resolve })
            ),
          resolveAttachments: oneKindAtATime,
          leadingSlot: (
            <button
              type="button"
              className="rounded-full border border-neutral-300 px-3 py-1 text-xs text-neutral-600 dark:border-neutral-600 dark:text-neutral-300"
              onClick={() =>
                composerRef.current?.setDraft('Please review the rhythm strip.')
              }
            >
              Insert template
            </button>
          ),
        }}
      />
      <Modal
        open={pending !== null}
        onOpenChange={(open) => !open && answer(false)}
        size="sm"
      >
        <ModalHeader>
          <ModalTitle>Add {pending?.name}?</ModalTitle>
          <ModalClose />
        </ModalHeader>
        <ModalBody>
          {pending?.name} is not in this conversation yet. Add them so they see
          the mention.
        </ModalBody>
        <ModalFooter>
          <Button variant="outline" onClick={() => answer(false)}>
            Cancel
          </Button>
          <Button onClick={() => answer(true)}>Add and mention</Button>
        </ModalFooter>
      </Modal>
    </>
  );
}

export const HostMentionsAndAttachments: Story = {
  name: 'Host mentions & attachment rules',
  decorators: [fullHeightChat],
  parameters: {
    // `onMentionSearch`/`onMentionSelect` run only in the textarea input.
    composerEditor: 'plain',
    githubSourceFooter: false,
    docs: {
      source: { type: 'code' },
      description: {
        story:
          "An app's own rules on the built-in message box, through `composerProps` and `composerRef`. `onMentionSearch` looks up each `@query` (here a directory with people outside the conversation, after a short delay); `onMentionSelect` asks before adding someone new, and Cancel leaves the text as it was. `resolveAttachments` keeps one kind of attachment at a time: images stack, a document replaces them. **Insert template** fills the draft through `composerRef.setDraft`.",
      },
    },
  },
  render: () => <HostRulesInbox />,
};

// Tool approval + reasoning: `toolCallGroup` groups the agent's consecutive
// tool calls with Allow once (plus a menu for this tool or all tools for this chat) / Deny wired to host state, and
// `thinking` blocks render as the collapsible reasoning pill. "Run again"
// replays the turn: the reasoning streams, then the calls wait for approval.
const toolTurnParticipants: SuperChatConversation['participants'] = [
  { id: 'u1', kind: 'human', name: 'Dr. Patel', role: 'Physician' },
  {
    id: 'ozwell',
    kind: 'agent',
    name: 'Ozwell',
    role: 'Assistant',
    color: '#7c3aed',
  },
];

const initialToolCalls = (): MCPToolCall[] => [
  {
    id: 'call-labs',
    toolName: 'get_lab_results',
    displayName: 'Look up lab results',
    serverName: 'EHR',
    parameters: [{ name: 'patient', type: 'string', value: 'Jordan Lee' }],
    status: 'awaiting-approval',
    startedAt: new Date().toISOString(),
  },
  {
    id: 'call-meds',
    toolName: 'get_medications',
    displayName: 'List active medications',
    serverName: 'EHR',
    parameters: [{ name: 'patient', type: 'string', value: 'Jordan Lee' }],
    status: 'awaiting-approval',
    startedAt: new Date().toISOString(),
  },
];

function ToolApprovalInbox() {
  const [phase, setPhase] = React.useState<'thinking' | 'tools'>('thinking');
  const [calls, setCalls] = React.useState(initialToolCalls);
  const [run, setRun] = React.useState(0);

  React.useEffect(() => {
    setPhase('thinking');
    setCalls(initialToolCalls());
    const timer = window.setTimeout(() => setPhase('tools'), 1800);
    return () => window.clearTimeout(timer);
  }, [run]);

  const settle = (id: string, status: MCPToolCall['status']) =>
    setCalls((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              status,
              duration: 600,
              ...(status === 'success'
                ? {
                    result: {
                      type: 'text' as const,
                      data: 'OK',
                      summary: 'Read from the chart',
                    },
                  }
                : {}),
            }
          : c
      )
    );

  const settled = calls.every((c) => c.status !== 'awaiting-approval');
  const conversation: SuperChatConversation = {
    id: 'tool-turn',
    title: 'Jordan Lee — pre-visit review',
    participants: toolTurnParticipants,
    thread: [
      {
        id: 'q',
        participantId: 'u1',
        text: 'Summarize Jordan’s recent labs and current medications.',
        time: '2026-06-07T09:00:00Z',
      },
      {
        id: `a-${run}`,
        participantId: 'ozwell',
        time: '2026-06-07T09:00:05Z',
        status: settled ? 'complete' : 'streaming',
        content: [
          {
            type: 'thinking',
            text: 'I need the latest lab panel and the active medication list before summarizing. Both live in the EHR, so I will request read access for each.',
          },
          ...(phase === 'tools'
            ? calls.map((toolCall) => ({
                type: 'tool_use' as const,
                toolCall,
              }))
            : []),
          ...(settled
            ? [
                {
                  type: 'text' as const,
                  text: calls.some((c) => c.status === 'success')
                    ? 'Labs are within range; A1c is 6.1%. Active medications: metformin 500 mg BID and lisinopril 10 mg daily.'
                    : 'I could not read the chart without approval.',
                },
              ]
            : []),
        ],
      },
    ],
  };

  return (
    <div className="flex h-full w-full flex-col gap-2">
      <ButtonGroup>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setRun((n) => n + 1)}
        >
          Run again
        </Button>
      </ButtonGroup>
      <SuperChatInbox
        className="min-h-0 w-full flex-1"
        conversations={[conversation]}
        currentParticipantId="u1"
        toolCallGroup={{
          onApprove: (call) => settle(call.id, 'success'),
          onDeny: (call) => settle(call.id, 'denied'),
        }}
      />
    </div>
  );
}

export const ToolApprovalAndThinking: Story = {
  name: 'Tool approval & thinking',
  decorators: [fullHeightChat],
  parameters: {
    githubSourceFooter: false,
    docs: {
      description: {
        story:
          'Pass `toolCallGroup` to group an agent’s consecutive tool calls into one block with Allow once, a menu to allow this tool or all tools for this chat, and Deny wired to your callbacks (the same options `AIChat` takes). The group collapses to "Used N tools" once every call settles. `thinking` content blocks render as a collapsible reasoning pill that stays open while the model thinks and folds once the answer arrives.',
      },
    },
  },
  render: () => <ToolApprovalInbox />,
};

// Per-message host controls: `renderMessageFooter` renders under every
// message, from people and agents. Here agents get a model badge and
// thumbs feedback held in host state; the local user's messages get a
// version switcher. Copy/Edit stay in the gutter as usual.
function MessageFooterInbox() {
  const [feedback, setFeedback] = React.useState<Record<string, 'up' | 'down'>>(
    {}
  );
  const [versions, setVersions] = React.useState<Record<string, number>>({});

  const rate = (id: string, value: 'up' | 'down') =>
    setFeedback((prev) => {
      const next = { ...prev };
      if (next[id] === value) delete next[id];
      else next[id] = value;
      return next;
    });

  const footerButton =
    'rounded px-1.5 py-0.5 text-xs text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 aria-pressed:text-primary-700 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:aria-pressed:text-primary-300';

  return (
    <SuperChatInbox
      className="w-full"
      conversations={[richConversation, secondConversation]}
      defaultActiveConversationId={richConversation.id}
      currentParticipantId="u1"
      onMessageEdited={() => {}}
      renderMessageFooter={(message, { participant, isSelf, streaming }) => {
        if (streaming) return null;
        if (isSelf) {
          const version = versions[message.id] ?? 2;
          return (
            <div className="flex items-center gap-1 text-xs text-neutral-500">
              <button
                type="button"
                className={footerButton}
                aria-label="Previous version"
                disabled={version === 1}
                onClick={() =>
                  setVersions((prev) => ({ ...prev, [message.id]: 1 }))
                }
              >
                ‹
              </button>
              <span>{version} / 2</span>
              <button
                type="button"
                className={footerButton}
                aria-label="Next version"
                disabled={version === 2}
                onClick={() =>
                  setVersions((prev) => ({ ...prev, [message.id]: 2 }))
                }
              >
                ›
              </button>
            </div>
          );
        }
        if (participant?.kind !== 'agent') return null;
        return (
          <div className="flex items-center gap-1">
            <Badge variant="secondary" size="sm">
              gpt-4o
            </Badge>
            <button
              type="button"
              className={footerButton}
              aria-label="Good response"
              aria-pressed={feedback[message.id] === 'up'}
              onClick={() => rate(message.id, 'up')}
            >
              👍
            </button>
            <button
              type="button"
              className={footerButton}
              aria-label="Bad response"
              aria-pressed={feedback[message.id] === 'down'}
              onClick={() => rate(message.id, 'down')}
            >
              👎
            </button>
          </div>
        );
      }}
    />
  );
}

export const MessageFooter: Story = {
  decorators: [fullHeightChat],
  parameters: {
    githubSourceFooter: false,
    docs: {
      description: {
        story:
          '`renderMessageFooter(message, { conversation, participant, isSelf, streaming })` renders your own controls under each message — the counterpart of `AIChat`’s `renderMessageFooter`. Use it for feedback, version arrows, model badges or "Continue". The built-in Copy/Edit actions are unchanged, and a fresh inline renderer refreshes footers without re-rendering the message bodies.',
      },
    },
  },
  render: () => <MessageFooterInbox />,
};

// Conversation actions in the panel header via `headerActions`, plus panel
// props the inbox now forwards (placeholder, agent selector, streaming stop).
// A sixth participant fills the header's face-pile, so narrow screens show the
// title block giving way to the actions.
const crowdedConversation: SuperChatConversation = {
  ...richConversation,
  participants: [
    ...richConversation.participants,
    { id: 'u3', kind: 'human', name: 'Priya Shah', color: '#c2410c' },
  ],
};

function HeaderActionsInbox() {
  const [conversations, setConversations] = React.useState<
    SuperChatConversation[]
  >([crowdedConversation, secondConversation]);
  const [activeId, setActiveId] = React.useState(richConversation.id);
  const [agent, setAgent] = React.useState<string | null>('a1');
  // Keyed by conversation, so Stop shows and acts only in the thread that sent.
  const [streamingId, setStreamingId] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState('');
  const active = conversations.find((c) => c.id === activeId);

  const rename = () => {
    const title = window.prompt('Rename conversation', active?.title);
    if (!title) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === activeId ? { ...c, title } : c))
    );
  };

  const iconButton =
    'rounded-md p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-800';

  return (
    <div className="flex h-full w-full flex-col gap-2">
      <p role="status" className="min-h-5 text-xs text-neutral-500">
        {notice}
      </p>
      <SuperChatInbox
        className="min-h-0 w-full flex-1"
        conversations={conversations}
        activeConversationId={activeId}
        onConversationOpened={(c) => setActiveId(c.id)}
        currentParticipantId="u1"
        headerActions={
          <>
            <button
              type="button"
              className={iconButton}
              aria-label="Rename conversation"
              onClick={rename}
            >
              <PencilIcon size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={iconButton}
              aria-label="Copy link"
              onClick={() =>
                setNotice(`Copied a link to “${active?.title}” (demo)`)
              }
            >
              <LinkIcon size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={iconButton}
              aria-label="Delete conversation"
              onClick={() => setNotice(`Deleted “${active?.title}” (demo)`)}
            >
              <TrashIcon size={16} aria-hidden="true" />
            </button>
          </>
        }
        placeholder="Message the care team…"
        agents={[
          { id: 'a1', label: 'Triage Agent' },
          { id: 'a2', label: 'Coding Agent' },
        ]}
        selectedAgent={agent}
        onAgentChange={setAgent}
        isStreaming={streamingId === activeId}
        onStop={() => setStreamingId(null)}
        onMessageSent={(_text, { conversation }) =>
          setStreamingId(conversation.id)
        }
        onConversationClosed={() => setNotice('Closed (demo)')}
      />
    </div>
  );
}

export const HeaderActions: Story = {
  decorators: [fullHeightChat],
  parameters: {
    githubSourceFooter: false,
    docs: {
      description: {
        story:
          '`headerActions` puts your conversation actions (rename, copy link, delete…) at the end of the panel header, before Close; on small screens they share the header with Back. The inbox also forwards the panel’s composer shorthands — here `placeholder`, the agent selector and `isStreaming`/`onStop` (send a message to see Stop).',
      },
    },
  },
  render: () => <HeaderActionsInbox />,
};

// A controlled `activeConversationId` the host hasn't loaded yet (e.g. a deep
// link to an older conversation) shows the empty panel — never another
// conversation's thread — until it arrives.
function DeepLinkInbox() {
  const deepLinked: SuperChatConversation = {
    ...secondConversation,
    id: 'deep-linked',
    title: 'Archived: lab follow-up',
  };
  const [loaded, setLoaded] = React.useState(false);
  return (
    <div className="flex h-full w-full flex-col gap-2">
      <ButtonGroup>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setLoaded((v) => !v)}
        >
          {loaded ? 'Unload the deep-linked conversation' : 'Load it'}
        </Button>
      </ButtonGroup>
      <SuperChatInbox
        className="min-h-0 w-full flex-1"
        conversations={
          loaded ? [richConversation, deepLinked] : [richConversation]
        }
        activeConversationId="deep-linked"
        // A deep link opens on the conversation; a phone shows the list only
        // until it loads.
        defaultMobileView="chat"
        currentParticipantId="u1"
      />
    </div>
  );
}

export const DeepLinkNotLoaded: Story = {
  name: 'Deep link not loaded',
  decorators: [fullHeightChat],
  parameters: {
    githubSourceFooter: false,
    docs: {
      description: {
        story:
          'With a controlled `activeConversationId` that is not in `conversations`, the inbox shows the empty panel and highlights no row, instead of opening the first conversation. Load it and the panel opens it.',
      },
    },
  },
  render: () => <DeepLinkInbox />,
};

export const SourcesAndGuards: Story = {
  name: 'Sources & Guards',
  parameters: {
    docs: {
      description: {
        story:
          'Per-feature documentation of the Markdown **source** that generates each visual and the ' +
          '**guard** (trust boundary) that sanitizes untrusted model/agent output. Useful for ' +
          'security review: it shows exactly where each plugin opens the allow-list and how it ' +
          'degrades.',
      },
    },
  },
  render: () => <SourcesAndGuardsDemo />,
};

/**
 * A thumbnail for a sample clip, in its shape, as a host's media service
 * would supply: the clip's colour with its title.
 */
function samplePoster(shape: 'landscape' | 'portrait', title: string) {
  const canvas = document.createElement('canvas');
  canvas.width = shape === 'portrait' ? 360 : 640;
  canvas.height = shape === 'portrait' ? 640 : 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  const fill = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  fill.addColorStop(0, '#1e3a5f');
  fill.addColorStop(1, '#0f766e');
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'white';
  ctx.font = '600 32px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, canvas.width / 2, canvas.height - 48);
  return canvas.toDataURL('image/png');
}

function MediaConversationDemo({
  layout,
  renderMessageMedia,
  posters = false,
}: {
  /** MediaFeed layout for the media view; `overlay` opts into mobile-first. */
  layout?: 'stacked' | 'overlay';
  renderMessageMedia?: SuperChatRenderMessageMedia;
  /** Give each video a thumbnail, as a host's media service would. */
  posters?: boolean;
}) {
  const [conversations, setConversations] = React.useState(() =>
    createMediaConversations('')
  );
  const [view, setView] = React.useState<SuperChatView>('thread');
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string>();
  const [likedMessages, setLikedMessages] = React.useState<string[]>([]);
  // The app shell's job: publish the visible viewport, which the phone
  // panel sizes itself from, so the keyboard doesn't cover the message box.
  useKeyboardInset({ enabled: layout === 'overlay' });

  React.useEffect(() => {
    let mounted = true;
    // The overlay stories make "A closer look" an upright phone recording,
    // to show each clip at its own shape.
    void Promise.all([
      getSampleVideo(),
      getSampleVideo(layout === 'overlay' ? 'portrait' : 'landscape'),
    ]).then(
      ([url, closeUp]) => {
        if (!mounted) return;
        setConversations((all) =>
          all.map((conversation) => ({
            ...conversation,
            thread: conversation.thread.map((message) => ({
              ...message,
              media: message.media?.map((attachment) =>
                attachment.kind === 'video' && !attachment.src
                  ? {
                      ...attachment,
                      src: attachment.id === 'detail' ? closeUp : url,
                      poster: posters
                        ? samplePoster(
                            attachment.id === 'detail' && layout === 'overlay'
                              ? 'portrait'
                              : 'landscape',
                            attachment.title ?? ''
                          )
                        : attachment.poster,
                    }
                  : attachment
              ),
            })),
          }))
        );
        setLoading(false);
      },
      () => {
        if (!mounted) return;
        setError('The browser could not generate the local sample video.');
        setLoading(false);
      }
    );
    return () => {
      mounted = false;
    };
  }, [layout, posters]);

  return (
    <SuperChatInbox
      // The canvas's width: in the media view the panel would otherwise
      // shrink to the feed's.
      className="w-full"
      conversations={conversations}
      renderMessageMedia={renderMessageMedia}
      currentParticipantId="me"
      view={view}
      onViewChange={setView}
      onConversationOpened={() => setView('thread')}
      acceptedFileTypes={['image', 'video', 'audio']}
      onMessageSent={(text, { conversation, attachments }) => {
        // In an app, upload files here and persist the resulting source URLs.
        // This local demo persists data URLs directly in host-owned state.
        const media = attachments.flatMap<SuperChatMediaAttachment>(
          (attachment) => {
            const kind = attachment.type.startsWith('image/')
              ? 'image'
              : attachment.type.startsWith('video/')
                ? 'video'
                : attachment.type.startsWith('audio/')
                  ? 'audio'
                  : undefined;
            return kind
              ? [
                  {
                    id: attachment.id,
                    kind,
                    src: attachment.dataUrl,
                    title: attachment.name,
                    alt: attachment.name,
                  },
                ]
              : [];
          }
        );
        const message = {
          id: window.crypto.randomUUID(),
          participantId: 'me',
          time: DateTime.utc().toJSDate(),
          text,
          media,
        };
        setConversations((all) =>
          all.map((item) =>
            item.id === conversation.id
              ? {
                  ...item,
                  thread: [...item.thread, message],
                  lastActivity: message.time,
                }
              : item
          )
        );
      }}
      mediaFeedProps={{
        layout,
        loading,
        error,
        renderActions: (item) => {
          const messageKey = JSON.stringify([
            item.conversationId,
            item.message.id,
          ]);
          const liked = likedMessages.includes(messageKey);
          // Over the video, the actions need the player's white, not the
          // dark theme's muted ghost text, to read over a bright frame.
          const actionClassName =
            layout === 'overlay'
              ? 'text-white dark:text-white hover:bg-white/15 dark:hover:bg-white/15'
              : undefined;
          return (
            <ButtonGroup>
              <Button
                variant="ghost"
                size="sm"
                className={actionClassName}
                aria-pressed={liked}
                leftIcon={<Heart className="size-4" aria-hidden="true" />}
                onClick={() =>
                  setLikedMessages((all) =>
                    liked
                      ? all.filter((id) => id !== messageKey)
                      : [...all, messageKey]
                  )
                }
              >
                {liked ? 'Liked' : 'Like'}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className={actionClassName}
                leftIcon={<Reply className="size-4" aria-hidden="true" />}
                onClick={() => setView('thread')}
              >
                Reply
              </Button>
            </ButtonGroup>
          );
        },
      }}
    />
  );
}

export const MediaConversation: Story = {
  name: 'Media conversation',
  decorators: [fullHeightChat],
  parameters: {
    docs: {
      description: {
        story:
          'Start in the conversation and press Play on a video to open that clip in an Instagram-style MediaFeed. Back to conversation restores the thread, its reading position and the draft. Both views use the same explicit message.media attachments, participants and source message ids. Reactions apply to the original message, and the shared composer still sends through host-owned conversation state. Captions come from `attachment.caption` (else the message text), with their links tappable: the one on the follow-up recording has a bare address, a Markdown link and a Wikipedia address with parentheses, and the one on Launch overview is long enough that the overlay layout cuts it at two lines with Show more. Videos are generated locally; select Planning to see a conversation without media.',
      },
    },
  },
  render: () => <MediaConversationDemo />,
};

export const MediaConversationOverlay: Story = {
  name: 'Media conversation, overlay',
  decorators: [fullHeightChat],
  parameters: {
    docs: {
      description: {
        story:
          "The media view with `mediaFeedProps.layout: 'overlay'`: each clip edge to edge under touch-first controls, with Back over its top corner.",
      },
    },
  },
  render: () => <MediaConversationDemo layout="overlay" />,
};

export const MediaConversationPhonePortrait: Story = {
  name: 'Media conversation, phone portrait',
  globals: { viewport: { value: 'mobile2', isRotated: false } },
  decorators: [fullHeightChat],
  parameters: {
    docs: {
      description: {
        story:
          'On a phone held upright, the overlay media view fills the screen above the message box, as a dialog: focus stays inside and Escape goes back. The demo mounts `useKeyboardInset()`, as an app shell should, so the panel fits above the keyboard while replying.',
      },
    },
  },
  render: () => <MediaConversationDemo layout="overlay" />,
};

export const MediaConversationPhoneLandscape: Story = {
  name: 'Media conversation, phone landscape',
  globals: { viewport: { value: 'mobile2', isRotated: true } },
  decorators: [fullHeightChat],
  parameters: {
    docs: {
      description: {
        story: 'The same phone turned sideways: a wide clip fills the screen.',
      },
    },
  },
  render: () => <MediaConversationDemo layout="overlay" />,
};

/**
 * A host's own card for a thread attachment: the clip's first frame and a
 * Play, in the clip's own shape, upright or wide.
 */
function HostCard({
  attachment,
  open,
  launchId,
  maxSize,
}: SuperChatMessageMediaRenderProps) {
  // Width ÷ height, once the thumbnail (or the clip) says.
  const [aspect, setAspect] = React.useState<number>();
  // The host owns this text; localize it like the rest of the app.
  const label = `Play ${attachment.title ?? 'video'}`;
  // SuperChat's box (`maxSize`) at the clip's own shape: a wide clip up to
  // that wide, an upright one up to that tall, never wider than the message.
  const width = `min(${maxSize}, calc(${maxSize} * ${aspect ?? 16 / 9}))`;
  const frame = {
    style: { aspectRatio: aspect ?? 16 / 9 },
    className: 'block w-full bg-black object-cover',
  };
  return (
    <button
      type="button"
      data-media-launch-id={launchId}
      aria-label={label}
      // No `open` while the message is being edited: the card stays put.
      disabled={!open}
      onClick={() => open?.(true)}
      style={{ width }}
      // An inset outline, not a ring: SuperChat's tile clips to the bubble's
      // corners, and a ring's shadow would sit under the full-width frame.
      className="focus-visible:outline-ring relative block max-w-full focus-visible:outline-2 focus-visible:-outline-offset-2"
    >
      {attachment.poster ? (
        // The thumbnail: nothing of the video loads until it's played.
        <img
          src={attachment.poster}
          alt=""
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (naturalWidth && naturalHeight)
              setAspect(naturalWidth / naturalHeight);
          }}
          {...frame}
        />
      ) : (
        // No thumbnail: the clip's first frame stands in for one.
        <video
          src={attachment.src}
          muted
          playsInline
          preload="metadata"
          onLoadedMetadata={(event) => {
            const { videoWidth, videoHeight } = event.currentTarget;
            if (videoWidth && videoHeight) setAspect(videoWidth / videoHeight);
          }}
          {...frame}
        />
      )}
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex size-10 items-center justify-center rounded-full bg-black/60 text-white">
          <Play className="size-5 fill-current" aria-hidden="true" />
        </span>
      </span>
    </button>
  );
}

export const HostMediaCard: Story = {
  name: 'Host media card',
  decorators: [fullHeightChat],
  parameters: {
    docs: {
      description: {
        story:
          "`renderMessageMedia` draws the host's own card for an attachment. Put `launchId` on its control as `data-media-launch-id`, so Back returns focus there; `open(true)` plays it in the media view, and is left out while the message is being edited (leaving would lose the draft), so draw the control disabled then. The card shows the attachment's `poster` (a thumbnail, so nothing of the video loads until it's played) in the clip's shape, upright or wide, and sits in its own tile below the message's text, on the author's side, with the bubble's corners. Why not [VideoCard](?path=/docs/media-videocard--docs)? It is a 16:9 thumbnail that links out or runs a click; this card keeps the clip's own shape (an upright clip stays upright), falls back to the video's first frame with no poster, and carries `data-media-launch-id`. Use VideoCard for a video library or a YouTube link; draw a card like this one for attachments that open the media view.",
      },
    },
  },
  render: () => (
    <MediaConversationDemo
      layout="overlay"
      posters
      renderMessageMedia={(props) =>
        props.attachment.kind === 'video' ? <HostCard {...props} /> : undefined
      }
    />
  ),
};

export const HostMediaCardNoPosters: Story = {
  name: 'Host media card, no posters',
  decorators: [fullHeightChat],
  parameters: {
    docs: {
      description: {
        story:
          "The same host card when attachments have no `poster`: it falls back to the clip's first frame (`preload=\"metadata\"`), still in the clip's own shape. Prefer real thumbnails where the host has them: nothing of the video loads until it's played.",
      },
    },
  },
  render: () => (
    <MediaConversationDemo
      layout="overlay"
      renderMessageMedia={(props) =>
        props.attachment.kind === 'video' ? <HostCard {...props} /> : undefined
      }
    />
  ),
};

export const MediaConversationPhoneRTL: Story = {
  name: 'Media conversation, phone RTL',
  globals: {
    viewport: { value: 'mobile2', isRotated: false },
    direction: 'rtl',
  },
  decorators: [fullHeightChat],
  parameters: {
    docs: {
      description: {
        story:
          'The overlay media view in a right-to-left page: Back sits at the start edge (the right) with its arrow flipped, the details mirror, and the player’s bar stays left to right, as media timelines do.',
      },
    },
  },
  render: () => <MediaConversationDemo layout="overlay" />,
};

/** A sample photo for the attachment stories: a colour field with its name. */
function samplePhoto(hue: number, label: string, upright = false) {
  const canvas = document.createElement('canvas');
  canvas.width = upright ? 480 : 640;
  canvas.height = upright ? 640 : 480;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const fill = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  fill.addColorStop(0, `hsl(${hue} 70% 55%)`);
  fill.addColorStop(1, `hsl(${(hue + 60) % 360} 70% 35%)`);
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'white';
  ctx.font = '600 40px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, canvas.width / 2, canvas.height / 2);
  return canvas.toDataURL('image/png');
}

/**
 * A photo attachment named `id`. `sized` gives it its pixel size, as a host
 * that stored it would: the tile takes its shape before the picture loads.
 */
function photo(
  id: string,
  hue: number,
  { upright = false, sized = false } = {}
): SuperChatMediaAttachment {
  return {
    id,
    kind: 'image',
    src: samplePhoto(hue, id, upright),
    title: id,
    alt: `Sample photo ${id}`,
    ...(sized && { width: upright ? 480 : 640, height: upright ? 640 : 480 }),
  };
}

const offsiteParticipants: SuperChatConversation['participants'] = [
  { id: 'me', kind: 'human', name: 'Maya Chen' },
  { id: 'luis', kind: 'human', name: 'Luis Rivera' },
];

/** The props the attachment stories take as args. */
type AttachmentStoryArgs = Pick<
  React.ComponentProps<typeof SuperChatInbox>,
  'mediaMaxSize' | 'onMessageEdited'
>;

export const ReconfirmingAttachments: Story = {
  name: 'Reconfirming attachments',
  decorators: [fullHeightChat],
  args: {
    currentParticipantId: 'me',
    defaultMobileView: 'chat',
    resizableSidebar: true,
  },
  parameters: {
    githubSourceFooter: false,
    docs: {
      description: {
        story:
          'Luis asked to share the offsite materials publicly after Maya supplied them for the team. Review the change from either timestamp. Drag the divider to narrow the conversation, then use the checkmark beside each attachment to reconfirm it without opening it.',
      },
    },
  },
  render: (args) => (
    <InteractiveInbox
      {...args}
      className="w-full"
      initial={[
        {
          id: 'offsite',
          title: 'Offsite',
          participants: offsiteParticipants,
          thread: [
            applyMessageEdit(
              {
                id: 'share',
                participantId: 'luis',
                time: '2026-10-03T09:00:00Z',
                text: 'Can I share these with the team?',
              },
              'Can I share these publicly?',
              '2026-10-03T09:03:00Z'
            ),
            {
              id: 'team',
              participantId: 'me',
              time: '2026-10-03T09:01:00Z',
              media: [photo('Team photo', 190, { sized: true })],
            },
            {
              id: 'agenda',
              participantId: 'me',
              time: '2026-10-03T09:02:00Z',
              files: [
                { id: 'plan', name: 'Offsite agenda.pdf', url: '#agenda' },
              ],
            },
          ],
        },
      ]}
    />
  ),
};

/** A saved edit, as the host keeps it: the new text and what came off. */
type SavedEdit = SuperChatMessageEdits & { text: string; editedAt: Date };

/** The thread with the host's saved edits applied. */
function withEdits(
  conversations: SuperChatConversation[],
  edits: Record<string, SavedEdit[]>
): SuperChatConversation[] {
  return conversations.map((conversation) => ({
    ...conversation,
    thread: conversation.thread.map((message) =>
      (edits[message.id] ?? []).reduce(
        (previous, edit) =>
          applyMessageEdit(previous, edit.text, edit.editedAt, edit),
        message
      )
    ),
  }));
}

/**
 * The host's side of attachments: it owns the thread, so a saved edit
 * applies the new text and drops the attachments the author removed. The
 * story's `onMessageEdited` action logs each edit in the Actions panel.
 */
function AttachmentsInbox({
  conversations,
  mediaMaxSize,
  onMessageEdited,
}: AttachmentStoryArgs & { conversations: SuperChatConversation[] }) {
  const [edits, setEdits] = React.useState<Record<string, SavedEdit[]>>({});
  const edited = React.useMemo(
    () => withEdits(conversations, edits),
    [conversations, edits]
  );
  return (
    <SuperChatInbox
      conversations={edited}
      className="w-full"
      currentParticipantId="me"
      mediaMaxSize={mediaMaxSize}
      mediaFeedProps={{ layout: 'overlay' }}
      onMessageEdited={(messageId, text, meta) => {
        onMessageEdited?.(messageId, text, meta);
        const { removedMedia, removedFiles, reconfirmEdits } = meta;
        const edit = {
          text,
          editedAt: DateTime.now().toJSDate(),
          removedMedia,
          removedFiles,
          reconfirmEdits,
        };
        setEdits((all) => ({
          ...all,
          [messageId]: [...(all[messageId] ?? []), edit],
        }));
      }}
    />
  );
}

/** Every kind of attachment tile, in one conversation. */
function AttachmentGroupsDemo(args: AttachmentStoryArgs) {
  const [videoUrl, setVideoUrl] = React.useState<string>();
  React.useEffect(() => {
    let mounted = true;
    void getSampleVideo().then((url) => mounted && setVideoUrl(url));
    return () => {
      mounted = false;
    };
  }, []);
  const conversations = React.useMemo<SuperChatConversation[]>(
    () => [
      {
        id: 'offsite',
        title: 'Offsite',
        participants: offsiteParticipants,
        thread: [
          {
            id: 'five',
            participantId: 'luis',
            time: '2026-10-03T09:00:00Z',
            text: 'Photos from the offsite. Five of them, so the last cell says how many more.',
            label:
              'Team **Design** · [Offsite plan](https://example.org/offsite)',
            media: [10, 50, 130, 200, 280].map((hue, i) =>
              photo(`Photo ${i + 1}`, hue, { upright: i === 1 })
            ),
          },
          {
            id: 'four',
            participantId: 'me',
            time: '2026-10-03T09:01:00Z',
            text: 'Four of mine fill the grid exactly.',
            media: [
              photo('Lobby', 190),
              photo('Lunch', 40),
              photo('Panel', 260),
              photo('Sunset', 15),
            ],
          },
          {
            id: 'two',
            participantId: 'me',
            time: '2026-10-03T09:02:00Z',
            text: 'Two side by side.',
            media: [photo('Left', 320), photo('Right', 170)],
          },
          {
            id: 'three',
            participantId: 'luis',
            time: '2026-10-03T09:04:00Z',
            text: 'A clip and two stills: one large, two small.',
            media: [
              {
                id: 'walkthrough',
                kind: 'video',
                src: videoUrl ?? '',
                title: 'Walkthrough',
              },
              photo('Stage', 30),
              photo('Crowd', 230),
            ],
          },
          {
            id: 'one',
            participantId: 'me',
            time: '2026-10-03T09:05:00Z',
            // Sized: the upright tile keeps its shape before the photo loads.
            media: [photo('Group photo', 90, { upright: true, sized: true })],
          },
          {
            id: 'unsized',
            participantId: 'luis',
            time: '2026-10-03T09:05:30Z',
            // Not sized: the tile starts at 16:9 and takes the photo's shape
            // once it loads.
            media: [photo('Venue', 150)],
          },
          {
            id: 'failed',
            participantId: 'luis',
            time: '2026-10-03T09:05:45Z',
            text: 'This one never uploaded properly.',
            media: [
              {
                id: 'broken',
                kind: 'image',
                // A source that can't be decoded: the tile says so.
                src: 'data:image/png;base64,AAAA',
                title: 'Whiteboard',
                alt: 'The whiteboard after the planning session',
              },
            ],
          },
          {
            id: 'docs',
            participantId: 'me',
            time: '2026-10-03T09:06:00Z',
            text: 'The agenda and the budget, for review before Friday.',
            label: 'Ticket [OPS-142](https://example.org/tickets/OPS-142)',
            files: [
              {
                id: 'agenda',
                name: 'Offsite agenda.pdf',
                url: '#agenda',
                size: 482_000,
              },
              {
                id: 'budget',
                name: 'Budget 2026.xlsx',
                url: '#budget',
                size: 58_300,
              },
              { id: 'notes', name: 'Notes.docx', url: '#notes' },
            ],
          },
          {
            id: 'archive',
            participantId: 'luis',
            time: '2026-10-03T09:07:00Z',
            files: [
              {
                id: 'raw',
                name: 'raw-photos.zip',
                url: '#raw',
                size: 1_380_000_000,
              },
            ],
          },
        ],
      },
    ],
    [videoUrl]
  );
  return <AttachmentsInbox {...args} conversations={conversations} />;
}

export const AttachmentGroups: Story = {
  name: 'Attachment groups',
  decorators: [fullHeightChat],
  args: { mediaMaxSize: '18rem', onMessageEdited: fn() },
  parameters: {
    docs: {
      description: {
        story:
          "A message's attachments follow its text, on the author's side, as in iMessage, WhatsApp or Telegram. Two or more pictures (images, GIFs, video stills) share one gallery tile: two side by side, three as one large and two small, four in a 2×2 grid, five or more in the same grid with its last cell saying how many more. A cell opens the media view at its own picture. A lone picture is a tile in its own shape: one with `width` and `height` (Group photo) has that shape before it loads, one without (Venue) starts at 16:9 and takes its shape once loaded, and one that can't load (Whiteboard) says so. Documents (`message.files`) share one list tile, each row with its type's icon, name, type and size, opening in a new tab; they never join the media view. A message's `label` (Markdown) sits small under it. Change `mediaMaxSize` to resize every card, and edit one of Maya's messages to see `onMessageEdited` in the Actions panel, with the ids of any attachments removed.",
      },
    },
  },
  render: (args) => <AttachmentGroupsDemo {...args} />,
};

/** Messages mid-send: the host shows them as `pending` while it uploads. */
function AttachmentsSendingDemo(args: AttachmentStoryArgs) {
  const conversations = React.useMemo<SuperChatConversation[]>(
    () => [
      {
        id: 'offsite',
        title: 'Offsite',
        participants: offsiteParticipants,
        thread: [
          {
            id: 'sent',
            participantId: 'luis',
            time: '2026-10-03T09:00:00Z',
            text: 'Send me your photos when you can.',
          },
          {
            id: 'uploading',
            participantId: 'me',
            time: '2026-10-03T09:02:00Z',
            text: 'Uploading the ones from the stage.',
            status: 'pending',
            progress: 0.45,
            media: [photo('Stage', 30), photo('Crowd', 230)],
            files: [
              {
                id: 'setlist',
                name: 'Setlist.pdf',
                url: '#setlist',
                size: 96_000,
              },
            ],
          },
          {
            id: 'starting',
            participantId: 'me',
            time: '2026-10-03T09:03:00Z',
            status: 'pending',
            media: [photo('Group photo', 90, { upright: true, sized: true })],
          },
        ],
      },
    ],
    []
  );
  return <AttachmentsInbox {...args} conversations={conversations} />;
}

export const AttachmentsSending: Story = {
  name: 'Attachments sending',
  decorators: [fullHeightChat],
  args: { mediaMaxSize: '18rem' },
  parameters: {
    docs: {
      description: {
        story:
          'To show a message while its attachments upload, the host gives it `status: \'pending\'`: its tiles dim and "Sending…" shows under them, announced once (`role="status"`). With `progress` (0–1) the percent shows beside it ("45%"), updated as the host sets it but not re-announced; without it, as on the photo below, only "Sending…". Both words come from `mediaLabels.sending` and `sendingProgress`. An awaited `onMessageSent` keeps the send button busy meanwhile.',
      },
    },
  },
  render: (args) => <AttachmentsSendingDemo {...args} />,
};

/** Maya's own messages, each with attachments to take off in the editor. */
function EditingAttachmentsDemo(args: AttachmentStoryArgs) {
  const conversations = React.useMemo<SuperChatConversation[]>(
    () => [
      {
        id: 'offsite',
        title: 'Offsite',
        participants: offsiteParticipants,
        thread: [
          {
            id: 'mixed',
            participantId: 'me',
            time: '2026-10-03T09:00:00Z',
            text: 'Three photos and the agenda. Open ⋯, then Edit message, to take any of them off.',
            media: [
              photo('Lobby', 190),
              photo('Lunch', 40),
              photo('Panel', 260),
            ],
            files: [
              {
                id: 'agenda',
                name: 'Offsite agenda.pdf',
                url: '#agenda',
                size: 482_000,
              },
            ],
          },
          {
            id: 'only-photo',
            participantId: 'me',
            time: '2026-10-03T09:02:00Z',
            // Sent with no text: removing its photo would leave nothing, so
            // Save stays disabled then.
            text: '',
            media: [photo('Group photo', 90, { upright: true, sized: true })],
          },
        ],
      },
    ],
    []
  );
  return <AttachmentsInbox {...args} conversations={conversations} />;
}

export const EditingAttachments: Story = {
  name: 'Editing attachments',
  decorators: [fullHeightChat],
  args: { mediaMaxSize: '18rem', onMessageEdited: fn() },
  parameters: {
    docs: {
      description: {
        story:
          "Choose **Edit message** beside one of Maya's messages (from its ⋯ menu when it has text): the editor lists the message's attachments, each with a Remove button (\"Remove Lobby\"; `mediaLabels.removeAttachment`). A removed one leaves the tiles at once and Cancel brings it back. While editing, the tiles don't open the media view, which would lose the draft. A removal alone can be saved, and Save reports it through `onMessageEdited` (see the Actions panel) as `removedMedia` / `removedFiles` ids for the host to drop; the demo drops them. Save stays disabled while the edit would leave nothing: remove the photo from the message sent without text to see it.",
      },
    },
  },
  render: (args) => <EditingAttachmentsDemo {...args} />,
};
