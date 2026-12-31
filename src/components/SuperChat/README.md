# SuperChat

> **Consumer guide** — how to _use_ the SuperChat components in your own
> application. For internals, how to _change_ the module, and the design
> rationale, see [MAINTAINERS.md](MAINTAINERS.md).

SuperChat is a native, multi-participant chat surface for `@mieweb/ui`: any mix
of **multiple AI agents** and **multiple humans** in a single conversation.
Message text renders through a pluggable Markdown pipeline (code, math, GenUI
widgets, Mermaid, images, NITRO tables). All components are **controlled** —
your application owns conversation state.

The module ships **three composable components** from one import path:

| Component                    | What it is                                                               | Use it when                                                                             |
| ---------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| **`SuperChatInbox`**         | The combined surface: conversation list **+** active conversation panel. | You want the full inbox out of the box (drop-in for the original monolithic component). |
| **`SuperChat`**              | A single-conversation **panel**: header, message thread, composer.       | You manage conversation selection yourself, or only ever show one conversation.         |
| **`SuperChatConversations`** | The conversation **list** (sidebar).                                     | You want the switcher on its own, or a custom layout pairing it with `SuperChat`.       |

`SuperChatInbox` pairs `SuperChatConversations` with `SuperChat`. The panel
can show the message thread or the same conversation's media. A draft stays
in the composer while you watch a clip.

