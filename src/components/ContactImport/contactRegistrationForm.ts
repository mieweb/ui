import type {
  FieldDefinition,
  FormDefinition,
  SectionFieldDefinition,
} from '@esheet/core';
import { contactIdentifierSystemMatches } from './contactAuthority';
import {
  findContactIdentifierOption,
  isContactIdentifierValue,
  MAX_CONTACT_ENTRIES,
  normalizeContactIdentifierOption,
  normalizeContactMethodValue,
  type ContactIdentifierOption,
  type ContactDraft,
  type ContactMethodField,
  type ContactMethodMetadata,
} from './contactDraft';
import { MAX_SCAN_DETAILS_BYTES } from './scanDetails';
import {
  contactAddressParts,
  type ContactRegistrationAddressRow,
  type ContactRegistrationIdentifierRow,
  type ContactRegistrationSectionName,
  type ContactRegistrationPolicy,
} from './contactRegistrationPolicy';

export type ContactRegistrationFormPart =
  | ContactRegistrationSectionName
  | 'routing'
  | 'name'
  | 'employment'
  | 'notes';

const parts: readonly ContactRegistrationFormPart[] = [
  'routing',
  'name',
  'employment',
  'notes',
  'phones',
  'emails',
  'urls',
  'addresses',
  'identifiers',
];
const inputTypes = { phones: 'tel', emails: 'email', urls: 'url' } as const;
export const contactRegistrationNameParts = [
  'namePrefix',
  'firstName',
  'middleName',
  'lastName',
  'nameSuffix',
] as const;
const scalarParts = {
  name: ['displayName', ...contactRegistrationNameParts],
  employment: ['company', 'jobTitle'],
  notes: ['notes'],
} as const;
export type ContactRegistrationScalarPart =
  (typeof scalarParts)[keyof typeof scalarParts][number];

// The native builder hydrates presentation defaults even when the author omits them.
const fieldKeys = [
  'id',
  'fieldType',
  'width',
  'overrideSectionWidth',
  '_sourceData',
  '_conversionWarnings',
];
const sectionKeys = [
  ...fieldKeys,
  'title',
  'fields',
  'sectionCollapse',
  'sectionIcon',
];
const metadataKeys = ['types', 'label', 'preference'];

