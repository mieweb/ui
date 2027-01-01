# Test a pull request on iPhone

Install the [Capacitor example](README.md) once with the feed address and
public key. Tap **Bundled build** above the tabs. Search by PR number, title,
author or commit and choose a revision. **Refresh** lists newly published
heads. The running revision stays pinned until you choose another build.
`mieui://pr/939` opens a filtered picker. Use `0` for main. A link never
downloads code automatically.

Switching closes the previous WebView and clears unsaved form data. The native
header shows the current PR and short commit. **Playground**, **Storybook**
and **Pulse** all come from the same ZIP at `capacitor://localhost`. The last
three downloaded ZIPs are available offline. A cold start always opens the
bundled app. If a downloaded build fails to mount within 15 seconds, the shell
restores the bundled app automatically.

Only use test data. Each WebView has ephemeral browser storage. Pulse drafts
and exports use a demo account per PR, shared by revisions of that PR.
[PulseKit account switching](https://github.com/mieweb/pulse/blob/pulsekit-v0.2.0-rc.2/docs/embedding/accounts.md)
can require a process restart after using the camera or writing a draft. If
prompted, quit the app, reopen it and choose the next build before opening
Pulse. No reinstall or draft deletion is needed.

## Run a local feed

Use the [checkout prerequisites](README.md#build-from-a-checkout), Node 24,
GitHub CLI, Info-ZIP `zip` and `unzip`. Work from the repo root. These
commands are for a simulator on the same Mac. Keep the signing key outside
the repository and the served directory. Treat a signed build like an app
with access to the installed native plugins. Sign only commits you trust.

```sh
export PREVIEWS="$(mktemp -d)"
pnpm mobile:feed init "$PREVIEWS/feed" "$PREVIEWS/key.pem" > "$PREVIEWS/public.txt"
export MOBILE_FEED_URL=http://127.0.0.1:4199/
export MOBILE_PUBLIC_KEY="$(tail -1 "$PREVIEWS/public.txt")"
pnpm install --frozen-lockfile
pnpm mobile:build
pnpm mobile:sync
npm --prefix examples/mobile-capacitor run ios:run
```

Use `pnpm mobile:feed serve "$PREVIEWS/feed"` in a separate terminal with
the same PREVIEWS path. The server binds only to loopback. For a permanent
feed keep the key pair and catalog in a durable private directory. To use
a shared HTTPS feed on a phone, supply its directory URL and public key
before sync. Omitting both settings gives you a bundled-only install.

### Add a reviewed build

Use a clean target checkout. For a stacked PR select the tip of that PR,
which includes its ancestors. Building a PR runs its scripts, so run unfamiliar
code in isolated CI, never in a checkout with access to signing credentials.

```sh
export MOBILE_PR=939
export MOBILE_SHA="$(gh pr view "$MOBILE_PR" --json headRefOid -q .headRefOid)"
export MOBILE_TITLE="$(gh pr view "$MOBILE_PR" --json title -q .title)"
export MOBILE_AUTHOR="$(gh pr view "$MOBILE_PR" --json author -q .author.login)"
git fetch origin "refs/pull/$MOBILE_PR/head"
git worktree add --detach "$PREVIEWS/target-$MOBILE_SHA" "$MOBILE_SHA"
pnpm mobile:preview "$PREVIEWS/target-$MOBILE_SHA" "$PREVIEWS/bundle"
pnpm mobile:feed add "$PREVIEWS/feed" "$PREVIEWS/key.pem" "$PREVIEWS/bundle"
```

To use a completed CI build, download the matching `mobile-<full SHA>`
artifact into an empty bundle directory and run just the last command with
the reviewed metadata. For main set `MOBILE_PR=0` and use the main commit,
title and author. For an already built checkout, `pnpm mobile:bundle <dir>`
packages the current full build without rebuilding. Verify the commit before
signing. A stale or missing Storybook or playground commit marker fails signing.

[The builder](scripts/preview.mjs) uses the target checkout for the library,
Storybook and example. On older branches without the picker it uses a
temporary copy of the current host with the target's public package. Older
branches need Storybook commit metadata (#873) and compatible public form
APIs. If the target predates the two Pulse actions, the Pulse tab reports
that limitation. Before #939 the shared ribbon has English defaults.

## Publish a shared feed

[Mobile preview](../../.github/workflows/mobile-preview.yml) builds unsigned
artifacts on PRs, including PRs targeting another feature branch, and pushes
to main. A maintainer can promote an exact reviewed revision once this
workflow is on main. The dispatch rebuilds the requested SHA on a separate
runner. Only the publisher uses protected environment secrets. It checks
the current head again before signing. Changing the head requires a new
review and dispatch.

1. Create a dedicated Cloudflare R2 bucket. Serve the bucket root over HTTPS
   without redirects. Use a dedicated origin for test assets. Keep the
   catalog uncached. Anyone with read access can download the bundles.
2. Initialize a new feed as above with a separate signing key. Upload only
   the empty `catalog.json` to the bucket root. Never overwrite an existing
   catalog during setup. Give the app the public key and HTTPS URL.
3. In GitHub, restrict the `mobile-previews` environment to protected
   `main` and require a reviewer. Add environment variables `MOBILE_BUCKET`
   and `AWS_ENDPOINT_URL_S3` (the R2 S3 API endpoint). Add environment secrets
   `MOBILE_SIGNING_KEY` (the entire private PEM), `AWS_ACCESS_KEY_ID` and
   `AWS_SECRET_ACCESS_KEY`. Scope R2 access to reading and writing objects
   in this bucket. Keep secrets out of repository-wide variables and PR jobs.
4. After reviewing the exact commit, run the following with its full SHA.

```sh
gh workflow run mobile-preview.yml --ref main -f pr="$MOBILE_PR" -f sha="$MOBILE_SHA"
```

The [publisher](scripts/publish.mjs) uses AWS CLI v2 with conditional writes.
It uploads the content-addressed ZIP first and then replaces the catalog only
if its ETag still matches. Retry a concurrent update after checking the head.
An update replaces the listing for one PR. Old ZIPs and closed PR entries
are not automatically deleted. Keep at most 256 entries and remove retired
entries from the catalog before cleaning up their unreferenced objects.
Removing a listing does not revoke already cached signed builds.

## Native compatibility and tests

[The runtime fingerprint](scripts/runtime.mjs) includes the pinned Capacitor
and Pulse versions, native Swift sources, configuration and sync script.
Native changes, a new trust key or a different feed URL require a new iOS
install. UI, theme, story and web-only changes use the same binary. Include
new native dependencies in the fingerprint when adding plugins.

```sh
pnpm test:mobile:feed
swift test --package-path examples/mobile-capacitor
```

See [the Appium guide](../../tests/mobile/README.md#switch-between-pull-requests)
for the installed-app checks.
