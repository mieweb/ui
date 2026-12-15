import type { Meta, StoryObj } from '@storybook/react-vite';
import { directoryMockLoader, protectContactPreview } from './demo/browserMock';
import { captureScenarioControl } from './demo/contactImport';
import { registrationForms } from './demo/registrationForms';
import { DirectoryWorkbench } from './stories/DirectoryWorkbench';
import portraitCredits from './demo/portraits/README.md?url';

const meta: Meta<typeof DirectoryWorkbench> = {
  loaders: [protectContactPreview],
  id: 'records-entity-search-device',
  title: 'Modules/Records/Device contacts',
  component: DirectoryWorkbench,
  render: (args, context) => (
    <DirectoryWorkbench
      {...args}
      key={args.scenario}
      locale={String(context.globals.locale ?? 'en')}
    />
  ),
  args: { scenario: 'live' },
  argTypes: { scenario: captureScenarioControl },
  globals: { viewport: { value: 'mobile2', isRotated: false } },
  tags: ['autodocs', 'scope:application-local', 'maturity:experimental'],
  parameters: {
    layout: 'fullscreen',
    mobilePreview: { mode: 'standalone' },
    docs: {
      story: { inline: false },
      description: {
        component: `### What it's for

A phone host for the shared EntitySearch module. The local and device sources draw Rachel Green, Monica Geller and Joey Tribbiani from the same fictional directory.

### Use it when

Choose the person-plus button to enter a contact manually or scan with your camera. Available methods depend on camera access and the formats your device can read. Use Device Address Book to try changing permission while searching or viewing Saved. Connected Device also queries the protected EHR through the same HTTP adapter as the web workbench.

### Don't use it when

Native address book permission dialogs and device contact writes need an application host.

### Example

Open **Search guide** in the running example for names to try, what each permission allows, and a link to the fictional directory. Device Address Book starts with permission **Not requested**. In **More options**, grant **Full access**, then open Monica and choose **Save to list**. Limit access to Rachel and open **Saved**. Grant access to Monica again and her bookmark resolves to the original contact. To try identifiers, choose **Add local contact → Enter manually → Add identifier**. Choose an existing numbering system or add one for an outside issuer. Supply a full name, short name and optional OID. Use the same authority for the next contact, or enter its short name and the complete number in search. In Connected Device, try **EH-1826648** with the protected source enabled.

### Limitations

Device contacts and permissions are simulated in memory. Personal-only stories do all searches locally. The connected story sends a query to the protected source only when that source is part of the selected scope. [Portrait credits and licenses](${portraitCredits})`,
      },
    },
  },
};
export default meta;
type Story = StoryObj<typeof DirectoryWorkbench>;
export const ConnectedDevice: Story = {
  args: { host: 'connected', initialPermission: 'full' },
  loaders: [directoryMockLoader()],
};

export const ProtectedLookup: Story = {
  ...ConnectedDevice,
  args: { ...ConnectedDevice.args, initialQuery: 'Horner' },
  parameters: {
    docs: {
      description: {
        story:
          'Open the masked match to try Unmask. Search for Patel and choose Break Glass in More options to try discovery-only access.',
      },
    },
  },
};

export const PersonalContacts: Story = { args: { host: 'personal' } };

export const DeviceAddressBook: Story = { args: { host: 'device' } };

export const ContactCard: Story = {
  ...ConnectedDevice,
  args: { ...ConnectedDevice.args, initialQuery: 'Geller' },
  parameters: {
    docs: {
      description: {
        story: 'Choose Monica Geller to view her device contact card.',
      },
    },
  },
};

export const AddDeviceContact: Story = {
  ...ConnectedDevice,
  name: 'Add a device contact',
};

export const PhoneRegistration: Story = {
  ...ConnectedDevice,
  name: 'Phone registration',
  args: { ...ConnectedDevice.args, registration: 'phone' },
  parameters: {
    docs: {
      description: {
        story: `Choose Add local contact, then Enter manually. Enter a mobile number and optionally a work mobile number. Expand Email addresses to collect email. Save to view the labeled contact methods in the device address book. [Open the phone registration eSheet (YAML)](${registrationForms.phone.url}).`,
      },
    },
  },
};
