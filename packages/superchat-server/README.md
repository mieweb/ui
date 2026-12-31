# SuperChat server integration

Use `@mieweb/superchat-server` when multiple clients need the same answer to
“Which question did I reply to?” The server saves each text revision, records
the exact versions a reply author confirms and prepares notifications for the
host to deliver. It works independently of React and `@mieweb/ui`.

**This proof of concept supports small, text-only threads.** It loads the full
thread and its event log for every operation. Keep your existing backend if it
already handles revisions, or if you need attachments, pagination, selective
history access or retention rules. There is no migration requirement for the
controlled panel.

Try [SuperChat · Server Lifecycle](https://ui.mieweb.org/?path=/story/superchat-superchat-panel--server-lifecycle).
The inspector runs the server core in memory. Choose **Edit question** to see
the public edit, individual context changes and push previews. **Add late reply**
shows Riley replying after that edit. **Correct answer** makes Riley’s reply
tentative because Sam has now changed the answer. Reconfirm as Riley to see
the next event.

The [SuperChat Lab example](../../examples/superchat-lab/README.md) runs the
same chat through Hono, Fastify and Meteor. Use it to import or export a
synthetic conversation and compare revision histories and participant events.

## Try the package locally

Build the tarball from this checkout. The package has its own npm lockfile.
The UI build and the other server frameworks are optional.

```sh
cd packages/superchat-server
npm ci
npm test
npm pack
```

Install the resulting tarball in the host app with
`npm install /path/to/mieweb-superchat-server-0.1.0-alpha.0.tgz`.
In a Meteor app, use `meteor npm install` with that path. Use Node 22 or
later for the package tests.

## Meteor 3

Import the adapter once from server-only code. The host provides its existing
membership check and thread subscription lookup. Each receives an authenticated
user ID or thread ID as shown below. Return true from the membership check
only when the user may see **all text and revisions** in that thread and
perform the requested action.

```js
import { Meteor } from 'meteor/meteor';
import { Mongo } from 'meteor/mongo';
import {
  createMongoStore,
  createSuperChatServer,
} from '@mieweb/superchat-server';
import { registerSuperChat } from '@mieweb/superchat-server/meteor';
import { canAccess, subscribedUserIds } from './permissions.js';

const threads = new Mongo.Collection('superchat_private');
const chat = createSuperChatServer({
  store: createMongoStore(threads.rawCollection()),
  authorize: (userId, threadId, action) => canAccess(userId, threadId, action),
  pushSubscribers: (threadId) => subscribedUserIds(threadId),
});

registerSuperChat(Meteor, chat);
```

Keep the backing collection private. Disable Meteor's `autopublish` and
`insecure` packages. The adapter derives identity from `this.userId` and
publishes only the authorized snapshot in a separate client collection. A
thread starts at version 0 when the host authorizes access to an unused ID.

```js
// Client application, once at module scope
const snapshots = new Mongo.Collection('superchat_threads');
const subscription = Meteor.subscribe('superchat.thread', threadId);

// Reactive code can read snapshots.findOne(threadId) when ready.
// For a one-time fetch and a new message:
const seen = await Meteor.callAsync('superchat.getThread', threadId);
const saved = await Meteor.callAsync('superchat.execute', threadId, {
  type: 'send',
  text: 'Want to grab coffee after the standup?',
  expectedVersion: seen.version,
});
// Stop the subscription when leaving the thread.
subscription.stop();
```

The publication refreshes local subscribers after writes through the registered
methods. With multiple processes, HTTP writers or membership changes, pass
`registerSuperChat(Meteor, chat, { subscribe })` instead. Implement
`subscribe(threadId, invalidate)` by registering a listener on the host's
change feed and returning a synchronous unsubscribe function. Call
`invalidate()` on each commit **and when access changes**. The adapter checks
access again and ends the publication on denial. A quiet subscription cannot
discover revocation without such a signal.

## Fetching, writing and reconnecting

All three adapters call the same service. The host may also call these methods
directly with an authenticated actor as the first argument.

| Server method | Meteor method | Hono or Fastify route |
| --- | --- | --- |
| `getThread(actor, id)` | `superchat.getThread(id)` | `GET /threads/:id` |
| `execute(actor, id, command)` | `superchat.execute(id, command)` | `POST /threads/:id/commands` |
| `eventsSince(actor, id, after)` | `superchat.eventsSince(id, after)` | `GET /threads/:id/events?after=4` |

Reads and successful writes return `{ threadId, version, messages }`. Send
JSON commands with `Content-Type: application/json`.

```js
// Different authenticated participants send these in sequence.
const invitation = { type: 'send', text: 'Coffee?', expectedVersion: 0 };
const answer = { type: 'send', text: 'Yes', expectedVersion: 1 };
const change = { type: 'edit', messageId: '1', text: 'Lunch?', expectedVersion: 2 };
const confirm = { type: 'reconfirm', messageIds: ['2'], expectedVersion: 3 };
```

- Use actual message IDs from the snapshot. The host supplies identity and
  authorizes `read`, `send`, `edit` and `reconfirm`. Only the author can change or
  confirm a message. Edits preserve the original send time. Saving a changed
  reply also confirms the earlier edits in the reviewed snapshot.
- Keep the version seen when composing or reviewing. A concurrent write,
  including an unrelated send, returns **409**. Fetch again and give the
  author a chance to review. Automatically retrying with a newer version
  could imply agreement with text they never saw.
- A single `reconfirm` command can include multiple reply IDs. The write is
  atomic. An unchanged edit or an already confirmed set leaves the version
  unchanged. Malformed commands return 400, denied access 403 and missing
  messages 404.
- After a disconnect, fetch events after the last processed version.
  Process **all events in each version** before advancing the cursor.
  Refresh the snapshot to recover text. Events contain IDs and timestamps,
  while the snapshot holds the text history.

## Hono and Fastify

Install the framework you use. Mount either adapter under a prefix and supply
a trusted session resolver. Both return JSON and disable response caching.
Keep credentials, origin checks, request limits and rate limits in the host.

```js
// Hono 5, including a serverless host with a persistent store
import { superChatHono } from '@mieweb/superchat-server/hono';
app.route('/chat', superChatHono(chat, (context) => context.get('userId')));
```

```js
// Fastify 5, with a host-provided authenticated request.user
import { superChatFastify } from '@mieweb/superchat-server/fastify';
await app.register(superChatFastify, {
  prefix: '/chat',
  chat,
  identify: (request) => request.user?.id,
});
```

## Event and notification cycle

1. The host authenticates the actor. The service checks permissions,
   ownership and the version the actor saw.
2. A conditional write commits the snapshot and one batch of events and push
   intents together. No notification is sent before the commit.
3. `message.sent`, `message.edited` and `reply.reconfirmed` are visible to
   authorized thread readers. An edit also creates one private
   `reply.context_invalidated` event per affected author, listing all their
   subsequent replies that existed at edit time. Readers who replied later
   are unaffected until a subsequent edit changes their context.
4. A trusted host worker drains the batches. Route private events to the
   specified user only. Every opted-in thread subscriber can receive one
   content-free push per edit, including subscribers who never replied.

```js
// Trusted host worker, separate from public RPC and HTTP routes
const after = await checkpoints.get(threadId) ?? 0;
const through = await chat.deliverSince(threadId, after, {
  publish: (event) => 'recipientId' in event
    ? notifyUser(event.recipientId, event)
    : notifyAuthorizedThreadReaders(event.threadId, event),
  push: (notice) => enqueuePush(notice),
});
await checkpoints.set(threadId, through);
```

The host schedules this worker, discovers changed threads, stores its
checkpoint and connects the delivery functions to its queue or push provider.
Use one worker per thread or coordinate checkpoints. On failure, retry from
the previous checkpoint. Delivery is **at least once**. Deduplicate by thread,
version, event kind and recipient. The worker rechecks access and subscription
before push. Recheck again if your queue delays delivery. No push provider,
background process or device tokens ship with this package.

## Storage and isolation

`createMemoryStore()` is disposable and process-local. `createMongoStore()`
uses one atomic MongoDB document per thread, including all previous versions
and delivery batches. Bound thread size in the host. Large or long-lived
threads can exceed the MongoDB document limit.

To use another database, implement `ChatStore.read(threadId)` and
`compareAndSwap(expectedVersion, next)`. A missing record reads as
`undefined`. Compare the current version and persist the entire next record
in one atomic operation. Return false on a competing insert or update.
Preserve the ordered batches, including historical ones. The server checks
access around asynchronous work. If membership and writes must change
atomically, enforce that condition inside the host transaction too.

## Connecting the existing panel

Map the returned `messages` to `conversation.thread` and provide the host's
participant list. Keep server credentials, subscriber lists and the delivery
worker off the client. The [revision history example](https://ui.mieweb.org/?path=/story/superchat-superchat-panel--revision-history)
shows the controlled panel independently of storage.

The panel calls `onMessageReconfirmed` once per selected reply, even for
**Reconfirm all**. Collect callbacks from the same click and same observed
snapshot in one microtask and send one command with their `messageIds`.
Return the shared promise to each callback. Concurrent commands using the
same version would race. For edits, retain the version at editor open or
verify the editor's captured `reconfirmEdits` against the current context
before saving. A snapshot version records the context supplied to the app.
It cannot prove the person read it.
