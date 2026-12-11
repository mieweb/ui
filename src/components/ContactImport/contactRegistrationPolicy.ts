import {
  contactIdentifierFields,
  findContactIdentifierOption,
  getContactMethods,
  MAX_CONTACT_ENTRIES,
  normalizeContactIdentifierOption,
  type ContactAddress,
  type ContactDraft,
  type ContactIdentifier,
  type ContactIdentifierOption,
  type ContactMethod,
  type ContactMethodField,
  type ContactMethodMetadata,
} from './contactDraft';

export type ContactRegistrationSectionName =
  | ContactMethodField
  | 'addresses'
  | 'identifiers';

export interface ContactRegistrationSection<Row> {
  /** Collapsed sections can be opened. Hidden sections collect nothing. */
  display?: 'expanded' | 'collapsed' | 'hidden';
  rows?: readonly Row[];
}

export interface ContactRegistrationMethodRow extends ContactMethodMetadata {
  value?: string;
  required?: boolean;
}

export interface ContactRegistrationAddressRow extends ContactAddress {
  /** Only these address components may be collected for this slot. */
  parts?: readonly (typeof contactAddressParts)[number][];
  required?: boolean;
}

export type ContactRegistrationIdentifierRow =
  | {
      assignment: 'manual';
      option: ContactIdentifierOption;
      value?: string;
      required?: boolean;
    }
  | {
      assignment: 'server';
      option: ContactIdentifierOption;
      value?: never;
      required?: never;
    };

export interface ContactRegistrationPolicy {
  phones?: ContactRegistrationSection<ContactRegistrationMethodRow>;
  emails?: ContactRegistrationSection<ContactRegistrationMethodRow>;
  urls?: ContactRegistrationSection<ContactRegistrationMethodRow>;
  addresses?: ContactRegistrationSection<ContactRegistrationAddressRow>;
  identifiers?: ContactRegistrationSection<ContactRegistrationIdentifierRow>;
}

/** An instruction to the destination to allocate a value at registration. */
export type ContactIdentifierRequest = Omit<ContactIdentifier, 'value'>;

const methodFields = ['phones', 'emails', 'urls'] as const;
export const contactAddressParts = [
  'poBox',
  'extendedAddress',
  'street',
  'city',
  'state',
  'postalCode',
  'country',
] as const;

type ManualRow = Extract<
  ContactRegistrationIdentifierRow,
  { assignment: 'manual' }
>;
type RegistrationRow =
  | ContactRegistrationMethodRow
  | ContactRegistrationAddressRow
  | ManualRow;

interface Binding<Row> {
  row: Row;
  index: number | undefined;
}

function identifierRules(template?: ContactRegistrationPolicy) {
  const section = template?.identifiers;
  const rules: ContactRegistrationIdentifierRow[] = [];
  if (!section?.rows || section.display === 'hidden') return rules;
  // An explicit server rule takes precedence over a manual rule for the same
  // namespace, type and issuer. Aliases are established only by the catalog.
  for (const assignment of ['server', 'manual'] as const) {
    for (const row of section.rows) {
      if (row.assignment !== assignment) continue;
      const option = normalizeContactIdentifierOption(row.option);
      if (!option) continue;
      const duplicate = rules.some(
        (existing) =>
          Boolean(existing.option.assigner) === Boolean(option.assigner) &&
          (findContactIdentifierOption([existing.option], option) ||
            findContactIdentifierOption([option], existing.option))
      );
      if (!duplicate) rules.push({ ...row, option });
      if (rules.length === MAX_CONTACT_ENTRIES) return rules;
    }
  }
  return rules;
}

function manualRows(template?: ContactRegistrationPolicy) {
  return identifierRules(template).filter(
    (row): row is ManualRow => row.assignment === 'manual'
  );
}

export function serverRegistrationOptions(
  template?: ContactRegistrationPolicy
) {
  return identifierRules(template)
    .filter((row) => row.assignment === 'server')
    .map((row) => row.option);
}

