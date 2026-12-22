# Claude Code instructions

The repository rules live in `AGENTS.md`, shared by every coding agent. Keep
Claude-specific notes here, and put rules that apply to all agents in
`AGENTS.md` so there is one source of truth.

@AGENTS.md

Start Claude Code from the repository root. Shared settings in
`.claude/settings.json` load from the directory a session starts in, so a
session started in a subdirectory such as `src/` misses them.

## Commands

- Install: `pnpm install` (also initializes the `packages/*` git submodules).
- Quality gates before a PR: `pnpm typecheck && pnpm lint && pnpm format && pnpm test`.
- Fix formatting and lint: `pnpm format:fix` and `pnpm lint:fix`.
- One test file: `pnpm vitest run <path>`.
- Storybook: `pnpm storybook` serves <http://localhost:6006/>. Run it in the
  background; it takes a while to build esheet and datavis first.
- Visual tests when rendering changes: `pnpm build-storybook`, then
  `pnpm test:visual`. Playwright serves `storybook-static`, so build it first
  or it tests a missing or stale build. See
  [CONTRIBUTING.md](CONTRIBUTING.md#testing).

## Layout

- `src/components/<Name>/` holds each component; see
  [CONTRIBUTING.md](CONTRIBUTING.md#anatomy-of-a-component).
- `packages/esheet`, `packages/ychart`, `packages/datavis` are git submodules,
  not workspace members. Each is its own repository: changes there are
  committed and reviewed in that repository, then the submodule pointer is
  updated here.
- `agent/` is the agent team shipped to consumers of `@mieweb/ui`.
  `.github/agents/` and `.github/prompts/` are this repo's maintainer
  workflows. Generated skills (`pnpm agent:skills`) are never hand-edited.
- `.attic/` keeps retired code and its history.

## Slash commands

`/fix` and `/validate` in `.claude/commands/` run the shared workflows in
`.github/prompts/`. Edit the prompt files, not the wrappers. `/fix` rewrites
files, so it runs only when a contributor invokes it.
