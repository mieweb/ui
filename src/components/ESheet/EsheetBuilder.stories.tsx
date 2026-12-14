import { useState, useEffect } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
// Shared @esheet/styles CSS is loaded globally in .storybook/preview.tsx
// and imported automatically by both upstream entry points.
import {
  ContactImportDialog,
  EsheetBuilder,
  registerMieEsheetFields,
  type EsheetBuilderProps,
  type FormDefinition,
} from '../../esheet';
import { CodeLookup } from '../CodeLookup';
import { Button } from '../Button';
import { registrationDefinition } from '../EntitySearch/demo/registrationForms';
import { protectContactPreview } from '../EntitySearch/demo/browserMock';

// Register the @mieweb/ui custom field types (medicationList + allergyList)
// once, before any story renders, so they appear in the builder palette.
registerMieEsheetFields({
  codeLookup: { component: CodeLookup, indexUrl: '/codify' },
});

// ============================================================================
// Sample Form Definition
// ============================================================================

// Cast: the sample includes the medicationList/allergyList custom field types,
// which aren't part of @esheet/core's built-in fieldType union.
const SAMPLE_FORM = {
  id: 'storybook-demo',
  title: 'Patient Intake Form',
  pages: [
    {
      id: 'page-1',
      fields: [
        {
          id: 'name',
          fieldType: 'text',
          question: 'Full Name',
        },
        {
          id: 'email',
          fieldType: 'text',
          question: 'Email Address',
          inputType: 'email',
        },
        {
          id: 'reason',
          fieldType: 'radio',
          question: 'Reason for Visit',
          options: [
            { id: 'r1', value: 'New Patient' },
            { id: 'r2', value: 'Follow-up' },
            { id: 'r3', value: 'Referral' },
          ],
        },
        {
          id: 'meds',
          fieldType: 'medicationList',
          question: 'Presenting medications',
        },
        {
          id: 'allergies',
          fieldType: 'allergyList',
          question: 'Allergies',
        },
      ],
    },
  ],
} as unknown as FormDefinition;

// ============================================================================
// Builder Stories
// ============================================================================

