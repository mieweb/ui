# Repository instructions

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
