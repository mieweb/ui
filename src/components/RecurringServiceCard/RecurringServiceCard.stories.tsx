import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import { expect, within } from 'storybook/test';
import { Button } from '../Button';
import {
  RecurringServiceCard,
  RecurringServiceAddCard,
  RecurringServiceSetupModal,
  RecurringServiceGrid,
  type RecurringService,
  type RecurringServiceFormData,
  type RecurringServiceCardState,
} from './RecurringServiceCard';

const meta: Meta<typeof RecurringServiceCard> = {
  id: 'services-recurringservicecard',
  title: 'BlueHive/Services/RecurringServiceCard',
  component: RecurringServiceCard,
  tags: ['autodocs', 'scope:product-specific', 'maturity:stable'],
  argTypes: {
    state: {
      control: 'select',
      options: [
        undefined,
        'default',
        'success',
        'primary',
        'warning',
        'error',
        'disabled',
      ] as (RecurringServiceCardState | undefined)[],
      description:
        'Card state - controls border color and status icon. If not set, uses neutral gray styling.',
    },
    showProvider: {
      control: 'boolean',
      description: 'Whether to show the provider name',
    },
  },
};

export default meta;
type Story = StoryObj<typeof RecurringServiceCard>;

const sampleService: RecurringService = {
  id: '1',
  serviceName: 'DOT Physical Examination',
  serviceId: 'srv-001',
  providerName: 'MedExpress Urgent Care',
  providerId: 'prv-001',
  occurrence: 'annually',
  nextOrder: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days from now
  overrideConsent: false,
};

const sampleServices: RecurringService[] = [
  sampleService,
  {
    id: '2',
    serviceName: 'Drug Screen - 5 Panel',
    serviceId: 'srv-002',
    providerName: 'Quest Diagnostics',
    providerId: 'prv-002',
    occurrence: 'quarterly',
    nextOrder: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000),
    overrideConsent: true,
  },
  {
    id: '3',
    serviceName: 'Hearing Test',
    serviceId: 'srv-003',
    providerName: 'AudioHealth Center',
    providerId: 'prv-003',
    occurrence: 'semi-annually',
    nextOrder: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
    overrideConsent: false,
  },
];

export const Default: Story = {
  args: {
    service: sampleService,
    showProvider: true,
  },
};

// State variants
export const SuccessState: Story = {
  args: {
    service: sampleService,
    showProvider: true,
    state: 'success',
  },
};

export const PrimaryState: Story = {
  args: {
    service: sampleService,
    showProvider: true,
    state: 'primary',
  },
};

export const WarningState: Story = {
  args: {
    service: sampleService,
    showProvider: true,
    state: 'warning',
  },
};

export const ErrorState: Story = {
  args: {
    service: sampleService,
    showProvider: true,
    state: 'error',
  },
};

export const DisabledState: Story = {
  args: {
    service: sampleService,
    showProvider: true,
    state: 'disabled',
  },
};

export const WithConsentOverride: Story = {
  args: {
    service: {
      ...sampleService,
      overrideConsent: true,
    },
  },
};

export const NoProvider: Story = {
  args: {
    service: sampleService,
    showProvider: false,
  },
};

export const PastDueOrder: Story = {
  args: {
    service: {
      ...sampleService,
      nextOrder: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), // 7 days ago
    },
  },
};

export const AddCard: StoryObj<typeof RecurringServiceAddCard> = {
  render: () => (
    <div className="max-w-sm">
      <RecurringServiceAddCard onClick={() => window.alert('Add clicked')} />
    </div>
  ),
};

const setupModalProviders = [
  { id: '1', name: 'MedExpress Urgent Care' },
  { id: '2', name: 'Quest Diagnostics' },
  { id: '3', name: 'AudioHealth Center' },
];

const setupModalServices = [
  { id: '1', name: 'DOT Physical Examination' },
  { id: '2', name: 'Drug Screen - 5 Panel' },
  { id: '3', name: 'Hearing Test' },
  { id: '4', name: 'Vision Test' },
];

function SetupModalWrapper() {
  const [open, setOpen] = useState(true);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="bg-primary-800 text-primary-foreground rounded-lg px-4 py-2"
      >
        Open Modal
      </button>
      <RecurringServiceSetupModal
        open={open}
        onClose={() => setOpen(false)}
        onSave={(data) => {
          console.log('Save:', data);
          setOpen(false);
        }}
        providers={setupModalProviders}
        services={setupModalServices}
      />
    </>
  );
}

export const SetupModal: StoryObj<typeof RecurringServiceSetupModal> = {
  render: () => <SetupModalWrapper />,
};

function SetupModalBrandedPortalWrapper() {
  const [open, setOpen] = useState(true);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="bg-primary-800 text-primary-foreground rounded-lg px-4 py-2"
      >
        Open Modal
      </button>
      <RecurringServiceSetupModal
        open={open}
        onClose={() => setOpen(false)}
        onSave={(data) => {
          console.log('Save:', data);
          setOpen(false);
        }}
        showProviderSelector={false}
        services={setupModalServices.slice(0, 3)}
      />
    </>
  );
}

export const SetupModalBrandedPortal: StoryObj<
  typeof RecurringServiceSetupModal
> = {
  render: () => <SetupModalBrandedPortalWrapper />,
};

