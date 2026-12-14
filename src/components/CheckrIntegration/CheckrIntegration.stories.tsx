import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import {
  CheckrIntegration,
  type BackgroundCheckReport,
} from './CheckrIntegration';

const samplePackages = [
  {
    id: 'basic',
    name: 'Basic Package',
    description: 'Criminal background check',
  },
  {
    id: 'standard',
    name: 'Standard Package',
    description: 'Criminal + Employment verification',
  },
  {
    id: 'professional',
    name: 'Professional Package',
    description: 'Criminal + Employment + Education verification',
  },
  {
    id: 'dot',
    name: 'DOT Compliant',
    description: 'Full DOT-compliant background check',
  },
];

const sampleReports: BackgroundCheckReport[] = [
  {
    id: '1',
    candidate: {
      id: 'c1',
      name: 'John Doe',
      email: 'john.doe@example.com',
      phone: '555-1234',
    },
    status: 'complete',
    createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
    completedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
    packageName: 'Standard Package',
    result: 'clear',
    reportUrl: 'https://checkr.com/reports/123',
  },
  {
    id: '2',
    candidate: {
      id: 'c2',
      name: 'Jane Smith',
      email: 'jane.smith@example.com',
    },
    status: 'running',
    createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
    packageName: 'DOT Compliant',
  },
  {
    id: '3',
    candidate: {
      id: 'c3',
      name: 'Bob Wilson',
      email: 'bob.wilson@example.com',
    },
    status: 'complete',
    createdAt: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
    completedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
    packageName: 'Professional Package',
    result: 'consider',
    reportUrl: 'https://checkr.com/reports/456',
  },
  {
    id: '4',
    candidate: {
      id: 'c4',
      name: 'Alice Johnson',
      email: 'alice.j@example.com',
    },
    status: 'pending',
    createdAt: new Date(),
    packageName: 'Basic Package',
  },
];

const meta: Meta<typeof CheckrIntegration> = {
  id: 'users-integrations-checkrintegration',
  title: 'BlueHive/Users & integrations/CheckrIntegration',
  component: CheckrIntegration,
  tags: ['autodocs', 'scope:product-specific', 'maturity:stable'],
  parameters: {
    docs: {
      description: {
        component: `### What it's for

Employer administrators connect a Checkr account and invite a candidate to a screening package.

### Use it when

Supply current packages and return a promise from the invitation handler. Use onInviteByEmail for a hosted application that collects the remaining details. It takes precedence over onInviteCandidate, which also collects name and phone. Resolve it when the partner accepts the invitation. Reject it to keep the draft in the dialog. Supply a translated inviteFailed message that omits sensitive details.

### Don't use it when

For ordinary contacts use [AddContactModal](?path=/docs/users-integrations-addcontactmodal--docs). For confirmation before removing a connection, pair onDisconnect with [ConfirmDialog](?path=/docs/components-confirmdialog--docs).

### Example

Open Invitations only for an email invitation without a report feed. The dashboard link opens Checkr separately without an account identifier. The first package is selected when opening the form. Try Invitation error with synthetic details to see the retry state.

### Limitations

The host owns authorization, OAuth, partner calls and translations. Set showReports to false when the account has no report feed. Never pass credentials or raw partner failure text to this component. Use synthetic values in Storybook.`,
      },
    },
  },
  argTypes: {
    connected: {
      control: 'boolean',
      description: 'Whether Checkr is connected',
      table: {
        defaultValue: { summary: 'false' },
      },
    },
    account: {
      control: 'object',
      description: 'Account information (name, plan)',
    },
    reports: {
      control: 'object',
      description: 'Array of background check reports',
    },
    packages: {
      control: 'object',
      description: 'Available background check packages',
    },
    loading: {
      control: 'boolean',
      description: 'Loading state',
      table: {
        defaultValue: { summary: 'false' },
      },
    },
    error: {
      control: 'text',
      description: 'Error message to display',
    },
    onConnect: {
      action: 'connect',
      description: 'Callback when Connect button is clicked',
    },
    onDisconnect: {
      action: 'disconnect',
      description: 'Callback when Disconnect button is clicked',
    },
    onInviteCandidate: {
      description: 'Callback when a candidate is invited',
    },
    onViewReport: {
      action: 'viewReport',
      description: 'Callback when a single report is viewed',
    },
    onViewSelected: {
      action: 'viewSelected',
      description: 'Callback when View Details is clicked for selected reports',
    },
    onExportSelected: {
      action: 'exportSelected',
      description: 'Callback when Export Selected is clicked',
    },
    onRefresh: {
      action: 'refresh',
      description: 'Callback when Refresh button is clicked',
    },
    labels: {
      control: 'object',
      description: 'Custom labels for UI text',
    },
    className: {
      control: 'text',
      description: 'Additional CSS classes',
    },
  },
  args: {
    packages: samplePackages,
  },
};