- [From conversation to playback](#from-conversation-to-playback)
- [Install & entry points](#install--entry-points)
- [Quick start](#quick-start)
- [Visual layout & anatomy](#visual-layout--anatomy)
- [Narrow threads and dates](#narrow-threads-and-dates)
- [Vocabulary](#vocabulary)
- [Props](#props)
- [Conversation media](#conversation-media)
- [Link previews](#link-previews)
- [Rich Markdown plugins](#rich-markdown-plugins)
- [Accessibility](#accessibility)
- [Related chat surfaces](#related-chat-surfaces) — how SuperChat compares to the AI, Messaging, and standalone chat modules

---

## From conversation to playback

In the [Inbox Playground](https://ui.mieweb.org/?path=/story/superchat-inbox--playground),
start a reply in **Intake review**. Play **Intake recording**, move to
**Rhythm detail**, then choose **Back to conversation**. SuperChat restores
your place in the thread and returns focus to the first card. Your draft
is still in the composer.

In TimeHuddle, `PulseVideoPlayer` shows a video card in the thread. When you
tap **Play**, `SuperChat` switches from the thread to `MediaFeed`. The shared
`MediaPlayer` from `@mieweb/ui` plays the selected clip. Dashed boxes mark
TimeHuddle components.

```mermaid
flowchart TD
    accTitle: SuperChat video playback in TimeHuddle
    accDescr: Huddle renders SuperChatInbox and its SuperChat panel. The panel shows a PulseVideoPlayer card in the thread or a MediaFeed with a shared MediaPlayer in the media view.
    huddle[Huddle] --> inbox[SuperChatInbox] --> panel[SuperChat]
    panel --> card[PulseVideoPlayer]
    panel --> feed[MediaFeed]
    feed --> player[MediaPlayer]
    player --> video["#60;video#62;"]
    player --> controls[MediaControls]
    classDef host stroke-width:2px,stroke-dasharray:6 3
    class huddle,card host
```

| Component                                                                | Responsibility                                                                                                        |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| **Huddle**                                                               | Supplies the conversations and uses `renderMessageMedia` to show a Pulse card in the thread.                          |
| **SuperChatInbox**                                                       | Shows the conversation list and passes the selected conversation to `SuperChat`.                                      |
| **SuperChat**                                                            | Opens the selected attachment, keeps the composer mounted and brings the reader back to the thread.                   |
| **PulseVideoPlayer**                                                     | Shows the thumbnail, Play button and video menu. Play calls `open(true)` to request playback.                         |
| [MediaFeed](https://ui.mieweb.org/?path=/docs/media-mediafeed--docs)     | Moves between clips and photos, manages autoplay and remembers each native clip's position while the feed is mounted. |
| [MediaPlayer](https://ui.mieweb.org/?path=/docs/media-mediaplayer--docs) | Renders the native `<video>` with browser controls or the shared overlay controls.                                    |
| **MediaControls**                                                        | Provides play, pause, seeking, mute, speed, fullscreen and picture-in-picture in the overlay, where supported.        |

For native video, `MediaFeed` uses two internal components, `FeedMedia` and
`NativeFeedMedia`, to render `MediaPlayer`. TimeHuddle sets `mediaFeedProps.layout`
to `'overlay'`. The overlay lets you mute and unmute the video. Use the device's
volume controls to adjust the sound level.

The [Host media card](https://ui.mieweb.org/?path=/story/superchat-inbox--host-media-card)
example shows how to customize the thumbnail and keep the same playback path.
Put `data-media-launch-id={launchId}` on the Play button so Back can restore
focus. Disable the button when `open` is unavailable during an edit.

---

## Install & entry points

SuperChat is **not** re-exported from the top-level package (it keeps the main
bundle light, the same pattern as `datavis` / `ag-grid`). Import the components
from the subpath:

```ts
// All three components + Markdown core (GFM + sanitization) — base bundle, no rich deps.
import {
  SuperChatInbox,
  SuperChat,
  SuperChatConversations,
  createMarkdownRenderer,
} from '@mieweb/ui/components/SuperChat';

// Opt-in rich render plugins — each rich dependency is an optional peer dep.
import {
  createCodePlugin,
  createMathPlugin,
  createGenUIPlugin,
  createMermaidPlugin,
  createImagePlugin,
  createNitroTablePlugin,
} from '@mieweb/ui/components/SuperChat/plugins';
```

| Entry                                     | Ships                                                                                                                           | Notes                                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `@mieweb/ui/components/SuperChat`         | `SuperChatInbox` / `SuperChat` / `SuperChatConversations` + Markdown core (`react-markdown` + `remark-gfm` + `rehype-sanitize`) | Requires the three Markdown-core peers above; no heavy deps.                                                                      |
| `@mieweb/ui/components/SuperChat/plugins` | `code` / `math` / `genui` / `mermaid` / `image` / `nitro-table`                                                                 | Each rich dep (`rehype-highlight`, `katex`, `mermaid`, `datavis`) is an **optional peer dependency** — install only what you use. |

> The **math** plugin renders KaTeX. Consumers must import the stylesheet
> themselves: `import 'katex/dist/katex.min.css';`

---

## Quick start

### The full inbox (`SuperChatInbox`)

`SuperChatInbox` is controlled: you pass `conversations` and react to callbacks
by updating your own state. It owns active-conversation selection.

```tsx
import * as React from 'react';
import { SuperChatInbox } from '@mieweb/ui/components/SuperChat';
import type { SuperChatConversation } from '@mieweb/ui/components/SuperChat';

const initial: SuperChatConversation[] = [
  {
    id: 'c1',
    title: 'Patient 4821 — Intake review',
    participants: [
      {
        id: 'u1',
        kind: 'human',
        name: 'Dr. Alice Reyes',
        role: 'Provider',
        color: '#0e7490',
      },
      { id: 'a1', kind: 'agent', name: 'Triage Agent', color: '#2563eb' },
    ],
    thread: [
      {
        id: 'm1',
        participantId: 'u1',
        text: '@Triage Agent summarize the chief complaint?',
        time: '2026-06-07T09:00:00Z',
      },
      {
        id: 'm2',
        participantId: 'a1',
        text: '**Chief complaint:** chest tightness on exertion.',
        time: '2026-06-07T09:00:30Z',
      },
    ],
  },
];

export function PatientChat() {
  const [conversations, setConversations] = React.useState(initial);

  return (
    <div style={{ height: 480 }}>
      <SuperChatInbox
        conversations={conversations}
        currentParticipantId="u1"
        onMessageSent={(text, { conversation, mentions }) => {
          // The host owns state: append the sent message to the thread.
          setConversations((prev) =>
            prev.map((c) =>
              c.id === conversation.id
                ? {
                    ...c,
                    thread: [
                      ...c.thread,
                      {
                        id: `m-${Date.now()}`,
                        participantId: 'u1',
                        text,
                        time: new Date().toISOString(),
                      },
                    ],
                  }
                : c
            )
          );
          // `mentions` holds the ids of any @-addressed participants — route to your agents here.
        }}
      />
    </div>
  );
}
```

Give the wrapper an explicit height — the inbox fills its container (`h-full`).

Selecting a participant inserts their full name. SuperChat uses that name to
identify the recipient in `onMessageSent`. For an app that addresses agents
by short handles, pass `composerProps.mentionOptions` with an explicit
`value`, such as `{ id: 'a1', label: 'Triage Agent', value: 'Triage' }` for
`@Triage`.

For linked mentions, pass the directory's `@` trigger and the ticket
search's `#` trigger in `composerProps.triggers`. Choosing a person links
their profile and addresses them in the same action. The send callback's
`mentionRecords` holds all the mentioned records, including tickets.
`mentions` holds the people and agent IDs your app can notify.

### A single conversation panel (`SuperChat`)

When you already know which conversation to show (or manage selection
yourself), render the panel directly. It takes **one** `conversation`:

```tsx
import { SuperChat } from '@mieweb/ui/components/SuperChat';

<div style={{ height: 480, display: 'flex' }}>
  <SuperChat
    conversation={conversation}
    currentParticipantId="u1"
    onMessageSent={(text, { conversation, mentions }) => {
      /* … */
    }}
  />
</div>;
```

### A custom layout (`SuperChatConversations` + `SuperChat`)

Compose the two parts yourself for a bespoke layout — this is exactly what
`SuperChatInbox` does internally:

```tsx
import * as React from 'react';
import {
  SuperChatConversations,
  SuperChat,
} from '@mieweb/ui/components/SuperChat';

export function MyInbox({ conversations, currentParticipantId }) {
  const [activeId, setActiveId] = React.useState(conversations[0]?.id);
  const active =
    conversations.find((c) => c.id === activeId) ?? conversations[0];

  return (
    <div style={{ display: 'flex', height: 480 }}>
      <SuperChatConversations
        conversations={conversations}
        activeConversationId={activeId}
        onConversationOpened={(c) => setActiveId(c.id)}
      />
      {active && (
        <SuperChat
          conversation={active}
          currentParticipantId={currentParticipantId}
        />
      )}
    </div>
  );
}
```

---

## Visual layout & anatomy

Every structural region carries a stable `data-slot` attribute (for styling /
test selectors) **and** an ARIA role + accessible name (for assistive tech and
keyboard navigation). The slot names below are the canonical vocabulary —
they map one-to-one to the regions you see on screen.

`SuperChatInbox` (root `superchat-inbox`) composes the conversations list
(`superchat-conversations`) and the panel (`superchat`):

```text
┌─ data-slot="superchat-inbox" ─────────────────────────────────────────────────┐
│ role=group · "Chat: {title}"                                                  │
│                                                                               │
│ ┌─ superchat-conversations ┐ ┌─ data-slot="superchat" ──────────────────────┐ │
│ │ <aside> "Conversations"  │ │ <section> role=group, labelled by header     │ │
│ │                          │ │ ┌─ superchat-header ───────────────────────┐ │ │
│ │  Conversations      [+]  │ │ │ <h2> {title}                       [×]   │ │ │
│ │ ┌ superchat-            ┐│ │ │ ┌ superchat-participants ┐               │ │ │
│ │ │ conversation-list     ││ │ │ │ group "Participants"    │  (face-pile) │ │ │
│ │ │ role=list             ││ │ └─┴─────────────────────────┴──────────────┘ │ │
│ │ │ ┌ item (aria-current)┐│| │ ┌─ superchat-thread ───────────────────────┐ │ │
│ │ │ │  • Conversation A  ││| │ │ role=log "Messages" · aria-live=polite   │ │ │
│ │ │ │  • Conversation B  ││| │ │ ┌ superchat-message (article) ─────────┐ │ │ │
│ │ │ └────────────────────┘│| │ │ │ avatar │ superchat-message-meta      │ │ │ │
│ │ └───────────────────────┘│ │ │ │ gutter │ ┌ superchat-bubble ───────┐ │ │ │ │
│ │                          │ │ │ │  ⋯ ✎   │ │ rendered Markdown       │ │ │ │ │
│ │                          │ │ │ │        │ └─────────────────────────┘ │ │ │ │
│ │                          │ │ │ └────────┴─────────────────────────────┘ │ │ │
│ │                          │ │ ┌─ chat-composer ──────────────────────────┐ │ │
│ │                          │ │ │ [+] [ textarea "Message" …… ] [ ▷ Send ] │ │ │
│ │                          │ │ │    listbox "Mention"                     │ │ │
│ │                          │ │ └──────────────────────────────────────────┘ │ │
│ └──────────────────────────┘ └──────────────────────────────────────────────┘ │
└───────────────────────────────────────────────────────────────────────────────┘
   └─ <SuperChatConversations> ─┘ └─────────────── <SuperChat> ─────────────────┘
```

When you render `SuperChat` or `SuperChatConversations` standalone, you get just
the corresponding region (the `superchat` panel, or the `superchat-conversations`
list) without the `superchat-inbox` frame.

---

## Narrow threads and dates

[Compact Dividers](https://ui.mieweb.org/?path=/story/superchat-superchat-panel--compact-dividers)
shows how the conversation adapts when its own pane is narrower than 640 CSS
pixels, including beside a resizable inbox sidebar. Long messages can fill the
column up to the opposite inset. Short bubbles fit their contents. Consecutive
messages by one sender share a name and avatar until another sender, a system
notice, a reference or a new local day interrupts the group. Each message
retains its own time, accessible author name and actions.

To show a date between days, supply a system message with `dayDivider: true`
and localized `text`. Give the divider a timestamp on the same local calendar
day as the messages it labels. A date such as `2026-12-08` means local
midnight. Timestamps with an offset belong to the local day of that instant.
For oldest-first threads, place the divider just before
that day's first message. With `order="desc"`, the same divider appears
above the newest message of that day. Other system rows remain plain notices.

```tsx
const divider: SuperChatMessage = {
  id: dayId,
  type: 'system',
  dayDivider: true,
  participantId: system.id,
  time: firstMessage.time,
  text: localizedDay,
};
```

Enable `floatingDate` on `SuperChat` or `SuperChatInbox` to keep the day in
view as you scroll. The date moves with the messages until it reaches the top
center of the thread, where it stays without the horizontal rules. The next
date pushes it up and takes its place. Scrolling back reverses the handoff.

The pinned date fades after 1.2 seconds without scrolling. Hover a sender or
timestamp, or focus a message action, to show the date at the top center.
It stays visible while that control remains in view and belongs to the day
at the top of the log. Press Escape to hide it. A date still visible in the thread stays
in place. Only days with a marked divider have a floating date, and the
original divider stays in the message log. When the host updates the divider’s
localized text, the pinned date updates immediately.

In the [Floating Date story](https://ui.mieweb.org/?path=/story/superchat-superchat-panel--floating-date),
scroll up to Tuesday’s 25 messages and then back down to Wednesday. Toggle
`virtualized` to compare both renderers.

## Vocabulary

The canonical terms for SuperChat and its sub-components. Use these names when
styling (`[data-slot="…"]`), querying in tests, or discussing the UI.

### Components & their roots

| Component                           | Root `data-slot`          | Element / role          | Accessible name                                     |
| ----------------------------------- | ------------------------- | ----------------------- | --------------------------------------------------- |
| **`SuperChatInbox`**                | `superchat-inbox`         | `div` · `group`         | `Chat: {title}`                                     |
| **`SuperChat`** (panel)             | `superchat`               | `section` · `group`     | labelled by the header `<h2>`, plus `Chat: {title}` |
| **`SuperChatConversations`** (list) | `superchat-conversations` | `aside` (complementary) | `Conversations`                                     |

### Layout regions

| Term                         | `data-slot`                   | Element / role                | Accessible name               | In component             | Purpose                                                                                                                                                     |
| ---------------------------- | ----------------------------- | ----------------------------- | ----------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Inbox** (root)             | `superchat-inbox`             | `div` · `group`               | `Chat: {title}`               | `SuperChatInbox`         | The whole surface; owns layout and theming.                                                                                                                 |
| **Conversations** (list)     | `superchat-conversations`     | `aside` (complementary)       | `Conversations`               | `SuperChatConversations` | Conversation switcher; hidden in the inbox when `showSidebar={false}`.                                                                                      |
| **Conversation list**        | `superchat-conversation-list` | `div` · `list`                | —                             | `SuperChatConversations` | Ordered by last activity; items expose `aria-current` when active.                                                                                          |
| **Conversation item**        | —                             | `div` · `listitem` → `button` | conversation title            | `SuperChatConversations` | Selects a conversation; shows title, last message preview, and unread badge.                                                                                |
| **Unread badge**             | `superchat-unread-badge`      | `span`                        | `{n} unread messages`         | `SuperChatConversations` | Unread count inside a conversation item; rendered only while `unread` is non-zero.                                                                          |
| **Panel**                    | `superchat`                   | `section` · `group`           | labelled by the header `<h2>` | `SuperChat`              | Holds the active conversation.                                                                                                                              |
| **Header**                   | `superchat-header`            | `header`                      | —                             | `SuperChat`              | Title, participant face-pile, and close affordance.                                                                                                         |
| **Participants** (face-pile) | `superchat-participants`      | `div` · `group`               | `Participants`                | `SuperChat`              | Avatars of (up to 6) participants.                                                                                                                          |
| **Thread** (log)             | `superchat-thread`            | `div` · `log`                 | `Messages`                    | `SuperChat`              | Scrollable, append-only message history; `aria-live="polite"`, keyboard-focusable.                                                                          |
| **Thread viewport**          | `superchat-thread-viewport`   | `div`                         | —                             | `SuperChat`              | Positioning wrapper around the thread; anchors the floating jump-to-bottom button.                                                                          |
| **Active turn**              | `superchat-turn`              | `div`                         | —                             | `SuperChat`              | Wraps the freshly sent message and everything after it; reserves a viewport of space so the send anchors to the top (plain thread only).                    |
| **Jump to bottom**           | `superchat-jump-to-bottom`    | `button`                      | `Scroll to bottom`            | `SuperChat`              | Floating ↓ shown while scrolled up; returns to the newest message (label gains a “New messages” hint — see [Scrolling & streaming](#scrolling--streaming)). |
| **Composer**                 | `chat-composer`               | `div`                         | —                             | `SuperChat`              | The shared `ChatComposer`: `+` menu, mention-aware textarea, send button (sub-parts expose `chat-composer-*` slots).                                        |
| **Media view**               | `superchat-media-view`        | `div`                         | —                             | `SuperChat`              | Takes the thread's place in the panel while the conversation's media is open, the composer below it. See [Conversation media](#conversation-media).         |
| **Media Back**               | `superchat-media-back`        | `div`                         | —                             | `SuperChat`              | Holds the labelled **Back to conversation** button above the feed (stacked layout).                                                                         |
| **Media stage**              | `superchat-media-stage`       | `div`                         | —                             | `SuperChat`              | Holds the `MediaFeed`; in the overlay layout, Back sits over the clip's top corner here.                                                                    |

### Message parts

| Term                     | `data-slot`                            | Element / role                         | Purpose                                                                                                                                    |
| ------------------------ | -------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **Message**              | `superchat-message`                    | `div` · `article` (`"{name}, {time}"`) | One thread item from a participant.                                                                                                        |
| **Message gutter**       | `superchat-message-gutter`             | `div`                                  | Avatar column beside the bubble.                                                                                                           |
| **Message actions slot** | `superchat-message-actions-slot`       | `div`                                  | Beside the text bubble, on its outer side by the avatar: the overflow (⋯) and the actions bar.                                             |
| **Message meta**         | `superchat-message-meta`               | `div`                                  | Author name, role label, and timestamp.                                                                                                    |
| **Bubble**               | `superchat-bubble`                     | `div`                                  | The styled container holding rendered Markdown / rich blocks.                                                                              |
| **Link preview**         | `superchat-link-preview`               | `a`                                    | Optional text or image card that opens the original URL in a new tab.                                                                      |
| **Tool-call group**      | `ai-tool-call-group`                   | `div`                                  | A run of consecutive tool calls (with `toolCallGroup`), with approve/deny controls.                                                        |
| **Thinking**             | `ai-message-thinking`                  | `div` → `button` (disclosure)          | Collapsible reasoning from a `thinking` block, outside the answer body.                                                                    |
| **Message actions**      | `superchat-message-actions`            | `div`                                  | Hover-revealed icon stack in the actions slot, in the avatar's column level with the bubble; buttons expose `superchat-action-{id}` slots. |
| **Overflow (⋯)**         | `superchat-overflow-button`            | `button` (`Message actions`)           | Sticky control that follows long messages, then hands off to the actions bar once it scrolls in.                                           |
| **Editor attachments**   | `superchat-message-editor-attachments` | `ul` (`Attachments`)                   | While editing, the message's attachments, each with a remove button.                                                                       |
| **Attachments**          | `superchat-message-attachments`        | `div`                                  | The tiles under the bubble, on the author's side.                                                                                          |
| **Attachment tile**      | `superchat-message-attachment`         | `div`                                  | One tile: a picture, a clip, a gallery or the files list, with the bubble's corners.                                                       |
| **Media card**           | `superchat-message-media`              | `div`                                  | The built-in card for one picture, clip or recording (`renderMessageMedia` replaces it).                                                   |
| **Gallery**              | `superchat-message-gallery`            | `div`                                  | Two or more pictures sharing one tile; the last cell of four or more says how many more ("+N").                                            |
| **Files**                | `superchat-message-files`              | `ul`                                   | `message.files` as a list, a row per document.                                                                                             |
| **Sending**              | `superchat-message-sending`            | `p` · `status`                         | "Sending… N%" under a `pending` message's attachments.                                                                                     |
| **Message label**        | `superchat-message-label`              | `div`                                  | `message.label`, small under the message.                                                                                                  |
| **Message footer**       | `superchat-message-footer`             | `div`                                  | Host controls from `renderMessageFooter`, last under the message.                                                                          |
| **System message**       | `superchat-system-message`             | `div` · `status`                       | Centered system notice (joins, etc.).                                                                                                      |
| **Reference chip**       | `superchat-reference`                  | `div` → `a`/`button`                   | A `ref` thread item (doc / rx / appt), linked via `linkBuilder`.                                                                           |
| **Avatar**               | —                                      | `img` or initials                      | Per-participant cue; color/avatar disambiguates concurrent agents.                                                                         |

### Composer parts

| Term               | Element / role      | Accessible name  | Purpose                                                              |
| ------------------ | ------------------- | ---------------- | -------------------------------------------------------------------- |
| **Add menu**       | `button` → menu     | `Add to message` | The `+` menu; its **Attach files** `menuitem` opens the file picker. |
| **Message input**  | `textarea`          | `Message`        | Draft input; mention suggestions appear in the adjacent listbox.     |
| **Mention menu**   | `ul` · `listbox`    | `Mention`        | `@`-mention autocomplete (keyboard: ↑/↓, Enter/Tab, Esc).            |
| **Mention option** | `button` · `option` | participant name | A single suggestion; `aria-selected` tracks the highlight.           |
| **Send button**    | `button`            | `Send message`   | Submits the draft (also Enter, without Shift).                       |

### Data model

| Term                 | Type                                   | Meaning                                                                                                                                                         |
| -------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Participant**      | [`Participant`](types.ts)              | An actor: `kind` is `human` \| `agent` \| `system`; carries `name`, optional `color`, `avatar`, `role`, `status`.                                               |
| **Conversation**     | [`SuperChatConversation`](types.ts)    | `participants` + an ordered `thread`, plus `title`, `unread`, `lastActivity`.                                                                                   |
| **Thread**           | `SuperChatMessage[]`                   | Append-only list, **ordered by `time`**; concurrent agent replies interleave.                                                                                   |
| **Message**          | [`SuperChatMessage`](types.ts)         | A thread item: `participantId`, `text` and/or rich `content` blocks, `time`, `status`, optional `editedAt`/`revisions`/`reconfirmation`/`ref`/`mentions`/`media`/`files`/`label`/`progress`. |
| **Media attachment** | [`SuperChatMediaAttachment`](types.ts) | A picture, clip or recording on a message (`MediaFeedMedia` plus an `id`, `title`, `caption`); shown as a tile and in the media view.                           |
| **File attachment**  | [`SuperChatFileAttachment`](types.ts)  | A document on a message: `id`, `name`, `url`, optional `size`; listed under the message, opened in a new tab.                                                   |
| **Reference**        | [`SuperChatRef`](types.ts)             | A linked entity (`doc`/`rx`/`appt`) rendered as a chip.                                                                                                         |
| **Link builder**     | [`SuperChatLinkBuilder`](types.ts)     | `(ref) => href` for deep-linking reference chips.                                                                                                               |
| **Render plugin**    | [`SuperChatRenderPlugin`](types.ts)    | Contributes remark/rehype plugins, node components, GenUI widgets, and a sanitize-schema fragment.                                                              |
| **GenUI widget**     | [`GenUIWidgetEntry`](types.ts)         | A host-registered interactive widget rendered from a fenced ` ```genui ` block.                                                                                 |

---

## Props

### `SuperChatInbox`

The combined surface. Owns active-conversation selection (controlled or
uncontrolled), and passes every panel prop except `conversation`, `onBack` and
`className` on to the active `SuperChat`; `className` goes on the inbox root. The composer shorthands (`placeholder`,
`allowAttachments`, the agent/model selectors, `isStreaming`/`onStop`,
`dictation`) behave as on `SuperChat`: a key also set in `composerProps` wins
there.

| Prop                          | Type                                                                      | Default             | Description                                                                                                                                                                                                                                                         |
| ----------------------------- | ------------------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conversations`               | `SuperChatConversation[]`                                                 | —                   | **Required.** All conversations (host-owned).                                                                                                                                                                                                                       |
| `activeConversationId`        | `string`                                                                  | —                   | Controlled active conversation id. An id that isn't in `conversations` (not loaded yet) shows the empty panel and highlights no row; it never falls back to another conversation.                                                                                   |
| `defaultActiveConversationId` | `string`                                                                  | first conversation  | Uncontrolled initial active id.                                                                                                                                                                                                                                     |
| `currentParticipantId`        | `string`                                                                  | —                   | The local user's id (drives alignment + compose identity).                                                                                                                                                                                                          |
| `renderPlugins`               | `SuperChatRenderPlugin[]`                                                 | —                   | Opt-in rich Markdown plugins.                                                                                                                                                                                                                                       |
| `renderTextContent`           | `AIRenderTextContent`                                                     | Markdown core       | Replace the entire text renderer (advanced).                                                                                                                                                                                                                        |
| `resolveLinkPreview`          | `SuperChatLinkPreviewResolver`                                            | —                   | Opt in to [link previews](#link-previews) for the first eligible URL in each settled message.                                                                                                                                                                       |
| `trustedContent`              | `boolean`                                                                 | `false`             | Skip sanitization — **only** for host-authored content.                                                                                                                                                                                                             |
| `readOnly`                    | `boolean`                                                                 | `false`             | Disable the composer.                                                                                                                                                                                                                                               |
| `composerProps`               | `SuperChatComposerProps`                                                  | —                   | Props for the message box (`ChatComposer`) over SuperChat's defaults: `placeholder`, `leadingSlot`, `headerSlot`, `layout`, `maxFileSize`, `canSendWhenEmpty`, `mentionOptions`, `onMentionSearch`, `onMentionSelect`, `resolveAttachments`, `onAttachmentsChange`. |
| `composerRef`                 | `Ref<SuperChatComposerHandle>`                                            | —                   | The active panel's message box: `addFiles`, `appendText`, `setDraft`, `focus`. Switching conversations takes off the staged files and picked mentions; the typed text stays.                                                                                        |
| `onDraftChange`               | `(text) => void`                                                          | —                   | Fired when the draft text changes.                                                                                                                                                                                                                                  |
| `toolCallGroup`               | `MCPToolCallGroupOptions`                                                 | —                   | Group consecutive tool calls with approve/deny controls in the active panel. See [Tool calls & thinking](#tool-calls--thinking).                                                                                                                                    |
| `renderMessageFooter`         | `SuperChatRenderMessageFooter`                                            | —                   | Host controls under each message in the active panel. See [Message footer](#message-footer).                                                                                                                                                                        |
| `showHeader`                  | `boolean`                                                                 | `true`              | Show the active panel's title/participants header. Hidden, small screens keep a bar with Back to the list.                                                                                                                                                          |
| `headerActions`               | `ReactNode`                                                               | —                   | Conversation actions at the end of the active panel's header, before Close (also beside Back on small screens).                                                                                                                                                     |
| `placeholder`                 | `string`                                                                  | —                   | Composer placeholder (ignored when `readOnly`).                                                                                                                                                                                                                     |
| `allowAttachments`            | `boolean`                                                                 | `true`              | Enable composer attachments.                                                                                                                                                                                                                                        |
| `agents`                      | `ChatComposerAgentOption[]`                                               | —                   | Agents for the composer agent selector; it renders when non-empty.                                                                                                                                                                                                  |
| `selectedAgent`               | `string \| null`                                                          | —                   | Controlled selected agent id.                                                                                                                                                                                                                                       |
| `onAgentChange`               | `(agentId) => void`                                                       | —                   | Fired when the user picks an agent.                                                                                                                                                                                                                                 |
| `agentSelectorLabel`          | `string`                                                                  | `'Select agent'`    | Accessible label / empty-state text for the agent selector.                                                                                                                                                                                                         |
| `modelSelectorProps`          | `ComposerModelSelectorProps`                                              | —                   | Renders the composer model selector.                                                                                                                                                                                                                                |
| `composerSelectorsEndSlot`    | `ReactNode`                                                               | —                   | Extra controls at the end of the composer's agent/model row.                                                                                                                                                                                                        |
| `isStreaming`                 | `boolean`                                                                 | `false`             | While true the send button becomes a stop button (requires `onStop`).                                                                                                                                                                                               |
| `onStop`                      | `() => void`                                                              | —                   | Called when the user stops a streaming reply.                                                                                                                                                                                                                       |
| `stopLabel`                   | `string`                                                                  | `'Stop generating'` | Accessible label for the stop button.                                                                                                                                                                                                                               |
| `dictation`                   | `boolean \| Omit<DictationButtonProps, 'onText'>`                         | —                   | Show a dictation button in the composer; the panel appends the transcript to the draft, so there is no `onText`. See [`SuperChat`](#superchat-panel).                                                                                                               |
| `attachmentDataUrls`          | `boolean`                                                                 | `true`              | `false`: attachments come as `file` only, without reading them into base64 `dataUrl`.                                                                                                                                                                               |
| `maxFileSize`                 | `number \| (file) => number \| undefined`                                 | 25 MB               | Largest file the composer takes; a function sets it per file.                                                                                                                                                                                                       |
| `order`                       | `'asc' \| 'desc'`                                                         | `'asc'`             | Thread ordering: `asc` (oldest→newest, messenger style) or `desc` (newest→oldest, feed style).                                                                                                                                                                      |
| `virtualized`                 | `boolean`                                                                 | `false`             | Windowed thread rendering — only mount rows near the viewport. Enable for long histories.                                                                                                                                                                           |
| `floatingDate`                | `boolean`                                                                 | `false`             | Pin the [day divider](#narrow-threads-and-dates) at the top while scrolling.                                                                                                                                                                                        |
| `showSidebar`                 | `boolean`                                                                 | `true`              | Show the conversation list.                                                                                                                                                                                                                                         |
| `listFooter`                  | `ReactNode`                                                               | —                   | Content after the last conversation in the list (e.g. a "load older" control).                                                                                                                                                                                      |
| `defaultMobileView`           | `'list' \| 'chat'`                                                        | `'list'`            | Pane shown first below the `sm` breakpoint; `'chat'` opens the active conversation.                                                                                                                                                                                 |
| `resizableSidebar`            | `boolean`                                                                 | `false`             | Show a divider (from `sm` up) the user can drag, or move with the arrow keys, Home and End, to resize the list. Double-click restores `defaultSidebarWidth`.                                                                                                        |
| `sidebarWidth`                | `number`                                                                  | —                   | Controlled list width in px (from `sm` up).                                                                                                                                                                                                                         |
| `defaultSidebarWidth`         | `number`                                                                  | `256`               | Uncontrolled starting width, and the width a double-click restores.                                                                                                                                                                                                 |
| `minSidebarWidth`             | `number`                                                                  | `200`               | Narrowest the divider can make the list.                                                                                                                                                                                                                            |
| `maxSidebarWidth`             | `number`                                                                  | `480`               | Widest the divider can make the list; a narrow inbox lowers it so the panel keeps 240px.                                                                                                                                                                            |
| `onSidebarWidthChange`        | `(width) => void`                                                         | —                   | Fired with the clamped width when a drag ends, or at once for a key press or double-click; persist it here.                                                                                                                                                         |
| `sidebarResizeLabel`          | `string`                                                                  | —                   | Accessible name of the divider; defaults to "Resize conversation list".                                                                                                                                                                                             |
| `linkBuilder`                 | `SuperChatLinkBuilder`                                                    | —                   | Build hrefs for `ref` thread items.                                                                                                                                                                                                                                 |
| `className`                   | `string`                                                                  | —                   | Extra classes on the root.                                                                                                                                                                                                                                          |
| `onMessageSent`               | `(text, { conversation, mentions, mentionRecords }) => void`              | —                   | Fired on send. `mentionRecords` lists all mentioned records. `mentions` lists the addressed person and agent IDs.                                                                                                                                                   |
| `onMessageEdited`             | `(messageId, text, { conversation, removedMedia, removedFiles, reconfirmEdits? }) => void` | —                   | Enables the inline "Edit" affordance on the local user's own messages; fired when an edit is saved.                                                                                                                                                                 |
| `onMessageReconfirmed`        | `(messageId, { conversation, replyVersion, edits }) => void \| Promise<void>`           | —                   | Lets authors reconfirm one or all of their affected replies. See [Editing messages](#editing-messages).                                                                                                                                                              |
| `messageLabels`               | `Partial<SuperChatMessageLabels>`                                         | English             | Localize scheduled messages, revision history, review controls and dates (`formatRevisionTime`).                                                                                                                                                                    |
| `onConversationOpened`        | `(conversation) => void`                                                  | —                   | Fired when a conversation is selected.                                                                                                                                                                                                                              |
| `onConversationClosed`        | `(conversation) => void`                                                  | —                   | Shows a close button when provided.                                                                                                                                                                                                                                 |
| `onNewConversation`           | `() => void`                                                              | —                   | Shows a "+" button in the list when provided.                                                                                                                                                                                                                       |
| `onReferenceClick`            | `(ref) => void`                                                           | —                   | Fired when a reference chip is activated.                                                                                                                                                                                                                           |

It also passes `view`, `defaultView`, `onViewChange`, `mediaFeedProps`,
`mediaLabels`, `renderMessageMedia`, `mediaMaxSize`, `acceptedFileTypes`
and `onComposerError` to the panel; see
[`SuperChat`](#superchat-panel).

### `SuperChat` (panel)

Dictation uses the standard pulse-and-waveform record control and progressively
shows provisional words in the composer. The final transcript replaces that
take's preview without sending it. Escape discards the preview; typing or sending
invalidates pending results so they cannot overwrite newer input.

`dictation={true}` uses on-device Whisper for both live and final transcription.
For a custom service, pass `transcribe` for the final audio Blob and
`transcribePartial(samples, sampleRate, signal)` for provisional mono PCM windows.
Each partial result replaces the full preview for the current window. The shared
hook combines completed windows into the take's preview. A custom final-only
provider remains final-only and never silently loads Whisper. Live capture needs
AudioContext, and on-device previews depend on model readiness and device speed.
Final transcription remains available if live capture cannot start. See
[DictationButton](https://ui.mieweb.org/?path=/docs/media-dictationbutton--docs)
and [RecordButton recording animations](https://ui.mieweb.org/?path=/story/media-recordbutton--recording-animations).

Renders exactly one conversation.

| Prop                       | Type                                                                       | Default                              | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------- | -------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `conversation`             | `SuperChatConversation`                                                    | —                                    | **Required.** The conversation to display.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `currentParticipantId`     | `string`                                                                   | —                                    | The local user's id (drives alignment + compose identity).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `renderPlugins`            | `SuperChatRenderPlugin[]`                                                  | —                                    | Opt-in rich Markdown plugins.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `renderTextContent`        | `AIRenderTextContent`                                                      | Markdown core                        | Replace the entire text renderer (advanced).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `resolveLinkPreview`       | `SuperChatLinkPreviewResolver`                                             | —                                    | Opt in to [link previews](#link-previews) for the first eligible URL in each settled message.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `trustedContent`           | `boolean`                                                                  | `false`                              | Skip sanitization — **only** for host-authored content.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `readOnly`                 | `boolean`                                                                  | `false`                              | Disable the composer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `composerProps`            | `SuperChatComposerProps`                                                   | —                                    | Props for the message box (`ChatComposer`) over SuperChat's defaults: `placeholder`, `leadingSlot`, `headerSlot` (above the card), `layout`, `maxFileSize`, `canSendWhenEmpty`, `mentionOptions`. With `onMentionSearch` (candidates from the host, e.g. a server search), `onMessageSent`'s `mentions` holds the ids picked from its results that are still in the text; `onMentionSelect` can confirm a pick first (return `false` to cancel); `resolveAttachments(incoming, staged)` returns what stays staged; `onAttachmentsChange` reports the staged files. |
| `composerRef`              | `Ref<SuperChatComposerHandle>`                                             | —                                    | Imperative access to the message box for host controls outside it (a page-level drop zone, dictation, a screenshot tool): `addFiles(files)`, `appendText(text)`, `setDraft(text)`, `focus()`.                                                                                                                                                                                                                                                                                                                                                                      |
| `onDraftChange`            | `(text) => void`                                                           | —                                    | Fired when the draft text changes, e.g. to hold off a page reload while something is unsent. Staged files are reported through `composerProps.onAttachmentsChange`.                                                                                                                                                                                                                                                                                                                                                                                                |
| `toolCallGroup`            | `MCPToolCallGroupOptions`                                                  | —                                    | Opt in to grouped tool calls, as in `AIChat`: consecutive `tool_use` blocks render as one `MCPToolCallGroup` with your `onApprove`/`onDeny` and `labels`. See [Tool calls & thinking](#tool-calls--thinking).                                                                                                                                                                                                                                                                                                                                                      |
| `renderMessageFooter`      | `(message, { conversation, participant, isSelf, streaming }) => ReactNode` | —                                    | Host controls under each message (humans and agents), like `AIChat`'s `renderMessageFooter`. Built-in Copy/Edit are unchanged. See [Message footer](#message-footer).                                                                                                                                                                                                                                                                                                                                                                                              |
| `attachmentDataUrls`       | `boolean`                                                                  | `true`                               | `false`: attachments come as `file` only, without reading them into base64 `dataUrl`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `maxFileSize`              | `number \| (file) => number \| undefined`                                  | 25 MB                                | Largest file the composer takes; a function sets it per file.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `order`                    | `'asc' \| 'desc'`                                                          | `'asc'`                              | Thread ordering: `asc` (oldest→newest, messenger style) or `desc` (newest→oldest, feed style).                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `virtualized`              | `boolean`                                                                  | `false`                              | Windowed thread rendering — only mount rows near the viewport. Enable for long histories.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `floatingDate`             | `boolean`                                                                  | `false`                              | Pin the [day divider](#narrow-threads-and-dates) at the top while scrolling.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `linkBuilder`              | `SuperChatLinkBuilder`                                                     | —                                    | Build hrefs for `ref` thread items.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `className`                | `string`                                                                   | —                                    | Extra classes on the root.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `showHeader`               | `boolean`                                                                  | `true`                               | Show the title/participants header. When `false`, the title stays as a visually hidden heading so the panel keeps its accessible name, and with `onBack` small screens keep a bar with just Back.                                                                                                                                                                                                                                                                                                                                                                  |
| `headerActions`            | `ReactNode`                                                                | —                                    | Host conversation actions (rename, share, copy link, delete, a files toggle…) at the end of the header, beside the title and before Close; on small screens they share the header with Back. Tab order: Back → actions → Close. Hidden with `showHeader={false}`.                                                                                                                                                                                                                                                                                                  |
| `placeholder`              | `string`                                                                   | —                                    | Composer placeholder (ignored when `readOnly`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `allowAttachments`         | `boolean`                                                                  | `true`                               | Enable composer attachments without making the panel read-only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `agents`                   | `ChatComposerAgentOption[]`                                                | —                                    | Agents for the composer agent selector; the selector renders when non-empty.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `selectedAgent`            | `string \| null`                                                           | —                                    | Controlled selected agent id. The host owns agent state.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `onAgentChange`            | `(agentId) => void`                                                        | —                                    | Fired when the user picks an agent.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `modelSelectorProps`       | `ComposerModelSelectorProps`                                               | —                                    | Renders the composer model selector (controlled `models`/`value`/`onChange`). Omit to hide it, e.g. when only one model is allowed.                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `isStreaming`              | `boolean`                                                                  | `false`                              | While true the send button becomes a stop button (requires `onStop`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `agentSelectorLabel`       | `string`                                                                   | `'Select agent'`                     | Localized accessible label / empty-state text for the agent selector.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `stopLabel`                | `string`                                                                   | `'Stop generating'`                  | Localized accessible label for the icon-only stop button.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `onStop`                   | `() => void`                                                               | —                                    | Called when the user stops a streaming reply.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `composerSelectorsEndSlot` | `ReactNode`                                                                | —                                    | Extra controls at the end of the composer's agent/model row (e.g. a display setting).                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `dictation`                | `boolean \| Omit<DictationButtonProps, 'onText'>`                          | —                                    | Show a dictation (voice typing) button in the composer; the transcript is appended to the draft, never sent. `true` uses on-device Whisper; pass `{ transcribe }` for a server provider.                                                                                                                                                                                                                                                                                                                                                                           |
| `onMessageSent`            | `(text, { conversation, mentions, mentionRecords }) => void`               | —                                    | Fired on send. `mentionRecords` lists all mentioned records. `mentions` lists the addressed person and agent IDs.                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `onMessageEdited`          | `(messageId, text, { conversation, removedMedia, removedFiles, reconfirmEdits? }) => void`  | —                                    | Enables the inline "Edit" affordance on the local user's own messages; fired when an edit is saved.                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `onMessageReconfirmed`     | `(messageId, { conversation, replyVersion, edits }) => void \| Promise<void>`            | —                                    | Lets authors reconfirm one or all of their affected replies. See [Editing messages](#editing-messages).                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `messageLabels`            | `Partial<SuperChatMessageLabels>`                                          | English                              | Localize scheduled messages, revision history, review controls and dates (`formatRevisionTime`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `onConversationClosed`     | `(conversation) => void`                                                   | —                                    | Shows a close button when provided.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `onReferenceClick`         | `(ref) => void`                                                            | —                                    | Fired when a reference chip is activated.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `view`                     | `'thread' \| 'media'`                                                      | —                                    | Controlled view: the message thread, or the conversation's media.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `defaultView`              | `'thread' \| 'media'`                                                      | `'thread'`                           | Uncontrolled initial view.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `onViewChange`             | `(view, { conversation }) => void`                                         | —                                    | Fired when the user opens the media view or goes back.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `mediaFeedProps`           | `SuperChatMediaFeedProps`                                                  | —                                    | The media view's `MediaFeed` behaviour, labels and slots (e.g. `layout: 'overlay'`); the conversation supplies its items.                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `mediaLabels`              | `Partial<SuperChatMediaLabels>`                                            | English                              | Back, open/play (`openMediaNamed`, `playMediaNamed`), "+N" (`moreMedia`), `gallery`, "Sending…" (`sending`, `sendingProgress`), unavailable media, the editor's attachments (`editAttachments`, `removeAttachment`, `attachmentName`) and the list preview's attachment wording.                                                                                                                                                                                                                                                                                   |
| `renderMessageMedia`       | `SuperChatRenderMessageMedia`                                              | —                                    | Draws an attachment in the thread in place of the built-in card. Keep it stable (`useCallback`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `mediaMaxSize`             | `number \| string`                                                         | `'18rem'`                            | The box an attachment card fits in, both ways.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `acceptedFileTypes`        | `AttachmentKind[]`                                                         | `['image', 'video', 'audio', 'pdf']` | File types the composer takes; see [Attaching files](#attaching-files).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `onComposerError`          | `(message, context?) => void`                                              | —                                    | Fired when the composer refuses a file or a send fails; `context.reason` says why.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

#### Composer agent & model selectors

`SuperChat` can surface the shared `ChatComposer` agent and model selectors for AI-backed panels. Both are **controlled**: the host owns which agents exist, the selected agent, the models allowed for that agent, and the selected model, and is responsible for routing each send accordingly. SuperChat only renders the controls.

- Pass `agents` + `selectedAgent` + `onAgentChange` to show the agent selector.
- Pass `modelSelectorProps` to show the model selector; omit it when the choice is fixed (one allowed model).
- Pair `isStreaming` with `onStop` to let users cancel a reply.
- Use `showHeader={false}` when an outer shell already shows the title (e.g. an embedded widget).

Not a fit for human-only conversations — use `@`-mentions to address participants there. See the **Composer Selectors** story for a stateful example.

### `SuperChatConversations` (list)

The conversation switcher. Supports controlled or uncontrolled selection.

| Prop                          | Type                      | Default            | Description                                                     |
| ----------------------------- | ------------------------- | ------------------ | --------------------------------------------------------------- |
| `conversations`               | `SuperChatConversation[]` | —                  | **Required.** All conversations (host-owned).                   |
| `activeConversationId`        | `string`                  | —                  | Controlled active conversation id.                              |
| `defaultActiveConversationId` | `string`                  | first conversation | Uncontrolled initial active id.                                 |
| `className`                   | `string`                  | —                  | Extra classes on the root.                                      |
| `onConversationOpened`        | `(conversation) => void`  | —                  | Fired when a conversation is selected.                          |
| `onNewConversation`           | `() => void`              | —                  | Shows a "+" button when provided.                               |
| `listFooter`                  | `ReactNode`               | —                  | Content after the last conversation, inside the scrolling list. |

---

## Conversation media

See [From conversation to playback](#from-conversation-to-playback) for the
component hierarchy and an interactive example.

A message's pictures, clips and recordings are `media` records
(`SuperChatMediaAttachment`) and its documents are `files`
(`SuperChatFileAttachment`). You upload what the composer hands you and write
these records; SuperChat never turns Markdown links into attachments.

**In the thread.** The text sits in the bubble and the attachments follow as
tiles on the author's side, as in a messaging app; a message that is only
attachments has no bubble. Two or more pictures share one gallery tile (four or
more fill a 2×2 grid whose last cell shows how many more, "+N"), a lone picture
keeps its own shape, and audio plays in its tile. `files` are one list under
the media, each row opening its document in a new tab. Every card fits
`mediaMaxSize`; `renderMessageMedia` draws your own card for an attachment.

**Sending.** Await the upload in `onMessageSent`: the send button stays busy,
and if the promise rejects the text and files go back into the composer. To
show the message while it uploads, give it `status: 'pending'` and `progress`
(0–1): its tiles dim and "Sending… 45%" shows under them.

**The media view.** Opening a photo or video replaces the thread with the
conversation's media, every picture and clip in time order, starting at the
one chosen. The message box stays below the media so people can reply while
they watch. **Back to conversation** (or Escape) returns them to where they
were reading. Links in a caption are tappable, as in the thread.
Documents never appear there. Use `view` / `onViewChange` to drive it from your
own navigation.

`mediaFeedProps={{ layout: 'overlay' }}` makes the view dark and immersive,
with Back over the clip's corner. On a phone the panel then covers the whole
screen above the message box. Mount `useKeyboardInset()` (from `@mieweb/ui`)
once in your app shell so the panel fits above the iOS keyboard.

---

## Editing messages

`SuperChat`/`SuperChatInbox` are controlled — the host owns `thread` state — so
editing is opt-in: provide `onMessageEdited` and the local user's own plain-text
messages (matched by `currentParticipantId`) offer **Edit message** from the
⋯ menu beside the message (editable messages also offer Copy, so the two
collapse into that menu — see [Copying messages](#copying-messages)). Saving
calls back with the message id and new text. Use `applyMessageEdit` to save
the previous text in `revisions` and keep the original send time.
The editor also lists the message's attachments, each with a **Remove** button.
A removed one leaves the tiles while editing and Cancel brings it back; on save
the callback's `removedMedia` / `removedFiles` are the ids the author took off,
for you to drop from `media` / `files` (a removal alone can be saved). The
text can be cleared while attachments stay (the callback gets `''`); an edit
that would leave nothing can't be saved.

A message's `label` (Markdown, such as its team or plan) shows small under it.
It isn't part of the text, so editing, copying and the conversation list's
preview leave it out.

### Revision history and reply confirmation

Changing a question after someone replies can make “yes” to a trip to the store
look like agreement to get a cheeseburger. To help prevent bait-and-switch
gaslighting, SuperChat shows what the author actually answered.
Open **(edited)** for the original, earlier versions and current text with
local dates and times. Tap the history icon or the reply's timestamp to
open **Review changes** and compare the wording in effect when the reply
was sent with the wording now. Try both participants in
[Revision History — Prevent Bait-and-Switch Gaslighting](https://ui.mieweb.org/?path=/story/superchat-superchat-panel--revision-history).

In [Group Chat — Prevent Bait-and-Switch Gaslighting](https://ui.mieweb.org/?path=/story/superchat-superchat-panel--four-person-edit),
choose **Show edit** after three people answer Alex’s coffee invitation. Then
choose **Show late reply**. Riley first opens the thread after the edit and
misunderstands Sam’s “Absolutely, I’m in!” Riley’s reply has no outline because
it came after Alex’s edit. Choose **Show reactions**. When Sam corrects the
answer, Riley’s reply gets an outline. Tap its timestamp to compare Sam’s
original answer with the correction. Maya reconfirms her refusal, while
Jordan’s separate clarification leaves the earlier offer flagged.

The simulation starts at 9:15 AM local time and advances one minute for each
message, edit or confirmation, including actions you take between steps.

SuperChat outlines replies sent after the original message and before its edit.
The dashed outline and history icon signal a possible change in meaning.
**Review changes** explains why the reply is flagged. The thread has no
explicit reply targets, so this applies to all sent messages in that interval.
Authors have three ways to respond.

- Tap the **Reconfirm** checkmark beside a reply. The label fits beside
  short replies and collapses to the checkmark when space is tight.
  For [replies with only a photo or file](https://ui.mieweb.org/?path=/story/superchat-inbox--reconfirming-attachments),
  the checkmark sits beside the attachment so you can open either one independently.
  **Review changes** also offers **Reconfirm reply**.
- With two or more eligible replies, choose **Reconfirm all** in the header.
  The count covers the author's own flagged replies in the loaded conversation,
  including offscreen replies. Open drafts are excluded. With custom header
  actions, look for the double checkmark and count. When the header is hidden,
  the same control sits beside the composer input.
- Edit and save the reply. Saving a change confirms the new wording against
  the earlier versions visible when the editor opened. Cancel leaves its status
  unchanged. An edit arriving during drafting or saving still needs confirmation.

After confirmation, everyone sees a check beside the timestamp. Tap the
timestamp to see when the author reconfirmed. A new edit flags replies again,
including later messages that may have answered a reply the author just corrected.

This example keeps the thread in React state.

```tsx
import { SuperChat, applyMessageEdit } from '@mieweb/ui/components/SuperChat';

<SuperChat
  conversation={conversation}
  currentParticipantId="u1"
  onMessageEdited={(id, text, meta) => {
    const time = new Date().toISOString();
    setConversation((prev) => ({
      ...prev,
      thread: prev.thread.map((m) =>
        m.id === id ? applyMessageEdit(m, text, time, meta) : m
      ),
    }));
  }}
  onMessageReconfirmed={(id, { replyVersion, edits }) => {
    const time = new Date().toISOString();
    setConversation((prev) => ({
      ...prev,
      thread: prev.thread.map((m) =>
        m.id === id ? { ...m, reconfirmation: { replyVersion, edits, time } } : m
      ),
    }));
  }}
/>
```

For a shared conversation, persist the following data in your application
and return the updated thread to every reader.

- Keep `time` as the send time. Assign a distinct, increasing `editedAt`
  per message using a server timestamp (ISO 8601 or `Date`, millisecond
  precision). Store previous `{ text, time }` versions oldest first, with
  the time each became current. History shows plain source text. Removed
  attachments stay removed. Older records with only `editedAt` show that
  the original is unavailable.
- Pass the full edit metadata to `applyMessageEdit`. For affected replies it
  includes `reconfirmEdits`. The helper uses the new edit time for both the
  reply version and the confirmation time. This save uses only `onMessageEdited`.
- **Reconfirm all** calls `onMessageReconfirmed` once per eligible reply with
  the same conversation snapshot. Merge each result into the latest state
  as in the example. Reject the promise for a failed save so the author can
  retry it. Successful replies keep their confirmations.
- Check the author's identity and versions atomically on the server. Save
  `replyVersion` (the reply's edit or send time) and the supplied `edits`
  array of `{ messageId, editedAt }` with the confirmation time. The warning
  remains until the host supplies a matching confirmation.
- Give the panel all relevant earlier messages in `thread`. Windowed
  rendering uses the entire supplied thread. An edit outside a page of
  loaded messages cannot be inferred from that page alone.
- `readOnly` allows inspection and disables all changes. Omitting
  `onMessageReconfirmed` hides the confirmation buttons. Omitting
  `onMessageEdited` disables editing. The editor accepts the author's own text or attachments
  after streaming finishes. **Enter** adds a line, **Ctrl/Cmd+Enter** or
  **Save** saves, and **Escape** cancels.

---

## Copying messages

Every content message exposes a **Copy** affordance beside its bubble, on the
outer side (by the avatar), that appears on hover/focus. When Copy
is the message's only action it shows as a clipboard icon that opens a small menu
of formats (⌘/Ctrl-click skips the menu and copies in the default format); when
the message also offers Edit, both collapse into its ⋯ menu, where the
**Copy as** submenu holds the same choices. On long messages the ⋯ sticks to the
bottom of the view so the actions stay reachable while you scroll.

| Option                 | Writes                                                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Copy as rich text**  | _Both_ rich text (`text/html`) and Markdown (`text/plain`) in one clipboard write — the paste target decides which it takes |
| **Copy as Markdown**   | The raw Markdown source as plain text                                                                                       |
| **Copy as plain text** | The rendered text with all formatting stripped                                                                              |

The primary **Copy as rich text** is the "smart" default: paste into a rich editor
(Word, Google Docs, email) and you get formatting; paste into a code editor or
terminal and you get Markdown. No host wiring is required — the copy control is
always available.

> Copying uses the async Clipboard API (`navigator.clipboard.write`), which requires
> a secure context (HTTPS or `localhost`). On older browsers it falls back to a
> plain-text `writeText`.

Reasoning (`thinking` blocks) is not part of the answer, so every copy format
leaves it out.

---

## Tool calls & thinking

A message's `content` blocks reuse the AI module's displays, so an agent turn
looks the same in `SuperChat` as in `AIChat`.

**Tool calls.** By default each `tool_use` block renders as its own
`MCPToolCallDisplay` pill. Pass `toolCallGroup` (on `SuperChat` or
`SuperChatInbox`, the same `MCPToolCallGroupOptions` `AIChat` takes) and each run
of consecutive `tool_use` blocks renders as one `MCPToolCallGroup`: a "Running N
tools" / "Used N tools" header over a compact row per call. Calls with status
`'awaiting-approval'` show an **Allow once** button joined to a menu with
**Allow this tool for this chat** and, when you pass `onApproveAll`, **Allow all
tools for this chat**, plus **Deny**, all wired to your callbacks. The host
records and enforces each grant. The group collapses itself once every call has
settled, while calls that still need the user, or failed, stay listed.

```tsx
<SuperChatInbox
  conversations={conversations}
  currentParticipantId="u1"
  toolCallGroup={{
    // `always` is false for "Allow once" and true for "Allow this tool for this
    // chat". Return a promise to show a busy row.
    onApprove: (call, { always }) => approveTool(call.id, always),
    onApproveAll: (call) => approveAllTools(call.id), // optional
    onDeny: (call) => denyTool(call.id),
    labels: { deny: 'Block' }, // optional overrides
  }}
/>
```

The host owns the calls: update each `toolCall.status` (e.g. to `'running'`,
then `'success'` or `'denied'`) in the conversation to move the group along. The
callbacks are read when a button is pressed, so an inline object doesn't
re-render every message; keep `labels` stable (`useMemo` or a module constant).

**Thinking.** `thinking` blocks render as the AI module's collapsible reasoning
pill, visually distinct from the answer. It stays open with a "Thinking" label
while it is the newest thing in a streaming message, and folds to "Thought for
Ns" as soon as anything renders after it — the answer text, a tool call — or the
message stops streaming. Finished messages show it collapsed; the user can
always expand it. An explicit `collapsed` on the block sets its starting state.

---

## Message footer

`renderMessageFooter` renders your own controls under each message, for
people and agents alike — feedback, version arrows, a model badge, edit with
branching, "Continue". It is SuperChat's counterpart of `AIChat`'s
`renderMessageFooter` (`AIRenderMessageFooter`), with the multi-participant
context as a second argument:

```ts
type SuperChatRenderMessageFooter = (
  message: SuperChatMessage,
  context: {
    conversation: SuperChatConversation;
    participant?: Participant; // the author, if in `participants`
    isSelf: boolean; // written by `currentParticipantId`
    streaming: boolean; // `message.status === 'streaming'`
  }
) => React.ReactNode;
```

```tsx
<SuperChatInbox
  conversations={conversations}
  currentParticipantId="u1"
  renderMessageFooter={(message, { participant, streaming }) =>
    participant?.kind === 'agent' && !streaming ? (
      <FeedbackButtons messageId={message.id} />
    ) : null
  }
/>
```

- Return `null` or `false` for no footer. System notices and reference chips get
  none.
- The footer is the last thing under the message (after its attachments and
  label), on the author's side, outside the copied content. The built-in
  Copy/Edit actions stay beside the bubble either way.
- Works in plain and `virtualized` threads.
- An inline renderer is fine: footers re-render with every SuperChat render (so
  they always reflect your state), but the memoized message bodies — and their
  Markdown — do not. Keep the footer itself cheap.

---

## Attaching files

Paste a file into the composer (⌘V / Ctrl+V from a screenshot or copied file),
or drag it onto the composer card, and it appears as a removable chip above the
input. You can also open the **+** menu ("Add to message") and choose **Attach
files** to pick files from disk (multiple selection supported). Images show a
thumbnail; other files show a type icon with the file name. A draft can be sent
with attachments only (no text required). The composer refuses a file over
`maxFileSize` (25 MB by default), a type it doesn't accept, or more than 10
files, and reports each through `onComposerError` so you can say why.

### Supported types

Out of the box the composer accepts **images, video, audio, and PDFs**. Restrict
the allowed categories with `acceptedFileTypes` (on `SuperChat` or `SuperChatInbox`):

```tsx
// images only
<SuperChat acceptedFileTypes={['image']} ... />

// images + PDFs
<SuperChat acceptedFileTypes={['image', 'pdf']} ... />
```

| `AttachmentKind` | Accepts                                                        |
| ---------------- | -------------------------------------------------------------- |
| `image`          | JPEG, PNG, GIF, WebP and AVIF: the formats every browser shows |
| `video`          | `video/*`                                                      |
| `audio`          | `audio/*`                                                      |
| `pdf`            | `application/pdf`                                              |
| `document`       | Word, Excel, plain text and CSV (not on by default)            |

The chosen types drive the file picker's `accept` filter and which pasted or
dragged-and-dropped files are accepted; anything else is refused. A HEIC photo
is refused, and an iPhone's picker converts one to JPEG first.

Because SuperChat is **controlled**, the component never mutates the thread itself —
attached files are surfaced to the host through `onMessageSent` so it can embed,
upload, or persist them however it likes. To show them as tiles and in the
media view, upload them and write `media` / `files` records (see
[Conversation media](#conversation-media)); the example below embeds them in
the text instead:

```tsx
onMessageSent={(text, { conversation, mentions, attachments }) => {
  // attachments: { id, name, type, dataUrl, file }[]
  const images = attachments
    .filter((a) => a.type.startsWith('image/'))
    .map((a) => `![${a.name}](${a.dataUrl})`)
    .join('\n\n');
  appendMessage(conversation.id, {
    id: crypto.randomUUID(),
    participantId: 'me',
    text: [text, images].filter(Boolean).join('\n\n'),
    time: new Date().toISOString(),
  });
}}
```

Each `ComposerAttachment` carries a base64 `dataUrl`. To render inline `data:` (or
`blob:`) image sources, include `createImagePlugin()` — it extends the
`rehype-sanitize` allow-list to permit those protocols on `<img src>` (safe, since
scripts inside an SVG loaded via `src` do not execute). For production you'll
typically upload the file and swap in the hosted URL instead of the `data:` URL.

To upload, send each attachment's `file` — the `File` as picked — rather than
decoding `dataUrl`. A host that only uploads can set `attachmentDataUrls={false}`
to skip the base64 read altogether (`dataUrl` is then empty): base64 makes a file a
third larger again in memory, and past a few hundred MB it is more than a browser
string can hold, so large videos need it off. Raise the cap with `maxFileSize`, which also takes a function, e.g.
`(file) => (file.type.startsWith('video/') ? 500 : 25) * 1024 * 1024`.

To upload each file **as soon as it's attached**, pass
`composerProps.uploadAttachment(file, { signal, onProgress })`. The composer
starts it on attach and shows its progress on the tile, aborts `signal` when
the tile is removed, offers Retry when it fails, and calls
`composerProps.discardAttachment(result, file)` for a finished upload taken off
before sending. Send stays enabled: pressed while files upload, it waits for
them, then `onMessageSent` gets each attachment's `result`; nothing to upload
at send. If the send fails, the files go back as uploaded. The same lifecycle
is exported as `useAttachmentUploads` for composers of your own, and its
screen-reader announcements as `UploadAnnouncer`. Pair it with a per-file `maxFileSize`.

### Rendering video / audio / PDF inline

Add `createAttachmentPlugin()` to render non-image attachments (video, audio, PDF,
or a generic download chip) **inline** in the thread. It reads a fenced
` ```superchat-attachment ` block whose body is a small JSON descriptor — build it
with the `attachmentMarkdown()` helper:

```tsx
import {
  createAttachmentPlugin,
  attachmentMarkdown,
  attachmentCache,
} from '@mieweb/ui/components/SuperChat/plugins';

// renderPlugins={[createAttachmentPlugin(), /* … */]}

onMessageSent={(text, { conversation, attachments }) => {
  const blocks = attachments
    .filter((a) => !a.type.startsWith('image/'))
    .map((a) => {
      // Cache the bytes once so the media renders offline next session.
      void attachmentCache.put({
        id: a.id,
        name: a.name,
        type: a.type,
        dataUrl: a.dataUrl,
      });
      // Embed only the id (+ an inline src fallback) — keeps the thread small.
      return attachmentMarkdown({ id: a.id, type: a.type, name: a.name, src: a.dataUrl });
    });
  appendMessage(conversation.id, {
    id: crypto.randomUUID(),
    participantId: 'me',
    text: [text, ...blocks].filter(Boolean).join('\n\n'),
    time: new Date().toISOString(),
  });
}}
```

The descriptor accepts `{ id?, type, name, src? }`. At render time the plugin
resolves a `blob:` URL from the cache by `id`; if the cache is empty it falls back
to the inline `src` (and opportunistically persists it for next time). Provide at
least an `id` **or** a `src`.

### Offline cache (IndexedDB)

`attachmentCache` is a tiny IndexedDB-backed blob store keyed by attachment **id**.
Persist bytes once (e.g. on send) and the attachment plugin serves them from the
cache on later renders — so media keeps working offline without storing base64 in
your conversation records.

```tsx
import { attachmentCache } from '@mieweb/ui/components/SuperChat/plugins';

await attachmentCache.put({ id, name, type, dataUrl }); // or { ..., blob }
const url = await attachmentCache.getObjectURL(id); // blob: URL (revoke when done)
const entry = await attachmentCache.get(id); // { blob, type, name, size, … }
await attachmentCache.delete(id);
await attachmentCache.clear();
```

For React, `useAttachmentUrl(id, fallbackSrc?)` returns `{ url, status }` and revokes
the object URL automatically on unmount. Everything degrades gracefully: without
IndexedDB (SSR, private mode) the methods become no-ops and callers fall back to any
inline `src`.

The cache is bounded — once the total exceeds the budget (default **100 MB**) the
least-recently-used entries are evicted on the next `put`. Tune or disable it:

```tsx
attachmentCache.configure({ maxBytes: 250 * 1024 * 1024 }); // 250 MB
attachmentCache.configure({ maxBytes: Infinity }); // never evict
const bytes = await attachmentCache.usage(); // current total
```

---

## Link previews

Try [Link Preview Choices](https://ui.mieweb.org/?path=/story/superchat-superchat-panel--link-preview-choices).
Paste `https://www.enterprisehealth.com`, choose the presentation in the composer and send.
The demo uses a local copy of the thumbnail that mxchat generated from the
[Enterprise Health homepage](https://www.enterprisehealth.com/).
In [Link Previews](https://ui.mieweb.org/?path=/story/superchat-superchat-panel--link-previews),
edit the last message and remove the arrival guide to see the next link take its place.

Use a preview to help readers decide whether to open a webpage. For a person
or ticket your app recognizes, use the [References plugin](https://ui.mieweb.org/?path=/story/superchat-superchat-panel--references)
to show a [ReferenceChip](https://ui.mieweb.org/?path=/docs/editors-referencechip--docs) inline.

Pass a stable `resolveLinkPreview` to [SuperChat](https://ui.mieweb.org/?path=/docs/superchat-superchat-panel--docs)
or [SuperChatInbox](https://ui.mieweb.org/?path=/docs/superchat-inbox--docs) to opt in.
The composer shows the choice when a link is in the draft. Typing makes no preview request.

| Choice   | Persist as `linkPreviewMode` | What the reader sees                                                           |
| -------- | ---------------------------- | ------------------------------------------------------------------------------ |
| URL only | `url`                        | Original link. SuperChat skips the resolver.                                   |
| Text     | `text`                       | Title, actual hostname and optional site and description. This is the default. |
| Image    | `image`                      | Text card with a host-supplied thumbnail when available.                       |

Save `meta.linkPreviewMode` from `onMessageSent(text, meta)` on the new
`SuperChatMessage`, including an explicit `url`. Preserve it through edits and
reloads. Each new draft starts in Text mode. The composer select uses
`data-slot="superchat-link-preview-mode"` and the optional card image uses
`data-slot="superchat-link-preview-image"`. Localize the control through
`messageLabels.linkPreview`, `linkPreviewUrl`, `linkPreviewText` and `linkPreviewImage`.

**Enable previews only with reader consent.** A mounted message can trigger a
lookup even offscreen or while the mobile inbox shows its list. Omit the resolver
in private or encrypted rooms. Replace it when the reader or access policy changes.
The first eligible rendered link wins. The default Markdown renderer recognizes
absolute HTTP and HTTPS destinations without credentials. Custom renderers can use
`MarkdownLink` or mark eligible anchors with `data-superchat-link`. Pending, failed,
streaming and scheduled messages skip previews. Inline editing hides the card.

### Matrix and native app resolvers

The resolver receives `(url, { mode, messageId, signal })`. Return plain text
and, for Image, an optional bounded raster `Blob` and `imageAlt`. Forward the
abort signal so work stops on edits and unmount. SuperChat makes a temporary
object URL for the bytes and revokes it on cleanup. Permit `blob:` in your
`img-src` policy. The card always opens the original message URL. A missing
title, a rejected lookup or `null` leaves the original link intact.

With mxchat, the [Matrix preview endpoint](https://spec.matrix.org/latest/client-server-api/#get_matrixclientv1mediapreview_url)
returns an authenticated local media reference for an image. The host retrieves
the thumbnail from its own server using the current account. Keep the access
token out of URLs and do not load a page-supplied remote image in the browser.
The [mxchat integration guide](https://github.com/mieweb/mxchat/blob/87455ad799134c3b97b317972a42a2e5f8decc88/docs/link-previews.md)
covers the server policy and an alternative for Capacitor apps that supply
their own native resolver.

```tsx
import {
  SuperChat,
  type SuperChatLinkPreviewResolver,
} from '@mieweb/ui/components/SuperChat';

// appPreviews owns the approved destinations and authenticated transport.
const preview: SuperChatLinkPreviewResolver = async (url, { mode, signal }) => {
  if (!appPreviews.allows(url)) return null;
  return appPreviews.lookup(url, { includeImage: mode === 'image', signal });
};

<SuperChat
  conversation={conversation}
  resolveLinkPreview={previewsEnabled && !encrypted ? preview : undefined}
  onMessageSent={(text, { linkPreviewMode }) =>
    sendMessage({ text, linkPreviewMode })
  }
/>;
```

---

## Rich Markdown plugins

The base ships Markdown core (GFM) with **sanitization on by default** — untrusted
agent output is run through `rehype-sanitize`. Opt into rich rendering by passing
`renderPlugins` (on `SuperChatInbox` or `SuperChat`):

```tsx
import { SuperChatInbox } from '@mieweb/ui/components/SuperChat';
import {
  createCodePlugin,
  createMathPlugin,
  createNitroTablePlugin,
} from '@mieweb/ui/components/SuperChat/plugins';
import 'katex/dist/katex.min.css'; // required by the math plugin

<SuperChatInbox
  conversations={conversations}
  renderPlugins={[
    createCodePlugin(),
    createMathPlugin(),
    createNitroTablePlugin(),
  ]}
/>;
```

| Plugin                   | Renders                                      | Optional peer dep                   |
| ------------------------ | -------------------------------------------- | ----------------------------------- |
| `createCodePlugin`       | Syntax-highlighted code blocks (with copy)   | `rehype-highlight` / `highlight.js` |
| `createMathPlugin`       | KaTeX math (`$…$`, `$$…$$`)                  | `rehype-katex` / `katex`            |
| `createGenUIPlugin`      | Interactive widgets from ` ```genui ` blocks | — (you register widgets)            |
| `createMermaidPlugin`    | Mermaid diagrams                             | `mermaid`                           |
| `createImagePlugin`      | Images with click-to-zoom lightbox           | —                                   |
| `createNitroTablePlugin` | Tables rendered via NITRO DataVis            | `datavis`                           |

See [MAINTAINERS.md](MAINTAINERS.md#render-plugin-contract-read-before-adding-a-plugin)
for the plugin contract and sanitization rules.

---

## Accessibility

SuperChat ships with assistive-tech support built in:

- **Landmarks & names** — the conversations list is a labelled `complementary`
  region (`Conversations`), the panel is a `section` labelled by the conversation
  title, and the participant face-pile is a labelled `group`.
- **Live message log** — the thread is `role="log"` with `aria-live="polite"`, so
  screen readers announce new messages. It is keyboard-focusable for scrolling.
- **Per-message context** — each message is an `article` named with its author and time, including the day when a floating date is available.
- **Mention combobox** — the composer is an `aria-autocomplete="list"` combobox
  wired to a `listbox` via `aria-controls` / `aria-activedescendant`. Keyboard:
  `↑`/`↓` move, `Enter`/`Tab` accept, `Esc` dismisses; `Enter` (no `Shift`) sends.
- **Active conversation** — marked with `aria-current` in the list.
- **Jump to bottom** — the floating ↓ button is labelled `Scroll to bottom`
  (or `New messages — scroll to bottom` when unseen messages arrived below) and
  shows a visible focus ring; because the log is `aria-live`, arriving messages
  are announced even while the user reads earlier history.

When supplying `trustedContent` or custom plugins, you remain responsible for the
safety of any HTML those plugins allow through the sanitizer.

---

## Scrolling & streaming

The thread pins to the newest message **only while the user is at the bottom**
(within ~100px). The moment they scroll up to read, their position is
preserved exactly — streamed tokens and newly arriving messages never yank the
view down. **Streaming replies never push the view either**: when a message
with `status: 'streaming'` appends, its first line is revealed (if the reader
was at the bottom) and the scroll then holds while tokens grow the reply below
the fold. A reply that finishes above the fold resumes normal pinning; one
that ran past it leaves the reader in place with the jump-to-bottom button
upgraded to its “New messages” hint.

While scrolled up, a floating **jump-to-bottom** button
(`data-slot="superchat-jump-to-bottom"`) appears over the thread. If messages
arrive in the meantime it gains a **“New messages”** hint. Activating it
scrolls to the newest message and resumes pinning. Switching conversations
always re-anchors to the newest message. `order="desc"` (feed-style) threads
keep their top anchor and skip the affordance.

**Sending a message opens an anchored turn** (the ChatGPT/Claude UX): the
freshly sent bubble scrolls to the **top** of the viewport and the reply
streams into reserved space below it (`data-slot="superchat-turn"`, sized to
one viewport). While the reader digests the response the view stays put — even
as the reply grows past the fold; a jump-to-bottom press or scrolling to the
bottom by hand resumes normal pinning. In `virtualized` mode the virtualizer
owns row layout, so own sends fall back to pinning to the bottom there.

Pinning survives container resizes too (an on-screen keyboard appearing, the
composer growing): a `ResizeObserver` on the thread and its content re-pins
while the user is at the bottom. The behavior is reusable outside SuperChat
via the exported hook:

```tsx
import { useStickToBottom } from '@mieweb/ui';

const {
  containerRef,
  contentRef,
  isAtBottom,
  scrollToBottom,
  anchorToTurnStart, // scroll a fresh turn to the viewport top, pause following
  followIfPinned, // scroll to bottom only while actually following
  stopFollowing, // hold position (incoming stream fills below the fold)
} = useStickToBottom();
```

---

## Performance & long conversations

By default the thread renders **every** message in `thread`. Each row is wrapped
in `React.memo`, so appending a message only renders the new row — existing rows
are not re-rendered and their Markdown is not re-parsed, as long as you keep
message objects referentially stable (don't recreate them on every render).
`mediaLabels` can be written inline: a new object with the same values isn't a
change. A function inside it is compared by identity, so define those once.

For long histories (hundreds to thousands of messages), set **`virtualized`** to
window the thread: only the rows near the viewport are mounted (with dynamic
height measurement), so first render, memory, and Markdown parse cost are bounded
by what's on screen rather than by the total history length. Scroll anchoring
works the same in both modes — see [Scrolling & streaming](#scrolling--streaming).
A freshly opened virtualized thread is held at its end for a moment while its
rows are measured (pictures and clips come out taller than estimated); any
input from the reader, or a jump up such as to a linked post, lets go sooner.

```tsx
<SuperChat conversation={conversation} virtualized order="asc" />
```

Virtualization composes with the patterns below — use either or both:

- Keep the most recent ~50–100 messages in `thread`; load older messages on
  scroll-up (windowed history).
- Use `order="desc"` (newest-first, feed style) so the freshest content is at
  the top and older messages trail off-screen.

These keep first render and memory bounded regardless of total history size.

---

## Related chat surfaces

`@mieweb/ui` has several chat-adjacent modules. Pick by use case:

| Module             | Import                                                              | Best for                                                                                                       | Participants                       | Markdown                               |
| ------------------ | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------- | -------------------------------------- |
| **SuperChat**      | `@mieweb/ui/components/SuperChat`                                   | Multi-agent + multi-human conversations with rich, pluggable rendering                                         | Many humans **and** many agents    | Pluggable pipeline (code/math/genui/…) |
| **AI**             | [`@mieweb/ui` AI module](../AI/MAINTAINERS.md)                      | 1 user ↔ 1 assistant chat with MCP tool-call visualization (`AIChat`, `AIChatModal`, `FloatingAIChat`)         | `user` / `assistant`               | Via the `renderTextContent` seam       |
| **Messaging**      | [`@mieweb/ui` Messaging module](../Messaging/index.ts)              | Human-to-human messaging UI primitives (`MessageList`, `MessageBubble`, `MessageThread`, `ConversationHeader`) | Humans                             | Plain text / attachments               |
| **chat-component** | [`mieweb/chat-component`](https://github.com/mieweb/chat-component) | Standalone, self-contained UMD chat widget for non-React / Blaze hosts                                         | `external` / `internal` / `system` | Limited                                |

**How they relate:**

- SuperChat **composes the AI module** — it reuses the AI module's
  `renderTextContent` render seam and `MCPToolCallDisplay`, and generalizes the
  AI module's `user`/`assistant` roles (and chat-component's
  `external`/`internal`/`system` roles) into one **participant** model.
- SuperChat preserves the **`chat-component` API shape** (conversation/thread,
  sidebar, compose, read-only, `linkBuilder`, callbacks) so migrating from the
  standalone widget is mostly a data-model remap (`senderId` → `participantId`).
- The **Messaging** module is lower-level: use it when you need bespoke
  human-to-human messaging primitives rather than a complete agent-aware surface.

If you need multiple agents, interleaved replies, or rich Markdown plugins, use
**SuperChat**. For a single assistant, the **AI** module is lighter.
