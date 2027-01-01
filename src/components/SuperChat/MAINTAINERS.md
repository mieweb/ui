# SuperChat — Maintainer Notes

> **Provider notes** — how to _change_ the SuperChat module. Consumers should read
> the [README.md](README.md) (getting started + vocabulary) and the Storybook
> autodocs (Modules › SuperChat). The design rationale lives in
> [Mission](#mission), below. General conventions live in
> [CONTRIBUTING.md](../../../CONTRIBUTING.md). This module **composes** the AI
> module — see [../AI/MAINTAINERS.md](../AI/MAINTAINERS.md).

## What's in here

| Surface                                                     | File                                                                       | Role                                                                                                                                                                                          |
| ----------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SuperChatInbox`                                            | [SuperChatInbox.tsx](SuperChatInbox.tsx)                                   | Combined surface: composes the list + panel; owns active-conversation selection (drop-in for the original monolithic component)                                                               |
| `SuperChat`                                                 | [SuperChat.tsx](SuperChat.tsx)                                             | Single-conversation **panel**: header + thread + composer (takes one `conversation`)                                                                                                          |
| `SuperChatConversations`                                    | [SuperChatConversations.tsx](SuperChatConversations.tsx)                   | Conversation **list** (sidebar); controlled/uncontrolled selection                                                                                                                            |
| shared internals                                            | [parts.tsx](parts.tsx)                                                     | Internal-only helpers + presentational pieces (`ParticipantAvatar`, `RefItemCard`, `MessageRow`, `Composer`, `sidebarItem`) shared by all three components — **not** exported from `index.ts` |
| attachment tiles                                            | [MessageMedia.tsx](MessageMedia.tsx), [MessageFiles.tsx](MessageFiles.tsx) | The built-in media card and gallery, and the documents list, drawn under a message — see [Conversation media](#conversation-media)                                                            |
| conversation media                                          | [media.ts](media.ts), [captionLinks.tsx](captionLinks.tsx)                 | Flattens a conversation's attachments into the media view's items; makes caption links tappable                                                                                               |
| `createMarkdownRenderer`                                    | [render/createMarkdownRenderer.tsx](render/createMarkdownRenderer.tsx)     | Composes render plugins → one `renderTextContent` (Markdown core)                                                                                                                             |
| render context                                              | [render/renderContext.ts](render/renderContext.ts)                         | Threads `messageId`/`streaming` into custom nodes (GenUI)                                                                                                                                     |
| code / math / genui / mermaid / image / nitro-table plugins | [plugins/](plugins)                                                        | Opt-in rich plugins (subpath entry)                                                                                                                                                           |
| types                                                       | [types.ts](types.ts)                                                       | Participant model + chat-component-compatible data model + plugin/GenUI contracts                                                                                                             |

> **Component split.** The three components share one folder and one import path
> (`@mieweb/ui/components/SuperChat`) and one tsup entry. `SuperChat` owns the
> panel-only state (`renderText` memo, thread scroll effect, `participantById`,
> `orderedThread`); `SuperChatConversations` owns the list-only state (sorting +
> selection); `SuperChatInbox` owns the shared active-conversation coordination
> and renders the other two. Data slots: `superchat-inbox` (inbox root),
> `superchat` (panel root), `superchat-conversations` (list root).

## Architecture (3 decisions, summarized)

1. **Native reimplementation** preserving the `chat-component` prop/data-model
   shape (`SuperChatConversation` / `SuperChatMessage` with `participantId`,
   `channel`, `ref`, `linkBuilder`, callbacks). No bundled React / `tw-` prefix.
2. **Participant model** (`Participant { id, kind, name, color?, … }`) unifies the
   AI module's `user`/`assistant` and chat-component's `external`/`internal`/`system`.
   The thread is append-only and **ordered by `time`**; concurrent agent replies
   interleave and are disambiguated by per-participant `color`/avatar/name.
3. **Pluggable Markdown pipeline** wired through the AI module's
   `renderTextContent` seam. **The host owns sanitization** — untrusted output is
   run through `rehype-sanitize` with an allow-list extended per plugin.

## Bundle / entry layout

- `@mieweb/ui/components/SuperChat` ships the three components (`SuperChatInbox`
  / `SuperChat` / `SuperChatConversations`) **+ Markdown core** only
  (`react-markdown` + `remark-gfm` + `rehype-sanitize`).
- `@mieweb/ui/components/SuperChat/plugins` ships `code` / `math` / `genui` /
  `mermaid` / `image` / `nitro-table`. Each rich dependency (`rehype-highlight`,
  `rehype-katex`/`katex`, `mermaid`, `datavis`/`datavis-ace`) is an **optional
  peer dependency** — not in the base bundle. tsup entries:
  `components/SuperChat/index` and `components/SuperChat/plugins/index`.
- SuperChat is intentionally **not** re-exported from the top-level `src/index.ts`
  (same pattern as `datavis` / `ag-grid`) so the main bundle stays light.

## Conversation media

`SuperChatMessage.media` contains explicit persisted `SuperChatMediaAttachment`
records. Each attachment shares the `MediaFeedMedia` source shape and has an id
unique within its message. The host uploads composer files and writes these
records; Markdown links and arbitrary metadata are never inferred as media.

`getConversationMediaItems` sorts messages chronologically and flattens their
attachments while retaining the original message, attachment and participant
objects. A JSON-encoded tuple of conversation, message and attachment ids is
the feed id. Keep this identity when adding actions: one taken on a media item
targets the original conversation message, rather than a second media store.

`SuperChat` and `SuperChatInbox` keep the ordinary thread as the default view.
`view`/`onViewChange` support host-controlled navigation; `defaultView` starts an
uncontrolled panel in either `thread` or `media`. The media view composes
`MediaFeed`; `mediaFeedProps` exposes its behavior, labels and render slots while
reserving the conversation's items and accessors. `mediaLabels` localizes the
return control and inline attachment actions; the named forms
(`openMediaNamed`, `playMediaNamed`) default to `openMedia` / `playMedia` plus
the name, so a host that only translated those keeps them. The media view takes the
thread's place in the panel (the thread unmounts). The header and composer
remain mounted in both views, the composer below the media (the header hides
on a phone in the overlay layout), and the composer keeps its existing
send/restore contract.

Playing an inline attachment opens the same attachment in the feed. The thread
has no header view toggle; a Back to conversation control sits above the feed
(`superchat-media-back`), or over its corner in the overlay layout.
Returning restores focus to the attachment that opened the feed when it is
still mounted. Switching conversation remounts the feed so
uncontrolled selection and fullscreen state cannot leak to another conversation.
The virtualized thread forwards the same attachment action as ordinary rows.
Custom feed players must obey `renderMedia`'s `active` playback boundary.

A media item's caption (its attachment's `caption`, else the message's text)
goes through `linkifyCaption`, so its links are tappable as in the thread.
Markdown links and bare http(s) addresses become links and the rest stays as
written: the feed clamps the caption to two lines, which block Markdown would
break. A bare address leaves closing punctuation and an unbalanced `)` out.

Leaving the thread captures its reading position before unmounting its players.
Returning restores a scrolled-up reader and keeps the unseen-message hint;
incoming messages follow a previously pinned reader. An own send received while
viewing media waits to anchor its turn until the ordinary thread remounts, or
pins the newest message in a virtualized thread. Conversation/order changes
discard this snapshot and use their normal bottom/top anchor.

**A freshly opened virtualized thread settles at its end.** Its rows start at
estimated heights and are measured as they mount; a day of photos and videos
comes out far taller than guessed, and the virtualizer's corrections can stop
short of the end and look like the reader scrolling away. So for `SETTLE_MS`
(1.5 s) after opening, a `ResizeObserver` on the content re-pins to the bottom
as it grows. Any wheel, touch, key or pointer input, a jump up by more than
`READER_JUMP_SHARE` of the viewport (to a linked post, say), or a streaming
newest message ends it early.

`renderMessageMedia` replaces the built-in attachment card in the thread. The
host gets `{ message, attachment, open, launchId, maxSize }`; it must put
`launchId` on its focusable control as `data-media-launch-id`, since Back looks
that up to return focus. `open` is undefined while the message is being edited
(opening the media view would unmount the row and lose the draft), so the card
should show itself as unavailable then. A virtualized thread mounts rows a frame or two late, so the
focus return retries for up to ten frames before falling back to the thread.
Keep the slot referentially stable (`useCallback`): rows are memoized.

**One box for attachment cards: `mediaMaxSize`.** A length prop like
ChatComposer's `maxHeight` (a pixel number or any CSS length, default
`'18rem'`, which was the built-in card's `w-72` / `max-h-72`). The built-in
card is that wide with its picture at most that tall, and `renderMessageMedia`
gets it as `maxSize`, so a host card fits the same box at its clip's own shape.
Both are `max-w-full`: the same size however long the text, smaller on a narrow
screen. The box is a contract: SuperChat doesn't resize a host's card.

**Attachments are tiles, not bubble content.** As in a messaging app, a
message's text is in the bubble and its attachments follow, each its own tile
on the author's side (`superchat-message-attachment`, capped at the bubble's
85%). A message that is only attachments has no bubble. The
tile clips to the bubble's `rounded-2xl`, so every card, the host's included,
has the bubble's corners; the built-in audio card and the documents list sit on the neutral surface,
not the author's color. An edit can take tiles off (see **Labels and edits**
below).

**Pictures group; documents list.** Two or more pictures in one message
(images, GIFs, video stills: `isVisualMedia`) that the host doesn't draw share
one gallery tile (`MessageGallery`): two side by side, three as one large and
two small, four or more in a 2×2 grid whose last cell names how many more
(`mediaLabels.moreMedia`). It stands where its first picture was. Each cell
opens the media view at its own picture, using the attachment's `poster` (or
the image, or the clip's first frame). An attachment `renderMessageMedia`
draws is always its own tile, so a host's card keeps its own controls. A lone
picture is a bare tile in its own shape, clamped to 0.6–1.9 (width ÷ height)
and cropped beyond that; one that fails to load says so
(`mediaLabels.mediaUnavailable`). Audio always plays in its tile. Documents are
`message.files`, not media: one list tile (`MessageFiles`) after the media, a
row per file with its type's icon (from the extension), name, type and size,
opening in a new tab, and never in the media view.

**Sending.** An awaited `onMessageSent` keeps the send button busy; if it
rejects, the text and the files go back into the composer to try again, as
long as that conversation is still the one shown (SuperChatInbox reuses the
panel), and the error is rethrown so `onComposerError` hears
`reason: 'send-failed'`. `isSending` is kept per conversation, as a set of
the ones with a send pending, so sends in two conversations can overlap. A
host that shows the message while it uploads gives it `status: 'pending'` and
`progress` (0–1): its tiles dim and "Sending… 45%" shows under them
(`mediaLabels.sending` and `sendingProgress(percent)`; only "Sending…" is a
live region, and the percent is `aria-live="off"` inside the thread's polite
log, so it doesn't re-announce on every step). The composer refuses a file over `maxFileSize`
(25 MB by default), a type outside `acceptedFileTypes`, or an 11th file, and
tells the host through `onComposerError`. `image` accepts the formats every
browser shows (JPEG, PNG, GIF, WebP, AVIF), so a HEIC photo is refused, and an
iPhone's picker converts one to JPEG; `document` adds Word, Excel, text and
CSV files.

**Labels and edits.** `message.label` is the host's line about a message (a
team, a plan, a ticket link), rendered small under it, after its attachments,
through the same Markdown renderer; it never enters the edit draft, the copy
text or the preview. Editing lists the message's attachments
(`superchat-message-editor-attachments`) with a Remove button each; removed
ones leave the tiles while editing, Cancel restores them, and
`onMessageEdited` gets `removedMedia` / `removedFiles` (Save is enabled by a
removal alone). The host drops those ids from `media` / `files`. The text
saved is the trimmed draft, so clearing it is an edit while attachments stay;
Save is disabled when the edit would leave neither text nor an attachment.

**Revision history.** [revisions.ts](revisions.ts) snapshots previous text
on host saves and identifies replies affected by earlier edits. Compute these
relationships once in send order, before reversing or windowing the rows.
Ordinary and virtualized threads share `renderMessageRow`.
[useReplyConfirmations.ts](useReplyConfirmations.ts) shares eligibility
and pending saves across the row, dialog and bulk action. The bulk count
excludes open editors. Each editor captures `reconfirmEdits` when it opens
so saving an edit cannot acknowledge a later change.
[RevisionDialog.tsx](RevisionDialog.tsx)
lives outside the window and compares the version in effect at reply time
with each source's current text. Historical text must stay outside the copy
target and the plugin pipeline. A live edit invalidates an open review.
An acknowledged version is identified by message id and edit timestamp,
so an old save arriving late cannot acknowledge newer wording.
See [the host contract](README.md#revision-history-and-reply-confirmation).

**Previews.** The conversation list previews the last message as plain text
(markdown stripped) or, with no text, by what it carries
(`mediaLabels.attachmentsPreview`: "Photo", "2 photos", a file's name).

### Overlay media view (`mediaFeedProps.layout: 'overlay'`)

Opt-in; without it the media view is the stacked feed under a labelled Back.

- **Phones get the whole screen, message box included.** With the overlay
  media view open, `PHONE_FULLSCREEN` makes the whole panel (the `section`)
  `fixed` and `z-50` under 40rem wide, or under 30rem tall and sideways (a
  phone on its side, not a short laptop window), with safe-area padding on
  every side (`--mieweb-safe-area-*`; `Modal` has top and bottom). The header
  hides (`PHONE_HIDDEN`), the media view fills the space, and the composer
  stays at the bottom, so viewers can reply while they watch. The insets are
  physical edges, hence the `rtl-ignore` lines. `PHONE_QUERY` must match these
  classes: `useMediaQuery` reads it for the modal behaviour.
- **It fits the visible viewport, not the layout one.** iOS doesn't shrink the
  page for the keyboard, so the panel's height and top come from
  `useKeyboardInset()`'s `--mieweb-visual-viewport-height` and
  `--mieweb-visual-viewport-offset-top` (falling back to `100dvh` and `0`).
  The host mounts that hook; the docs say so. The offset is `top`, not a
  transform: `Modal` isn't portaled, and a transform would trap its `fixed`
  children. With the `native` source those variables stay unset, and the host
  pads the composer by `--mieweb-keyboard-inset`, as ChatComposer's notes
  describe.
- **Covering means modal.** While it covers the screen the panel is a
  `role="dialog"` with `aria-modal`, and `useFocusTrap` keeps Tab inside it
  (media and composer) without moving focus, since SuperChat focuses the
  chosen item. Its stops include popups its controls open elsewhere (a
  composer menu portaled to the body), through `aria-controls`. Escape goes
  back (in every layout and on every screen, whenever the media view is open)
  unless one of the panel's own layers is open: a visible dialog inside
  it (the feed's viewer) or a popup one of its controls opened. The
  library's overlays don't cancel Escape, so it checks for them instead;
  widgets elsewhere on the page don't count. The panel hears the key on its
  way out (React `onKeyDown`, after its own layers) and stops it there, since
  a Modal or Sheet around the panel closes on any Escape that reaches the
  document; with focus on the body, a document listener goes back instead.
  `position: fixed` inside a transformed ancestor (a Motion sheet) won't cover
  the screen; hosts that need that should render SuperChat outside it.
- **Dark by scoping**, like MediaFeed's overlay: `data-theme="dark"`.
- **Back sits over the clip's top corner**, which the feed's overlay leaves
  free (its details sit at the foot). The immersive viewer is off unless the host sets
  `allowFullscreen`; the player's own full screen covers that need.
- **One tree for both layouts.** The feed sits in the same place whether or
  not the overlay is on, so a host that switches `layout` (by screen size, say)
  keeps the feed and its selection. The player itself re-creates its `<video>`
  for the other controls style; the feed restores the position.

### Picture in picture (both layouts)

While a video from the media view is in picture in picture, the view stays
mounted but `hidden` after Back, because the browser closes the window when its
video leaves the page. The browser's own controls can float a clip too, so this
applies to the stacked layout as well. `checkFloating` asks the browser on
every PiP event and render, rather than trusting event order, so a removed
message or conversation change lets the view go.

## Render plugin contract (read before adding a plugin)

A `SuperChatRenderPlugin` contributes `remarkPlugins`, `rehypePlugins`,
`components` (node → React), `widgets` (GenUI), and a `sanitizeSchema` fragment.
The composer:

- always prepends `remark-gfm`;
- appends `rehype-sanitize` **last** (after highlight/katex) so their classNames
  exist to be allow-listed — order matters, don't reshuffle;
- merges each plugin's `sanitizeSchema` (tagNames union, per-tag attribute concat).

**Gotchas**

- The base schema broadens `className` on `code`/`pre`/`span`/`div` so `.hljs-*`
  syntax tokens survive. If you tighten this you will strip highlight colors.
- The math plugin must allow KaTeX's HTML+MathML tags — see `KATEX_TAGS`.
- Consumers of the math plugin must import `katex/dist/katex.min.css` themselves.

## GenUI widgets

- Wire format is a **fenced ```genui JSON block**, not inline. A small rehype
  transformer rewrites `<pre><code class="language-genui">` → `<genui-widget>…</genui-widget>`
  (payload as a text child) _before_ sanitize (the tag is allow-listed), which
  avoids `pre`/`code` component-override conflicts with the code plugin.
