import type { Meta, StoryObj } from '@storybook/react';

import { OrderSidebar } from './OrderSidebar';

const meta: Meta<typeof OrderSidebar> = {
  component: OrderSidebar,
  id: 'orders-ordersidebar',
  title: 'BlueHive/Orders/OrderSidebar',
  tags: ['autodocs', 'scope:product-specific', 'maturity:stable'],
  parameters: {
    docs: {
      description: {
        component:
          'Show a single order beside an existing list. Use OrderCard for each summary and OrderList for filtering the collection. Provide only permitted fields and actions. The application owns authorization and loading. Supply labels and locale for translated views.',
      },
    },
    layout: 'fullscreen',
  },
  decorators: [
    (Story) => (
      <div className="bg-background relative h-[700px] w-full">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    onClose: { action: 'onClose' },
    createdAt: { control: false },
    scheduledDate: { control: false },
    actions: { control: false },
    children: { control: false },
  },
};

export default meta;
type Story = StoryObj<typeof OrderSidebar>;

export const Default: Story = {
  args: {
    open: true,
    orderId: 'ORD-2024-001',
    status: 'Pending',
    patientName: 'John Smith',
    employerName: 'Acme Corporation',
    serviceName: 'DOT Drug Screen - 5 Panel',
    createdAt: new Date('2024-01-15'),
    scheduledDate: new Date('2024-01-20'),
    priority: 'normal',
    notes: 'Patient requested morning appointment.',
    actions: [
      { id: '1', label: 'Accept', onClick: () => {} },
      { id: '2', label: 'Reject', onClick: () => {}, variant: 'outline' },
    ],
  },
};

export const UrgentOrder: Story = {
  args: {
    open: true,
    orderId: 'ORD-2024-002',
    status: 'In Progress',
    patientName: 'Jane Doe',
    employerName: 'Tech Solutions Inc',
    serviceName: 'Pre-Employment Physical',
    createdAt: new Date('2024-01-16'),
    scheduledDate: new Date('2024-01-17'),
    priority: 'urgent',
    actions: [
      { id: '1', label: 'Complete', onClick: () => {} },
      { id: '2', label: 'View Details', onClick: () => {}, variant: 'outline' },
    ],
  },
};

export const StatOrder: Story = {
  args: {
    open: true,
    orderId: 'ORD-2024-003',
    status: 'Pending',
    patientName: 'Bob Wilson',
    employerName: 'Emergency Services LLC',
    serviceName: 'Post-Accident Drug Screen',
    createdAt: new Date(),
    priority: 'stat',
    notes: 'URGENT: Post-accident screening required immediately.',
    actions: [{ id: '1', label: 'Process Now', onClick: () => {} }],
  },
};

export const CompletedOrder: Story = {
  args: {
    open: true,
    orderId: 'ORD-2024-004',
    status: 'Completed',
    patientName: 'Alice Johnson',
    employerName: 'Healthcare Partners',
    serviceName: 'Annual Physical',
    createdAt: new Date('2024-01-10'),
    scheduledDate: new Date('2024-01-12'),
    actions: [
      { id: '1', label: 'View Results', onClick: () => {}, variant: 'outline' },
      { id: '2', label: 'Print', onClick: () => {}, variant: 'secondary' },
    ],
  },
};

export const CancelledOrder: Story = {
  args: {
    open: true,
    orderId: 'ORD-2024-005',
    status: 'Cancelled',
    patientName: 'Charlie Brown',
    employerName: 'Peanuts Inc',
    serviceName: 'TB Test',
    createdAt: new Date('2024-01-08'),
    notes: 'Patient did not show up for appointment.',
    actions: [
      { id: '1', label: 'Reschedule', onClick: () => {}, variant: 'outline' },
    ],
  },
};

export const MinimalInfo: Story = {
  args: {
    open: true,
    orderId: 'ORD-2024-006',
    status: 'Pending',
    serviceName: 'Drug Screen',
  },
};

export const LocalizedSummary: Story = {
  args: {
    open: true,
    locale: 'es',
    orderId: '1048',
    status: 'Aceptado',
    labels: {
      title: 'Detalles del pedido',
      close: 'Cerrar los detalles',
      employer: 'Empresa',
      provider: 'Centro de atención',
      service: 'Servicios',
      created: 'Fecha del pedido',
      scheduled: 'Hora local de la clínica',
      notSet: 'Sin programar',
    },
    employerName: 'Industrias del Valle',
    providerName: 'Clínica de Salud Ocupacional del Centro',
    serviceName:
      'Examen físico para el trabajo y evaluación de la capacidad auditiva',
    createdAt: '2026-06-15',
    scheduledDate: '2026-06-17T07:30',
    showScheduledTime: true,
    actions: [
      {
        id: 'cancel',
        label: 'Cancelar pedido',
        onClick: () => {},
        variant: 'danger',
      },
      { id: 'new', label: 'Nuevo pedido', onClick: () => {} },
    ],
  },
};
