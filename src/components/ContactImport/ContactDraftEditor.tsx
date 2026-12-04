import { useEffect, useId, useState } from 'react';
import { Button } from '../Button';
import { Input, inputVariants } from '../Input';
import { TextAreaPlain } from '../TextAreaPlain';
import type { ContactDraft } from './contactImport';
import { normalizeContactDraft } from './contactImport';
import type { ContactImportLabels } from './contactImportLabels';
import type { ContactDestination, NewContact } from './ContactImportDialog';

const nameParts = [
  'namePrefix',
  'firstName',
  'middleName',
  'lastName',
  'nameSuffix',
] as const;
const addressParts = [
  'street',
  'city',
  'state',
  'postalCode',
  'country',
] as const;
const lists = ['phones', 'emails', 'urls'] as const;
const bothKinds = ['person', 'organization'] as const;

export function draftName(draft: ContactDraft) {
  return nameParts
    .map((key) => draft[key])
    .filter(Boolean)
    .join(' ');
}

interface EditorProps {
  formId: string;
  initial: ContactDraft;
  notes?: string;
  canIncludeNotes: boolean;
  copy: ContactImportLabels;
  destinations?: readonly ContactDestination[];
  disabled: boolean;
  onSave: (contact: NewContact) => void;
}

export function ContactDraftEditor({
  formId,
  initial,
  notes,
  canIncludeNotes,
  copy,
  destinations,
  disabled,
  onSave,
}: EditorProps) {
  const [draft, setDraft] = useState(initial);
  const [destination, setDestination] = useState(destinations?.[0]?.id);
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
  const [editorNotes, setEditorNotes] = useState(notes);
  useEffect(() => {
    if (!canIncludeNotes) setEditorNotes(undefined);
  }, [canIncludeNotes]);
  const [invalid, setInvalid] = useState<
    'invalidDraft' | 'destinationUnavailable' | 'name'
  >();
  const hintId = useId();
  const name =
    kind === 'organization'
      ? (draft.company ?? draftName(draft))
      : draftName(draft);
  const addresses = draft.addresses ?? [];

  function update(fields: Partial<ContactDraft>) {
    setInvalid(undefined);
    setDraft((current) => ({ ...current, ...fields }));
  }
  function changeName(value: string) {
    if (kind === 'organization') update({ company: value });
    else
      update({
        firstName: value,
        namePrefix: undefined,
        middleName: undefined,
        lastName: undefined,
        nameSuffix: undefined,
      });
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
    // Keep an invalid entry in the editor so the user can repair it before saving.
    for (const key of lists) {
      const values = (draft[key] ?? [])
        .map((value) => value.trim())
        .filter(Boolean);
      if (
        values.length > 8 ||
        values.some(
          (value) => !normalizeContactDraft({ [key]: [value] })[key]?.length
        )
      ) {
        setInvalid('invalidDraft');
        return;
      }
    }
    const clean = normalizeContactDraft(draft);
    if (kind === 'organization' && !clean.company && name.trim())
      clean.company = name.trim();
    const label =
      name.trim() || clean.company || clean.phones?.[0] || clean.emails?.[0];
    if (!label) {
      setInvalid('name');
      return;
    }
    onSave({
      kind,
      name: label,
      draft: clean,
      ...(destination ? { destination } : {}),
      ...(canIncludeNotes && editorNotes ? { scanNotes: editorNotes } : {}),
    });
  }
  return (
    <form
      id={formId}
      aria-label={copy.title}
      className="contact-import__editor"
      onSubmit={submit}
    >
      <fieldset disabled={disabled} className="contact-import__fields">
        {destinations && (
          <label className="contact-import__field">
            <span>{copy.destination}</span>
            <select
              className={inputVariants()}
              value={destination ?? ''}
              onChange={(event) => {
                const id = event.target.value;
                setDestination(id);
                const kinds = destinations.find(
                  (item) => item.id === id
                )?.kinds;
                if (kinds?.length && !kinds.includes(kind))
                  changeKind(kinds[0]);
                setInvalid(undefined);
              }}
            >
              {destinations.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <Input
          label={copy.name}
          value={name}
          maxLength={200}
          onChange={(event) => changeName(event.target.value)}
          error={invalid === 'name' ? copy.nameRequired : undefined}
        />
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
        {kind === 'person' && (
          <details className="contact-import__name-details">
            <summary>{copy.nameParts}</summary>
            <div className="contact-import__fields">
              {nameParts.map((key) => (
                <Input
                  key={key}
                  label={copy[key]}
                  value={draft[key] ?? ''}
                  maxLength={200}
                  onChange={(event) => update({ [key]: event.target.value })}
                />
              ))}
            </div>
          </details>
        )}
        {kind === 'person' && (
          <Input
            label={copy.company}
            value={draft.company ?? ''}
            maxLength={200}
            onChange={(event) => update({ company: event.target.value })}
          />
        )}
        <Input
          label={copy.jobTitle}
          value={draft.jobTitle ?? ''}
          maxLength={200}
          onChange={(event) => update({ jobTitle: event.target.value })}
        />
        <p id={hintId} className="text-muted-foreground text-sm">
          {copy.listsHint}
        </p>
        {lists.map((key) => (
          <TextAreaPlain
            key={key}
            label={copy[key]}
            rows={2}
            dir="ltr"
            autoResize={false}
            aria-describedby={hintId}
            value={(draft[key] ?? []).join('\n')}
            onChange={(event) =>
              update({ [key]: event.target.value.split('\n') })
            }
          />
        ))}
        {addresses.map((address, index) => (
          <fieldset className="contact-import__address" key={index}>
            <legend>
              {copy.address} {index + 1}
            </legend>
            {addressParts.map((key) => (
              <Input
                key={key}
                label={copy[key]}
                maxLength={key === 'street' ? 300 : 100}
                value={address[key] ?? ''}
                onChange={(event) =>
                  update({
                    addresses: addresses.map((item, i) =>
                      i === index
                        ? { ...item, [key]: event.target.value }
                        : item
                    ),
                  })
                }
              />
            ))}
            <Button
              type="button"
              variant="ghost"
              onClick={() =>
                update({ addresses: addresses.filter((_, i) => i !== index) })
              }
            >
              {copy.removeAddress}
            </Button>
          </fieldset>
        ))}
        {addresses.length < 8 && (
          <Button
            type="button"
            variant="outline"
            onClick={() => update({ addresses: [...addresses, {}] })}
          >
            {copy.addAddress}
          </Button>
        )}
        {canIncludeNotes && editorNotes !== undefined && (
          <TextAreaPlain
            label={copy.notes}
            rows={3}
            autoResize={false}
            value={editorNotes}
            onChange={(event) => setEditorNotes(event.target.value)}
          />
        )}
        {invalid && invalid !== 'name' && <p role="alert">{copy[invalid]}</p>}
      </fieldset>
    </form>
  );
}
