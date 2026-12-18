# Messaging — Maintainer Notes

Short notes on the invariants that are easy to break. User-facing docs live in
[Messaging.stories.tsx](./Messaging.stories.tsx).

## Read receipts

The caller decides whether to supply `onReadReceipt`. The list registers
unread incoming rows before starting its observer. It reports a message only
once for the current viewer and only when the visible fraction reaches the
configured threshold. Dropping the callback, replacing the viewer or unmounting
must invalidate queued observations. Keep authorization checks on the server.

## MessageThread mounts ChatComposer

[MessageThread.tsx](./MessageThread.tsx) mounts the shared `ChatComposer`
(`../ChatComposer/ChatComposer.tsx`) — the legacy `MessageComposer` was
retired in 0.10.0 (now in `.attic/MessageComposer/`; consumer guide in
`MIGRATION.md#chat-composer`) — while keeping
MessageThread's public props unchanged:

- **Failed-send restore is host-side.** ChatComposer clears the draft
  optimistically; MessageThread controls `value`/`onValueChange` and restores
  the text when `eventHandlers.onSendMessage` rejects, epoch-guarded so a
  stale failure never clobbers newer typed input (same pattern as SuperChat
  and AIChat). The send handler **rethrows** so ChatComposer reports
  `'Failed to send message'` through `onError` — don't swallow the error.
- **Typing callbacks are emulated** via `useTypingEmulation` in
  [hooks.ts](./hooks.ts) — the state machine extracted from the retired
  MessageComposer
  (start on non-empty draft, stop after 2s idle, keepalive loop, stop on
  send). `AIChat` uses the same hook; run both suites when touching it.
- **Attachment validation defaults** (`DEFAULT_ACCEPTED_FILE_TYPES`,
  `DEFAULT_MAX_FILE_SIZE` in [AttachmentPicker.tsx](./AttachmentPicker.tsx))
  are applied by MessageThread because ChatComposer leaves types/size
  unrestricted.
- `showCameraButton` renders `CameraButton` in ChatComposer's `micSlot`;
  captures route through the composer's imperative `addFiles`, which
  deliberately bypasses `allowAttachments` — camera staging works even with
  `showAttachmentPicker={false}`. Files dropped on the message list also
  route through `addFiles`, but the list-level `DragDropZone` is gated on
  `showAttachmentPicker`. Validation and error reporting happen once, in
  `addFiles`.
- Suite: [MessageThread.test.tsx](./MessageThread.test.tsx).

## Shared @mention module

[useMentionAutocomplete.tsx](./useMentionAutocomplete.tsx) is the single
implementation of `@mention` autocomplete, consumed by `ChatComposer`. It was
extracted **verbatim** from the retired `MessageComposer` (now in
`.attic/MessageComposer/`).

- **Run all affected suites** when touching it: `ChatComposer` has its own
  `@mentions` describe block in `ChatComposer.test.tsx` plus consumer coverage
  in `SuperChat.test.tsx` and `AIChat.test.tsx`.
- `useMentionAutocomplete().handleKeyDown(event)` returns `true` when it
  consumed the key — callers **must** check it before their own Enter-to-send
  handling. Each composer also runs host key handlers first (preventDefault
  claims the event); see
  [ChatComposer/MAINTAINERS.md](../ChatComposer/MAINTAINERS.md) for its exact
  ordering.
- Picking an option inserts `@` followed by `option.value ?? option.label` and
  a trailing space. When Markdown would reinterpret a name such as `_ops_`,
  the composer escapes its punctuation in the draft so the sent message
  displays the literal name and addresses the selected ID. Hosts can set
  `value` to use a handle. A layout effect restores the caret when React
  commits the inserted text, before the next keystroke.
- `MentionOption.id` is the React key / `aria-activedescendant` identity, and
  the id a host gets back for a picked mention. `onSelect` runs before an
  option is inserted and can cancel it (`false`, or a promise resolving to
  `false`); an async confirmation inserts at the `@query` captured when the
  option was picked, and only if that token is still in the text. Linked
  `@` picks use the same confirmation. With `search`, `@` candidates come
  from the host per query (latest query wins), and the query may include an
  email address. An `@` trigger adds linked records to this list. Options
  sharing a person ID produce one choice that saves the profile link.
- ChatComposer reports plain and linked mentions in `NewMessage.mentions`.
  SuperChat passes these records to its host as `mentionRecords` and the
  recipient IDs for ordinary and linked `@` mentions as `mentions`.
- `MentionMenu` renders through a portal positioned by `useAnchoredPosition`
  (`top-start`, `maxHeight: 224`); the anchor is the composer's textarea
  wrapper (`anchorRef`), not the textarea itself.

## DragDropZone

`DragDropZone` (in [AttachmentPicker.tsx](./AttachmentPicker.tsx)) is also
consumed by `ChatComposer` as a **pure drop target** — no validation props.
Its `overlayLabel` prop exists for that consumer's i18n; keep new props
additive and defaulted.
