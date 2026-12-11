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
import {
  directoryMockLoader,
  protectContactPreview,
} from '../EntitySearch/demo/browserMock';
import {
  captureScenarioControl,
  useStoryContactCapture,
  type DemoImportScenario,
} from '../EntitySearch/demo/contactImport';
import { storyIdentifierOptions } from '../EntitySearch/demo/identifierCatalog';
import { DirectoryWorkbench } from '../EntitySearch/stories/DirectoryWorkbench';

type DemoArgs = ContactImportDialogProps & { scenario?: DemoImportScenario };

const meta = {
  loaders: [protectContactPreview],
  id: 'records-contact-import',
  title: 'Modules/Records/ContactImport',
  component: ContactImportDialog,
  tags: ['autodocs', 'scope:general-purpose', 'maturity:experimental'],
  args: { scenario: 'live' },
  argTypes: { scenario: captureScenarioControl },
  parameters: {
    catalog: { entry: '@mieweb/ui' },
    docs: {
      story: { inline: false },
      description: {
        component: `### What it's for

**ContactImportDialog** lets someone enter a person or organization, or review contact information from a business card, contact QR code, or driver's license. The browser can capture supported formats with its camera. A host supplies writable destinations and may provide a native capture adapter.

### Use it when

Pass **contactImport** to EntitySearch to enable the complete workflow on its person-plus button or picker create option. You can also render ContactImportDialog directly. The host supplies duplicate candidates the user can currently see, handles **View existing**, and saves an edited draft after confirmation. A host can also supply writable destinations and the entity types each accepts.

### Don't use it when

Use AddContactModal for a directory form with degree, sex, and custom fields. Use DocumentScanner to capture a document as a file. ContactImport accepts decoded text and presents contact fields for review. [AddContactModal](?path=/docs/users-integrations-addcontactmodal--docs) · [DocumentScanner](?path=/docs/files-documentscanner--docs)

### Example

The registration template is a native eSheet. Edit a question in the Builder, choose **Try registration**, and save a contact using the edited form. [Author a contact registration form](?path=/story/composite-forms-esheet-builder--contact-registration)

Start in the directory and search for **Geller** to find Monica. To explore creating a contact, choose the **Add local contact** person-plus button. Choose **Enter manually** to enter a name, a mobile number and a work number. Mark the work number as preferred and save. Search for either number in the same story and open the contact to see both labels.

The [EHR registration](?path=/story/records-entity-search--ehr-registration) template starts with Work and Home email rows and requests an MRN on save. [Phone registration](?path=/story/records-entity-search-device--phone-registration) starts with mobile phone rows and lets you expand Email addresses when needed.

To record an MRN, choose **Add identifier**, select **North Clinic · Medical record number** and enter **004271**. You can also add an employee number or an Indiana driver’s license. The [Web EHR](?path=/story/records-entity-search--web-ehr) supplies a fixed list through **identifierOptions**. The [Connected Device](?path=/story/records-entity-search-device--connected-device) also supplies **onCreateIdentifierOption**. Pick **Add a numbering system…**, enter an issuing authority and a short name such as **RH** for **River Hospital**. Save a number such as **000813**, then search for **RH-000813** to reopen the card. The host can associate the numbering system’s UUID with an OID later.

For a scan, choose **Enable camera** if offered, then choose a supported method. For a QR duplicate, scan a contact QR containing Monica’s fictional email **monica.geller@example.com**. Review the match and choose **View existing** or **Add anyway**. To try the same workflow with fictional captures, select **Sample captures** in the **Contact capture** Storybook control. A license scan suggests a name and postal address. **View full scan details** shows the full decoded text. **Include full scan details in Notes** is off by default.

Open [Writable destinations](?path=/story/records-contact-import--writable-destinations) to add an organization from an empty search and find its corporate entry by email. Local accepts people and organizations. Protected is a read-only search source.

### Limitations

The default examples use the browser camera and an in-memory address book. Scan methods appear when camera access and the required decoder are available. Manual entry is always available. A host can supply its own scanner, system settings, or native contact store. The host separately controls read, creation, and Notes access. Canceling a scan or editor leaves the address book unchanged. [Chart lookup](?path=/story/records-entity-search--playground) · [Connected phone](?path=/story/records-entity-search-device--connected-device)`,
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
      scenario={scenario}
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
          'Choose Add local contact. With camera access and QR support, scan a contact QR containing monica.geller@example.com to review the match for Monica Geller. Choose Sample captures in Controls to use a fictional QR instead.',
      },
    },
  },
};

export const CameraDenied: Story = {
  ...AddContact,
  name: 'Simulated camera denial',
  args: { scenario: 'camera-denied' },
  parameters: {
    docs: {
      description: {
        story:
          'Choose Add local contact, then Enable camera to simulate a permission denial. Open the simulated settings to recover access.',
      },
    },
  },
};

function WritableDirectory({
  locale,
  scenario,
}: {
  locale: string;
  scenario?: DemoImportScenario;
}) {
  const copy = copyForLocale(locale);
  const labels = contactImportLabels(locale);
  const [directory] = useState(() => createFixtureDirectory());
  const capture = useStoryContactCapture(locale, scenario);
  const [records, setRecords] = useState(() =>
    localRecords('personal', 'full')
  );
  const [query, setQuery] = useState('');
  const [selected, setSelected] =
    useState<Pick<EntitySearchItem, 'source' | 'ref'>>();
  const [remote, setRemote] = useState<EntitySearchItem[]>([]);
  const destinations = [
    capture.localDestination,
    {
      id: 'corporate',
      label: copy.corporate,
      kinds: ['organization'],
      contactNotes: false,
    },
  ] as const satisfies readonly ContactDestination[];
  const sources = [...destinations, { id: 'protected', label: copy.protected }];
  function select(row: EntitySearchItem) {
    setSelected({ source: row.source, ref: row.ref });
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
        ocrAssetRoot: capture.ocrAssetRoot,
        captureHint: capture.captureHint,
        destinations,
        identifierOptions: storyIdentifierOptions(locale),
        onSave(contact, signal) {
          if (signal.aborted) return false;
          const destination = destinations.find(
            ({ id }) => id === contact.destination
          );
          if (!destination?.kinds.some((kind) => kind === contact.kind)) {
            throw new Error('CONTACT_PERMISSION');
          }
          capture.checkSave?.();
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
    docs: {
      description: {
        story:
          'Search for a new organization, choose Add contact, then Enter manually. Local accepts people and organizations. Corporate accepts organizations. Protected results are searchable. Saves last for this story session.',
      },
    },
  },
  render: ({ scenario }, { globals }) => (
    <WritableDirectory
      key={scenario}
      locale={String(globals.locale ?? 'en')}
      scenario={scenario}
    />
  ),
};
