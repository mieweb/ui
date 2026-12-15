import { useState } from 'react';
import { Checkbox } from '../Checkbox/Checkbox';
import type { Meta, StoryObj } from '@storybook/react';
import { InviteUserModal } from './InviteUserModal';

const sampleRoles = [
  {
    id: 'admin',
    name: 'Administrator',
    description: 'Full access to all features and settings',
  },
  {
    id: 'manager',
    name: 'Manager',
    description: 'Can manage users and view all data',
  },
  {
    id: 'staff',
    name: 'Staff',
    description: 'Standard access for day-to-day operations',
  },
  {
    id: 'viewer',
    name: 'Viewer',
    description: 'Read-only access to view data',
  },
];

const meta: Meta<typeof InviteUserModal> = {
  id: 'users-integrations-inviteusermodal',
  title: 'BlueHive/Users & integrations/InviteUserModal',
  component: InviteUserModal,
  tags: ['autodocs', 'scope:product-specific', 'maturity:stable'],
  parameters: {
    layout: 'fullscreen',
    docs: { story: { inline: false, iframeHeight: 700 } },
  },
  args: {
    open: true,
    roles: sampleRoles,
  },
  argTypes: {
    open: {
      control: 'boolean',
      description: 'Whether the modal is open',
    },
    onOpenChange: { action: 'onOpenChange' },
    onSubmit: { action: 'onSubmit' },
    roles: {
      control: 'object',
      description: 'Available roles to assign',
    },
    defaultRoleId: {
      control: 'text',
      description: 'Default role ID',
    },
    isSubmitting: {
      control: 'boolean',
      description: 'Whether submission is in progress',
    },
    entityName: {
      control: 'text',
      description: 'Entity name (e.g., "provider" or "organization")',
    },
    entityDisplayName: {
      control: 'text',
      description: 'Entity display name',
    },
    errorMessage: {
      control: 'text',
      description: 'Error message to display',
    },
    successMessage: {
      control: 'text',
      description: 'Success message to display',
    },
  },
};

export default meta;
type Story = StoryObj<typeof InviteUserModal>;

export const Default: Story = {};

export const WithProvider: Story = {
  args: {
    entityName: 'provider',
    entityDisplayName: 'MedCare Health Services',
  },
};

export const WithEmployer: Story = {
  args: {
    entityName: 'employer',
    entityDisplayName: 'Acme Corporation',
  },
};

export const WithDefaultRole: Story = {
  args: {
    entityDisplayName: 'Healthcare Partners',
    defaultRoleId: 'staff',
  },
};

export const WithError: Story = {
  args: {
    errorMessage: 'User with this email already has an account',
  },
};

export const WithSuccess: Story = {
  args: {
    successMessage: 'Invitation sent to john@example.com',
  },
};

export const Submitting: Story = {
  args: {
    isSubmitting: true,
  },
};

export const MinimalRoles: Story = {
  args: {
    entityDisplayName: 'Simple Provider',
    roles: [
      { id: 'admin', name: 'Admin' },
      { id: 'user', name: 'User' },
    ],
  },
};

/** The caller only collects email, a role and an optional message.
 * Explicitly select from the current choices before sending. */
export const EmailAndRole: Story = {
  args: {
    entityDisplayName: 'Acme Corporation',
    showNameFields: false,
    messageMaxLength: 1500,
    roles: sampleRoles.slice(1),
  },
};

/** A caller can require confirmation after a user chooses a role. */
export const WithAccessConfirmation: Story = {
  args: { showNameFields: false, defaultRoleId: 'viewer' },
  render: function ConfirmInvite(args) {
    const [confirmed, setConfirmed] = useState(false);
    return (
      <InviteUserModal {...args} canSubmit={confirmed}>
        <Checkbox
          label="I reviewed this person's access"
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
        />
      </InviteUserModal>
    );
  },
};
