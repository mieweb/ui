# PrescriptionReadiness maintainer notes

How to change the readiness badge and issue summary. Consumer docs live in the story description and the [Prescribing overview](../../catalog/Prescribing.mdx); the validator that produces the result is described in [prescribing/MAINTAINERS.md](../../prescribing/MAINTAINERS.md).

## Data flow

```mermaid
graph LR
    Draft["PrescriptionDetails<br/>(draft)"] --> Preview[createPrescriptionPreview]
    Config["PrescribingConfiguration<br/>(input, policy)"] --> Preview
    Host["Host result<br/>(PrescriptionReadiness)"] --> Preview
    Preview -->|current host result, else local validatePrescription| Readiness[PrescriptionReadiness]
    Readiness --> State[getPrescriptionReadinessState]
    Readiness --> Issues[getPrescriptionIssues]
    State --> Badge[PrescriptionReadinessBadge]
    Issues --> Summary[PrescriptionIssueSummary]
    Badge --> Summary
    classDef pure fill:#e8f5e9,stroke:#2e7d32
    class Preview,State,Issues pure
```

- **The helpers are pure; only the two components and the two hooks touch React.** Hosts and aggregate views (counts, grids) call `getPrescriptionReadinessState` / `getPrescriptionIssues` directly, so keep them free of rendering concerns.
- **Scope before state.** A result counts only when its `orderId` and `orderRevision` match the expected ones (and the context revision and policy version, when given). Anything else is `unknown`, never ready. `isPrescriptionValidationCurrent` checks the validation; `isPrescriptionReadinessCurrent` also requires a `current`, unexpired workflow.
- **Delivery outranks freshness.** A host `sent` / `sending` / `failed` status shows even after the clinical workflow expires; a client preview never reports delivery.

## State order

`getPrescriptionReadinessState` checks, in order: scope → delivery (host results only) → workflow currency → `invalid` → `incomplete` → host review gate `fail` (`blocked`) → `unknown` data → **intent** → host gates.

- **Intent** comes from `validation.transmission` (the validator records the intent it evaluated). `print` returns `print` and `none` returns `complete` without looking at the host gates, because neither is signed or sent. Absent means `transmit`.
- **Only the host can confirm** `review` or `send`; a local preview tops out at `complete` (or `print`).
- **`settledPrescriptionStates`** (`complete`, `print`, `review`, `send`, `sent`) drives the badge's success styling and hiding a floating summary. Add a new "nothing to fix" state there, not in each consumer.

## Time

`usePrescriptionClock` re-renders at the workflow's `expiresAt`, re-arming in chunks for deadlines beyond `setTimeout`'s limit. Aggregate views pass `nextPrescriptionExpiry(results)` so a list re-renders at its nearest expiry. A `now` prop injects a fixed clock (simulations, tests) and disables the timer. Timestamps must carry a date, a time and an explicit offset; anything else is treated as invalid, never ready.

## Floating summary focus

When a floating summary disappears (no issues, settled state) while it holds focus, it returns focus to the control focus came from — but only if focus fell to `<body>`, so a prescriber typing in a field elsewhere keeps their place. Tests in `PrescriptionReadiness.test.tsx` cover both cases; keep them when changing the effect.

## Labels and text

- Default labels are English source strings translated through `useMessages()` (`usePrescriptionReadinessLabels`); the `labels` prop overrides them. Composed accessible names use placeholders (`'{label}: {target}'`, `'{name}: {status}'`) so translations can reorder them.
- `prescriptionReadinessLabels` stays exported as plain English for non-React callers (e.g. grid row projections).
- Issue `message` text comes from the validator or host and is not translated here; hosts localize by issue `code`.

## Tests and stories

`PrescriptionReadiness.test.tsx` covers scoping, expiry, focus return, intent states and label translation. `storyData.ts` builds results through the real validator, so a validator rule change can change a story's state; each story's name matches the state it shows.