export function requestedIdentifierSystems(
  template?: ContactRegistrationPolicy
): ContactIdentifierRequest[] {
  return serverRegistrationOptions(template).map(contactIdentifierFields);
}

function manualMatch(row: ManualRow, id: ContactIdentifier) {
  return !!findContactIdentifierOption([row.option], id);
}

export function isOptionalRegistrationIdentifier(
  identifier: ContactIdentifier,
  template?: ContactRegistrationPolicy
) {
  return (
    !identifier.value.trim() &&
    manualRows(template).some(
      (row) => !row.required && manualMatch(row, identifier)
    )
  );
}

function projectAddressParts(
  draft: ContactDraft,
  template?: ContactRegistrationPolicy
) {
  const slots = template?.addresses?.rows;
  if (!draft.addresses || !slots?.some((slot) => slot.parts?.length)) return;
  const entries = [...draft.addresses];
  registrationSlotBindings('addresses', draft, template).forEach(
    ({ index }, slot) => {
      const parts = slots[slot].parts;
      if (index === undefined || !parts?.length) return;
      const entry = { ...entries[index] };
      for (const part of contactAddressParts)
        if (!parts.includes(part)) delete entry[part];
      entries[index] = entry;
    }
  );
  draft.addresses = entries;
}

/** Enforce collection scope on captured data, and again immediately before saving. */
export function projectRegistrationDraft(
  initial: ContactDraft,
  template?: ContactRegistrationPolicy
): ContactDraft {
  if (!template) return initial;
  const draft = { ...initial };
  if (initial.methods) draft.methods = { ...initial.methods };
  for (const field of methodFields) {
    if (template[field]?.display === 'hidden') {
      delete draft[field];
      if (draft.methods) delete draft.methods[field];
    }
  }
  if (draft.methods && !Object.keys(draft.methods).length) delete draft.methods;
  if (template.addresses?.display === 'hidden') delete draft.addresses;
  else projectAddressParts(draft, template);
  if (template.identifiers?.display === 'hidden') delete draft.identifiers;
  else if (draft.identifiers && template.identifiers?.rows) {
    // Resolve all issuers together. An unqualified import must not choose
    // between a server-managed slot and a manual slot with the same system/type.
    const rules = identifierRules(template);
    const catalog = rules.map((row) => row.option);
    const manual = rules.filter(
      (row): row is ManualRow => row.assignment === 'manual'
    );
    const manualOptions = new Set(manual.map((row) => row.option));
    const allowed = draft.identifiers.flatMap((id) => {
      const option = findContactIdentifierOption(catalog, id);
      return option && manualOptions.has(option)
        ? [{ ...contactIdentifierFields(option), value: id.value }]
        : [];
    });
    // Reserve one place per configured system, including each assignment
    // request. Imported duplicates may occupy the remaining free places.
    const bound = bindIdentifiers(manual, allowed).flatMap(({ index }) =>
      index === undefined ? [] : [index]
    );
    const extras = allowed.filter((_, index) => !bound.includes(index));
    draft.identifiers = [
      ...bound.map((index) => allowed[index]),
      ...extras.slice(0, MAX_CONTACT_ENTRIES - rules.length),
    ];
  }
  return draft;
}

// A work telephone may also carry the vCard "voice" type. Preserve captured
// metadata and prefer exact matches when more than one entry fits a slot.
function metadataScore(
  row: ContactMethodMetadata,
  entry: ContactMethodMetadata
) {
  const types = (entry.types ?? []).map((type) => type.toLowerCase());
  if (row.label && row.label !== entry.label) return -1;
  if (row.types?.some((type) => !types.includes(type.toLowerCase()))) return -1;
  return (
    types.length -
    (row.types?.length ?? 0) +
    (entry.label && !row.label ? 1 : 0)
  );
}

