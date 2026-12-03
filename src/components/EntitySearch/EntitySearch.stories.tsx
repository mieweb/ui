import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { EntitySearch } from './EntitySearch';
import { directoryMockLoader } from './demo/browserMock';
import {
  checkOrdinaryReveal,
  checkScopedSessionDetails,
  openAuthorizedChart,
} from './stories/accessInteractions';
import { DirectoryWorkbench } from './stories/DirectoryWorkbench';
import { copyForLocale } from './stories/workbenchLabels';
import {
  checkProtectedDiscovery,
  openContactCard,
} from './stories/workbenchInteractions';
import portraitCredits from './demo/portraits/README.md?url';

const meta: Meta<typeof EntitySearch> = {
  id: 'records-entity-search',
  title: 'Modules/Records/EntitySearch',
  component: EntitySearch,
  tags: ['autodocs', 'scope:general-purpose', 'maturity:experimental'],
  parameters: {
    catalog: { entry: '@mieweb/ui', collection: true },
    docs: {
      story: { inline: false },
      description: {
        component: `### What it's for

A controlled directory and compact picker for searching person and organization charts. The web EHR workbench searches the shared fictional directory and can request time-limited access to protected results.

### Use it when

A host controls which sources, results, labels and actions a user may see. Pass the permitted rows through unchanged so that a surname lookup can match a masked label.

### Don't use it when

For a simple local list of suggestions, use Autocomplete directly.

### Example

Search All for **Phil** to find the local Phil Dunphy and the corporate Darryl Philbin. In Protected, search **Patel**, confirm Break Glass with a reason, and end the session. The discovery-only grant returns the masked row until it ends.

### Limitations

The Storybook host simulates directory HTTP requests in the browser. Protected search, detail reads and access decisions belong on the server in an application. The device stories use a separate host and exercise the same component and directory adapter. [Portrait credits and licenses](${portraitCredits})`,
      },
    },
  },
};
export default meta;
type Story = StoryObj<typeof EntitySearch>;
const workbench = (host: 'ehr' | 'connected', picker = false): Story => ({
  loaders: [directoryMockLoader()],
  render: (_args, context) => (
    <DirectoryWorkbench
      host={host}
      picker={picker}
      locale={String(context.globals.locale ?? 'en')}
    />
  ),
});

export const WebEHR: Story = {
  ...workbench('ehr'),
  name: 'Web EHR',
  play: async ({ canvasElement, globals }) => {
    const copy = copyForLocale(globals.locale);
    const canvas = within(canvasElement);
    const search = canvas.getByRole('searchbox', { name: copy.search });
    await userEvent.type(search, 'Phil');
    await canvas.findByRole('button', { name: /Phil Dunphy/ });
    await canvas.findByRole('button', { name: /Darryl Philbin/ });
    await userEvent.selectOptions(
      canvas.getByRole('combobox', { name: copy.source }),
      'corporate'
    );
    await canvas.findByRole('button', { name: /Darryl Philbin/ });
    await expect(
      canvas.queryByRole('button', { name: /Phil Dunphy/ })
    ).not.toBeInTheDocument();
    await userEvent.selectOptions(
      canvas.getByRole('combobox', { name: copy.source }),
      'all'
    );
    await userEvent.clear(search);
  },
};
export const Playground: Story = workbench('ehr', true);
export const DiscoveryOnlySession: Story = {
  ...workbench('ehr'),
  play: ({ canvasElement, globals }) =>
    checkProtectedDiscovery(canvasElement, globals.locale),
};
const base = {
  items: [],
  query: 'Patel',
  source: 'protected',
  sources: [{ id: 'protected', label: 'Protected' }],
  onQueryChange: () => {},
  onSourceChange: () => {},
  onSelect: () => {},
};
export const Empty: Story = { args: base };
export const Loading: Story = { args: { ...base, loading: true } };
export const Error: Story = {
  args: { ...base, error: 'Protected directory is unavailable.' },
};
export const Mobile: Story = {
  ...workbench('ehr'),
  globals: { viewport: { value: 'mobile1', isRotated: false } },
};

export const OrdinaryReveal: Story = {
  ...workbench('ehr'),
  play: ({ canvasElement, globals }) =>
    checkOrdinaryReveal(canvasElement, globals.locale),
};

export const ScopedSessionDetails: Story = {
  ...workbench('ehr'),
  loaders: [
    directoryMockLoader({
      policy: {
        discovery: 'relationship',
        breakGlassDiscovery: 'partitions',
        breakGlassDetails: true,
      },
    }),
  ],
  play: ({ canvasElement, globals }) =>
    checkScopedSessionDetails(canvasElement, globals.locale),
};

export const CorporateContact: Story = {
  ...workbench('ehr'),
  play: async ({ canvasElement, globals }) => {
    const copy = copyForLocale(globals.locale);
    const canvas = within(canvasElement);
    await userEvent.selectOptions(
      canvas.getByRole('combobox', { name: copy.source }),
      'corporate'
    );
    await openContactCard(canvasElement, {
      name: 'Darryl Philbin',
      email: 'darryl.philbin@example.com',
    });
    const card = within(canvasElement.ownerDocument.body).getByRole('dialog');
    await within(card).findByText('Dunder Mifflin', { exact: true });
  },
};

export const AuthorizedChart: Story = {
  ...workbench('ehr'),
  play: async ({ canvasElement, globals }) => {
    await openAuthorizedChart(canvasElement, globals.locale);
  },
};