const builderMeta: Meta<typeof EsheetBuilder> = {
  id: 'composite-forms-esheet-builder',
  title: 'Inputs/Composite forms/ESheet Builder',
  tags: ['autodocs', 'scope:general-purpose', 'maturity:stable'],
  component: EsheetBuilder,
  parameters: {
    layout: 'fullscreen',
    a11y: {
      config: {
        rules: [
          // TODO(esheet): the active mode tab (`.ms:bg-msprimary-active` +
          // white label) fails WCAG AA contrast. The fix belongs in the
          // esheet submodule (BuilderHeader.tsx / msprimary tokens) — a
          // separate repo/PR. Re-enable once that lands.
          { id: 'color-contrast', enabled: false },
          // TODO(esheet): esheet 0d6d9a7 renders two unlabeled <aside>
          // landmarks (`.panel-tools-wrap`), tripping landmark-unique.
          // Fix belongs in the esheet submodule (add distinct aria-labels
          // to the tool panels). Re-enable once that lands.
          { id: 'landmark-unique', enabled: false },
          // TODO(esheet): esheet v0.0.5 field drag handles are plain
          // <div aria-label="Drag to reorder"> elements — aria-label is
          // prohibited on role-less divs. Fix belongs in the esheet
          // submodule (use role="button"/<button> on the drag handle).
          // Re-enable once that lands.
          { id: 'aria-prohibited-attr', enabled: false },
        ],
      },
    },
    docs: {
      description: {
        component: `### What it's for

The **eSheet form designer**: a full-screen authoring surface where a non-developer builds a \`FormDefinition\` — pages, fields (text, radio, … plus registered custom types such as \`medicationList\` / \`allergyList\`), options and question text — with a palette, properties panel and drag-and-drop ordering. It is a thin re-export of \`@esheet/builder\` through the \`@mieweb/ui/esheet\` entry. Props: \`definition?: FormDefinition\` (initial), \`onChange?(definition)\` (fires on every edit — you own the state), \`dragEnabled\` (default \`true\`; turn off on slow devices), \`className\` (add \`dark\` for dark mode), \`children\` (rendered under the header for custom status/debug panels). The \`FormDefinition\` type comes from \`@esheet/core\`. Call \`registerMieEsheetFields({ codeLookup })\` once at module load to add the @mieweb/ui clinical field types to the palette.

### Use it when

- Administrators must **design or edit form templates** (intake, screening, questionnaires) that will later be filled through \`ESheet Renderer\`.
- You need the definition as portable JSON to store, version and render elsewhere (including the Blaze/standalone renderers in the eSheet monorepo).

### Don't use it when

- You only need to **display and fill** an existing definition — \`ESheet Renderer\`.
- The "custom fields" are a handful of loose key/value pairs typed by the end user — \`AdditionalFields\`.
- You are mapping spreadsheet columns onto existing fields — \`CSVColumnMapper\`.
- The form is developer-authored — compose \`Input\`, \`Select\`, \`DateInput\`, etc. directly; a builder is overhead when the schema never changes at runtime.

### Example

\`\`\`tsx
import { EsheetBuilder, registerMieEsheetFields, type FormDefinition } from '@mieweb/ui/esheet';
import '@mieweb/ui/styles.css'; // @esheet/styles is imported by the builder

registerMieEsheetFields({ codeLookup: { component: CodeLookup, indexUrl: '/codify' } }); // once, module scope

function TemplateEditor({ template }: { template: FormTemplate }) {
  const [definition, setDefinition] = useState<FormDefinition>(template.definition);
  const dirty = definition !== template.definition;

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <EsheetBuilder definition={definition} onChange={setDefinition} dragEnabled>
        <Button disabled={!dirty} onClick={() => saveTemplate(template.id, definition)}>Save</Button>
      </EsheetBuilder>
    </div>
  );
}
\`\`\`

### Limitations

- Separate install: install matching \`@esheet/core\`, \`@esheet/fields\`, \`@esheet/renderer\` and \`@esheet/builder\` packages (0.0.6-17 or newer) for the shared \`@mieweb/ui/esheet\` entry. Builder and Renderer import \`@esheet/styles\` automatically; its built module self-injects the shared stylesheet at runtime, so no manual CSS copying is required. Load \`@mieweb/ui/styles.css\` for the composed UI controls. Remove old renderer/builder \`src/index.output.css\` copies and their ordering rules; a plain stylesheet is also exported at \`@esheet/styles/styles.css\` when the host needs an explicit CSS entry.
- Persistence is entirely yours: nothing is saved, autosaved, fetched or validated against a server; \`onChange\` fires on every keystroke, so debounce before persisting.
- Accessibility (as shipped in the pinned submodule): several axe rules are disabled in this story because the upstream markup fails them — active mode tab contrast (\`color-contrast\`), duplicate unlabeled \`<aside>\` tool panels (\`landmark-unique\`), and drag handles that are \`<div aria-label>\` without a role (\`aria-prohibited-attr\`). Drag-and-drop has no documented keyboard alternative beyond disabling it.
- Layout: expects to fill its container (the stories use \`height: 100vh\`); it is a desktop authoring tool, not designed for small screens. Dark mode is opt-in via a \`dark\` class on \`className\`, independent of the @mieweb/ui theme provider.
- i18n / RTL: no locale or translation hooks were found in the builder source — UI strings are English. Layout mirrors natively under an inherited \`dir="rtl"\` (panels swap sides, toolbar flips; verify with the direction toolbar); known upstream gaps are a handful of physical-direction classes (nested-section indent border, required-asterisk spacing, assorted margins), tracked as an eSheet RTL enhancement.
- Custom field types (\`medicationList\`, \`allergyList\`) are not part of \`@esheet/core\`'s built-in \`fieldType\` union; definitions containing them need a cast and require a core version that accepts custom field types (mieweb/eSheet#91).`,
      },
    },
    catalog: {
      entry: '@mieweb/ui/esheet',
      peers: [
        '@esheet/core',
        '@esheet/fields',
        '@esheet/renderer',
        '@esheet/builder',
      ],
      relationships: [
        {
          type: 'composes with',
          target: 'composite-forms-esheet-renderer',
          why: 'The Builder produces the FormDefinition JSON that the Renderer displays and collects responses for.',
        },
        {
          type: 'alternative to',
          target: 'composite-forms-additionalfields',
          why: 'ESheet Builder lets an author define typed, reusable fields up front; AdditionalFields lets the person filling a form add loose text key/value pairs.',
        },
        {
          type: 'contains',
          target: 'clinical-lists-medicationlistfield-esheet',
          why: 'After registerMieEsheetFields(), the medicationList custom field type appears in the builder palette.',
        },
        {
          type: 'contains',
          target: 'clinical-lists-allergylistfield-esheet',
          why: 'After registerMieEsheetFields(), the allergyList custom field type appears in the builder palette.',
        },
      ],
    },
  },
  argTypes: {
    dragEnabled: {
      control: 'boolean',
      description: 'Whether drag-and-drop reordering is enabled.',
    },
    className: {
      control: 'text',
      description: 'Additional CSS class name.',
    },
  },
};

