# Repository instructions

## Making and reviewing changes

- Read [CONTRIBUTING.md](CONTRIBUTING.md). For component work, follow its
  [implementation conventions](CONTRIBUTING.md#anatomy-of-a-component).
  For reviews, apply [Component PR Rationale and Evidence](CONTRIBUTING.md#component-pr-rationale-and-evidence)
  and [Reviewing Component Guidance](CONTRIBUTING.md#reviewing-component-guidance).
  Flag missing or misleading selection guidance and crosslinks for components
  affected by the diff.
- Make the smallest change that solves the request. Keep functions focused,
  names descriptive, and each rule defined in one place. Reuse existing
  utilities. Split broad changes into reviewable pieces and get explicit
  direction before architectural changes.
- Refactor incrementally and preserve externally visible behavior. Run the
  relevant tests before and after each refactor and review the diff. Remove unused
  code. When significant history belongs in [`.attic/`](.attic/), document
  why it was retired and periodically review what is still worth keeping.
- Give each directory a clear purpose. Explain non-obvious relationships
  in its README. Cross-reference authoritative docs and update architecture
  documentation when a workflow changes. Use Mermaid for diagrams with
  descriptive node names. Choose flowcharts for processes, sequence diagrams
  for API calls and Git graphs for releases. Use `classDef` for visual
  hierarchy and keep diagram annotations brief.

## UI and verification

- Use Tailwind utilities and design tokens, with minimal component-scoped
  overrides. Make new classes available to consumers through
  `miewebUISafelist` for Tailwind 3 or documented `@source` usage for Tailwind 4.
- Use semantic HTML, accessible names and descriptions, logical keyboard
  navigation and visible focus. Announce dynamic updates to assistive technology.
  Externalize user-facing text, support Unicode and language selection, and
  format dates, times, numbers and currencies for the user’s locale. Test text
  expansion and [right-to-left layouts](CONTRIBUTING.md#rtl--direction-agnostic-styling).
- Use Playwright MCP when available. Test against [local Storybook](http://localhost:6006/)
  unless the user specifies another target. Leave the shared browser open for
  the user unless they ask you to close it. Start the dev server if needed.
  Let Vite apply code edits through HMR and restart it for configuration changes.
- Keep GitHub Actions workflows thin by calling scripts developers can run
  locally. Follow the [quality gates](CONTRIBUTING.md#quality-gates-must-pass-before-opening-a-pr)
  and use `pnpm format:fix` to correct formatting. Agents may commit in-scope changes, push a
  feature branch, and open or update a pull request without separate approval.
  Obtain the user's explicit approval before merging a pull request.

## Storybook links and screenshots in pull requests

Include an **Affected Storybook stories** section near the top of every pull
request description when you open it, followed by a **Screenshots** section.
The description is the first post on GitHub’s Conversation tab. Keep both
sections current as the PR changes.

- Review the diff for changed behavior and documentation. Link each story
  that demonstrates the change, including examples that consume a changed
  shared component. Link affected Storybook Docs pages as well. Use the
  component and story names as the link text so reviewers can pick an example.
- Use the story or docs ID from the build’s `index.json`. Link directly to
  `/?path=/story/<id>` or `/?path=/docs/<id>` on the deployed preview for
  the PR’s current head commit. Verify that each link opens its intended page.
- If the preview is pending when the PR opens, label existing links to the
  [published Storybook](https://ui.mieweb.org/) as **Current main**. Link
  new stories by name to their source in the PR and mark the preview as
  pending. Update the opening description with verified preview links when
  the deployment is ready.
- If the diff affects no Storybook stories or Docs pages, link the
  [Storybook catalog](https://ui.mieweb.org/) and briefly explain why.

Embed at least one screenshot directly in the opening description. For UI
changes, capture the affected story on the PR revision in the state that
demonstrates the change. For a visual fix, label before and after screenshots
and use the same viewport for both. For a change outside the UI, capture the
rendered documentation or a relevant verification result.

Use descriptive alt text and a caption that identifies what to inspect.
Embed a GitHub attachment or a commit-pinned image URL and verify that the
image renders in the PR description.