function bind<Row extends { required?: boolean }, Entry>(
  rows: readonly Row[],
  entries: readonly Entry[],
  score: (row: Row, entry: Entry) => number,
  specificity: (row: Row) => number,
  populated: (entry: Entry) => boolean
): Binding<Row>[] {
  const slots = rows.map((row) => ({
    row,
    index: undefined as number | undefined,
    candidates: entries
      .map((entry, index) => ({ index, rank: score(row, entry) }))
      .filter((candidate) => candidate.rank >= 0)
      .sort((a, b) => a.rank - b.rank)
      .map((candidate) => candidate.index),
  }));
  const priority = [...slots].sort(
    (a, b) =>
      Number(!!b.row.required) - Number(!!a.row.required) ||
      specificity(b.row) - specificity(a.row)
  );
  type Slot = (typeof slots)[number];
  const owner = new Map<number, Slot>();
  // Find a distinct populated match for every possible required slot.
  // If a shared work/voice number is already in use, the work slot may be
  // able to take a different work number and free it for a voice-only slot.
  function assignRequired(slot: Slot, visited: Set<number>): boolean {
    const candidates = slot.candidates.filter(
      (i) => !visited.has(i) && populated(entries[i])
    );
    let match = candidates.find((i) => !owner.has(i));
    if (match === undefined) {
      match = candidates.find((i) => {
        if (visited.has(i)) return false;
        visited.add(i);
        return assignRequired(owner.get(i)!, visited);
      });
    }
    if (match === undefined) return false;
    slot.index = match;
    owner.set(match, slot);
    return true;
  }
  for (const slot of priority) {
    if (slot.row.required) assignRequired(slot, new Set());
  }
  for (const slot of priority) {
    if (slot.index !== undefined) continue;
    slot.index = slot.candidates.find((i) => !owner.has(i));
    if (slot.index !== undefined) owner.set(slot.index, slot);
  }
  return slots.map(({ row, index }) => ({ row, index }));
}

function hasEntryValue(entry: ContactMethod | ContactAddress) {
  return 'value' in entry
    ? !!entry.value.trim()
    : contactAddressParts.some((key) => entry[key]?.trim());
}

function bindMetadata<
  Row extends ContactMethodMetadata & { required?: boolean },
>(rows: readonly Row[], entries: readonly (ContactMethod | ContactAddress)[]) {
  return bind(rows, entries, metadataScore, metadataSpecificity, hasEntryValue);
}

function metadataSpecificity(row: ContactMethodMetadata) {
  return (row.types?.length ?? 0) + (row.label ? 1 : 0);
}

function bindIdentifiers(
  rows: readonly ManualRow[],
  ids: readonly ContactIdentifier[]
) {
  return bind(
    rows,
    ids,
    (row, id) => {
      if (!manualMatch(row, id)) return -1;
      return id.value.trim() ? 0 : 1;
    },
    () => 0,
    (id) => !!id.value.trim()
  );
}

export function registrationSlotBindings(
  field: ContactRegistrationSectionName,
  draft: ContactDraft,
  template?: ContactRegistrationPolicy
): Binding<RegistrationRow>[] {
  if (template?.[field]?.display === 'hidden') return [];
  if (field === 'identifiers')
    return bindIdentifiers(manualRows(template), draft.identifiers ?? []);
  const slots = template?.[field]?.rows?.slice(0, MAX_CONTACT_ENTRIES) ?? [];
  const entries =
    field === 'addresses'
      ? (draft.addresses ?? [])
      : getContactMethods(draft, field);
  // Initialization places configured rows first, in template order. Keep the
  // editable slot attached to that row even when a different, compatible row
  // acquires a value (e.g. personal mobile versus optional work mobile).
  if (
    slots.every(
      (slot, index) =>
        entries[index] && metadataScore(slot, entries[index]) >= 0
    )
  ) {
    return slots.map((row, index) => ({ row, index }));
  }
  // A full import can leave some slots without placeholders. Bind the remaining
  // slots by metadata alone so typing or clearing a value never moves a slot.
  return bind(slots, entries, metadataScore, metadataSpecificity, () => true);
}