const gridProviders = [
  { id: 'prv-001', name: 'MedExpress Urgent Care' },
  { id: 'prv-002', name: 'Quest Diagnostics' },
  { id: 'prv-003', name: 'AudioHealth Center' },
];

const gridServices = [
  { id: 'srv-001', name: 'DOT Physical Examination' },
  { id: 'srv-002', name: 'Drug Screen - 5 Panel' },
  { id: 'srv-003', name: 'Hearing Test' },
  { id: 'srv-004', name: 'Vision Test' },
];

function GridWrapper() {
  const [services, setServices] = useState(sampleServices);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<RecurringService | null>(
    null
  );

  const handleDelete = (service: RecurringService) => {
    if (confirm(`Delete ${service.serviceName}?`)) {
      setServices(services.filter((s) => s.id !== service.id));
    }
  };

  const handleEdit = (service: RecurringService) => {
    setEditingService(service);
    setModalOpen(true);
  };

  const handleAdd = () => {
    setEditingService(null);
    setModalOpen(true);
  };

  const handleSave = (data: RecurringServiceFormData) => {
    console.log('Save:', data);
    setModalOpen(false);
  };

  return (
    <>
      <RecurringServiceGrid
        services={services}
        onDelete={handleDelete}
        onEdit={handleEdit}
        onAdd={handleAdd}
      />
      <RecurringServiceSetupModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
        initialData={
          editingService
            ? {
                providerId: editingService.providerId,
                serviceId: editingService.serviceId,
                occurrence: editingService.occurrence,
                overrideConsent: editingService.overrideConsent || false,
              }
            : undefined
        }
        providers={gridProviders}
        services={gridServices}
      />
    </>
  );
}

export const Grid: StoryObj<typeof RecurringServiceGrid> = {
  render: () => <GridWrapper />,
};

export const GridBrandedPortal: StoryObj<typeof RecurringServiceGrid> = {
  render: (args) => <RecurringServiceGrid {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(sampleService.serviceName)).toBeVisible();
    await expect(
      canvas.queryByText('MedExpress Urgent Care')
    ).not.toBeInTheDocument();
  },
  args: {
    services: sampleServices,
    showProvider: false,
  },
};

export const EmptyGrid: StoryObj<typeof RecurringServiceGrid> = {
  render: (args) => <RecurringServiceGrid {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('button', { name: 'Setup Recurring Service' })
    ).toBeVisible();
  },
  args: {
    services: [],
    onAdd: () => {},
    showProvider: true,
  },
};

const intervals = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'daily', label: 'Daily' },
];

function DatedScheduleExample() {
  const [postalCode, setPostalCode] = useState('85004');
  const [serviceId, setServiceId] = useState('');
  const [open, setOpen] = useState(true);
  const [schedule, setSchedule] = useState<RecurringServiceFormData>();
  return (
    <>
      <Button onClick={() => setOpen(true)}>Set a schedule</Button>
      <RecurringServiceSetupModal
        open={open}
        onClose={() => setOpen(false)}
        providers={setupModalProviders}
        services={setupModalServices}
        providerSearch={{
          postalCode,
          onPostalCodeChange: setPostalCode,
          onServiceChange: setServiceId,
          status:
            serviceId && postalCode.length === 5
              ? 'Choose a nearby clinic'
              : 'Choose a service and enter a five-digit ZIP code',
        }}
        showConsentOverride={false}
        schedule={{ minDate: '2027-01-01', maxQuantity: 100 }}
        initialData={schedule}
        occurrences={intervals}
        labels={{ title: 'Schedule a service', save: 'Review schedule' }}
        onSave={(data) => {
          setSchedule(data);
          setOpen(false);
        }}
      >
        <p className="text-muted-foreground text-sm">
          Each order requires employee consent. Review the current price before
          confirming.
        </p>
      </RecurringServiceSetupModal>
      {schedule && (
        <p role="status">
          First order on {schedule.nextOrder} · {schedule.quantity} per order
        </p>
      )}
    </>
  );
}

/** Require calendar dates and quantities and remove the consent override. */
export const DatedSchedule: StoryObj<typeof RecurringServiceSetupModal> = {
  render: () => <DatedScheduleExample />,
};

/** Keep schedules under review visible without exposing destructive actions. */
export const ScheduleReview: StoryObj<typeof RecurringServiceGrid> = {
  render: (args) => <RecurringServiceGrid {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/An order is being reviewed/)).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'Delete DOT Physical Examination' })
    ).toBeVisible();
    await expect(
      canvas.getAllByRole('button', { name: /^Delete / })
    ).toHaveLength(1);
  },
  args: {
    services: [
      {
        ...sampleService,
        quantity: 2,
        occurrence: 'weekly',
        nextOrder: '2027-01-15',
      },
      {
        ...sampleServices[1],
        quantity: 1,
        occurrence: 'daily',
        readOnly: true,
        nextOrder: '2027-01-08',
        note: 'An order is being reviewed. Changes are temporarily unavailable.',
      },
    ],
    occurrences: intervals,
    formatNextOrder: (date) =>
      new Date(date).toLocaleDateString('en-US', { timeZone: 'UTC' }),
    onDelete: () => {},
  },
};

export const Mobile: Story = {
  args: {
    service: sampleService,
  },
  parameters: {
    viewport: { defaultViewport: 'mobile1' },
  },
};
