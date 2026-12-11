import type {
  FieldDefinition,
  FormDefinition,
  FormResponse,
  SectionFieldDefinition,
} from '@esheet/core';
import type { RenderContactQuestion } from './ContactRegistrationFields';
import {
  contactRegistrationFormSections,
  contactRegistrationScalarFields,
  contactRegistrationNameParts as nameParts,
  contactRegistrationScalarPart,
  projectRegistrationFormScalars,
  type ContactRegistrationFormPart,
  type ContactRegistrationScalarPart,
} from './contactRegistrationForm';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Input, inputVariants } from '../Input';
import { TextAreaPlain } from '../TextAreaPlain';
import {
  findContactIdentifierOption,
  normalizeContactIdentifierOption,
  type ContactDraft,
  type ContactIdentifierOption,
  type ContactIdentifierOptionRequest,
} from './contactImport';
import {
  ContactIdentifierEditor,
  identifierInputId,
  NewIdentifierOptionForm,
  validateIdentifiers,
  withIdentifierOption,
} from './ContactIdentifierEditor';
import { MAX_SCAN_DETAILS_BYTES } from './scanDetails';
import { preferredContactMethodValue } from './contactDraft';
import { getContactMethods, normalizeContactDraft } from './contactImport';
import {
  initializeContactDraft,
  registrationSlotBindings,
  projectRegistrationDraft,
  requiredRegistrationEntry,
  requestedIdentifierSystems,
  type ContactRegistrationPolicy,
  type ContactRegistrationSectionName,
} from './contactRegistrationPolicy';
import { formatContactMethodLabel } from './contactMethodLabels';
import {
  ContactMethodEditor,
  contactEditorChannels,
  entryValueId,
  validateContactEntries,
  type ContactEntryError,
} from './ContactMethodEditor';
import type { ContactImportLabels } from './contactImportLabels';
import type { ContactDestination, NewContact } from './ContactImportDialog';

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
  identifierOptions?: readonly ContactIdentifierOption[];
  registrationPolicy?: ContactRegistrationPolicy;
  registrationForm?: FormDefinition;
  registrationFields?: typeof import('./ContactRegistrationFields').default;
  creatingFor?: number;
  onStartOption?: (index: number) => void;
  onSubmitOption: (
    request: ContactIdentifierOptionRequest,
    select: (option: ContactIdentifierOption) => void
  ) => void;
  disabled: boolean;
  onSave: (contact: NewContact, registrationResponse?: FormResponse) => void;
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
  identifierOptions,
  registrationPolicy,
  registrationForm,
  registrationFields: RegistrationFields,
  creatingFor,
  onStartOption,
  onSubmitOption,
  disabled,
  onSave,
}: EditorProps) {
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
  const sections = useMemo(
    () =>
      registrationForm ? contactRegistrationFormSections(registrationForm) : [],
    [registrationForm]
  );
  const scalars = useMemo(
    () =>
      sections.flatMap(({ part, section }) =>
        part === 'name' || part === 'employment' || part === 'notes'
          ? contactRegistrationScalarFields(section).map((question) => ({
              part,
              question,
              key: contactRegistrationScalarPart(question),
            }))
          : []
      ),
    [sections]
  );
  const [draft, setDraft] = useState<ContactDraft>(() => {
    const seeded = initializeContactDraft(
      registrationForm
        ? projectRegistrationFormScalars(initial, registrationForm, kind)
        : initial,
      registrationPolicy
    );
    // A composed name takes precedence over a generic display-name default.
    const defaults = [
      ...scalars.filter(({ key }) => key !== 'displayName'),
      ...scalars.filter(({ key }) => key === 'displayName'),
    ];
    for (const { question, key } of defaults) {
      if (
        key === 'notes' ||
        !('defaultAnswer' in question) ||
        !question.defaultAnswer
      )
        continue;
      const property =
        key === 'displayName'
          ? kind === 'organization'
            ? 'company'
            : 'firstName'
          : key;
      if (
        !seeded[property] &&
        !(key === 'displayName' && kind === 'person' && draftName(seeded))
      )
        seeded[property] = question.defaultAnswer;
    }
    return seeded;
  });
  const seededNotes = useRef(false);
  useLayoutEffect(() => {
    if (seededNotes.current || notes === undefined) return;
    seededNotes.current = true;
    const field = scalars.find(({ key }) => key === 'notes')?.question;
    if (!notes && field && 'defaultAnswer' in field && field.defaultAnswer)
      onNotesChange(field.defaultAnswer);
  }, [notes, onNotesChange, scalars]);
  const [scalarProblem, setScalarProblem] = useState<string>();
  const readResponse = useRef<(() => FormResponse) | undefined>(undefined);
  const scalarId = (id: string) => formId + '-question-' + id;

  const [expanded, setExpanded] = useState<
    Partial<Record<ContactRegistrationFormPart | 'nameParts', boolean>>
  >({});
  const [missingSlot, setMissingSlot] = useState<{
    field: ContactRegistrationSectionName;
    message: string;
  }>();
  const [entryError, setEntryError] = useState<ContactEntryError>();
  const [identifierError, setIdentifierError] =
    useState<ReturnType<typeof validateIdentifiers>>();
  const [createdOptions, setCreatedOptions] = useState<
    ContactIdentifierOption[]
  >([]);
  const idSection = registrationPolicy?.identifiers;
  const identifierRows =
    idSection?.display === 'hidden' ? undefined : idSection?.rows;
  const suppliedOptions = useMemo(
    () =>
      (identifierRows?.map((row) => row.option) ?? identifierOptions ?? [])
        .map(normalizeContactIdentifierOption)
        .filter((option) => option !== undefined),
    [identifierOptions, identifierRows]
  );
  const options = [
    ...suppliedOptions,
    ...(onStartOption && !identifierRows
      ? createdOptions.filter(
          (option) => !findContactIdentifierOption(suppliedOptions, option)
        )
      : []),
  ];
  const returnFocus = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const target = returnFocus.current;
    if (creatingFor !== undefined || disabled || !target) return;
    function restore() {
      const input = document.getElementById(target!);
      if (!input) return false;
      input.focus();
      returnFocus.current = undefined;
      return true;
    }
    if (restore()) return;
    // On returning from issuer creation the renderer loads the authored fields after mount.
    const form = document.getElementById(formId);
    if (!form) return;
    const observer = new MutationObserver(() => {
      if (restore()) observer.disconnect();
    });
    observer.observe(form, { childList: true, subtree: true });
    return () => observer.disconnect();
  });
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

  function disclosure(field: ContactRegistrationSectionName) {
    const section = registrationPolicy?.[field];
    if (!section) return undefined;
    const open = expanded[field] ?? section.display !== 'collapsed';
    return {
      expanded: open,
      onToggle: () =>
        setExpanded((current) => ({ ...current, [field]: !open })),
    };
  }
  function focusProblem(field: ContactRegistrationFormPart, elementId: string) {
    returnFocus.current = elementId;
    setExpanded((current) => ({ ...current, [field]: true }));
  }
  function update(fields: Partial<ContactDraft>) {
    setInvalid(undefined);
    setScalarProblem(undefined);
    setMissingSlot(undefined);
    setEntryError(undefined);
    setIdentifierError(undefined);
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
  function scalarValue(key: ContactRegistrationScalarPart) {
    if (key === 'notes') return notes;
    if (key === 'displayName') return name;
    if (
      kind === 'organization' &&
      (nameParts as readonly string[]).includes(key)
    )
      return undefined;
    return draft[key] ?? '';
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (disabled) return;
    if (!allowedKinds.includes(kind)) {
      setInvalid('destinationUnavailable');
      return;
    }
    if (registrationForm && !readResponse.current) return;
    for (const { part, key, question } of scalars) {
      const value = scalarValue(key);
      if (question.required && value !== undefined && !value.trim()) {
        setScalarProblem(question.id);
        if (part === 'name' && key !== 'displayName')
          setExpanded((current) => ({ ...current, nameParts: true }));
        focusProblem(part, scalarId(question.id));
        return;
      }
    }
    const projected = projectRegistrationDraft(
      registrationForm
        ? projectRegistrationFormScalars(draft, registrationForm, kind)
        : draft,
      registrationPolicy
    );
    const missing = requiredRegistrationEntry(projected, registrationPolicy);
    if (missing) {
      const { field, index, row } = missing;
      if (index === undefined) {
        const label =
          'option' in row
            ? row.option.label
            : formatContactMethodLabel(row, copy);
        const fieldName = [copy[field], label].filter(Boolean).join(' · ');
        setMissingSlot({ field, message: copy.requiredSlot(fieldName) });
        focusProblem(field, formId + '-section-' + field);
      } else if (field === 'identifiers') {
        setIdentifierError({ index, part: 'value' });
        focusProblem(field, identifierInputId(formId, index, 'value'));
      } else {
        setEntryError({
          field,
          index,
          part: 'value',
          message: field === 'addresses' ? 'requiredAddress' : 'requiredValue',
        });
        focusProblem(field, entryValueId(formId, field, index));
      }
      return;
    }
    const identifier = validateIdentifiers(
      projected.identifiers ?? [],
      registrationPolicy
    );
    if (identifier) {
      setIdentifierError(identifier);
      focusProblem(
        'identifiers',
        identifierInputId(formId, identifier.index, identifier.part)
      );
      return;
    }
    const entry = validateContactEntries(projected);
    if (entry) {
      setEntryError(entry);
      focusProblem(
        entry.field,
        entryValueId(formId, entry.field, entry.index, entry.part)
      );
      return;
    }
    if (
      notes &&
      (!registrationForm || scalars.some(({ key }) => key === 'notes')) &&
      new TextEncoder().encode(notes).byteLength > MAX_SCAN_DETAILS_BYTES
    ) {
      setInvalid('notesTooLong');
      return;
    }
    const clean = normalizeContactDraft(projected);
    if (
      !registrationForm &&
      kind === 'organization' &&
      !clean.company &&
      name.trim()
    )
      clean.company = name.trim();
    const label =
      (registrationForm ? draftName(clean) : name.trim()) ||
      clean.company ||
      preferredContactMethodValue(getContactMethods(clean, 'phones')) ||
      preferredContactMethodValue(getContactMethods(clean, 'emails'));
    if (!label) {
      setInvalid('name');
      return;
    }
    const requests = requestedIdentifierSystems(registrationPolicy);
    onSave(
      {
        kind,
        name: label,
        draft: clean,
        ...(requests.length ? { identifierRequests: requests } : {}),
        ...(destination ? { destination } : {}),
        ...(notes &&
        (!registrationForm || scalars.some(({ key }) => key === 'notes'))
          ? { scanNotes: notes }
          : {}),
      },
      readResponse.current?.()
    );
  }
  if (creatingFor !== undefined && onStartOption && !identifierRows) {
    return (
      <NewIdentifierOptionForm
        formId={formId}
        copy={copy}
        options={options}
        disabled={disabled}
        onSubmit={(request) =>
          onSubmitOption(request, (option) => {
            setCreatedOptions((current) => [
              ...current.filter(
                (item) => !findContactIdentifierOption([item], option)
              ),
              option,
            ]);
            update({
              identifiers: draft.identifiers?.map((entry, index) =>
                index === creatingFor
                  ? withIdentifierOption(option, entry.value)
                  : entry
              ),
            });
            returnFocus.current = identifierInputId(
              formId,
              creatingFor,
              'value'
            );
          })
        }
      />
    );
  }
  const routing = (
    <div className="contact-import__routing">
      {destinations && (
        <ContactDestinationField
          destinations={destinations}
          value={destination}
          label={copy.destination}
          onChange={(id) => {
            onDestinationChange(id);
            const kinds = destinations.find((item) => item.id === id)?.kinds;
            if (kinds?.length && !kinds.includes(kind)) changeKind(kinds[0]);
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
  );
  function renderCollection(
    field: ContactRegistrationSectionName,
    section?: SectionFieldDefinition,
    renderQuestion?: RenderContactQuestion
  ) {
    if (field === 'identifiers')
      return (
        <ContactIdentifierEditor
          section={section}
          renderQuestion={renderQuestion}
          draft={draft}
          template={registrationPolicy}
          formId={formId}
          options={options}
          disclosure={disclosure('identifiers')}
          sectionProblem={
            missingSlot?.field === 'identifiers'
              ? missingSlot.message
              : undefined
          }
          copy={copy}
          error={identifierError}
          onChange={(identifiers) => update({ identifiers })}
          onCreate={
            onStartOption &&
            ((index) => {
              returnFocus.current = identifierInputId(formId, index, 'system');
              onStartOption(index);
            })
          }
        />
      );
    return (
      <ContactMethodEditor
        key={field}
        field={field}
        section={section}
        renderQuestion={renderQuestion}
        formId={formId}
        organization={kind === 'organization'}
        draft={draft}
        copy={copy}
        error={entryError}
        template={registrationPolicy}
        disclosure={disclosure(field)}
        sectionProblem={
          missingSlot?.field === field ? missingSlot.message : undefined
        }
        onChange={update}
      />
    );
  }
  function nameSummary(label: string) {
    return (
      <div className="contact-import__field">
        <span>{label}</span>
        <strong>
          <bdi>{name}</bdi>
        </strong>
      </div>
    );
  }
  function nameDetails(
    label: string,
    open: boolean,
    children: React.ReactNode
  ) {
    return (
      <details
        className="contact-import__name-details"
        open={expanded.nameParts ?? open}
        onToggle={(event) => {
          const next = event.currentTarget.open;
          if (next !== (expanded.nameParts ?? open))
            setExpanded((current) => ({ ...current, nameParts: next }));
        }}
      >
        <summary>{label}</summary>
        <div className="contact-import__fields">{children}</div>
      </details>
    );
  }
  function presentSection(
    part: ContactRegistrationFormPart,
    section: SectionFieldDefinition,
    renderQuestion: RenderContactQuestion
  ) {
    if (part === 'routing')
      return {
        content:
          section.sectionCollapse === 'collapsed' ? (
            <details className="contact-import__employment">
              <summary>{section.title || copy.destination}</summary>
              {routing}
            </details>
          ) : (
            routing
          ),
        answer: JSON.stringify({ kind, ...(destination && { destination }) }),
      };
    if (part === 'name' || part === 'employment' || part === 'notes') {
      function renderScalar(
        question: FieldDefinition
      ): React.ReactElement | null {
        if (question.fieldType === 'section') {
          if (kind !== 'person') return null;
          const fields = (question.fields ?? []).map(renderScalar);
          return renderQuestion(
            question,
            undefined,
            nameDetails(
              question.title || copy.nameParts,
              structured || question.sectionCollapse !== 'collapsed',
              fields
            )
          );
        }
        const key = contactRegistrationScalarPart(question);
        const value = scalarValue(key);
        if (value === undefined) return null;
        const label =
          question.question || copy[key === 'displayName' ? 'name' : key];
        const common = {
          id: scalarId(question.id),
          label,
          value,
          required: Boolean(question.required),
          readOnly: 'readOnly' in question && !!question.readOnly,
          error:
            scalarProblem === question.id
              ? copy.requiredSlot(label)
              : undefined,
        };
        const change = (next: string) => {
          if ('readOnly' in question && question.readOnly) return;
          if (key === 'displayName') changeName(next);
          else if (key === 'notes') {
            setInvalid(undefined);
            setScalarProblem(undefined);
            onNotesChange(next);
          } else update({ [key]: next });
        };
        const input =
          key === 'displayName' && structured ? (
            nameSummary(label)
          ) : key === 'notes' ? (
            <TextAreaPlain
              {...common}
              rows={3}
              autoResize={false}
              onChange={(event) => change(event.target.value)}
            />
          ) : (
            <Input
              {...common}
              maxLength={200}
              autoComplete={
                key === 'displayName'
                  ? kind === 'person'
                    ? 'name'
                    : 'organization'
                  : key === 'company'
                    ? 'organization'
                    : key === 'jobTitle'
                      ? 'organization-title'
                      : nameAutocomplete[key]
              }
              onChange={(event) => change(event.target.value)}
            />
          );
        return renderQuestion(question, value, input);
      }
      const controls = (section.fields ?? []).map(renderScalar);
      if (controls.every((control) => control === null))
        return { content: null };
      const open = expanded[part] ?? section.sectionCollapse !== 'collapsed';
      const title = section.title || copy[part === 'name' ? 'nameParts' : part];
      const body = <div className="contact-import__fields">{controls}</div>;
      // Place identity controls directly in the editor, including the optional name-parts disclosure.
      if (part === 'name' && section.sectionCollapse !== 'collapsed')
        return { content: body };
      return {
        content: (
          <details
            className={
              part === 'name'
                ? 'contact-import__name-details'
                : 'contact-import__employment'
            }
            open={open}
            onToggle={(event) => {
              const next = event.currentTarget.open;
              if (next !== open)
                setExpanded((current) => ({ ...current, [part]: next }));
            }}
          >
            <summary>{title}</summary>
            {body}
          </details>
        ),
      };
    }
    const entries =
      part === 'identifiers'
        ? (draft.identifiers ?? [])
        : part === 'addresses'
          ? (draft.addresses ?? [])
          : getContactMethods(draft, part);
    const bound = registrationSlotBindings(part, draft, registrationPolicy);
    const extras = entries.filter(
      (row, index) =>
        !bound.some((slot) => slot.index === index) &&
        ('value' in row
          ? row.value.trim()
          : !!(
              row.street ||
              row.city ||
              row.postalCode ||
              row.extendedAddress ||
              row.poBox ||
              row.state ||
              row.country
            ))
    );
    return {
      content: renderCollection(part, section, renderQuestion),
      answer: extras.length ? JSON.stringify(extras) : undefined,
    };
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
        {registrationForm && RegistrationFields ? (
          <RegistrationFields
            definition={registrationForm}
            responseRef={readResponse}
            renderSection={presentSection}
          />
        ) : (
          <>
            {routing}
            {structured ? (
              nameSummary(copy.name)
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
            {kind === 'person' &&
              nameDetails(
                copy.nameParts,
                structured,
                nameParts.map((key) => (
                  <Input
                    key={key}
                    label={copy[key]}
                    autoComplete={nameAutocomplete[key]}
                    value={draft[key] ?? ''}
                    maxLength={200}
                    onChange={(event) => update({ [key]: event.target.value })}
                  />
                ))
              )}
            {registrationPolicy?.identifiers?.display !== 'hidden' &&
              renderCollection('identifiers')}
            {contactEditorChannels
              .filter(
                (field) => registrationPolicy?.[field]?.display !== 'hidden'
              )
              .map((field) => renderCollection(field))}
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
                    onChange={(event) =>
                      update({ company: event.target.value })
                    }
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
          </>
        )}
        {registrationForm && invalid === 'name' && (
          <p role="alert">{copy.nameRequired}</p>
        )}
        {invalid && invalid !== 'name' && <p role="alert">{copy[invalid]}</p>}
      </fieldset>
    </form>
  );
}