- Widgets are **host-registered, lazy, schema-validated**. Unknown widget →
  inert code-block fallback (never arbitrary HTML).
- Prefetch is split: **component (code)** may load while streaming per policy
  (`eager`/`visible`/`idle`); **data** validation/prefetch runs only once the
  payload parses _and_ the message has stopped streaming. **Registry policy
  overrides the wire hint.**
- Versioning: key the registry by base name; resolve `version` explicitly (do not
  bake the version into the lookup key).

## Mermaid / image / NITRO-table plugins

- **Mermaid** ([plugins/mermaid.tsx](plugins/mermaid.tsx)) — a rehype transformer
  rewrites `<pre><code class="language-mermaid">` → `<mermaid-diagram>` (source as
  a text child, like GenUI). `mermaid` is **lazy-loaded once** and initialized
  with `securityLevel: 'strict'`; the rendered SVG is injected via
  `dangerouslySetInnerHTML`, so it **bypasses `rehype-sanitize`** — strict mode is
  the trust boundary. Rendering is gated on `streaming` (partial source shows a
  pending card). Render failure → inert code-block fallback.
- **Image** ([plugins/image.tsx](plugins/image.tsx)) — overrides the `img` node
  with a click-to-zoom button that opens Messaging's `LightboxModal`. Because
  Markdown images live inside a `<p>`, the lightbox is **portaled to
  `document.body`** (don't nest the fixed overlay in the paragraph). `src`/`alt`
  are already protocol-restricted by `rehype-sanitize`.
- **NITRO table** ([plugins/nitroTable.tsx](plugins/nitroTable.tsx)) — overrides
  the `table` node, parses the GFM table out of the hast `node` into
  `{ headers, rows }`, and `React.lazy`-loads the actual grid
  ([plugins/nitroTableGrid.tsx](plugins/nitroTableGrid.tsx)) so `datavis` stays
  out of the base/test path. Data is handed to `DataVisNitroSource type="http"`
  via a short-lived **object-URL** carrying the `{ typeInfo, data }` shape the
  engine expects. A `GridErrorBoundary` + `Suspense` **degrades to the themed HTML
  table** if the grid can't load. **Note:** the `datavis` submodule must be
  checked out (`git submodule update --init`) to render the real grid — without it
  the fallback HTML table is shown (the case in CI/dev when the submodule is
  absent).

## AI content blocks

`MessageContentBlocks` in [parts.tsx](parts.tsx) renders a message's `content`
with the AI module's own pieces so an agent turn matches `AIChat`:

- `tool_use` → `MCPToolCallDisplay` per call, or — with `toolCallGroup` — one
  `MCPToolCallGroup` per run of consecutive calls, keyed by the run's first call
  id (same grouping loop as `AIMessage`'s `MessageContentBlocks`).
- `thinking` → `ThinkingBlock`, exported from `AI/AIMessage.tsx` for this reuse
  (not from the AI entry). Its `streaming` flag is "still thinking": the message
  is streaming **and** nothing renders after the block, so it folds as soon as
  the answer or a tool call starts. Copy (all formats) skips it.

`SuperChat` hands rows a stable `toolCallGroup`: `onApprove`/`onApproveAll`/
`onDeny` are ref-backed wrappers, rebuilt only when a callback appears/disappears
or `labels` changes, so a host's inline options object doesn't defeat
`MessageRow`'s memo. A new `MCPToolCallGroup` callback must be forwarded here
too, or SuperChat hosts silently lose it.

## Message footer

`renderMessageFooter` reaches the rows through `MessageFooterContext`
([parts.tsx](parts.tsx)), not as a `MessageRow` prop. The context value
(`{ render, conversation }`) changes on every host render with an inline
renderer or a streamed update; only each row's small `MessageFooter` consumer
re-renders, so the memoized row — bubble, Markdown pipeline, actions — is
skipped while footers still show the host's latest state. A stable row prop
would have kept rows memoized but left footers stale until their message
changed. The provider wraps both thread paths (plain and `VirtualThread`).

## Motion

Opt-in via `@mieweb/ui/motion` — see [../../motion/MAINTAINERS.md](../../motion/MAINTAINERS.md).
Both layouts (side-by-side and the mobile master/detail switch) get the same
surfaces, since each exists in both:

| Element               | Preset | Where                                                    |
| --------------------- | ------ | -------------------------------------------------------- |
| Jump-to-bottom button | `fade` | [SuperChat.tsx](SuperChat.tsx)                           |
| Unread badge          | `pop`  | [SuperChatConversations.tsx](SuperChatConversations.tsx) |
| Message action menus  | `menu` | inherited from `Dropdown`                                |

**Deliberately not animated:**

- **Message rows entering.** Rows change parent when an own-send opens or closes
  an anchored turn (`superchat-turn`), which remounts them. Under
  `AnimatedPresence` the old copy would linger through its exit while the new
  copy entered — briefly doubling the thread height and corrupting the turn
  reserve measurement. Virtualized rows also mount on every scroll, so they
  would fade in continuously. Fixing either means restructuring the thread, not
  adding a preset.
- **The mobile list ⇄ panel switch in `SuperChatInbox`.** Both panes stay
  mounted and swap via responsive `hidden sm:flex` classes; animating that needs
  JS breakpoint tracking for a single transition.
- **Typing indicator → body.** They share the bubble; fading one out while the
  other arrives causes a layout jump inside the bubble.

## Not yet implemented (tracked against the mission)

- `shiki` upgrade path for the code plugin (currently `rehype-highlight`).

## Testing

- Stories: [SuperChat.stories.tsx](SuperChat.stories.tsx) drives the autodocs page
  (Markdown core / rich plugins / read-only).
- When adding a plugin, add a story exercising it and confirm sanitized output
  still renders.

---

## Mission

> The design rationale behind SuperChat — the _why_ behind the architecture above.
> The module is **implemented**; this section is retained as the entry point for
> maintainers and the record of decisions (including rejected alternatives).

### Goal

Bring a first-class **chat UI** into `@mieweb/ui` that:

1. Supports **multiple participants** — any mix of **multiple AI agents** and
   **multiple humans** in one conversation (not just 1 user ↔ 1 assistant).
2. Renders **rich Markdown** message content through a **plugin system**, with
   plugins for **math**, **interactive (`genui`) widgets**, **syntax-highlighted
   code**, and **tables rendered via NITRO DataVis**.

It reuses the AI module's extension seam (`renderTextContent` in
[../AI](../AI)) rather than forking the renderer, and aligns with the API contract
shape of the standalone
[`mieweb/chat-component`](https://github.com/mieweb/chat-component) repo.

### Background: what already existed

**`@mieweb/ui` AI module ([../AI](../AI)).** `AIChat`, `AIMessageDisplay`,
`AIChatModal`/`FloatingAIChat`, `MCPToolCallDisplay`. Roles: `user` / `assistant`;
content blocks `text` / `tool_use` / `tool_result` / `thinking` / `code`. The
**`renderTextContent` render-prop** is the rich-rendering seam (host owns
sanitization; plain text by default). TypeScript, React 19 peer, Tailwind 4 theme
tokens (`--mieweb-*`), CVA, tree-shakeable.

**Standalone `mieweb/chat-component`
([repo](https://github.com/mieweb/chat-component)).** JavaScript (not TS), React 19
**bundled into a self-contained UMD**, **Zustand** store, Tailwind with a `tw-`
prefix + preflight disabled + styles scoped to `.chat-component-root` (drops into
Bootstrap pages without conflicts). Multi-conversation sidebar + thread + compose;
read-only mode; export/import state; `linkBuilder`; callbacks. Data model:
`conversation { id, title, reference_id?, open, unread, lastActivity, thread[] }`;
thread items `type: 'message' | 'ref' | …` with `role: 'external' | 'internal' |
'system'`, `senderId`, `channel` (`portal|sms|voicemail|auto`), `time`, `text`;
`ref` items carry `refType` (`doc|rx|appt`) + `refId` + `title`. **Messages are
plain text today** — that gap is exactly what SuperChat fills. Its `role`/`channel`
model is **healthcare-messaging** oriented while the AI module's is **assistant**
oriented; SuperChat needs a participant model generalizing both.

### Decision 1 — Native reimplementation

**Build a native `@mieweb/ui` component that preserves the `chat-component` API
contract shape** — not a git submodule of `mieweb/chat-component`. Reimplement in
`src/components/SuperChat/` (TS, CVA, theme tokens, controlled props,
tree-shakeable), preserving the prop/data-model shape
(conversation/thread/role/channel/`linkBuilder`/callbacks) so existing consumers
migrate with minimal churn. Reuse `AIMessageDisplay` + `renderTextContent` for
message rendering.

**Why native:** native theme tokens / dark mode / brand switching / a11y / CVA /
shared TS types; one React + one Tailwind (no bundled-React / `tw-`-prefix
duplication); controlled-props model consistent with the rest of `@mieweb/ui`
(host owns state, works with any store); unifies the two role models under one
participant model (Decision 2). The cost is reimplementation — porting the
sidebar, read-only mode, export/import, search — but the standalone repo's
defining traits (self-contained UMD, bundled React, `tw-` prefix, disabled
preflight) exist to be **framework-agnostic embeddable**, the _opposite_ of a
tree-shakeable, theme-token-driven library component.

> **Rejected — submodule (`@mieweb/ui/chat` over `mieweb/chat-component`).**
> Fastest to stand up and a single source of truth, but bundles its own React 19 +
> `tw-` prefix / disabled preflight / `.chat-component-root` scoping (two React +
> two Tailwind configs in one app), can't pick up `--mieweb-*` tokens / dark mode /
> brands without rework, is JavaScript + Zustand-coupled (no shared types, store
> instead of controlled props), and adds submodule friction for a central
> component.

There is **no requirement** to share a single implementation across the standalone
UMD and `@mieweb/ui`. The rich features (Markdown, math, code, GenUI, NITRO
tables) do **not** need to ship to Bootstrap/non-React embeds — the standalone UMD
stays as-is for that use case, so no shared/headless-core split is needed.

### Decision 2 — Participant model (multi-agent / multi-human)

Generalize both role systems into a **participant** concept:
`Participant { id, kind: 'human' | 'agent' | 'system', name, avatar?, color?,
role?, status? }`. Messages reference `participantId` (replacing/augmenting the
binary `user`/`assistant` and `external`/`internal`/`system`). Map existing
models: `assistant`→agent, `user`/`external`→human, `internal`→human (staff),
`system`→system. Backwards compatible: a single-agent chat is just a
2-participant conversation; `AIChat`'s current API keeps working.

**Turn-taking / routing.** Participants address an agent with an `@`-mention; an
agent's response targets whoever last mentioned it (or a named participant). If
multiple agents respond at once, their messages **interleave in the thread by
timestamp** — no global lock, the thread is append-only and ordered by `time`.
Disambiguate concurrent/interleaved replies with per-participant `color`, avatar,
and name label. Presence/typing, agent-to-agent hand-off, and tool-call
visualization reuse the `MCPToolCall` card chrome.

### Decision 3 — Markdown + plugin rendering pipeline

Render message text via a **pluggable Markdown pipeline** wired through
`renderTextContent` (so `AIChat`/`AIMessageDisplay` stay the host, and **the host
owns sanitization** of untrusted model output). Core: `react-markdown` +
`remark-gfm`, with `rehype-sanitize` on untrusted content. Rendering is exposed as
a **plugin registry** so consumers opt into weight:

| Plugin            | Handles                                                  | Impl                                                                                 | Notes                                                              |
| ----------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| **Markdown core** | headings, lists, emphasis, links, blockquote, task lists | `react-markdown` + `remark-gfm`                                                      | always on                                                          |
| **Math**          | `$…$`, `$$…$$`, bracketed `[ a^2 + b^2 = c^2 ]`          | `remark-math` + `rehype-katex` (KaTeX)                                               | lazy-load KaTeX                                                    |
| **GenUI widgets** | fenced ` ```genui ` JSON blocks                          | `code` node interceptor → **widget registry**                                        | host-registered, lazy + schema-validated; degrades to a code block |
| **Code**          | fenced code blocks                                       | lazy `rehype-highlight` (default); `shiki` upgrade path                              | `.hljs-*` classes mapped to `--mieweb-*` tokens + copy button      |
| **Tables**        | GFM tables                                               | **NITRO DataVis** ([../DataVisNITRO/MAINTAINERS.md](../DataVisNITRO/MAINTAINERS.md)) | GFM table → NITRO grid; prefer NITRO over AGGrid                   |
| **Mermaid**       | ` ```mermaid ` fences                                    | lazy `mermaid`                                                                       |                                                                    |
| **Images**        | inline images                                            | Messaging attachment lightbox                                                        | reuse existing lightbox                                            |

The detailed plugin contract, GenUI wire format/registry, prefetch semantics, and
security model are documented in the implementation sections above
([Render plugin contract](#render-plugin-contract-read-before-adding-a-plugin),
[GenUI widgets](#genui-widgets),
[Mermaid / image / NITRO-table plugins](#mermaid--image--nitro-table-plugins)).
`SuperChat`/`AIChat` accept `renderPlugins?: SuperChatRenderPlugin[]` and compose
them into a single `renderTextContent`. The default export ships only Markdown
core; math/code/genui/NITRO/mermaid are **opt-in** subpath imports to keep the
base bundle light.

**Security.** Untrusted model/agent output **must** be sanitized
(`rehype-sanitize` allow-list). When composing with `rehype-highlight`, order
matters: allow the highlighter's `className` on `code`/`span` (or highlight after
sanitizing) so token colors survive. GenUI widgets render only **host-registered**
components keyed by name — unknown names fall back to the inert `genui` code block,
never arbitrary HTML/script. Per-widget `schema` validates the payload before it
reaches the component. The host owns the trust boundary, same contract as
`renderTextContent` today.

### New dependencies (all lazy / opt-in)

`react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex` (+ `katex`),
`rehype-sanitize`, `rehype-highlight` (default highlighter; `shiki` reserved as an
upgrade path), `mermaid`. NITRO tables reuse the existing `@mieweb/ui/datavis`
entry. None enter the base bundle; each rich plugin is a subpath/lazy import.

### Resolved decisions

- **Shared implementation across UMD and `@mieweb/ui`?** No — no Bootstrap/non-React
  support for the rich features; the standalone UMD stays as-is, SuperChat is built
  natively with a compatible API shape. No headless-core split. _(Decision 1)_
- **Turn-taking for concurrent agents?** `@`-mention addressing; responses target
  the last mention; concurrent replies interleave by timestamp with per-participant
  visual cues. _(Decision 2)_
- **Highlighter?** `rehype-highlight` by default (lighter, `.hljs-*` classes map to
  theme tokens); `shiki` reserved as an upgrade path. _(Decision 3)_
- **GenUI format + prefetch?** Fenced ` ```genui ` JSON blocks; host-registered,
  lazy, schema-validated registry; prefetch split into component vs. data with
  `eager`/`visible`/`idle` policies (registry overrides wire hint). _(Decision 3)_
- **Fold into the `AI` module, or a new module?** A **new `SuperChat` module** that
  composes `AI`. The `AI` module stays a lightweight building-block layer; the chat
  UI is heavier and opinionated, so consumers opt in without pulling in chat
  dependencies they don't need.

### Related

- AI module: [../AI](../AI) · notes: [../AI/MAINTAINERS.md](../AI/MAINTAINERS.md)
- NITRO tables: [../DataVisNITRO/MAINTAINERS.md](../DataVisNITRO/MAINTAINERS.md)
- Provider conventions: [CONTRIBUTING.md](../../../CONTRIBUTING.md)
- Standalone repo: <https://github.com/mieweb/chat-component>
