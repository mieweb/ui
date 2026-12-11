import type { Meta, StoryObj } from '@storybook/react-vite';
import { EntitySearch, type EntitySearchProps } from './EntitySearch';
import {
  captureScenarioControl,
  type DemoImportScenario,
} from './demo/contactImport';
import { directoryMockLoader, protectContactPreview } from './demo/browserMock';
import {
  EncounterChartForm,
  StandaloneChartLookup,
} from './stories/ChartField';
import { clinicRegistrationHandler } from './demo/contactRegistration';
import { registrationForms } from './demo/registrationForms';
import { DirectoryWorkbench } from './stories/DirectoryWorkbench';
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

For a simple local list of suggestions, use [Autocomplete](?path=/docs/choice-inputs-autocomplete--docs).

### Example

Open **Search guide** in the running example for sample queries, expected matches, and the fictional directory behind the demo. Search All for **Phil** to find the local Phil Dunphy and the corporate Darryl Philbin. In Protected, search **Patel**, confirm Break Glass with a reason, and end the session. The discovery-only grant returns the masked row until it ends. To try identifiers, choose **Add local contact → Enter manually → Add identifier**. The EHR supplies a fixed list of numbering systems. Give the contact a North Clinic medical record number and employee number, then save to see both on its card. Try searching **EH-1826648** for the fictional Enterprise Health MRN. Open the masked chart and choose **Unmask** to see its identifier and issuer.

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
const workbench = (initialQuery = '', registration?: 'clinic'): Story => ({
  ...captureControls,
  loaders: [
    directoryMockLoader(undefined, registration && clinicRegistrationHandler),
  ],
  render: ({ scenario }, context) => (
    <DirectoryWorkbench
      key={scenario}
      host="ehr"
      registration={registration}
      initialQuery={initialQuery}
      scenario={scenario}
      locale={String(context.globals.locale ?? 'en')}
    />
  ),
});

export const WebEHR: Story = {
  ...workbench(),
  name: 'Web EHR',
};
const exampleSearches =
  'Open **Search guide** beside the chart field. Try **Horner** to unmask one matching chart, **patient** to unmask the eligible matches together, or **Patel** to try discovery-only Break Glass. With a keyboard, highlight a suggestion with **Arrow Down**, move to its action with **Arrow Right** (**Arrow Left** in a right-to-left layout), and press **Enter**. Choose the name to select the chart.';
export const Playground: Story = {
  name: 'Standalone chart lookup',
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
};
export const DiscoveryOnlySession: Story = {
  ...workbench('Patel'),
  parameters: {
    docs: {
      description: {
        story:
          'Choose Break Glass and enter a reason to discover a masked match for Patel. End Break Glass to return to the original results.',
      },
    },
  },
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
  ...workbench(),
  globals: { viewport: { value: 'mobile1', isRotated: false } },
};

export const OrdinaryReveal: Story = {
  ...workbench('Horner'),
  parameters: {
    docs: {
      description: {
        story:
          'Open the masked match for Horner. Choose Unmask to see the authorized fields, then Mask again to return to the masked card.',
      },
    },
  },
};

export const ScopedSessionDetails: Story = {
  ...workbench('patient'),
  loaders: [
    directoryMockLoader({
      policy: {
        discovery: 'relationship',
        breakGlassDiscovery: 'partitions',
        breakGlassDetails: true,
      },
    }),
  ],
  parameters: {
    docs: {
      description: {
        story:
          'Choose Break Glass and enter a reason. Open a US chart to inspect the details this policy grants. Riley Chen’s UK chart stays masked.',
      },
    },
  },
};

export const CorporateContact: Story = {
  ...workbench('Darryl'),
  parameters: {
    docs: {
      description: {
        story:
          'Open Darryl Philbin to see his corporate contact details and portrait.',
      },
    },
  },
};

export const AuthorizedChart: Story = {
  ...workbench('Horner'),
  parameters: {
    docs: {
      description: {
        story:
          'Open the masked chart and choose Unmask to see Doug Horner’s date of birth, contact details and portrait.',
      },
    },
  },
};

export const AddChartContact: Story = {
  ...Playground,
  name: 'Add from chart lookup',
};

export const EhrRegistration: Story = {
  ...workbench('', 'clinic'),
  name: 'EHR registration',
  parameters: {
    docs: {
      description: {
        story: `Choose Add local contact, then Enter manually. Enter work and home email addresses or a North Clinic employee number. Save the contact to receive a North Clinic medical record number from the simulated registration service. Close the card and search for its complete NCMR-prefixed number. [Open the clinic registration eSheet (YAML)](${registrationForms.clinic.url}).`,
      },
    },
  },
};
