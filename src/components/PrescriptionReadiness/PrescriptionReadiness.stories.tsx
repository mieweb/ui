import type { Meta, StoryObj } from '@storybook/react-vite';
import { PrescriptionIssueSummary } from './PrescriptionReadiness';
import {
  completeUiPrescription,
  prescribingUiConfiguration,
  simulatedWorkflow,
  uiReadiness,
} from './storyData';

const meta: Meta<typeof PrescriptionIssueSummary> = {
  id: 'prescribing-prescriptionreadiness',
  title: 'Healthcare/Prescribing/PrescriptionReadiness',
  component: PrescriptionIssueSummary,
  tags: ['autodocs', 'scope:domain-specific', 'maturity:beta'],
  parameters: {
    layout: 'padded',
    catalog: {
      entry: '@mieweb/ui',
      relationships: [
        {
          type: 'composes with',
          target: 'clinical-lists-medicationlist',
          why: "MedicationEditor's prescribing prop renders this summary while the prescriber types, with each issue also shown beside its field.",
        },
      ],
    },
    docs: {
      description: {
        component: `### What it's for

\`PrescriptionReadinessBadge\` and \`PrescriptionIssueSummary\` show whether a prescription draft is ready, and why not: missing details, invalid values, blockers outside the form (prescriber, pharmacy, EPCS) and host-confirmed workflow states. They render a \`PrescriptionReadiness\` result from the shared validator (\`validatePrescription\` in \`@mieweb/ui/prescribing\`) or from the EHR, scoped to one order revision so a stale or unrelated result never looks ready.

| State | Label | Means |
|---|---|---|
| \`incomplete\` / \`invalid\` | Needs prescription details / Prescription needs correction | Fix the draft, or a fact it depends on (prescriber, pharmacy, product) |
| \`blocked\` | Prescribing blocked | The host's review gate fails, e.g. an unresolved clinical finding |
| \`unknown\` | Readiness not checked | No current result, or a fact is unresolved; never shown as ready |
| \`complete\` | Details complete | Local checks pass; only the host can confirm review or sending. Also the end state of a record-only (\`none\`) draft |
| \`print\` | Ready to print | Print intent: complete, no e-signature or pharmacy needed (wet signature) |
| \`review\` / \`send\` | Ready for prescriber review / Ready to send | Host-confirmed workflow gates |
| \`sending\` / \`sent\` / \`failed\` | Sending / Sent / Send failed | Host delivery status |

### Use it when

A prescription can be saved as a draft but needs completing before it's reviewed, printed or sent. Pass \`expectedOrderId\` and \`expectedOrderRevision\` so a result for another order or an older revision reads as not checked. Use \`createPrescriptionPreview(details, configuration, hostReadiness)\` for an instant local result that a current host result replaces. Show \`PrescriptionIssueSummary\` inline next to a form, \`collapsible\` in a list row, or \`presentation="floating"\` to keep it visible while the prescriber scrolls; use \`PrescriptionReadinessBadge\` alone for a compact status.

### Don't use it when

- The row is medication **history** (no prescribing intent): use [MedicationList](?path=/docs/clinical-lists-medicationlist--docs)'s reconciliation statuses.
- You're editing the prescription: pass \`prescribing\` to [MedicationEditor](?path=/docs/clinical-lists-medicationlist--docs), which shows this summary and puts each issue beside its field.
- You need clinical checks (interactions, dose ranges, formulary) or to sign or send: this only displays results; the host runs those services and actions.

### Example

\`\`\`tsx
const readiness = createPrescriptionPreview(draft, configuration, hostResult);
<PrescriptionIssueSummary
  readiness={readiness}
  medicationName={draft.name}
  expectedOrderId={orderId}
  expectedOrderRevision={revision}
  onCompletePrescription={(issue) => openEditor(issue?.fieldPath)}
/>
\`\`\`

### Limitations

- **The host owns** persistence, identity, revisions, context freshness, clinical providers, review, signing and transmission. Results from a simulated server always show a Simulation badge.
- **Issue text** is the validator's or host's \`message\` (English from \`validatePrescription\`); localize by issue \`code\` on the host. Status and action labels go through \`MessagesProvider\` and can be overridden with \`labels\`.
- **Accessibility.** Status changes announce politely. The inline disclosure is a native \`details\`/\`summary\`. The floating toggle exposes \`aria-expanded\`/\`aria-controls\`, its reasons region is keyboard-scrollable, and when it disappears it returns focus to where it came from.
- **Layout.** Floating summaries start collapsed and cap the whole panel at 20% of the dynamic viewport height; \`floatingPlacement="container"\` keeps one outside a dialog's scrolling body. Placement uses logical properties, so it follows RTL. Semantic theme tokens support dark mode and brands.`,
      },
    },
  },
  args: {
    expectedOrderId: 'rx-ui-1',
    expectedOrderRevision: '1',
    medicationName: 'Lasix',
  },
  argTypes: {
    readiness: { description: 'Shared validation and host workflow envelope.' },
    expectedOrderId: { description: 'Stable instance identity.' },
    expectedOrderRevision: { description: 'Current content revision.' },
    readOnly: { description: 'Show reasons without mutation controls.' },
    labels: { description: 'Localizable status and action copy.' },
    presentation: {
      description:
        'Inline by default; floating starts collapsed and caps the entire panel at 20dvh.',
      control: 'select',
      options: ['inline', 'floating'],
    },
    floatingPlacement: {
      description:
        'Viewport anchors to logical inline-end/bottom; container mounts outside a dialog scroll body.',
      control: 'select',
      options: ['viewport', 'container'],
    },
    onCompletePrescription: {
      description:
        'Open the full editor for this instance and first editable issue.',
    },
    onIssueAction: {
      description: 'Navigate to the field or external host remediation.',
    },
  },
};
export default meta;
type Story = StoryObj<typeof PrescriptionIssueSummary>;
export const BareLasix: Story = {
  args: { readiness: uiReadiness({ name: 'Lasix' }) },
};
export const Partial: Story = {
  args: {
    readiness: uiReadiness({
      name: 'SimDrug A',
      strength: '5 mg',
      doseForm: 'tablet',
    }),
  },
};
export const Invalid: Story = {
  args: {
    medicationName: 'SimDrug A',
    readiness: uiReadiness({ ...completeUiPrescription, quantity: '-1' }),
  },
};
export const Unknown: Story = { args: { readiness: undefined } };
export const DetailsComplete: Story = {
  args: {
    medicationName: 'SimDrug A',
    readiness: uiReadiness(completeUiPrescription),
  },
};
export const PrescriberIneligible: Story = {
  args: {
    medicationName: 'SimDrug A',
    readiness: uiReadiness(completeUiPrescription, {
      ...prescribingUiConfiguration,
      input: {
        ...prescribingUiConfiguration.input,
        context: {
          ...prescribingUiConfiguration.input.context,
          prescriber: {
            state: 'known',
            value: {
              id: 'prescriber-demo',
              name: 'Demo Prescriber',
              address: 'Simulation address',
              authorized: false,
              networkEnrolled: false,
            },
            observedAt: '2026-10-03T12:00:00.000Z',
            sourceId: 'simulation',
          },
        },
      },
    }),
  },
};
export const Blocked: Story = {
  args: {
    medicationName: 'SimDrug A',
    readiness: (() => {
      const blocked = simulatedWorkflow({
        review: 'fail',
        sign: 'fail',
        transmit: 'fail',
      });
      return {
        ...blocked,
        workflow: blocked.workflow && {
          ...blocked.workflow,
          issues: [
            {
              code: 'INTERACTION_REVIEW_REQUIRED',
              ruleId: 'simulation.interaction',
              ruleSource: 'clinical-provider',
              message:
                'Review the interaction with a current medication. Simulation only.',
              severity: 'error',
              blocks: ['review', 'sign', 'transmit'],
              remediation: 'clinical-review',
            },
          ],
        },
      };
    })(),
  },
};
export const ReadOnly: Story = {
  args: { readOnly: true, readiness: uiReadiness({ name: 'Lasix' }) },
};
export const ReadyForReview: Story = {
  args: {
    medicationName: 'SimDrug A',
    readiness: simulatedWorkflow({
      review: 'pass',
      sign: 'pass',
      transmit: 'unknown',
    }),
  },
};
export const ReadyToSend: Story = {
  args: {
    medicationName: 'SimDrug A',
    readiness: simulatedWorkflow({
      review: 'pass',
      sign: 'pass',
      transmit: 'pass',
    }),
  },
};
export const Mobile: Story = {
  args: { ...BareLasix.args },
  globals: { viewport: { value: 'mobile1', isRotated: false } },
};
export const Floating: Story = {
  args: {
    readiness: uiReadiness({ name: 'Lasix' }),
    presentation: 'floating',
  },
  render: (args) => (
    <div className="min-h-[150dvh] space-y-4">
      <h2 className="text-lg font-semibold">Prescription workspace</h2>
      <p className="text-muted-foreground max-w-lg text-sm">
        Scroll this workspace. The compact status stays visible; expand it to
        review the reasons within a panel capped at 20% of the viewport height.
      </p>
      <PrescriptionIssueSummary {...args} />
    </div>
  ),
};
export const FloatingContained: Story = {
  args: {
    ...Floating.args,
    floatingPlacement: 'container',
  },
  render: (args) => (
    <div className="border-border flex h-[70dvh] max-w-2xl flex-col overflow-hidden rounded-lg border">
      <h2 className="shrink-0 p-4 text-lg font-semibold">
        Prescription editor layout
      </h2>
      <PrescriptionIssueSummary {...args} />
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="min-h-[100dvh]">
          <p className="text-muted-foreground text-sm">
            This scrolling body leaves the summary and footer visible. The
            prescription editor also displays each issue next to its field.
          </p>
        </div>
      </div>
      <div className="border-border shrink-0 border-t p-4 text-sm">
        Editor actions remain available here.
      </div>
    </div>
  ),
};
export const ReadyToPrint: Story = {
  args: {
    medicationName: 'SimDrug A',
    readiness: uiReadiness({
      ...completeUiPrescription,
      transmission: 'print',
    }),
  },
};
