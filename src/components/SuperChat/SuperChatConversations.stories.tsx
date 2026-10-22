import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { SuperChatConversations } from './index';
import { conversations } from './storyData';
import { fullHeightChat } from '../../../.storybook/full-height';
import { MotionProvider } from '../../motion/MotionProvider';
import { Button } from '../Button';
import { Select } from '../Select';

// ============================================================================
// Meta
// ============================================================================

const meta: Meta<typeof SuperChatConversations> = {
  id: 'superchat-conversations-list',
  title: 'Modules/SuperChat/Conversations (List)',
  component: SuperChatConversations,
  tags: ['autodocs', 'scope:general-purpose', 'maturity:stable'],
  // The list is a page-level sidebar: fill the canvas height (#504).
  decorators: [fullHeightChat],
  argTypes: {
    defaultActiveConversationId: {
      control: 'select',
      options: ['c1', 'c2'],
      description: 'Uncontrolled initial active conversation id.',
      table: { category: 'Selection' },
    },
    mediaLabels: {
      control: false,
      description:
        'Only `attachmentsPreview` is read here: it words the preview of a last message with no text from what it carries (`{ pictures, videos, audio, files }` → "Photo", "2 photos", "Q3 report.pdf"). English by default; `SuperChatInbox` passes its own `mediaLabels` through.',
      table: { category: 'Rendering' },
    },
    // Complex/object + callback props are wired in code, not via controls.
    conversations: { control: false, table: { category: 'Data' } },
    activeConversationId: { control: false, table: { category: 'Selection' } },
    className: { control: false },
    onConversationOpened: { control: false, table: { category: 'Callbacks' } },
    onNewConversation: { control: false, table: { category: 'Callbacks' } },
    listTitle: {
      control: 'text',
      description: 'Heading above the list; `null` hides it.',
      table: { category: 'Header' },
    },
    listHeader: { control: false, table: { category: 'Header' } },
    search: { control: false, table: { category: 'Header' } },
  },
  parameters: {
    layout: 'fullscreen',
    githubSourceFooter: false,
    docs: {
      description: {
        component: `### What it's for

**The SuperChat conversation switcher: a sidebar listing host-owned conversations, newest activity first, with unread badges, last-message preview and an optional "+" action.** \`SuperChatConversations\` takes \`conversations: SuperChatConversation[]\` and sorts them by \`lastActivity\` (falling back to the latest message \`time\`). Selection is controlled with \`activeConversationId\` or uncontrolled with \`defaultActiveConversationId\` (default: the first conversation); when an uncontrolled id disappears the first conversation is highlighted instead; a controlled id that is not in the list (e.g. filtered out by a search) highlights nothing. \`onConversationOpened(conversation)\` fires on click; \`onNewConversation\` adds the "New conversation" button. It renders an \`<aside aria-label="Conversations">\` (\`data-slot="superchat-conversations"\`) with a \`role="list"\` of \`role="listitem"\` buttons, the active one marked \`aria-current="true"\`; the unread count carries an \`sr-only\` "unread messages" suffix. Fixed \`w-64\` with a trailing border; override with \`className\`.

A conversation with \`children\` (sub-conversations such as date ranges or filtered slices of it) renders as an accordion header: opening it shows all of its messages and expands its children (\`aria-expanded\`, one header open at a time), and each child opens just its own \`thread\`. Children keep the given order and show their message count. See the Inbox **Nested conversations** story, and [DataVis Chat](?path=/docs/grids-datavis-chat--docs), which nests each room's date buckets this way.

### Use it when

- You are composing a **custom inbox layout** with \`SuperChat\` — a three-column page, a drawer, a list that lives in a different region than the panel — and want the same list \`SuperChatInbox\` uses.
- You only need the switcher (e.g. a compact "recent threads" rail) and open the conversation elsewhere.

### Don't use it when

- You want list + panel with selection wired — \`SuperChatInbox\` already composes this component and handles the mobile master/detail switch.
- The items are human-to-human conversations with presence, avatars and typing state — Messaging's \`ConversationListItem\` renders \`Conversation\` objects with online indicators and last-seen text.
- You need grouped sections (unread / archived): the list always sorts every conversation by activity into one flat list, so groups would interleave. Render your own grouped list alongside \`SuperChat\` instead.
- You need infinite loading: it doesn't exist; pass a pre-paged \`conversations\` array.

### Header: title, search and filters

\`listTitle\` replaces the "Conversations" heading (\`null\` hides it). \`search\` adds a labelled search box; the host owns the query (\`value\` / \`onChange\`) and passes \`conversations\` already filtered, so it can match whatever it likes. In \`SuperChatInbox\`, pass the matches as \`listConversations\` and keep \`conversations\` whole, so the open conversation (and its unsent draft) stays put while the list narrows. When a non-empty query leaves the list empty, a \`role="status"\` line says so (\`noResultsLabel\`). \`listHeader\` takes host content under the search box, such as filter \`Select\`s; it stays fixed while the list scrolls. See the **List Header** story.

### Example

\`\`\`tsx
import { SuperChatConversations, SuperChat } from '@mieweb/ui/components/SuperChat';

const [activeId, setActiveId] = useState(conversations[0]?.id);
// Search nested \`children\` too, so selecting a sub-conversation keeps the panel.
const active = conversations
  .flatMap((c) => [c, ...(c.children ?? [])])
  .find((c) => c.id === activeId);

<div style={{ display: 'flex', height: 520 }}>
  <SuperChatConversations
    conversations={conversations}
    activeConversationId={activeId}
    onConversationOpened={(c) => { setActiveId(c.id); markRead(c.id); }} // host clears \`unread\`
    onNewConversation={() => openNewConversationDialog()}
    className="w-72"
  />
  {active && <SuperChat conversation={active} currentParticipantId={me.id} />}
</div>
\`\`\`

### Limitations

- **Accessibility as implemented:** landmark is \`aside\` (complementary) named "Conversations"; items are plain \`<button>\`s inside \`role="listitem"\` — no arrow-key navigation (Tab moves between items) and no \`aria-selected\`; \`aria-current\` marks the active item. Unread badges are announced via \`sr-only\` text; the preview line is truncated visually only. The "+" button is \`aria-label="New conversation"\` with a literal \`+\` glyph.
- **Uncontrolled selection is one-way.** Changing \`defaultActiveConversationId\` after mount has no effect; use \`activeConversationId\` to drive selection from the host (the inbox does).
- The **unread count is never cleared** by the component — \`onConversationOpened\` is your hook to update \`unread\` in host state. \`lastActivity\` missing on every conversation means sort order is derived from thread times only.
- Layout: \`w-64\`, \`shrink-0\`, \`border-e\` (logical; in RTL the divider flips to the inline-end side); intended for a flex row with a bounded height. "Conversations" heading and labels are English; the preview is the last message's \`text\` as one line of plain text (Markdown stripped), or with no text what it carries (\`mediaLabels.attachmentsPreview\`: "Photo", "2 photos", a file's name); a message's \`label\` is never previewed.
- Theming: hard-coded \`neutral-*\`, \`primary-600\`, \`text-white\`. Import from \`@mieweb/ui/components/SuperChat\` (not in the main barrel).

### Motion

An app that opts into [\`@mieweb/ui/motion\`](?path=/docs/foundations-motion--docs) gets a small pop when an unread badge appears and a fade when it clears. Badges already present on first render do not pop — they are state, not news. A changing count on an existing badge does not re-pop. Nothing changes at the call site; see the **Motion** story. The mobile list/panel switch in \`SuperChatInbox\` is not animated.`,
      },
    },
    catalog: {
      entry: '@mieweb/ui/components/SuperChat',
      relationships: [
        {
          type: 'composes with',
          target: 'superchat-superchat-panel',
          why: 'Pair the list with the panel to build a custom inbox layout; SuperChatInbox does exactly this.',
        },
        {
          type: 'composes with',
          target: 'foundations-motion',
          why: 'MotionProvider pops unread badges in as they arrive and fades them out when cleared, which the CSS path cannot do because the badge unmounts.',
        },
      ],
    },
  },
};

