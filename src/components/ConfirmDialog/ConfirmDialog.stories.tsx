import type { Meta, StoryObj } from '@storybook/react';
import * as React from 'react';

import { Button } from '../Button/Button';
import { ConfirmDialog } from './ConfirmDialog';

const meta: Meta<typeof ConfirmDialog> = {
  id: 'components-confirmdialog',
  title: 'Components/Feedback/ConfirmDialog',
  component: ConfirmDialog,
  tags: ['autodocs', 'scope:general-purpose', 'maturity:beta'],
  parameters: {
    catalog: {
      entry: '@mieweb/ui',
      relationships: [
        {
          type: 'uses',
          target: 'overlays-modal',
          why: 'Modal supplies the dialog, focus management and overlay.',
        },
      ],
    },
    docs: {
      description: {
        component:
          "### What it's for\n\nA focused confirmation step, composed from Modal and Buttons, with an optional message field.\n\n### Use it when\n\nThe user must confirm one consequential action or add a note before sending an invitation.\n\n### Don't use it when\n\nUse Modal for a multi-step form, or Button directly for a reversible routine action.\n\n### Example\n\nThe parent owns open and isSubmitting; onConfirm performs the request and closes only after success.\n\n### Limitations\n\nModal manages focus and Escape. The caller owns request errors, translated labels and permission checks. Keep the body short enough for mobile.",
      },
    },
  },
};

export default meta;

type Story = StoryObj<typeof ConfirmDialog>;

function Harness(props: React.ComponentProps<typeof ConfirmDialog>) {
  const [open, setOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [lastMessage, setLastMessage] = React.useState<string | undefined>();

  return (
    <div className="space-y-3">
      <Button onClick={() => setOpen(true)}>Open dialog</Button>
      {lastMessage !== undefined && (
        <div className="border-border bg-muted rounded-md border p-3 text-sm">
          <strong>Last confirmed message:</strong>{' '}
          {lastMessage || <em>(none)</em>}
        </div>
      )}
      <ConfirmDialog
        {...props}
        open={open}
        onOpenChange={setOpen}
        isSubmitting={submitting}
        onConfirm={async (message) => {
          setSubmitting(true);
          await new Promise((r) => setTimeout(r, 600));
          setSubmitting(false);
          setLastMessage(message ?? '');
          setOpen(false);
        }}
      />
    </div>
  );
}

export const Default: Story = {
  render: (args) => <Harness {...args} />,
  args: {
    title: 'Remove user?',
    description:
      'They will lose access to this organization immediately. You can re-invite them later.',
    confirmLabel: 'Remove',
    submittingLabel: 'Removing…',
    variant: 'danger',
  },
};

export const SendEnrollmentEmail: Story = {
  render: (args) => <Harness {...args} />,
  args: {
    title: 'Send enrollment email?',
    description:
      'An enrollment invitation will be sent to jane.doe@example.com. You can optionally include a personal note below.',
    confirmLabel: 'Send Email',
    messageField: {
      placeholder:
        "Add a personal note — e.g. 'Welcome to the team! Let us know if you have questions.'",
      helperText: 'Included in the invitation email.',
    },
  },
};

export const RequiredMessage: Story = {
  render: (args) => <Harness {...args} />,
  args: {
    title: 'Reject claim?',
    description:
      'Please provide a reason — it will be shared with the submitter.',
    confirmLabel: 'Reject',
    submittingLabel: 'Rejecting…',
    variant: 'danger',
    messageField: {
      label: 'Rejection reason',
      placeholder: 'Explain why this claim is being rejected…',
      required: true,
      minLength: 10,
    },
  },
};

export const InfoOnly: Story = {
  render: (args) => <Harness {...args} />,
  args: {
    title: 'Publish changes?',
    description:
      'Your changes will be visible to all employees in this organization.',
    confirmLabel: 'Publish',
    submittingLabel: 'Publishing…',
  },
};

export const WarningWithReason: Story = {
  render: (args) => <Harness {...args} />,
  args: {
    variant: 'warning',
    title: '¿Cambiar la cita?',
    confirmLabel: 'Cambiar',
    submittingLabel: 'Cambiando…',
    cancelLabel: 'Cancelar',
    messageField: {
      label: 'Motivo',
      required: true,
      minLength: 3,
      requiredError: 'Escribe un motivo.',
      minLengthError: (minimum) => `Escribe al menos ${minimum} caracteres.`,
    },
  },
};
