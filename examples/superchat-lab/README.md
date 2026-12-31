# SuperChat Lab

Open the [lab](https://superchat-lab.os.mieweb.org/) or start on
[Hono](https://superchat-hono.os.mieweb.org/),
[Fastify](https://superchat-fastify.os.mieweb.org/) or
[Meteor](https://superchat-meteor.os.mieweb.org/). The four addresses use the
same browser app. The lab starts on Hono. All four URLs work without signing in.

**Use synthetic text only.** Anyone with a shared link can read the entire
history and choose any demo participant. Roles are for testing and can be changed.

## Share a live chat

1. Open a sample or import a chat. Select **Share live chat** in the top bar.
2. Choose your guest's starting role and backend, then **Copy link**. For example,
   stay as Sam on Hono and invite Alex on Meteor. Each invite points to the same
   room, so you can invite a third person on Fastify too.
3. Ask Alex to edit the opening question. Sam sees the change and can reconfirm
   without reloading. Alex sees the confirmation immediately. Switch backends
   or reload the page to keep working in that room.
4. The **Live** button reopens the invitation. The exit button by the participant
   picker opens a separate copy. Other people stay in the room.

Sharing keeps the chat's original times, history and confirmations. The unlisted
link carries a random room ID and starting role and backend in its URL fragment.
The lab keeps the 100 most recently written rooms and up to 100 standalone
threads per backend. Eviction expires the link. Persistent rooms survive a
gateway restart. **Export** to keep a replay of your experiment.

## Explore standalone samples

1. Open **Coffee after standup** as Sam. Open the edited question and compare
   the original coffee invitation with what Riley saw after arriving late.
   Switch to Riley to see why the inspector has no private review event for Riley.
2. In **Five replies to review**, reconfirm all five as Sam. Switch to Meteor
   to replay the conversation there. Edit the opening message as Alex and
   inspect Sam's new review event.
3. **Export** saves a JSON file. Start on a different backend and **Import**
   the file. **Compare all** replays the current archive on the two other
   engines and checks the three results for the selected participant.
   The **Inspector** shows the active database and lists the databases that
   matched. Its **JSON** tab shows the snapshot, events and portable archive.

The shell follows the browser language for English and Spanish. Use
`/?lang=es&dir=rtl` to exercise text expansion and right-to-left layout.
Sample wording stays intact.

## What crosses the boundary

The lab consumes the [server package](../../packages/superchat-server/README.md)
and the existing SuperChat panel. The package remains independent of the lab
and React. A new transport only needs three asynchronous operations.

| Adapter call                            | Result                                                                             |
| --------------------------------------- | ---------------------------------------------------------------------------------- |
| `getThread(actorId, threadId)`          | Current messages, revision history, confirmations and version                      |
| `execute(actorId, threadId, command)`   | Updated snapshot or a conflict if the expected version is stale                    |
| `eventsSince(actorId, threadId, after)` | Ordered public events and that actor's private notices after the specified version |

[Hono and Fastify](adapters.mjs) use their actual HTTP routers in process.
The [Meteor bridge](meteor-client.mjs) authenticates a separate private DDP
connection for each operation. Each backend checks versions and filters
events for the selected role. The lab does not deliver device push notifications.

```mermaid
sequenceDiagram
    participant Browser as Lab browser
    participant Gateway as Session gateway
    participant Adapter as Selected backend
    Browser->>Gateway: Load an archive, view as a participant or submit a command
    Gateway->>Gateway: Validate the roster, action order and authorship
    alt Import, transfer or action
        loop Each new command
            Gateway->>Adapter: execute(actor, thread, command with expectedVersion)
            Adapter-->>Gateway: Updated snapshot
        end
    else Change participant
        Gateway->>Adapter: getThread(actor, thread)
        Adapter-->>Gateway: Current snapshot
    end
    Gateway->>Adapter: eventsSince(actor, thread, 0)
    Adapter-->>Gateway: Events visible to this participant
    Gateway-->>Browser: Snapshot, events and validated archive
```

The gateway accepts same-origin JSON POSTs under `/api/{hono|fastify|meteor}`.
Use `/load` with `{archive, actorId?}`, `/view` with `{threadId, actorId}`, or
`/act` with `{threadId, actorId, expectedVersion, command}`. Each returns
`{engine, actorId, archive, snapshot, events}`. The gateway chooses thread
IDs and derives versions during replay. Demo personas and permissive
authorization belong only in the lab. A real host must authenticate people,
authorize access, persist data and handle notification delivery.

### Storage and recovery

All four addresses share one [gateway](server.mjs). Its `GET /api/config`
response identifies the starting backend, Meteor availability and the database
behind each backend. Standalone replays use separate stores.

| Backend | Persistent database | Gateway environment variable |
| ------- | ------------------- | ---------------------------- |
| Hono    | SQLite              | `SC_LAB_DB_PATH`             |
| Fastify | ChimeraDB           | `SC_LAB_CHIMERA_URI`         |
| Meteor  | MongoDB             | `SC_LAB_MONGO_URI`           |

One gateway orders requests per thread. Its [SQLite catalog](databases.mjs)
records every archive, the last writer and pending writes. For a live room,
the selected backend commits the messages and events first. The gateway then
copies that record, including the original timestamps, to both peers. If a
peer misses an update, its next request fetches the committed version from
either other database. If neither has it, the request fails. This is a
single-gateway demo with replication. It does not provide a transaction across
the three databases.

On restart the gateway checks pending writes against the writer's stored
version. It finishes committed updates, discards unwritten actions and cleans
up incomplete imports. Keep the catalog and database files across restarts.
Run a single gateway per catalog.

With all three variables unset, the lab uses [memory stores](store.mjs).
Live rooms share gateway memory and expire when the gateway restarts.
Each backend keeps standalone chats only for the lifetime of its process.

### Live updates

Call `/share` with `{threadId, actorId, expectedVersion}` to create a room from
the current thread. It returns a session with a new room ID. Use that ID with
`/view` and `/act` on any backend. The gateway serializes operations within
a room and rejects stale commands with HTTP 409. A stale request cannot
reconfirm a reply against an unseen edit.

```mermaid
sequenceDiagram
    participant Sam as Sam on Hono
    participant Gateway as Lab gateway
    participant Alex as Alex on Meteor
    Sam->>Gateway: POST /api/hono/watch with room ID and last version
    Alex->>Gateway: POST /api/meteor/act with an edit
    Gateway->>Gateway: Validate the version and commit the event batch
    opt Persistent storage
        Gateway->>Gateway: Record the writer and replicate the room
    end
    Gateway-->>Alex: Updated session for Alex
    Gateway-->>Sam: New version only
    Sam->>Gateway: POST /api/hono/view as Sam
    Gateway-->>Sam: Snapshot and Sam's events
    Sam->>Gateway: Watch from the new version
```

The [watch endpoint](watch.mjs) takes `{threadId, after}` and holds the request
for up to 20 seconds. It returns `{version}` immediately when a write commits
or a client reconnects behind the current version. A timeout renews the watch.
The browser requests a new view only when the version advances. This keeps
other participants' private review notices out of the shared notification.
The gateway allows up to 256 pending watches and 12 concurrent operations.

## Portable replay format

`superchat/v1` is a proposed exchange format for synthetic test scenarios.
It preserves wording, authors, action order and which replies were confirmed.
A send's ID is the decimal string of its one-based position among **all**
actions. Every edit and confirmation also consumes a version. For example,
the next send in this file would have ID `"5"`.

```json
{
  "schema": "superchat/v1",
  "title": "Store or cheeseburger?",
  "participants": [
    { "id": "alice", "name": "Alice" },
    { "id": "sam", "name": "Sam" }
  ],
  "actions": [
    { "actorId": "alice", "command": { "type": "send", "text": "Store?" } },
    { "actorId": "sam", "command": { "type": "send", "text": "Yes" } },
    {
      "actorId": "alice",
      "command": { "type": "edit", "messageId": "1", "text": "Cheeseburger?" }
    },
    {
      "actorId": "sam",
      "command": { "type": "reconfirm", "messageIds": ["2"] }
    }
  ]
}
```

Each destination assigns a new thread ID and fresh server times. The
[comparator](compare.mjs) uses event versions to check chronology, matching
the timestamps of edits and confirmations to the actions that produced them.
An archive cannot restore original audit dates or prove who wrote a message.
[Validation](archive.mjs) limits a replay to eight participants, 100 actions,
2,000 characters per message and a 1 MiB HTTP request. To add a case, extend
[the sample library](samples.mjs) or import a file.

## Run locally

From the repository root with Node 24 and the [repository prerequisites](../../CONTRIBUTING.md),
build both packages before installing the example. Its npm install packs
the local server. Repeat that install after changing the server.

```sh
pnpm install --frozen-lockfile
pnpm build
(cd packages/superchat-server && npm ci && npm run build)
cd examples/superchat-lab
npm ci
npm test
npm run build
npm start
```

Open `http://127.0.0.1:8080`. Ports 8081, 8082 and 8083 start on Hono,
Fastify and Meteor respectively. Set `PORT` to move the block of four ports.
Without a Meteor process and shared secret, Hono and Fastify work locally,
and the app reports that Meteor is unavailable.

### Enable persistent storage

Set all three [gateway variables](#storage-and-recovery) together. Use a
writable SQLite file and distinct MongoDB-compatible connection URIs naming
dedicated databases for [MIE ChimeraDB](https://github.com/mieweb/chimeraDB)
and MongoDB. Both use a `threads` collection with the same MongoDB driver.
ChimeraDB stores its records in MariaDB. Supply the ChimeraDB wire protocol
endpoint, separate from the SQL listener.
Keep credentials on the gateway. Set `SC_LAB_PERSISTENT=1` on the **Meteor
process only** so it uses the [private store connection](room-store.mjs) for
every thread. Leave that flag unset in memory mode.

### Test the databases and live chat

From the example directory, export the two URI variables for disposable test
databases and run the database tests. They create their own temporary SQLite
file and remove only their generated document IDs.

```sh
node --test test/document-store.test.mjs test/databases.test.mjs
```

`npm test` includes these tests. Each document store suite skips when its URI
is absent. The three-database tests require both URIs and exercise replication,
concurrent writes, restart recovery and repair of a missing peer.

To test all three backends, follow [the Meteor instructions](meteor/README.md). Run
Meteor on loopback port 4103 and pass the same private
`SC_LAB_METEOR_SECRET` to the gateway. Run `npm run smoke` from the example
directory against the running gateway. It compares every participant in
every sample, confirms five replies in one write, rejects an outdated version
and checks a Meteor → Fastify → Hono transfer. It also exercises cross-backend
room edits, reconnects and reconfirmation. With Playwright Chromium installed
in the repository, run `npm run test:live` to verify two isolated browsers.
Both commands accept a gateway URL, for example
`npm run test:live -- http://127.0.0.1:8080/`.

## Deployment

One Linux x64 guest runs two unprivileged services. The gateway release
contains `dist/`, the example's production `node_modules/`, `package.json`
and the top-level `.mjs` files. Run `node server.mjs` from that directory
with `BIND_IP=0.0.0.0` behind four public HTTPS routes. Run the
[private Meteor bundle](meteor/README.md) on its matching Node runtime.
Keep ports 4103 and 4104 on loopback and the database files and secrets
outside both releases. Check `/api/config` on each port and run `node smoke.mjs`
inside the guest. Open all four URLs in a fresh browser session and verify
that a sample loads without a sign-in prompt.
