import { useState } from 'react';
import { Input, inputVariants } from '../Input';
import { TextAreaPlain } from '../TextAreaPlain';
import type { ContactDraft } from './contactImport';
import { MAX_SCAN_DETAILS_BYTES } from './scanDetails';
import { preferredContactMethodValue } from './contactDraft';
import { getContactMethods, normalizeContactDraft } from './contactImport';
import {
  ContactMethodEditor,
  contactEditorChannels,
  focusContactEntry,
  validateContactEntries,
  type ContactEntryError,
} from './ContactMethodEditor';
import type { ContactImportLabels } from './contactImportLabels';
import type { ContactDestination, NewContact } from './ContactImportDialog';

const nameParts = [
  'namePrefix',
  'firstName',
  'middleName',
  'lastName',
  'nameSuffix',
] as const;
const nameAutocomplete = {
  namePrefix: 'honorific-prefix',
  firstName: 'given-name',
  middleName: 'additional-name',
  lastName: 'family-name',
  nameSuffix: 'honorific-suffix',
} as const;
const bothKinds = ['person', 'organization'] as const;

export function draftName(draft: ContactDraft) {
  return nameParts
    .map((key) => draft[key])
    .filter(Boolean)
    .join(' ');
}

export function ContactDestinationField({
  destinations,
  value,
  onChange,
  label,
}: {
  destinations: readonly ContactDestination[];
  value?: string;
  onChange: (id: string) => void;
  label: string;
}) {
  return (
    <label className="contact-import__field">
      <span>{label}</span>
      <select
        className={inputVariants()}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
      >
        {destinations.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  );
}

interface EditorProps {
  formId: string;
  initial: ContactDraft;
  notes?: string;
  onNotesChange: (value: string) => void;
  copy: ContactImportLabels;
  destinations?: readonly ContactDestination[];
  destination?: string;
  onDestinationChange: (id: string) => void;
  disabled: boolean;
  onSave: (contact: NewContact) => void;
}

export function ContactDraftEditor({
  formId,
  initial,
  notes,
  onNotesChange,
  copy,
  destinations,
  destination,
  onDestinationChange,
  disabled,
  onSave,
}: EditorProps) {
  const [draft, setDraft] = useState<ContactDraft>(() => {
    if (getContactMethods(initial, 'phones').length) return initial;
    return {
      ...initial,
      methods: { ...initial.methods, phones: [{ types: ['cell'], value: '' }] },
    };
  });
  const [entryError, setEntryError] = useState<ContactEntryError>();
  const allowedKinds = destinations
    ? (destinations.find((item) => item.id === destination)?.kinds ?? [])
    : bothKinds;
  const [kind, setKind] = useState<NewContact['kind']>(() =>
    allowedKinds.includes('organization') &&
    (!allowedKinds.includes('person') ||
      (initial.company && !draftName(initial)))
      ? 'organization'
      : 'person'
  );
  const [invalid, setInvalid] = useState<
    'destinationUnavailable' | 'notesTooLong' | 'name'
  >();
  const name =
    kind === 'organization'
      ? (draft.company ?? draftName(draft))
      : draftName(draft);
  const structured =
    kind === 'person' &&
    Boolean(
      draft.namePrefix || draft.middleName || draft.lastName || draft.nameSuffix
    );

  function update(fields: Partial<ContactDraft>) {
    setInvalid(undefined);
    setEntryError(undefined);
    setDraft((current) => ({ ...current, ...fields }));
  }
  function changeName(value: string) {
    if (kind === 'organization') update({ company: value });
    else update({ firstName: value });
  }
  function changeKind(next: NewContact['kind']) {
    if (next === 'organization' && !draft.company) update({ company: name });
    if (next === 'person' && !draftName(draft)) update({ firstName: name });
    setKind(next);
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (disabled) return;
    if (!allowedKinds.includes(kind)) {
      setInvalid('destinationUnavailable');
      return;
    }
    const entry = validateContactEntries(draft);
    if (entry) {
      setEntryError(entry);
      focusContactEntry(formId, entry);
      return;
    }
    if (
      notes &&
      new TextEncoder().encode(notes).byteLength > MAX_SCAN_DETAILS_BYTES
    ) {
      setInvalid('notesTooLong');
      return;
    }
    const clean = normalizeContactDraft(draft);
    if (kind === 'organization' && !clean.company && name.trim())
      clean.company = name.trim();
    const label =
      name.trim() ||
      clean.company ||
      preferredContactMethodValue(getContactMethods(clean, 'phones')) ||
      preferredContactMethodValue(getContactMethods(clean, 'emails'));
    if (!label) {
      setInvalid('name');
      return;
    }
    onSave({
      kind,
      name: label,
      draft: clean,
      ...(destination ? { destination } : {}),
      ...(notes ? { scanNotes: notes } : {}),
    });
  }
  return (
    <form
      id={formId}
      aria-label={copy.title}
      className="contact-import__editor"
      noValidate
      onSubmit={submit}
    >
      <fieldset disabled={disabled} className="contact-import__fields">
        <div className="contact-import__routing">
          {destinations && (
            <ContactDestinationField
              destinations={destinations}
              value={destination}
              label={copy.destination}
              onChange={(id) => {
                onDestinationChange(id);
                const kinds = destinations.find(
                  (item) => item.id === id
                )?.kinds;
                if (kinds?.length && !kinds.includes(kind))
                  changeKind(kinds[0]);
                setInvalid(undefined);
              }}
            />
          )}
          <label className="contact-import__field">
            <span>{copy.kind}</span>
            <select
              className={inputVariants()}
              value={kind}
              onChange={(event) =>
                changeKind(event.target.value as NewContact['kind'])
              }
            >
              {allowedKinds.map((value) => (
                <option key={value} value={value}>
                  {copy[value]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {structured ? (
          <div className="contact-import__field">
            <span>{copy.name}</span>
            <strong>
              <bdi>{name}</bdi>
            </strong>
          </div>
        ) : (
          <Input
            label={copy.name}
            autoComplete={kind === 'person' ? 'name' : 'organization'}
            value={name}
            maxLength={200}
            onChange={(event) => changeName(event.target.value)}
            error={invalid === 'name' ? copy.nameRequired : undefined}
          />
        )}
        {kind === 'person' && (
          <details
            className="contact-import__name-details"
            open={structured || undefined}
          >
            <summary>{copy.nameParts}</summary>
            <div className="contact-import__fields">
              {nameParts.map((key) => (
                <Input
                  key={key}
                  label={copy[key]}
                  autoComplete={nameAutocomplete[key]}
                  value={draft[key] ?? ''}
                  maxLength={200}
                  onChange={(event) => update({ [key]: event.target.value })}
                />
              ))}
            </div>
          </details>
        )}
        {contactEditorChannels.map((field) => (
          <ContactMethodEditor
            key={field}
            field={field}
            formId={formId}
            organization={kind === 'organization'}
            draft={draft}
            copy={copy}
            error={entryError}
            onChange={update}
          />
        ))}
        <details
          className="contact-import__employment"
          open={
            Boolean(
              initial.jobTitle || (kind === 'person' && initial.company)
            ) || undefined
          }
        >
          <summary>
            {kind === 'person' ? copy.employment : copy.jobTitle}
          </summary>
          <div className="contact-import__fields">
            {kind === 'person' && (
              <Input
                label={copy.company}
                autoComplete="organization"
                value={draft.company ?? ''}
                maxLength={200}
                onChange={(event) => update({ company: event.target.value })}
              />
            )}
            <Input
              label={copy.jobTitle}
              autoComplete="organization-title"
              value={draft.jobTitle ?? ''}
              maxLength={200}
              onChange={(event) => update({ jobTitle: event.target.value })}
            />
          </div>
        </details>
        {notes !== undefined && (
          <TextAreaPlain
            label={copy.notes}
            rows={3}
            autoResize={false}
            value={notes}
            onChange={(event) => {
              setInvalid(undefined);
              onNotesChange(event.target.value);
            }}
          />
        )}
        {invalid && invalid !== 'name' && <p role="alert">{copy[invalid]}</p>}
      </fieldset>
    </form>
  );
}
