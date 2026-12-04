import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  ContactImportDialog,
  type ContactImportDialogProps,
  type ContactDestination,
} from './ContactImportDialog';
import { contactImportLabels } from './contactImportLabels';
import { EntitySearch, type EntitySearchItem } from '../EntitySearch';
import { createFixtureDirectory } from '../EntitySearch/demo/fixtureDirectory';
import {
  createLocalRecord,
  localRecords,
  searchLocal,
} from '../EntitySearch/stories/localDirectory';
import { copyForLocale } from '../EntitySearch/stories/workbenchLabels';
import { directoryMockLoader } from '../EntitySearch/demo/browserMock';
import {
  createDemoContactImport,
  demoImportScenarios,
  importCaptureHint,
  type DemoImportScenario,
} from '../EntitySearch/demo/contactImport';
import { DirectoryWorkbench } from '../EntitySearch/stories/DirectoryWorkbench';

type DemoArgs = ContactImportDialogProps & { scenario?: DemoImportScenario };

const meta = {
  id: 'records-contact-import',
  title: 'Modules/Records/ContactImport',
  component: ContactImportDialog,
  tags: ['autodocs', 'scope:general-purpose', 'maturity:experimental'],
  args: { scenario: 'ready' },
  argTypes: {
    scenario: {
      control: 'select',
      options: [...demoImportScenarios],
      description:
        'Choose the simulated capture or save outcome, then open Add local contact.',
    },
  },
  parameters: {
    catalog: { entry: '@mieweb/ui' },
    docs: {
      story: { inline: false },
      description: {
        component: `### What it's for

**ContactImportDialog** lets someone enter a person or organization, or review contact information from a business card, contact QR code, or driver's license. A host supplies the capture adapter and decides where it can save the reviewed contact.

### Use it when

Pass **contactImport** to EntitySearch to enable the complete workflow on its person-plus button or picker create option. You can also render ContactImportDialog directly. The host supplies duplicate candidates the user can currently see, handles **View existing**, and saves an edited draft after confirmation. A host can also supply writable destinations and the entity types each accepts.

### Don't use it when

Use AddContactModal for a directory form with degree, sex, and custom fields. Use DocumentScanner to capture a document as a file. ContactImport accepts decoded text and presents contact fields for review. [AddContactModal](?path=/docs/users-integrations-addcontactmodal--docs) · [DocumentScanner](?path=/docs/files-documentscanner--docs)

### Example

Start in the directory and search for **Geller** to find Monica. To explore creating a contact, choose the **Add local contact** person-plus button. Choose **Scan a QR code** to review Monica Geller's fictional vCard. In the connected phone directory, choose **View existing** to open her contact or **Add anyway** to edit a new one. Try **Scan a business card** for a new contact. The license example suggests only a name and postal address. **View full scan details** shows the full decoded text. **Include full scan details in Notes** is off by default.

Open [Writable destinations](?path=/story/records-contact-import--writable-destinations) to add an organization from an empty search and find its corporate entry by email. Local accepts people and organizations. Protected is a read-only search source.

### Limitations

Storybook uses fictional captures and an in-memory address book. An installed host supplies camera recognition, QR and PDF417 decoding, settings, and any native contact-store handoff. The host separately controls read, creation, and Notes access. Canceling a scan or editor leaves the address book unchanged. [Chart lookup](?path=/story/records-entity-search--playground) · [Connected phone](?path=/story/records-entity-search-device--connected-device)`,
      },
    },
  },
} satisfies Meta<DemoArgs>;

export default meta;
type Story = StoryObj<DemoArgs>;

export const AddContact: Story = {
  name: 'Add contact',
  loaders: [directoryMockLoader()],
  render: ({ scenario }, { globals }) => (
    <DirectoryWorkbench
      key={scenario}
      host="connected"
      initialPermission="full"
      importScenario={scenario}
      locale={String(globals.locale ?? 'en')}
    />
  ),
};

export const DuplicateReview: Story = {
  ...AddContact,
  name: 'Review a contact QR code',
  parameters: {
    docs: {
      description: {
        story:
          'Choose Add local contact, then Scan a QR code to review the match for Monica Geller.',
      },
    },
  },
};

export const CameraDenied: Story = {
  ...AddContact,
  args: { scenario: 'camera-denied' },
  parameters: {
    docs: {
      description: {
        story:
          'Choose Add local contact, then Scan a business card to try the camera permission recovery flow.',
      },
    },
  },
};

function WritableDirectory({ locale }: { locale: string }) {
  const copy = copyForLocale(locale);
  const labels = contactImportLabels(locale);
  const [directory] = useState(() => createFixtureDirectory());
  const [capture] = useState(() => createDemoContactImport());
  const [records, setRecords] = useState(() =>
    localRecords('personal', 'full')
  );
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<EntitySearchItem>();
  const [remote, setRemote] = useState<EntitySearchItem[]>([]);
  const destinations = [
    { id: 'local', label: copy.local, kinds: ['person', 'organization'] },
    {
      id: 'corporate',
      label: copy.corporate,
      kinds: ['organization'],
      contactNotes: false,
    },
  ] as const satisfies readonly ContactDestination[];
  const sources = [...destinations, { id: 'protected', label: copy.protected }];
  function select(row: EntitySearchItem) {
    setSelected(row);
    setQuery(row.label);
    setRemote([]);
  }
  return (
    <EntitySearch
      className="mx-auto max-w-2xl"
      mode="picker"
      lang={locale}
      dir={locale.startsWith('ar') ? 'rtl' : 'ltr'}
      query={query}
      onQueryChange={(next) => {
        setSelected(undefined);
        setQuery(next);
        setRemote(
          next.trim()
            ? [
                ...directory.search('corporate', next, 25).items,
                ...directory.search('protected', next, 25).items,
              ]
            : []
        );
      }}
      sources={sources}
      items={[...searchLocal(records, query), ...remote]}
      selected={selected}
      onSelect={select}
      labels={{
        search: copy.search,
        results: copy.results,
        empty: copy.empty,
        add: labels.title,
        masked: copy.masked,
      }}
      contactImport={{
        adapter: capture.adapter,
        captureHint: importCaptureHint(locale),
        destinations,
        onSave(contact, signal) {
          if (signal.aborted) return false;
          const destination = destinations.find(
            ({ id }) => id === contact.destination
          );
          if (!destination?.kinds.some((kind) => kind === contact.kind)) {
            throw new Error('CONTACT_PERMISSION');
          }
          const row = createLocalRecord(contact, destination.id);
          setRecords((previous) => [...previous, row]);
          select(row);
        },
      }}
    />
  );
}

export const WritableDestinations: Story = {
  name: 'Writable destinations',
  parameters: {
    controls: { exclude: ['scenario'] },
    docs: {
      description: {
        story:
          'Search for a new organization, choose Add contact, then Enter manually. Local accepts people and organizations. Corporate accepts organizations. Protected results are searchable. Saves last for this story session.',
      },
    },
  },
  render: (_, { globals }) => (
    <WritableDirectory locale={String(globals.locale ?? 'en')} />
  ),
};
