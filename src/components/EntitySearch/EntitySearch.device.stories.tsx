import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { directoryMockLoader, protectContactPreview } from './demo/browserMock';
import { captureScenarioControl } from './demo/contactImport';
import { checkOrdinaryReveal } from './stories/accessInteractions';
import { DirectoryWorkbench } from './stories/DirectoryWorkbench';
import { copyForLocale } from './stories/workbenchLabels';
import { directoryToolbar } from './stories/toolbarInteractions';
import {
  checkProtectedDiscovery,
  openContactCard,
} from './stories/workbenchInteractions';
import portraitCredits from './demo/portraits/README.md?url';

const meta: Meta<typeof DirectoryWorkbench> = {
  loaders: [protectContactPreview],
  id: 'records-entity-search-device',
  title: 'Modules/Records/Device contacts',
  component: DirectoryWorkbench,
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

Open **Search guide** in the running example for names to try, what each permission allows, and a link to the fictional directory. Save Monica in Device Address Book. Limit access to Rachel and open Saved. Grant access to Monica again and her bookmark resolves to the original contact. To try identifiers, choose **Add local contact → Enter manually → Add identifier**. Choose an existing numbering system or add one for an outside issuer. The new choice is available when you add another contact during the same story session.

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
  render: (args, context) => (
    <DirectoryWorkbench
      {...args}
      key={args.scenario}
      locale={String(context.globals.locale ?? 'en')}
    />
  ),
  play: async ({ canvasElement, globals }) => {
    const copy = copyForLocale(globals.locale);
    await expect(
      within(canvasElement).getByRole('searchbox', { name: copy.search })
    ).toBeVisible();
  },
};

export const ProtectedLookup: Story = {
  ...ConnectedDevice,
  play: async ({ canvasElement, globals }) => {
    const copy = copyForLocale(globals.locale);
    const toolbar = directoryToolbar(canvasElement, copy);
    const canvas = within(canvasElement);
    await canvas.findByRole('button', { name: /Rachel Green/ });
    await checkOrdinaryReveal(canvasElement, globals.locale, 'results');
    await checkProtectedDiscovery(canvasElement, globals.locale);
    await toolbar.selectSource('all');
    await userEvent.clear(canvas.getByRole('searchbox', { name: copy.search }));
  },
};
export const PersonalContacts: Story = {
  args: { host: 'personal' },
  render: (args, context) => (
    <DirectoryWorkbench
      {...args}
      key={args.scenario}
      locale={String(context.globals.locale ?? 'en')}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('button', { name: /Rachel Green/ });
    await canvas.findByRole('button', { name: /Monica Geller/ });
    await canvas.findByRole('button', { name: /Joey Tribbiani/ });
  },
};
export const DeviceAddressBook: Story = {
  args: { host: 'device' },
  render: (args, context) => (
    <DirectoryWorkbench
      {...args}
      key={args.scenario}
      locale={String(context.globals.locale ?? 'en')}
    />
  ),
  play: async ({ canvasElement, globals }) => {
    const copy = copyForLocale(globals.locale);
    const toolbar = directoryToolbar(canvasElement, copy);
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole('button', { name: /Monica Geller/ })
    ).not.toBeInTheDocument();
    await toolbar.setPermission('full');
    const search = canvas.getByRole('searchbox', { name: copy.search });
    await userEvent.type(search, 'Geller');
    await userEvent.click(
      await canvas.findByRole('button', { name: /Monica Geller/ })
    );
    const page = within(canvasElement.ownerDocument.body);
    const dialog = within(
      await page.findByRole('dialog', {
        name: 'Monica Geller',
      })
    );
    await userEvent.click(dialog.getByRole('button', { name: copy.bookmark }));
    await userEvent.click(dialog.getByRole('button', { name: copy.close }));
    await toolbar.setPermission('rachel');
    await toolbar.selectSource('saved');
    await expect(
      canvas.queryByRole('button', { name: /Monica Geller/ })
    ).not.toBeInTheDocument();
    await toolbar.setPermission('rachel-monica');
    await canvas.findByRole('button', { name: /Monica Geller/ });
    await toolbar.setPermission('denied');
    await toolbar.expectSource('saved');
    await expect(search).toHaveValue('Geller');
    await expect(canvas.getByText(copy.deniedHint)).toBeVisible();
    await expect(canvas.getByText(copy.empty)).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: /Monica Geller/ })
    ).not.toBeInTheDocument();

    await toolbar.setPermission('full');
    await userEvent.click(
      await canvas.findByRole('button', { name: /Monica Geller/ })
    );
    const restored = within(
      await page.findByRole('dialog', { name: 'Monica Geller' })
    );
    await expect(
      restored.getByRole('button', { name: copy.forget })
    ).toBeVisible();
    await userEvent.click(restored.getByRole('button', { name: copy.close }));
    await toolbar.selectSource('local', copy.phone);
    await userEvent.clear(search);
  },
};

export const ContactCard: Story = {
  ...ConnectedDevice,
  play: async ({ canvasElement, globals }) => {
    const copy = copyForLocale(globals.locale);
    const toolbar = directoryToolbar(canvasElement, copy);
    await toolbar.setPermission('full');
    await toolbar.selectSource('local', copy.phone);
    await openContactCard(canvasElement, {
      name: 'Monica Geller',
      email: 'monica.geller@example.com',
    });
  },
};

export const AddDeviceContact: Story = {
  ...ConnectedDevice,
  name: 'Add a device contact',
};
