import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { EntitySearch } from './EntitySearch';
import { directoryMockLoader } from './demo/browserMock';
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
const workbench = (host: 'ehr' | 'connected'): Story => ({
  loaders: [directoryMockLoader()],
  render: (_args, context) => (
    <DirectoryWorkbench
      host={host}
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
  'Use **Add local contact** (the person-plus button) to create and select a local person or organization. Search **Darryl** for a corporate chart. Search **Horner** and choose **Unmask** beside the masked result to reveal its permitted name, date of birth, and portrait. The suggestions stay open. With a keyboard, highlight a result with **Arrow Down**, move to its action with **Arrow Right** (**Arrow Left** in a right-to-left layout), and press **Enter**. Choose the name to select the chart, or choose **Mask again** in the same row. Search **patient** and choose **More options → Unmask all** to reveal eligible matches across all result pages. The chart stays unselected. Each temporary grant retains its own expiry. Search **Patel** for a zero-match example. Open **More options** (the ellipsis), choose **Break Glass**, enter a reason, and confirm the discovery-only scope to see a masked match. **End Break Glass** in the same menu restores ordinary discovery.';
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
  loaders: [directoryMockLoader()],
  render: (_args, context) => (
    <StandaloneChartLookup locale={String(context.globals.locale ?? 'en')} />
  ),
  parameters: { docs: { description: { story: exampleSearches } } },
};
export const ChartFieldInAForm: Story = {
  name: 'Chart field in a form',
  play: checkPickerControls,
  loaders: [directoryMockLoader()],
  render: (_args, context) => (
    <EncounterChartForm locale={String(context.globals.locale ?? 'en')} />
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