export default meta;
type Story = StoryObj<typeof SuperChatConversations>;

// ============================================================================
// Stories
// ============================================================================

export const Playground: Story = {
  args: {
    defaultActiveConversationId: 'c1',
  },
  render: (args) => (
    <SuperChatConversations
      {...args}
      conversations={conversations}
      onConversationOpened={(c) => console.log('opened', c.id)}
      onNewConversation={() => console.log('new conversation')}
    />
  ),
};

export const Default: Story = {
  render: () => (
    <SuperChatConversations
      conversations={conversations}
      defaultActiveConversationId="c1"
      onConversationOpened={(c) => console.log('opened', c.id)}
      onNewConversation={() => console.log('new conversation')}
    />
  ),
};

// Demonstrates controlled selection driven by the host.
function ControlledList() {
  const [activeId, setActiveId] = React.useState('c1');
  return (
    <SuperChatConversations
      conversations={conversations}
      activeConversationId={activeId}
      onConversationOpened={(c) => setActiveId(c.id)}
      onNewConversation={() => console.log('new conversation')}
    />
  );
}

export const Controlled: Story = {
  render: () => <ControlledList />,
};

// ============================================================================
// List header
// ============================================================================

/** Search and a filter, both owned by the host, which filters the array it passes in. */
function ListHeaderDemo() {
  const [query, setQuery] = React.useState('');
  const [show, setShow] = React.useState('all');
  const visible = conversations.filter(
    (c) =>
      (show === 'all' || (c.unread ?? 0) > 0) &&
      c.title.toLowerCase().includes(query.trim().toLowerCase())
  );
  return (
    <SuperChatConversations
      conversations={visible}
      listTitle="Patients"
      search={{
        value: query,
        onChange: setQuery,
        placeholder: 'Search patients…',
      }}
      listHeader={
        <Select
          label="Show"
          hideLabel
          size="sm"
          value={show}
          onValueChange={setShow}
          options={[
            { value: 'all', label: 'All conversations' },
            { value: 'unread', label: 'Unread only' },
          ]}
        />
      }
      onConversationOpened={(c) => console.log('opened', c.id)}
      onNewConversation={() => console.log('new conversation')}
    />
  );
}

