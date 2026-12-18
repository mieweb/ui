import type { Meta, StoryObj } from '@storybook/react';

import { UserBadge } from './UserBadge';

const meta: Meta<typeof UserBadge> = {
  id: 'components-userbadge',
  title: 'Components/Identity/UserBadge',
  component: UserBadge,
  tags: ['autodocs', 'scope:general-purpose', 'maturity:beta'],
  parameters: {
    catalog: {
      entry: '@mieweb/ui',
      relationships: [
        {
          type: 'uses',
          target: 'components-useravatar',
          why: 'UserAvatar supplies the compact identity image.',
        },
      ],
    },
    docs: {
      description: {
        component:
          "### What it's for\n\nAn inline identity with avatar, name, optional profile navigation and a hover/focus preview.\n\n### Use it when\n\nA person appears in a row and users need quick profile context without leaving it.\n\n### Don't use it when\n\nUse UserAvatar for an image-only treatment, or a full profile page for editing or lengthy details.\n\n### Example\n\nPass name, email and href from an authorized user record; the router can handle onNavigate.\n\n### Limitations\n\nThe caller controls visible personal data and localized labels. Essential actions must remain available outside the hover preview, especially on touch devices.",
      },
    },
  },
  argTypes: {
    onNavigate: { action: 'navigate' },
    size: { control: 'inline-radio', options: ['xs', 'sm', 'md'] },
    status: { control: 'inline-radio', options: ['active', 'inactive', null] },
  },
};

export default meta;
type Story = StoryObj<typeof UserBadge>;

export const Default: Story = {
  args: {
    name: 'Will Reiske',
    email: 'will@bluehive.com',
    status: 'active',
    href: '/employer/acme/users/u-123',
    roles: ['Employer Admin', 'View Orders'],
    lastActiveLabel: '2 hours ago',
  },
};

export const WithSubtitle: Story = {
  args: {
    ...Default.args,
    subtitle: 'Employer Admin',
  },
};

export const WithDetails: Story = {
  args: {
    ...Default.args,
    details: [
      { label: 'Orders placed', value: 42 },
      { label: 'Member since', value: 'Jan 2024' },
    ],
  },
};

export const Inactive: Story = {
  args: {
    ...Default.args,
    name: 'Dana Lee',
    email: 'dana@example.com',
    status: 'inactive',
    lastActiveLabel: '3 months ago',
    roles: ['View Orders'],
  },
};

export const AvatarOnly: Story = {
  args: {
    ...Default.args,
    avatarOnly: true,
  },
};

export const NoProfileLink: Story = {
  args: {
    name: 'System',
    email: undefined,
    href: undefined,
    disableHoverCard: true,
  },
};

// A non-navigating preview remains reachable by keyboard. Press Escape to close it.
export const KeyboardPreview: Story = {
  args: {
    name: 'Ada Example',
    status: 'active',
    avatarOnly: true,
    roles: ['Clínica'],
    lastActiveLabel: 'Hoy',
    labels: {
      active: 'En línea',
      lastActive: 'Última actividad',
      preview: (name) => `Perfil de ${name}`,
    },
  },
};

export const Sizes: Story = {
  render: (args) => (
    <div className="flex flex-col gap-4">
      <UserBadge {...args} size="xs" />
      <UserBadge {...args} size="sm" />
      <UserBadge {...args} size="md" />
    </div>
  ),
  args: {
    name: 'Will Reiske',
    email: 'will@bluehive.com',
    status: 'active',
    href: '/employer/acme/users/u-123',
    roles: ['Employer Admin'],
  },
};

export const InProse: Story = {
  render: (args) => (
    <p className="text-foreground max-w-md text-sm">
      This order was placed by <UserBadge {...args} avatarOnly /> earlier today.
      Hover the avatar for a quick preview, or click through to the full
      profile.
    </p>
  ),
  args: {
    name: 'Will Reiske',
    email: 'will@bluehive.com',
    status: 'active',
    href: '/employer/acme/users/u-123',
    roles: ['Employer Admin'],
    lastActiveLabel: '2 hours ago',
  },
};