function invalid(id: string, detail: string): never {
  throw new Error(`Contact registration eSheet (${id}): ${detail}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function allowKeys(id: string, value: object, keys: readonly string[]) {
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) invalid(id, `unsupported property "${key}"`);
  }
}

function binding(field: FieldDefinition, allowed: readonly string[]) {
  const data = field._sourceData;
  if (!isRecord(data) || data.contact === undefined)
    return {} as Record<string, unknown>;
  if (!isRecord(data.contact))
    invalid(field.id, 'expected an object at _sourceData.contact');
  allowKeys(field.id, data.contact, allowed);
  return data.contact;
}

function registerId(id: string, seen: Set<string>) {
  if (!id?.trim() || seen.has(id))
    invalid(id, 'page and field IDs must be nonempty and unique');
  seen.add(id);
}

function validateSection(section: SectionFieldDefinition) {
  allowKeys(section.id, section, sectionKeys);
  if (section.sectionCollapse === 'disabled')
    invalid(section.id, 'use sectionCollapse expanded or collapsed');
}

/** Ordered native eSheet sections. Child field IDs stay available to the renderer. */
export function contactRegistrationFormSections(form: FormDefinition) {
  if (form.pages.length !== 1)
    invalid(form.id, 'expected one registration page');
  if (form.dangerouslyAllowJS)
    invalid(form.id, 'embedded scripts are unsupported');
  const page = form.pages[0];
  const seenParts = new Set<ContactRegistrationFormPart>();
  const seenIds = new Set<string>();
  registerId(page.id, seenIds);
  function visit(field: FieldDefinition) {
    registerId(field.id, seenIds);
    if (field.fieldType === 'section') field.fields?.forEach(visit);
  }
  return (page.fields ?? []).map((section) => {
    visit(section);
    if (section.fieldType !== 'section')
      invalid(section.id, 'expected a contact section');
    validateSection(section);
    const meta = binding(section, ['part', 'allowAdditional']);
    const part = parts.find((candidate) => candidate === meta.part);
    if (!part || seenParts.has(part))
      invalid(section.id, 'expected a unique _sourceData.contact.part');
    seenParts.add(part);
    if (
      meta.allowAdditional !== undefined &&
      (part !== 'identifiers' || meta.allowAdditional !== false)
    ) {
      invalid(
        section.id,
        'allowAdditional:false applies only to the identifiers section'
      );
    }
    return { part, section };
  });
}

function metadata(field: FieldDefinition): ContactMethodMetadata {
  const { types, label, preference } = binding(field, metadataKeys);
  const result: ContactMethodMetadata = {};
  if (types !== undefined) {
    if (
      !Array.isArray(types) ||
      types.length > 16 ||
      !types.every(
        (token): token is string =>
          typeof token === 'string' && /^[a-zA-Z0-9-]{1,64}$/u.test(token)
      )
    ) {
      invalid(field.id, 'expected vCard TYPE tokens');
    }
    result.types = [...new Set(types.map((token) => token.toLowerCase()))];
  }
  if (label !== undefined) {
    if (typeof label !== 'string' || !label.trim() || label.length > 100)
      invalid(field.id, 'invalid vCard label');
    result.label = label;
  }
  if (preference !== undefined) {
    if (
      typeof preference !== 'number' ||
      !Number.isInteger(preference) ||
      preference < 1 ||
      preference > 100
    )
      invalid(field.id, 'vCard preference must be an integer from 1 to 100');
    result.preference = preference;
  }
  return result;
}

function textField(
  field: FieldDefinition,
  inputType: 'tel' | 'email' | 'url' | 'string',
  extras: string[] = []
) {
  if (field.fieldType !== 'text' || (field.inputType ?? 'string') !== inputType)
    invalid(field.id, `expected a text field with inputType ${inputType}`);
  allowKeys(field.id, field, [
    ...fieldKeys,
    'question',
    'inputType',
    'defaultAnswer',
    ...extras,
  ]);
  return field;
}

function required(field: FieldDefinition) {
  if (field.required === 'soft')
    invalid(
      field.id,
      'a registration row can only be hard required or optional'
    );
  return field.required ? { required: true } : {};
}

export function contactRegistrationScalarPart(
  field: FieldDefinition
): ContactRegistrationScalarPart {
  const { part } = binding(field, ['part']);
  for (const group of Object.values(scalarParts)) {
    for (const supported of group) if (supported === part) return supported;
  }
  return invalid(field.id, 'expected a scalar contact field binding');
}

/** Answer-bearing questions in author order, including the optional structured name disclosure. */
export function contactRegistrationScalarFields(
  section: SectionFieldDefinition
): FieldDefinition[] {
  return (section.fields ?? []).flatMap((field) =>
    field.fieldType === 'section' ? (field.fields ?? []) : [field]
  );
}

function scalarSection(
  group: keyof typeof scalarParts,
  section: SectionFieldDefinition
) {
  const allowed: readonly string[] = scalarParts[group];
  const fields = section.fields ?? [];
  if (!fields.length)
    invalid(
      section.id,
      `the ${group} section needs at least one native question`
    );
  const nested = fields.filter((field) => field.fieldType === 'section');
  if (nested.length > 1)
    invalid(section.id, 'use one structured name parts section');
  if (nested.length) {
    const [parts] = nested;
    validateSection(parts);
    if (group !== 'name' || binding(parts, ['part']).part !== 'nameParts')
      invalid(parts.id, 'expected a nameParts section within name');
    if (!parts.fields?.length)
      invalid(
        parts.id,
        'the nameParts section needs a structured name question'
      );
    if (
      parts.fields.some(
        (field) =>
          !contactRegistrationNameParts.some(
            (part) => part === contactRegistrationScalarPart(field)
          )
      )
    )
      invalid(parts.id, 'only structured name parts belong in nameParts');
  }
  const seen = new Set<ContactRegistrationScalarPart>();
  for (const field of contactRegistrationScalarFields(section)) {
    const part = contactRegistrationScalarPart(field);
    if (!allowed.includes(part) || seen.has(part))
      invalid(field.id, `expected a unique ${group} question`);
    seen.add(part);
    if (part === 'notes') {
      if (
        field.fieldType !== 'longtext' ||
        (field.inputType ?? 'string') !== 'string'
      )
        invalid(
          field.id,
          'notes needs a native longtext question with string input'
        );
      allowKeys(field.id, field, [
        ...fieldKeys,
        'question',
        'inputType',
        'defaultAnswer',
        'required',
        'readOnly',
      ]);
      if (
        field.defaultAnswer &&
        new TextEncoder().encode(field.defaultAnswer).byteLength >
          MAX_SCAN_DETAILS_BYTES
      )
        invalid(field.id, 'notes defaultAnswer is too long');
    } else {
      const { defaultAnswer } = textField(field, 'string', [
        'required',
        'readOnly',
      ]);
      if (defaultAnswer && defaultAnswer.length > 200)
        invalid(field.id, 'contact text defaultAnswer is too long');
    }
    required(field);
  }
  if (
    seen.has('displayName') &&
    fields.some(
      (field) =>
        field.fieldType !== 'section' &&
        contactRegistrationScalarPart(field) !== 'displayName'
    )
  )
    invalid(
      section.id,
      'group structured name parts in a nameParts section alongside the display name'
    );
}

/** Limit person/organization scan data to the scalar questions the author chose to collect. */
export function projectRegistrationFormScalars(
  draft: ContactDraft,
  form: FormDefinition,
  kind: 'person' | 'organization'
): ContactDraft {
  const allowed = new Set<ContactRegistrationScalarPart>();
  for (const { part, section } of contactRegistrationFormSections(form)) {
    if (part === 'name' || part === 'employment' || part === 'notes')
      for (const field of contactRegistrationScalarFields(section))
        allowed.add(contactRegistrationScalarPart(field));
  }
  const projected = { ...draft };
  for (const key of [
    ...contactRegistrationNameParts,
    'company',
    'jobTitle',
  ] as const)
    delete projected[key];
  if (allowed.has('company') && draft.company)
    projected.company = draft.company;
  if (allowed.has('jobTitle') && draft.jobTitle)
    projected.jobTitle = draft.jobTitle;
  if (kind === 'organization') {
    if (allowed.has('displayName') && draft.company)
      projected.company = draft.company;
  } else if (
    allowed.has('displayName') &&
    !contactRegistrationNameParts.some((part) => allowed.has(part))
  ) {
    const name = contactRegistrationNameParts
      .map((key) => draft[key])
      .filter(Boolean)
      .join(' ');
    if (name) projected.firstName = name;
  } else {
    for (const key of contactRegistrationNameParts)
      if (allowed.has(key) && draft[key]) projected[key] = draft[key];
    // An unstructured display name is stored in firstName; never copy a composed name over its parts.
    if (
      allowed.has('displayName') &&
      draft.firstName &&
      !contactRegistrationNameParts.some(
        (part) => part !== 'firstName' && draft[part]
      )
    )
      projected.firstName = draft.firstName;
  }
  return projected;
}

function methodRow(field: FieldDefinition, part: ContactMethodField) {
  const { defaultAnswer } = textField(field, inputTypes[part], ['required']);
  if (defaultAnswer && !normalizeContactMethodValue(part, defaultAnswer))
    invalid(field.id, `invalid ${part} defaultAnswer`);
  return {
    ...metadata(field),
    ...required(field),
    ...(defaultAnswer !== undefined && { value: defaultAnswer }),
  };
}

function addressRow(field: FieldDefinition): ContactRegistrationAddressRow {
  if (field.fieldType !== 'section')
    invalid(field.id, 'each postal address is a section');
  allowKeys(field.id, field, [...sectionKeys, 'required']);
  if (field.sectionCollapse === 'collapsed')
    invalid(
      field.id,
      'collapse the addresses collection instead of an individual address row'
    );
  const result: ContactRegistrationAddressRow = {
    ...metadata(field),
    ...required(field),
  };
  const used = new Set<(typeof contactAddressParts)[number]>();
  for (const component of field.fields ?? []) {
    const { defaultAnswer } = textField(component, 'string');
    const { part } = binding(component, ['part']);
    const key = contactAddressParts.find((candidate) => candidate === part);
    if (!key || used.has(key))
      invalid(component.id, 'expected a unique postal address part');
    used.add(key);
    if (defaultAnswer !== undefined) {
      if (
        defaultAnswer.length >
        (key === 'street' || key === 'extendedAddress' ? 300 : 100)
      )
        invalid(component.id, 'postal address defaultAnswer is too long');
      result[key] = defaultAnswer;
    }
  }
  if (used.size) result.parts = [...used];
  return result;
}

function identifierRow(
  field: FieldDefinition,
  options: readonly ContactIdentifierOption[]
): ContactRegistrationIdentifierRow {
  const { defaultAnswer, readOnly } = textField(field, 'string', [
    'required',
    'readOnly',
  ]);
  const { system, type, assigner, assignment } = binding(field, [
    'system',
    'type',
    'assigner',
    'assignment',
  ]);
  if (typeof system !== 'string' || !system)
    invalid(field.id, 'expected an identifier system URI');
  if (
    assigner !== undefined &&
    (typeof assigner !== 'string' || !assigner.trim())
  )
    invalid(field.id, 'expected an assigner reference');
  if (type !== undefined) {
    if (
      !isRecord(type) ||
      typeof type.system !== 'string' ||
      typeof type.code !== 'string'
    )
      invalid(
        field.id,
        'expected an identifier type coding with a system and code'
      );
    allowKeys(field.id, type, ['system', 'code']);
  }
  const matches = options.filter(
    (option) =>
      contactIdentifierSystemMatches(option, { system }) &&
      (type === undefined ||
        option.type.coding.some(
          (coding) => coding.system === type.system && coding.code === type.code
        )) &&
      (assigner === undefined || assigner === option.assigner?.reference)
  );
  if (matches.length !== 1)
    invalid(
      field.id,
      matches.length
        ? 'identifier system is ambiguous in the supplied catalog'
        : 'identifier system is missing from the supplied catalog'
    );
  const [option] = matches;
  if (assignment === 'server') {
    if (!readOnly || defaultAnswer !== undefined || field.required)
      invalid(
        field.id,
        'server assignment needs readOnly:true and accepts no defaultAnswer or required value'
      );
    return { option, assignment };
  }
  if (assignment !== 'manual' || readOnly)
    invalid(field.id, 'manual assignment needs an editable identifier field');
  if (defaultAnswer && !isContactIdentifierValue(defaultAnswer))
    invalid(field.id, 'invalid identifier defaultAnswer');
  return {
    option,
    assignment,
    ...required(field),
    ...(defaultAnswer !== undefined && { value: defaultAnswer }),
  };
}

/** Project a validated native FormDefinition into the shared scan, editing and registration policy. */
export function compileContactRegistrationForm(
  form: FormDefinition,
  identifierOptions: readonly ContactIdentifierOption[] = []
): ContactRegistrationPolicy {
  const template: ContactRegistrationPolicy = {
    phones: { display: 'hidden' },
    emails: { display: 'hidden' },
    urls: { display: 'hidden' },
    addresses: { display: 'hidden' },
    identifiers: { display: 'hidden' },
  };
  for (const { part, section } of contactRegistrationFormSections(form)) {
    const fields = section.fields ?? [];
    if (fields.length > MAX_CONTACT_ENTRIES)
      invalid(
        section.id,
        `supports up to ${MAX_CONTACT_ENTRIES} registration rows`
      );
    const display =
      section.sectionCollapse === 'collapsed' ? 'collapsed' : 'expanded';
    switch (part) {
      case 'phones':
      case 'emails':
      case 'urls':
        template[part] = {
          display,
          ...(fields.length > 0 && {
            rows: fields.map((field) => methodRow(field, part)),
          }),
        };
        break;
      case 'addresses':
        template.addresses = {
          display,
          ...(fields.length > 0 && { rows: fields.map(addressRow) }),
        };
        break;
      case 'identifiers': {
        const options = identifierOptions
          .map(normalizeContactIdentifierOption)
          .filter((option) => option !== undefined);
        const rows = fields.map((field) => identifierRow(field, options));
        rows.forEach(({ option }, i) => {
          if (
            rows
              .slice(0, i)
              .some((earlier) =>
                findContactIdentifierOption([earlier.option], option)
              )
          )
            invalid(
              fields[i].id,
              'duplicate identifier numbering system, type and issuer'
            );
        });
        const constrained =
          fields.length > 0 ||
          binding(section, ['part', 'allowAdditional']).allowAdditional ===
            false;
        template.identifiers = { display, ...(constrained && { rows }) };
        break;
      }
      case 'routing':
        if (fields.length)
          invalid(
            section.id,
            'routing controls use the host destination catalog'
          );
        break;
      default:
        scalarSection(part, section);
    }
  }
  return template;
}
