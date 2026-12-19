# SuperChat Lab

Open the [lab](https://superchat-lab.os.mieweb.org/) or start on
[Hono](https://superchat-hono.os.mieweb.org/),
[Fastify](https://superchat-fastify.os.mieweb.org/) or
[Meteor](https://superchat-meteor.os.mieweb.org/). The four addresses use the
same browser app. The lab starts on Hono. All four URLs work without signing in.

**Use synthetic text only.** Every load creates an unlisted, random thread.
Anyone with the thread ID can act as any sample participant.
Data is held in memory, with up to 100 recently written threads per engine.
Export before reloading, resetting, switching samples or leaving the page.

1. Open **Coffee after standup** as Sam. Open the edited question and compare
   the original coffee invitation with what Riley saw after arriving late.
   Switch to Riley to see why the inspector has no private review event for Riley.
2. In **Five replies to review**, reconfirm all five as Sam. Switch to Meteor
   to replay the conversation there. Edit the opening message as Alex and
   inspect Sam's new review event.
3. **Export** saves a JSON file. Start on a different backend and **Import**
   the file. **Compare all** replays the current archive on the two other
   engines and checks the three results for the selected participant.
   The inspector's **JSON** tab shows the snapshot, events and portable archive.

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
connection for each operation. Each backend owns a separate [store](store.mjs).
The inspector reads events on each request. There is no device push delivery.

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

For all three, follow [the Meteor instructions](meteor/README.md). Run
Meteor on loopback port 4103 and pass the same private
`SC_LAB_METEOR_SECRET` to the gateway. Run `npm run smoke` from the example
directory against the running gateway. It compares every participant in
every sample, confirms five replies in one write, rejects an outdated version
and checks a Meteor → Fastify → Hono transfer.

## Deployment

One Linux x64 guest runs two unprivileged services. The gateway release
contains `dist/`, the example's production `node_modules/`, `package.json`
and the top-level `.mjs` files. Run `node server.mjs` from that directory
with `BIND_IP=0.0.0.0` behind four public HTTPS routes. Run the
[private Meteor bundle](meteor/README.md) on its matching Node runtime.
Keep the shared secret outside both releases. Restarting services clears
their memory. Check `/api/config` on each port and run `node smoke.mjs`
inside the guest. Open all four URLs in a fresh browser session and verify
that a sample loads without a sign-in prompt.
