import type { Meta, StoryObj } from '@storybook/react';

import { PhoneNumber } from './PhoneNumber';

const meta: Meta<typeof PhoneNumber> = {
  id: 'components-phonenumber',
  title: 'Components/Identity/PhoneNumber',
  component: PhoneNumber,
  tags: ['autodocs', 'scope:general-purpose', 'maturity:beta'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Display a phone number that is automatically formatted and hyperlinked via `tel:` so it opens the device dialer on tap. Seven-digit local numbers, ten-digit North American numbers with an optional 1 prefix and international numbers starting with + can be dialed. Invalid numbers stay plain text. Use labels to localize call and extension text. Accepts raw strings or structured `{ number, type, extension }` entries.',
      },
    },
  },
  argTypes: {
    size: { control: 'select', options: ['xs', 'sm', 'md', 'lg'] },
    tone: { control: 'select', options: ['muted', 'link', 'plain'] },
    showIcon: { control: 'boolean' },
    clickable: { control: 'boolean' },
    stopPropagation: { control: 'boolean' },
    icon: { control: false },
    value: { control: false },
    fallback: { control: false },
  },
};

export default meta;
type Story = StoryObj<typeof PhoneNumber>;

export const Default: Story = {
  args: { value: '3175550123' },
};

export const WithIcon: Story = {
  args: { value: '3175550123', showIcon: true },
};

export const LinkTone: Story = {
  args: { value: '3175550123', tone: 'link', size: 'md' },
};

export const StructuredEntry: Story = {
  args: {
    value: { number: '3175550123', type: 'Cell' },
    showIcon: true,
  },
};

export const WithExtension: Story = {
  args: {
    value: { number: '3175550123', type: 'Work', extension: '4567' },
    showIcon: true,
  },
};

export const International: Story = {
  args: { value: '+442071838750', tone: 'link' },
};

export const NANPWithCountryCode: Story = {
  args: { value: '+13175550123', tone: 'link' },
};

export const NotClickable: Story = {
  args: { value: '3175550123', clickable: false, tone: 'plain' },
};

export const Empty: Story = {
  args: { value: '' },
};

export const Invalid: Story = {
  args: { value: 'call 555' },
};

export const Sizes: Story = {
  render: () => (
    <div className="flex flex-col gap-2">
      <PhoneNumber value="3175550123" size="xs" showIcon />
      <PhoneNumber value="3175550123" size="sm" showIcon />
      <PhoneNumber value="3175550123" size="md" showIcon />
      <PhoneNumber value="3175550123" size="lg" showIcon />
    </div>
  ),
};

export const Tones: Story = {
  render: () => (
    <div className="flex flex-col gap-2">
      <PhoneNumber value="3175550123" tone="muted" />
      <PhoneNumber value="3175550123" tone="link" />
      <PhoneNumber value="3175550123" tone="plain" />
    </div>
  ),
};

export const InRow: Story = {
  render: () => (
    <div className="bg-card flex w-full max-w-96 items-center justify-between gap-3 rounded-lg border p-3">
      <button
        type="button"
        className="hover:bg-muted/50 focus-visible:ring-ring min-w-0 flex-1 rounded text-start text-sm font-medium focus-visible:ring-2"
        onClick={() => window.alert('Row clicked')}
      >
        Jake Pollard
      </button>
      <PhoneNumber value={{ number: '3175550123', type: 'Cell' }} showIcon />
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story:
          'The name and phone are separate controls. Use Tab to move from the row action to the phone link, then Enter to open the dialer.',
      },
    },
  },
};

export const Mobile: Story = {
  args: { value: '3175550123', showIcon: true, tone: 'link' },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
};