export const ListHeader: Story = {
  render: () => <ListHeaderDemo />,
  parameters: {
    docs: {
      description: {
        story:
          'A custom `listTitle`, a `search` box and a filter `Select` in `listHeader`. The host filters `conversations` on both; type something that matches nothing to see the no-results status.',
      },
    },
  },
};

// ============================================================================
// Motion
// ============================================================================

/**
 * A/B harness for the motion opt-in. Opening a conversation clears its badge;
 * "Receive a message" gives the first conversation a fresh one.
 */
function MotionDemo() {
  const [motionEnabled, setMotionEnabled] = React.useState(true);
  const [items, setItems] = React.useState(conversations);

  const receive = () =>
    setItems((prev) =>
      prev.map((c, i) => (i === 0 ? { ...c, unread: (c.unread ?? 0) + 1 } : c))
    );
  const markRead = (id: string) =>
    setItems((prev) =>
      prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c))
    );

  return (
    <MotionProvider disabled={!motionEnabled}>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-3 border-b border-neutral-200 p-3 dark:border-neutral-700">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setMotionEnabled((enabled) => !enabled)}
            aria-pressed={motionEnabled}
          >
            Motion: {motionEnabled ? 'on' : 'off'}
          </Button>
          <Button variant="secondary" size="sm" onClick={receive}>
            Receive a message
          </Button>
          <p className="text-muted-foreground text-xs">
            Open a conversation to clear its badge.
          </p>
        </div>
        <SuperChatConversations
          conversations={items}
          onConversationOpened={(c) => markRead(c.id)}
          className="min-h-0 flex-1"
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
          'SuperChatConversations under `@mieweb/ui/motion`. With motion on, a badge that appears pops in (`1 → 1.1 → 1`) and fades out when the conversation is opened; with it off the badge appears and disappears instantly. Under `reducedMotion="user"` the scale is dropped and only the fade remains. The provider is normally mounted once at the app root; it is local here so the comparison can be toggled.',
      },
    },
  },
};
