import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { directoryMockLoader } from './demo/browserMock';
import { checkOrdinaryReveal } from './stories/accessInteractions';
import { DirectoryWorkbench } from './stories/DirectoryWorkbench';
import { copyForLocale } from './stories/workbenchLabels';
import {
  checkProtectedDiscovery,
  openContactCard,
} from './stories/workbenchInteractions';
import portraitCredits from './demo/portraits/README.md?url';

const meta: Meta<typeof DirectoryWorkbench> = {
  id: 'records-entity-search-device',
  title: 'Modules/Records/Device contacts',
  component: DirectoryWorkbench,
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

Use Device Address Book to try changing permission while searching or viewing Saved. Connected Device also queries the protected EHR through the same HTTP adapter as the web workbench.

### Don't use it when

Native address book permission dialogs and device contact writes need an application host.

### Example

Save Monica in Device Address Book. Limit access to Rachel and open Saved. Grant access to Monica again and her bookmark resolves to the original contact.

### Limitations

Device contacts and permissions are simulated in memory. Personal-only stories do all searches locally. The connected story sends a query to the protected source only when that source is part of the selected scope. [Portrait credits and licenses](${portraitCredits})`,
      },
    },
  },
};
export default meta;
type Story = StoryObj<typeof DirectoryWorkbench>;
export const ConnectedDevice: Story = {
  args: { host: 'connected' },
  loaders: [directoryMockLoader()],
  render: (args, context) => (
    <DirectoryWorkbench
      {...args}
      locale={String(context.globals.locale ?? 'en')}
    />
  ),
  play: async ({ canvasElement, globals }) => {
    const copy = copyForLocale(globals.locale);
    const canvas = within(canvasElement);
    await userEvent.selectOptions(
      canvas.getByRole('combobox', { name: copy.access }),
      'full'
    );
    await canvas.findByRole('button', { name: /Rachel Green/ });
    await checkOrdinaryReveal(canvasElement, globals.locale, 'results');
    await checkProtectedDiscovery(canvasElement, globals.locale);
    await userEvent.selectOptions(
      canvas.getByRole('combobox', { name: copy.source }),
      'all'
    );
    await userEvent.clear(canvas.getByRole('searchbox', { name: copy.search }));
  },
};
export const PersonalContacts: Story = {
  args: { host: 'personal' },
  render: (args, context) => (
    <DirectoryWorkbench
      {...args}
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
      locale={String(context.globals.locale ?? 'en')}
    />
  ),
  play: async ({ canvasElement, globals }) => {
    const copy = copyForLocale(globals.locale);
    const canvas = within(canvasElement);
    const access = canvas.getByRole('combobox', {
      name: copy.access,
    });
    await expect(
      canvas.queryByRole('button', { name: /Monica Geller/ })
    ).not.toBeInTheDocument();
    await userEvent.selectOptions(access, 'full');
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
    await userEvent.selectOptions(access, 'rachel');
    const source = canvas.getByRole('combobox', { name: copy.source });
    await userEvent.selectOptions(source, 'saved');
    await expect(
      canvas.queryByRole('button', { name: /Monica Geller/ })
    ).not.toBeInTheDocument();
    await userEvent.selectOptions(access, 'rachel-monica');
    await canvas.findByRole('button', { name: /Monica Geller/ });
    await userEvent.selectOptions(access, 'denied');
    await expect(source).toHaveValue('saved');
    await expect(search).toHaveValue('Geller');
    await expect(canvas.getByText(copy.deniedHint)).toBeVisible();
    await expect(canvas.getByText(copy.empty)).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: /Monica Geller/ })
    ).not.toBeInTheDocument();

    await userEvent.selectOptions(access, 'full');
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
    await userEvent.selectOptions(source, 'local');
    await userEvent.clear(search);
  },
};

export const ContactCard: Story = {
  ...ConnectedDevice,
  play: async ({ canvasElement, globals }) => {
    const copy = copyForLocale(globals.locale);
    const canvas = within(canvasElement);
    await userEvent.selectOptions(
      canvas.getByRole('combobox', { name: copy.access }),
      'full'
    );
    await userEvent.selectOptions(
      canvas.getByRole('combobox', { name: copy.source }),
      'local'
    );
    await openContactCard(canvasElement, {
      name: 'Monica Geller',
      email: 'monica.geller@example.com',
    });
  },
};