export default meta;
type Story = StoryObj<typeof CheckrIntegration>;

// Playground story that respects all Storybook controls
export const Playground: Story = {
  args: {
    connected: true,
    account: { name: 'BlueHive Inc.', plan: 'Enterprise' },
    reports: sampleReports,
    packages: samplePackages,
    loading: false,
    error: '',
  },
};

// Wrapper for Default story with interactive state
function CheckrIntegrationWrapper() {
  const [connected, setConnected] = useState(true);
  const [reports, setReports] = useState(sampleReports);

  return (
    <CheckrIntegration
      connected={connected}
      account={{ name: 'BlueHive Inc.', plan: 'Enterprise' }}
      reports={reports}
      packages={samplePackages}
      onConnect={() => setConnected(true)}
      onDisconnect={() => setConnected(false)}
      onInviteCandidate={(candidate, packageId) => {
        setReports([
          ...reports,
          {
            id: String(Date.now()),
            candidate: { id: String(Date.now()), ...candidate },
            status: 'pending',
            createdAt: new Date(),
            packageName: samplePackages.find((p) => p.id === packageId)?.name,
          },
        ]);
      }}
      onViewReport={(report) => {
        if (report.reportUrl)
          window.open(report.reportUrl, '_blank', 'noopener,noreferrer');
      }}
      onViewSelected={() => console.log('View selection')}
      onExportSelected={() => console.log('Export selection')}
      onRefresh={() => console.log('Refresh')}
    />
  );
}

export const InteractiveDemo: Story = {
  render: () => <CheckrIntegrationWrapper />,
};

export const NotConnected: Story = {
  args: {
    connected: false,
    packages: samplePackages,
  },
};

export const WithError: Story = {
  args: {
    connected: true,
    account: { name: 'BlueHive Inc.' },
    reports: [],
    packages: samplePackages,
    error: 'Failed to fetch reports from Checkr. Please try again.',
  },
};

export const Loading: Story = {
  args: {
    connected: true,
    account: { name: 'BlueHive Inc.' },
    loading: true,
    packages: samplePackages,
  },
};

export const NoReports: Story = {
  args: {
    connected: true,
    account: { name: 'BlueHive Inc.', plan: 'Basic' },
    reports: [],
    packages: samplePackages,
  },
};

export const WithAdverseAction: Story = {
  args: {
    connected: true,
    account: { name: 'BlueHive Inc.' },
    reports: [
      {
        id: '1',
        candidate: {
          id: 'c1',
          name: 'Problem Candidate',
          email: 'problem@example.com',
        },
        status: 'complete',
        createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
        completedAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
        packageName: 'Standard Package',
        result: 'adverse_action',
        reportUrl: 'https://checkr.com/reports/789',
      },
    ],
    packages: samplePackages,
  },
};

export const MixedStatuses: Story = {
  args: {
    connected: true,
    account: { name: 'BlueHive Inc.' },
    reports: [
      {
        id: '1',
        candidate: {
          id: 'c1',
          name: 'Pending Person',
          email: 'pending@example.com',
        },
        status: 'pending',
        createdAt: new Date(),
      },
      {
        id: '2',
        candidate: {
          id: 'c2',
          name: 'Running Person',
          email: 'running@example.com',
        },
        status: 'running',
        createdAt: new Date(),
      },
      {
        id: '3',
        candidate: {
          id: 'c3',
          name: 'Complete Person',
          email: 'complete@example.com',
        },
        status: 'complete',
        result: 'clear',
        createdAt: new Date(),
      },
      {
        id: '4',
        candidate: {
          id: 'c4',
          name: 'Failed Person',
          email: 'failed@example.com',
        },
        status: 'failed',
        createdAt: new Date(),
      },
      {
        id: '5',
        candidate: {
          id: 'c5',
          name: 'Expired Person',
          email: 'expired@example.com',
        },
        status: 'expired',
        createdAt: new Date(),
      },
    ],
    packages: samplePackages,
  },
};

export const Mobile: Story = {
  args: {
    connected: true,
    account: { name: 'BlueHive Inc.' },
    reports: sampleReports.slice(0, 2),
    packages: samplePackages,
  },
  parameters: {
    viewport: { defaultViewport: 'mobile1' },
  },
};

export const InvitationsOnly: Story = {
  args: {
    connected: true,
    account: { name: 'Example Logistics' },
    showReports: false,
    dashboard: 'staging',
    onInviteByEmail: async () => {},
    onDisconnect: () => {},
    onRefresh: () => {},
  },
};

export const InvitationError: Story = {
  args: {
    ...InvitationsOnly.args,
    onInviteByEmail: async () => {
      throw new Error('Simulated rejection');
    },
  },
};

export const NoPackages: Story = {
  args: { ...InvitationsOnly.args, packages: [] },
};