export default builderMeta;
type BuilderStory = StoryObj<typeof EsheetBuilder>;

function BuilderDemo(props: EsheetBuilderProps) {
  const [def, setDef] = useState<FormDefinition>(
    props.definition ?? SAMPLE_FORM
  );
  const [isDark, setIsDark] = useState(
    document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <EsheetBuilder
        {...props}
        definition={def}
        onChange={setDef}
        className={[isDark ? 'dark' : '', props.className]
          .filter(Boolean)
          .join(' ')}
      />
    </div>
  );
}

/**
 * The default eSheet form builder with drag-and-drop field editing.
 */
export const Default: BuilderStory = {
  args: {
    dragEnabled: true,
  },
  render: (args) => <BuilderDemo {...args} />,
};

/**
 * Builder with an empty form — start from scratch.
 */
export const EmptyForm: BuilderStory = {
  args: {
    dragEnabled: true,
  },
  render: (args) => {
    const emptyDef: FormDefinition = {
      id: 'empty',
      pages: [{ id: 'page-1', fields: [] }],
    };
    return <BuilderDemo {...args} definition={emptyDef} />;
  },
};

const registrationCopy = {
  en: {
    open: 'Try registration',
    instruction:
      'Edit the Mobile question or its default answer, then try the form.',
    saved: (name: string) => `Saved ${name} in this preview.`,
  },
  ar: {
    open: 'تجربة التسجيل',
    instruction:
      'عدّل سؤال الهاتف المحمول أو إجابته الافتراضية، ثم جرّب النموذج.',
    saved: (name: string) => `تم حفظ ${name} في هذه المعاينة.`,
  },
};

function AuthorRegistration({ locale }: { locale: string }) {
  const [form, setForm] = useState(() =>
    registrationDefinition('phone', locale)
  );
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState('');
  const copy = registrationCopy[locale.startsWith('ar') ? 'ar' : 'en'];
  return (
    <div className="flex h-dvh min-h-0 flex-col" lang={locale}>
      <div className="min-h-0 flex-1 overflow-auto">
        <EsheetBuilder definition={form} onChange={setForm} dragEnabled />
      </div>
      <footer className="border-border bg-background flex min-h-14 shrink-0 items-center justify-between gap-3 border-t p-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
        <p className="text-muted-foreground text-sm" role="status">
          {saved ? copy.saved(saved) : copy.instruction}
        </p>
        <Button
          type="button"
          className="min-h-11"
          onClick={() => setAdding(true)}
        >
          {copy.open}
        </Button>
      </footer>
      {adding && (
        <ContactImportDialog
          locale={locale}
          registrationTemplate={form}
          onClose={() => setAdding(false)}
          onSave={(contact) => setSaved(contact.name)}
        />
      )}
    </div>
  );
}

/** Edit the same native phone form used in the device directory, then register from it. */
export const ContactRegistration: BuilderStory = {
  name: 'Author a contact registration form',
  loaders: [protectContactPreview],
  render: (_args, { globals }) => {
    const locale = String(globals.locale ?? 'en');
    return <AuthorRegistration key={locale} locale={locale} />;
  },
  parameters: {
    docs: {
      description: {
        story:
          'Edit the Mobile question in the phone registration eSheet, then choose **Try registration → Enter manually** to use your edited form. Saving displays the name you entered in the preview.',
      },
    },
  },
};
