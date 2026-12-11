import type { SectionFieldDefinition } from '@esheet/core';
import type { RenderContactQuestion } from './ContactRegistrationFields';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Ellipsis,
  Globe,
  Mail,
  MapPin,
  Phone,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import { Button } from '../Button';
import { Input } from '../Input';
import {
  getContactMethods,
  MAX_CONTACT_ENTRIES,
  normalizeContactMethodValue,
  type ContactAddress,
  type ContactDraft,
  type ContactMethod,
} from './contactImport';
import type { ContactImportLabels } from './contactImportLabels';
import {
  ContactEditorSection,
  type ContactSectionDisclosure,
} from './ContactEditorSection';
import {
  registrationSlotBindings,
  type ContactRegistrationPolicy,
} from './contactRegistrationPolicy';
import { formatContactMethodLabel } from './contactMethodLabels';

const channels = {
  phones: {
    group: 'phones',
    single: 'phone',
    type: 'phoneType',
    add: 'addPhone',
    Icon: Phone,
    inputType: 'tel',
    length: 80,
  },
  emails: {
    group: 'emails',
    single: 'email',
    type: 'emailType',
    add: 'addEmail',
    Icon: Mail,
    inputType: 'email',
    length: 254,
  },
  urls: {
    group: 'urls',
    single: 'website',
    type: 'websiteType',
    add: 'addWebsite',
    Icon: Globe,
    inputType: 'url',
    length: 500,
  },
  addresses: {
    group: 'addresses',
    single: 'address',
    type: 'addressType',
    add: 'addAddress',
    Icon: MapPin,
  },
} as const;
type Channel = keyof typeof channels;
const channelNames = Object.keys(channels) as Channel[];
const commonTypes = ['', 'home', 'work', 'other'];
const phoneTypes = [
  '',
  'cell',
  'home',
  'work',
  'work,cell',
  'voice',
  'text',
  'textphone',
  'fax',
  'home,fax',
  'work,fax',
  'pager',
  'video',
  'other',
];
const defaultType = {
  phones: 'cell',
  emails: 'home',
  urls: 'work',
  addresses: 'home',
} as const;
const addressFields = {
  street: 'address-line1',
  extendedAddress: 'address-line2',
  poBox: 'off',
  city: 'address-level2',
  state: 'address-level1',
  postalCode: 'postal-code',
  country: 'country-name',
} as const;
type AddressField = keyof typeof addressFields;
const addressKeys = Object.keys(addressFields) as AddressField[];
type Entry = ContactMethod | ContactAddress;
export interface ContactEntryError {
  field: Channel;
  index: number;
  part: 'value' | 'label';
  message:
    | 'invalidPhone'
    | 'invalidEmail'
    | 'invalidWebsite'
    | 'customLabelRequired'
    | 'requiredValue'
    | 'requiredAddress';
}

export const entryValueId = (
  formId: string,
  field: Channel,
  index: number,
  part = 'value'
) => formId + '-' + field + '-' + index + '-' + part;

function entriesFor(draft: ContactDraft, field: Channel): Entry[] {
  return field === 'addresses'
    ? (draft.addresses ?? [])
    : getContactMethods(draft, field);
}

export function validateContactEntries(
  draft: ContactDraft
): ContactEntryError | undefined {
  for (const field of channelNames) {
    const entries = entriesFor(draft, field);
    for (const [index, entry] of entries.entries()) {
      const value = 'value' in entry ? entry.value.trim() : undefined;
      if (
        value &&
        field !== 'addresses' &&
        !normalizeContactMethodValue(field, value)
      ) {
        const messages = {
          phones: 'invalidPhone',
          emails: 'invalidEmail',
          urls: 'invalidWebsite',
        } as const;
        return { field, index, part: 'value', message: messages[field] };
      }
      const filled =
        'value' in entry
          ? Boolean(value)
          : addressKeys.some((key) => entry[key]?.trim());
      if (filled && entry.label !== undefined && !entry.label.trim())
        return { field, index, part: 'label', message: 'customLabelRequired' };
    }
  }
}

function optionText(types: string, copy: ContactImportLabels) {
  if (!types) return copy.noType;
  return formatContactMethodLabel({ types: types.split(',') }, copy);
}

