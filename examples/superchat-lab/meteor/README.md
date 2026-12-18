# Private Meteor backend for SuperChat Lab

This is a Meteor 3.6 DDP server for synthetic conversations. The lab gateway
uses [the Node bridge](../meteor-client.mjs) to open a separate loopback
connection per operation. It authenticates with the deployment secret and
selects the simulated participant before calling the package's registered
SuperChat methods. Only the gateway should be reachable from the browser.

The server shares [the lab store](../store.mjs) through the
`server/lab-store.mjs` symlink because Meteor bundles files inside its app
directory. The 100 most recently written threads live in memory. Restarting
Meteor clears them. No MongoDB daemon or connection string is needed.

## Build for Linux x64

Use a checkout with symlinks, npm, the Meteor CLI and Docker with Linux amd64
support. From the repository root, build the server package and then the lab
bundle in a new output directory.

```sh
(cd packages/superchat-server && npm ci && npm run build)
examples/superchat-lab/meteor/build-linux.sh /tmp/superchat-lab-release
```

The build installs the local npm package, cross-compiles with Meteor, then
installs the production runtime dependencies under `bundle/programs/server`
inside the Node 26.13.0 Linux x64 image. Copy the whole `bundle` directory
to a glibc Linux x64 host with Node 26.13.0. The host needs no further npm
installation.

## Run and verify

Generate a secret once per deployment and pass it privately to both the gateway
and Meteor. For a local smoke test, run the following from the repository root
on the Linux host. Keep the Meteor process and gateway in the same network
namespace, and never publish the DDP port.

```sh
export SC_LAB_METEOR_SECRET="$(openssl rand -hex 32)"
export BIND_IP=127.0.0.1 PORT=4103 ROOT_URL=http://127.0.0.1:4103
node /tmp/superchat-lab-release/bundle/main.js &
service=$!
trap 'kill "$service" 2>/dev/null || true' EXIT
curl --silent --show-error --retry 10 --retry-connrefused --retry-delay 1 "$ROOT_URL/" >/dev/null
node examples/superchat-lab/meteor/tests/ddp.mjs
```

The test writes to a unique disposable thread and checks authentication,
author permissions, stale edits, recipient-specific events and reconfirmation.
The server refuses to start without the loopback bind address or a secret of
at least 32 bytes. Never put this secret in browser settings, URLs or logs.