/** Keep captured values even when a full import leaves no room for an empty placeholder. */
function prefill<Row, Entry extends object>(
  bindings: Binding<Row>[],
  entries: readonly Entry[],
  newEntry: (row: Row) => Entry,
  limit = MAX_CONTACT_ENTRIES
) {
  const used = new Set<number>();
  let free = limit - entries.length;
  const result: Entry[] = [];
  for (const { row, index } of bindings) {
    if (index !== undefined) {
      result.push({ ...newEntry(row), ...entries[index] });
      used.add(index);
    } else if (free > 0) {
      result.push(newEntry(row));
      free--;
    }
  }
  return result.concat(entries.filter((_, i) => !used.has(i)));
}

function newMethod({
  value = '',
  types,
  label,
  preference,
}: ContactRegistrationMethodRow): ContactMethod {
  return {
    value,
    ...(types && { types: [...types] }),
    ...(label && { label }),
    ...(preference && { preference }),
  };
}

function newAddress({
  required: _required,
  parts: _parts,
  ...address
}: ContactRegistrationAddressRow): ContactAddress {
  return { ...address, ...(address.types && { types: [...address.types] }) };
}

export function initializeContactDraft(
  initial: ContactDraft,
  template?: ContactRegistrationPolicy
): ContactDraft {
  const draft = { ...projectRegistrationDraft(initial, template) };
  for (const field of methodFields) {
    const section = template?.[field];
    if (section?.display === 'hidden') continue;
    const entries = getContactMethods(draft, field);
    // The existing editor offers one blank mobile phone unless the host configures phones.
    const rows =
      section?.rows ??
      (field === 'phones' && !entries.length ? [{ types: ['cell'] }] : []);
    if (rows.length) {
      const bindings = bindMetadata(
        rows.slice(0, MAX_CONTACT_ENTRIES),
        entries
      );
      draft.methods = {
        ...draft.methods,
        [field]: prefill(bindings, entries, newMethod),
      };
    }
  }
  const addresses = template?.addresses;
  if (addresses?.display !== 'hidden' && addresses?.rows?.length) {
    const entries = draft.addresses ?? [];
    draft.addresses = prefill(
      bindMetadata(addresses.rows.slice(0, MAX_CONTACT_ENTRIES), entries),
      entries,
      newAddress
    );
  }
  const rows = manualRows(template);
  if (rows.length) {
    const entries = draft.identifiers ?? [];
    draft.identifiers = prefill(
      bindIdentifiers(rows, entries),
      entries,
      (row) => ({
        ...contactIdentifierFields(row.option),
        value: row.value ?? '',
      }),
      MAX_CONTACT_ENTRIES - serverRegistrationOptions(template).length
    );
  }
  // Filling an empty slot can bind a different imported address to the authored questions.
  projectAddressParts(draft, template);
  return draft;
}

export function requiredRegistrationEntry(
  draft: ContactDraft,
  template?: ContactRegistrationPolicy
) {
  if (!template) return;
  for (const field of [...methodFields, 'addresses', 'identifiers'] as const) {
    for (const binding of registrationSlotBindings(field, draft, template)) {
      if (!binding.row.required) continue;
      const { index } = binding;
      if (index !== undefined) {
        if (
          field === 'addresses' &&
          contactAddressParts.some((key) =>
            draft.addresses?.[index]?.[key]?.trim()
          )
        )
          continue;
        if (field === 'identifiers' && draft.identifiers?.[index]?.value.trim())
          continue;
        if (
          field !== 'addresses' &&
          field !== 'identifiers' &&
          getContactMethods(draft, field)[index]?.value.trim()
        )
          continue;
      }
      return { field, ...binding };
    }
  }
}
