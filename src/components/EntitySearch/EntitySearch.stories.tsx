import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { EntitySearch, type EntitySearchProps } from './EntitySearch';
import {
  captureScenarioControl,
  type DemoImportScenario,
} from './demo/contactImport';
import { directoryMockLoader, protectContactPreview } from './demo/browserMock';
import {
  checkOrdinaryReveal,
  checkPickerAccess,
  checkScopedSessionDetails,
  openAuthorizedChart,
} from './stories/accessInteractions';
import {
  EncounterChartForm,
  StandaloneChartLookup,
} from './stories/ChartField';
import { DirectoryWorkbench } from './stories/DirectoryWorkbench';
import { copyForLocale } from './stories/workbenchLabels';
import { directoryToolbar } from './stories/toolbarInteractions';
import {
  checkProtectedDiscovery,
  openContactCard,
} from './stories/workbenchInteractions';
import portraitCredits from './demo/portraits/README.md?url';

type SearchArgs = EntitySearchProps & { scenario?: DemoImportScenario };
const meta: Meta<SearchArgs> = {
  loaders: [protectContactPreview],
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

A controlled directory and compact picker for searching person and organization charts. The web EHR workbench searches the shared fictional directory and can request time-limited access to protected results. The person-plus button opens the shared contact import workflow for manual entry and the scan methods supported by the current camera and browser.

### Use it when

A host controls which sources, results, labels and actions a user may see. Pass the permitted rows through unchanged so that a surname lookup can match a masked label.

### Don't use it when

For a simple local list of suggestions, use Autocomplete directly.

### Example

Open **Search guide** in the running example for sample queries, expected matches, and the fictional directory behind the demo. Search All for **Phil** to find the local Phil Dunphy and the corporate Darryl Philbin. In Protected, search **Patel**, confirm Break Glass with a reason, and end the session. The discovery-only grant returns the masked row until it ends. To try identifiers, choose **Add local contact → Enter manually → Add identifier**. The EHR supplies a fixed list of numbering systems. Give the contact a North Clinic medical record number and employee number, then save to see both on its card.

### Limitations

The Storybook host simulates directory HTTP requests in the browser. Protected search, detail reads and access decisions belong on the server in an application. The device stories use a separate host and exercise the same component and directory adapter. [Portrait credits and licenses](${portraitCredits})`,
      },
    },
  },
};
export default meta;
type Story = StoryObj<SearchArgs>;
const captureControls = {
  args: { scenario: 'live' as const },
  argTypes: { scenario: captureScenarioControl },
};
const workbench = (host: 'ehr' | 'connected'): Story => ({
  ...captureControls,
  loaders: [directoryMockLoader()],
  render: ({ scenario }, context) => (
    <DirectoryWorkbench
      key={scenario}
      host={host}
      scenario={scenario}
      locale={String(context.globals.locale ?? 'en')}
    />
  ),
});

export const WebEHR: Story = {
  ...workbench('ehr'),
  name: 'Web EHR',
  play: async ({ canvasElement, globals }) => {
    const copy = copyForLocale(globals.locale);
    await expect(
      within(canvasElement).getByRole('searchbox', { name: copy.search })
    ).toBeVisible();
  },
};
const exampleSearches =
  'Open **Search guide** beside the chart field. Try **Horner** to unmask one matching chart, **patient** to unmask the eligible matches together, or **Patel** to try discovery-only Break Glass. With a keyboard, highlight a suggestion with **Arrow Down**, move to its action with **Arrow Right** (**Arrow Left** in a right-to-left layout), and press **Enter**. Choose the name to select the chart.';
const checkPickerControls: Story['play'] = async ({
  canvasElement,
  globals,
}) => {
  const canvas = within(canvasElement);
  const copy = copyForLocale(globals.locale);
  await expect(
    await canvas.findByRole('combobox', { name: copy.chart })
  ).toBeVisible();
  await expect(
    await canvas.findByRole('button', { name: copy.add })
  ).toBeVisible();
  await expect(
    await canvas.findByRole('button', { name: copy.moreOptions })
  ).toBeVisible();
};
export const Playground: Story = {
  name: 'Standalone chart lookup',
  play: checkPickerControls,
  ...captureControls,
  loaders: [directoryMockLoader()],
  render: ({ scenario }, context) => (
    <StandaloneChartLookup
      key={scenario}
      locale={String(context.globals.locale ?? 'en')}
      importScenario={scenario}
    />
  ),
  parameters: { docs: { description: { story: exampleSearches } } },
};
export const ChartFieldInAForm: Story = {
  name: 'Chart field in a form',
  play: checkPickerControls,
  ...captureControls,
  loaders: [directoryMockLoader()],
  render: ({ scenario }, context) => (
    <EncounterChartForm
      key={scenario}
      locale={String(context.globals.locale ?? 'en')}
      importScenario={scenario}
    />
  ),
  parameters: {
    docs: {
      description: {
        story:
          exampleSearches +
          ' Select a chart, enter an encounter reason, and save. This demo keeps the encounter in memory. The chart value contains only its directory and opaque reference.',
      },
    },
  },
};
export const ProtectedChartField: Story = {
  ...ChartFieldInAForm,
  name: 'Protected chart field',
  play: ({ canvasElement, globals }) =>
    checkPickerAccess(canvasElement, globals.locale),
};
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
    const toolbar = directoryToolbar(canvasElement, copy);
    await toolbar.selectSource('corporate');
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

export const AddChartContact: Story = {
  ...Playground,
  name: 'Add from chart lookup',
};