export function ContactMethodEditor({
  field,
  formId,
  organization,
  draft,
  copy,
  error,
  template,
  disclosure,
  sectionProblem,
  section,
  renderQuestion,
  onChange,
}: {
  field: Channel;
  formId: string;
  organization: boolean;
  draft: ContactDraft;
  copy: ContactImportLabels;
  error?: ContactEntryError;
  template?: ContactRegistrationPolicy;
  disclosure?: ContactSectionDisclosure;
  sectionProblem?: string;
  section?: SectionFieldDefinition;
  renderQuestion?: RenderContactQuestion;
  onChange: (patch: Partial<ContactDraft>) => void;
}) {
  const id = useId();
  const { group, single, type, add, Icon } = channels[field];
  const entries = entriesFor(draft, field);
  const bindings = registrationSlotBindings(field, draft, template);
  const [expanded, setExpanded] = useState<number>();
  const [announcement, setAnnouncement] = useState('');
  const pendingFocus = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (pendingFocus.current) {
      document.getElementById(pendingFocus.current)?.focus();
      pendingFocus.current = undefined;
    }
  });
  function changeEntries(next: Entry[]) {
    if (field === 'addresses')
      onChange({ addresses: next as ContactAddress[] });
    else
      onChange({
        methods: { ...draft.methods, [field]: next as ContactMethod[] },
      });
  }
  function changeRow(
    index: number,
    patch: Partial<ContactMethod & ContactAddress>
  ) {
    changeEntries(
      entries.map((entry, i) => (i === index ? { ...entry, ...patch } : entry))
    );
  }
  function addRow() {
    const row = { types: [organization ? 'work' : defaultType[field]] };
    pendingFocus.current = entryValueId(formId, field, entries.length);
    setExpanded(undefined);
    setAnnouncement('');
    changeEntries([
      ...entries,
      field === 'addresses' ? row : { ...row, value: '' },
    ]);
  }
  function removeRow(index: number) {
    const next = entries.filter((_, i) => i !== index);
    pendingFocus.current = next.length
      ? entryValueId(formId, field, Math.min(index, next.length - 1))
      : id + '-add';
    setExpanded(undefined);
    setAnnouncement(copy.entryRemoved(copy.numbered(copy[single], index + 1)));
    changeEntries(next);
  }
  function togglePreferred(index: number) {
    const selected = entries[index].preference === 1;
    changeEntries(
      entries.map((entry, i) => {
        if (i === index)
          return { ...entry, preference: selected ? undefined : 1 };
        if (!selected && entry.preference === 1)
          return { ...entry, preference: undefined };
        return entry;
      })
    );
  }

  return (
    <ContactEditorSection
      id={formId + '-section-' + field}
      title={section?.title || copy[group]}
      Icon={Icon}
      disclosure={disclosure}
      problem={sectionProblem}
      add={
        entries.length < MAX_CONTACT_ENTRIES && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            id={id + '-add'}
            className="contact-import__method-add"
            aria-label={copy[add]}
            title={copy[add]}
            onClick={addRow}
            leftIcon={<Plus size={16} aria-hidden="true" />}
          >
            {copy.add}
          </Button>
        )
      }
    >
      {entries.map((entry, index) => {
        const slotIndex = bindings.findIndex(
          (binding) => binding.index === index
        );
        const slot = bindings[slotIndex]?.row;
        const question = section?.fields?.[slotIndex];
        const rowName = copy.numbered(copy[single], index + 1);
        const rawTypes = entry.types?.join(',') ?? '';
        const options = field === 'phones' ? phoneTypes : commonTypes;
        const selectedType = entry.label !== undefined ? '#custom' : rawTypes;
        const rowError =
          error?.field === field && error.index === index ? error : undefined;
        const errorId = entryValueId(formId, field, index, 'error');
        const valueId = entryValueId(formId, field, index);
        const optionsId = valueId + '-options';
        const address = field === 'addresses';
        const addressRequirement =
          address && slot?.required ? valueId + '-requirement' : undefined;
        const preferredLabel =
          entry.preference &&
          (entry.preference === 1
            ? copy.preferred
            : copy.preferenceRank(entry.preference));
        const control = (
          <fieldset
            key={index}
            className="contact-import__entry"
            aria-describedby={addressRequirement}
            aria-invalid={rowError?.message === 'requiredAddress' || undefined}
          >
            <legend className="sr-only">{rowName}</legend>
            {question?.question && (
              <span className="sr-only" id={valueId + '-question'}>
                {question.question}
              </span>
            )}
            {addressRequirement && (
              <span className="sr-only" id={addressRequirement}>
                {copy.requiredAddress}
              </span>
            )}
            <div
              className={
                'contact-import__entry-line' +
                (address ? ' contact-import__entry-line--address' : '')
              }
            >
              <div className="contact-import__type-picker">
                <span
                  className="contact-import__type-description"
                  aria-hidden={slot ? undefined : true}
                  id={valueId + '-type'}
                >
                  <bdi>
                    {(entry.label ?? optionText(rawTypes, copy)) ||
                      copy.customLabel}
                  </bdi>
                  {slot ? (
                    slot.required && <span aria-hidden="true">*</span>
                  ) : (
                    <ChevronDown size={15} />
                  )}
                </span>
                {!slot && (
                  <select
                    className="contact-import__entry-type"
                    value={selectedType}
                    aria-label={copy.numbered(copy[type], index + 1)}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (value === '#custom') {
                        pendingFocus.current = entryValueId(
                          formId,
                          field,
                          index,
                          'label'
                        );
                        changeRow(index, { label: '' });
                      } else {
                        changeRow(index, {
                          types: value ? value.split(',') : undefined,
                          label: undefined,
                        });
                      }
                    }}
                  >
                    {!options.includes(rawTypes) && (
                      <option value={rawTypes}>
                        {optionText(rawTypes, copy)}
                      </option>
                    )}
                    {options.map((value) => (
                      <option key={value} value={value}>
                        {optionText(value, copy)}
                      </option>
                    ))}
                    <option value="#custom">{copy.customLabel}</option>
                  </select>
                )}
              </div>
              {field !== 'addresses' && 'value' in entry && (
                <input
                  className="contact-import__entry-value"
                  id={valueId}
                  type={channels[field].inputType}
                  dir="ltr"
                  maxLength={channels[field].length}
                  value={entry.value}
                  aria-label={rowName}
                  required={slot?.required}
                  placeholder={copy[single]}
                  autoComplete={
                    'section-' + field + index + ' ' + channels[field].inputType
                  }
                  aria-invalid={rowError?.part === 'value' || undefined}
                  aria-describedby={
                    [
                      slot && valueId + '-type',
                      question?.question && valueId + '-question',
                      rowError?.part === 'value' && errorId,
                    ]
                      .filter(Boolean)
                      .join(' ') || undefined
                  }
                  onChange={(event) =>
                    changeRow(index, { value: event.target.value })
                  }
                />
              )}
              <Button
                type="button"
                variant="ghost"
                className="contact-import__entry-more"
                aria-label={copy.entryOptions(rowName)}
                title={copy.entryOptions(rowName)}
                aria-expanded={expanded === index}
                aria-controls={optionsId}
                aria-describedby={
                  preferredLabel ? valueId + '-preference' : undefined
                }
                onClick={() =>
                  setExpanded(expanded === index ? undefined : index)
                }
              >
                {preferredLabel && (
                  <Star size={13} fill="currentColor" aria-hidden="true" />
                )}
                <Ellipsis size={18} aria-hidden="true" />
              </Button>
              {preferredLabel && (
                <span className="sr-only" id={valueId + '-preference'}>
                  {preferredLabel}
                </span>
              )}
            </div>
            {!slot && entry.label !== undefined && (
              <div className="contact-import__custom-label">
                <Input
                  id={entryValueId(formId, field, index, 'label')}
                  label={copy.customLabelFor(rowName)}
                  maxLength={80}
                  value={entry.label}
                  hasError={rowError?.part === 'label'}
                  aria-describedby={
                    rowError?.part === 'label' ? errorId : undefined
                  }
                  onChange={(event) =>
                    changeRow(index, { label: event.target.value })
                  }
                />
              </div>
            )}
            {address && !('value' in entry) && (
              <div className="contact-import__address-fields">
                {(question?.fieldType === 'section' && question.fields?.length
                  ? question.fields.map((child) => ({
                      key: (
                        child._sourceData as { contact: { part: AddressField } }
                      ).contact.part,
                      child,
                    }))
                  : addressKeys.map((key) => ({ key, child: undefined }))
                ).map(({ key, child }, partIndex) => {
                  const input = (
                    <Input
                      key={key}
                      label={child?.question || copy[key]}
                      id={partIndex === 0 ? valueId : undefined}
                      aria-describedby={
                        partIndex === 0 && rowError?.part === 'value'
                          ? errorId
                          : undefined
                      }
                      autoComplete={
                        addressFields[key] === 'off'
                          ? 'off'
                          : 'section-address' + index + ' ' + addressFields[key]
                      }
                      maxLength={
                        key === 'street' || key === 'extendedAddress'
                          ? 300
                          : 100
                      }
                      value={entry[key] ?? ''}
                      onChange={(event) =>
                        changeRow(index, { [key]: event.target.value })
                      }
                    />
                  );
                  return renderQuestion
                    ? renderQuestion(child, entry[key], input)
                    : input;
                })}
              </div>
            )}
            <div
              id={optionsId}
              className="contact-import__entry-options"
              hidden={expanded !== index}
            >
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={copy.preferEntry(rowName)}
                aria-pressed={entry.preference === 1}
                onClick={() => togglePreferred(index)}
                leftIcon={
                  <Star
                    size={16}
                    fill={entry.preference === 1 ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                }
              >
                {preferredLabel || copy.preferred}
              </Button>
              {!slot && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={copy.removeEntry(rowName)}
                  leftIcon={<Trash2 size={16} aria-hidden="true" />}
                  onClick={() => removeRow(index)}
                >
                  {copy.remove}
                </Button>
              )}
            </div>
            {rowError && (
              <p
                className="contact-import__entry-error"
                id={errorId}
                role="alert"
              >
                {copy[rowError.message]}
              </p>
            )}
          </fieldset>
        );
        return renderQuestion
          ? renderQuestion(
              question,
              'value' in entry
                ? entry.value
                : question?.fieldType === 'section' &&
                    !question.fields?.length &&
                    addressKeys.some((key) => entry[key]?.trim())
                  ? JSON.stringify(entry)
                  : undefined,
              control
            )
          : control;
      })}
      <span role="status" className="sr-only">
        {announcement}
      </span>
    </ContactEditorSection>
  );
}

export const contactEditorChannels = channelNames;
