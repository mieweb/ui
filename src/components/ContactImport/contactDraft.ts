import {
  canonicalContactSystem,
  contactAuthorityIds,
  contactIdentifierSystemMatches,
  isContactIdentifierValue,
  normalizeContactAuthorityShortName,
  splitContactIdentifierQuery,
  type ContactIdentifierAuthority,
} from './contactAuthority';

export type ScanMode = 'businessCard' | 'qr' | 'driversLicense';
export type ContactScanCapability =
  | 'available'
  | 'requestable'
  | 'denied'
  | 'unavailable';
/** Omit a mode while its support or permission is unknown. */
export type ContactScanCapabilities = Readonly<
  Partial<Record<ScanMode, ContactScanCapability>>
>;
export type ScanResult = {
  status: 'captured' | 'cancelled';
  kind?: 'text' | 'barcode';
  value?: string;
};

export const MAX_CONTACT_ENTRIES = 8;
export type ContactMethodField = 'phones' | 'emails' | 'urls';

/** HL7 Table 0203 identifies the kind of number (e.g. MR, EI or DL). */
export const CONTACT_IDENTIFIER_TYPE_SYSTEM =
  'http://terminology.hl7.org/CodeSystem/v2-0203';
export {
  isContactIdentifierValue,
  MAX_CONTACT_IDENTIFIER_VALUE_LENGTH,
} from './contactAuthority';

interface ContactIdentifierCoding {
  system: string;
  code: string;
  display?: string;
}

/** The FHIR Identifier fields used by the contact editor. */
export interface ContactIdentifier {
  /** Canonical URI for the numbering system, including urn:oid: or urn:uuid:. */
  system: string;
  value: string;
  type: {
    coding: readonly ContactIdentifierCoding[];
    text?: string;
  };
  /** Directory metadata for display and qualified lookup alongside the FHIR fields. */
  authority?: ContactIdentifierAuthority;
  /** The issuing organization may be known by name alone. */
  assigner?: { reference?: string; display?: string };
}

export interface ContactIdentifierOption extends Omit<
  ContactIdentifier,
  'value'
> {
  /** The host's localized title for the picker. */
  label: string;
}

/** Copy identifier metadata from the directory option into a save or assignment request. */
export function contactIdentifierFields(
  option: ContactIdentifierOption
): Omit<ContactIdentifier, 'value'> {
  const { system, type, authority, assigner } = option;
  return {
    system,
    type,
    ...(authority && { authority }),
    ...(assigner && { assigner }),
  };
}

export interface ContactIdentifierOptionRequest {
  /** Long name of the issuing authority. */
  issuer: string;
  shortName?: string;
  /** A registry-supplied OID for the numbering system, in dotted-decimal form. */
  oid?: string;
  type: ContactIdentifier['type'];
}

export interface ContactIdentifierPickerOptions {
  identifierOptions?: readonly ContactIdentifierOption[];
  /** Persist or resolve a numbering system and return its canonical option; null cancels. */
  onCreateIdentifierOption?(
    request: ContactIdentifierOptionRequest,
    signal: AbortSignal
  ): ContactIdentifierOption | null | Promise<ContactIdentifierOption | null>;
}

export interface ContactMethodMetadata {
  /** vCard TYPE tokens, such as ["work", "voice"] or ["cell"]. */
  types?: string[];
  /** vCard PREF rank, from 1 (most preferred) through 100. */
  preference?: number;
  /** An optional display label supplied by the user or a grouped X-ABLabel. */
  label?: string;
}

export interface ContactMethod extends ContactMethodMetadata {
  value: string;
}

export interface ContactAddress extends ContactMethodMetadata {
  poBox?: string;
  extendedAddress?: string;
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
}

export interface ContactDraft {
  namePrefix?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  nameSuffix?: string;
  company?: string;
  jobTitle?: string;
  /** A present methods collection supersedes the corresponding flat values, including when empty. */
  methods?: Partial<Record<ContactMethodField, ContactMethod[]>>;
  phones?: string[];
  emails?: string[];
  urls?: string[];
  addresses?: ContactAddress[];
  identifiers?: ContactIdentifier[];
}

/** The host owns recognition and its permissions. Only decoded text enters the review. */
export interface ContactCaptureAdapter {
  /** Mark a mode available only when its recognizer, camera and permission are ready. */
  capabilities?: ContactScanCapabilities;
  /** Emit the current snapshot on subscription and fresh snapshots when access changes. */
  observeCapabilities?(
    listener: (capabilities: ContactScanCapabilities) => void
  ): () => void;
  /** Request permission after a user gesture, then publish the new capabilities. */
  requestCameraAccess?(signal: AbortSignal): Promise<void>;
  /** False or unresolved (null) blocks Notes. Omit to defer to the destination. */
  contactNotes?: boolean | null;
  scan(
    mode: ScanMode,
    locale: string,
    signal?: AbortSignal
  ): Promise<ScanResult>;
  /** A native host reports permission sheets as inactive and actual backgrounding separately.
   * Emit the current state on subscription. Web hosts can use the default document visibility.
   */
  observeActivity?(
    listener: (state: 'active' | 'inactive' | 'background') => void
  ): () => void;
  openSettings?(): void | Promise<void>;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function cleanText(input: unknown, limit: number): string | undefined {
  if (typeof input !== 'string' || input.length > limit) return;
  return (
    input.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069\s]+/gu, ' ').trim() ||
    undefined
  );
}

function isAbsoluteUri(input: unknown): input is string {
  if (
    typeof input !== 'string' ||
    input.length > 2048 ||
    /[\s\p{Cc}<>"{}|\\^`\u202a-\u202e\u2066-\u2069]/u.test(input)
  )
    return false;
  try {
    const uri = new URL(input);
    return Boolean(uri.pathname || uri.host);
  } catch {
    return false;
  }
}

function readContactAuthority(
  input: unknown,
  system: string
): ContactIdentifierAuthority | undefined {
  if (!isRecord(input)) return;
  const shortName = normalizeContactAuthorityShortName(input.shortName);
  const longName = cleanText(input.longName, 200);
  if (!shortName || !longName) return;
  const ids = contactAuthorityIds(system, input);
  if (ids?.uuid || ids?.oid) return { longName, shortName, ...ids };
}

function identifierSystem(
  input: Record<string, unknown>
): Omit<ContactIdentifier, 'value'> | undefined {
  if (
    !isAbsoluteUri(input.system) ||
    !isRecord(input.type) ||
    !Array.isArray(input.type.coding)
  )
    return;
  const canonical = canonicalContactSystem(input.system);
  if (!canonical) return;
  const coding: ContactIdentifierCoding[] = [];
  for (const item of input.type.coding) {
    if (
      !isRecord(item) ||
      !isAbsoluteUri(item.system) ||
      !isContactIdentifierValue(item.code) ||
      !/^\S+(?: \S+)*$/u.test(item.code)
    )
      continue;
    const display = cleanText(item.display, 200);
    coding.push({
      system: item.system,
      code: item.code,
      ...(display && { display }),
    });
  }
  if (!coding.length) return;
  const text = cleanText(input.type.text, 200);
  const system: Omit<ContactIdentifier, 'value'> = {
    system: input.system,
    type: { coding, ...(text && { text }) },
  };
  const authority = readContactAuthority(input.authority, canonical);
  if (authority) system.authority = authority;
  if (isRecord(input.assigner)) {
    const reference = cleanText(input.assigner.reference, 2048);
    const display = cleanText(input.assigner.display, 200);
    if (reference || display)
      system.assigner = {
        ...(reference && { reference }),
        ...(display && { display }),
      };
  }
  return system;
}

export function normalizeContactIdentifierOption(
  input: unknown
): ContactIdentifierOption | undefined {
  if (!isRecord(input)) return;
  // The picker title may combine an issuer name with a type display.
  const label = cleanText(input.label, 512);
  const system = identifierSystem(input);
  if (label && system && (input.authority === undefined || system.authority))
    return { ...system, label };
}

export function findContactIdentifierOption(
  options: readonly ContactIdentifierOption[],
  identifier: Pick<
    ContactIdentifier,
    'system' | 'type' | 'assigner' | 'authority'
  >
) {
  const issuer = identifier.assigner;
  const matches = options.filter(
    (option) =>
      contactIdentifierSystemMatches(option, identifier) &&
      option.type.coding.some((candidate) =>
        identifier.type.coding.some(
          (coding) =>
            coding.system === candidate.system && coding.code === candidate.code
        )
      )
  );
  // One registry may serve several issuing organizations. Prefer a stable
  // reference, then the display name supplied by a text-only issuer.
  if (!issuer) {
    if (matches.length === 1) return matches[0];
    const unassigned = matches.filter((option) => !option.assigner);
    return unassigned.length === 1 ? unassigned[0] : undefined;
  }
  if (issuer.reference) {
    const referenced = matches.filter(
      (option) => option.assigner?.reference === issuer.reference
    );
    if (referenced.length)
      return referenced.length === 1 ? referenced[0] : undefined;
  }
  if (issuer.display) {
    const named = matches.filter(
      (option) =>
        !(issuer.reference && option.assigner?.reference) &&
        option.assigner?.display === issuer.display
    );
    if (named.length === 1) return named[0];
    // Hosts can localize the authority name used as assigner.display. A unique
    // registry match with the same authority code survives that label change.
    if (
      matches.length === 1 &&
      issuer.display === identifier.authority?.longName
    ) {
      const candidate = matches[0];
      if (
        candidate.authority &&
        !(issuer.reference && candidate.assigner?.reference) &&
        candidate.assigner?.display === candidate.authority.longName &&
        candidate.authority.shortName.toLowerCase() ===
          identifier.authority.shortName.toLowerCase()
      )
        return candidate;
    }
  }
}

/**
 * Resolve a qualified query within one source's registry before filtering its readable records.
 * Ordinary queries return undefined. Conflicting registrations for a prefix match no records.
 */
export function createContactIdentifierLookup(
  query: string,
  catalog: readonly ContactIdentifierOption[]
): ((identifiers?: readonly ContactIdentifier[]) => boolean) | undefined {
  const parts = splitContactIdentifierQuery(query);
  if (!parts) return;
  const prefix = parts.shortName.toLowerCase();
  const candidates = catalog.filter(
    (option) =>
      normalizeContactAuthorityShortName(
        option.authority?.shortName
      )?.toLowerCase() === prefix
  );
  if (!candidates.length) return;
  const systems: ContactIdentifierOption[] = [];
  for (const candidate of candidates) {
    const option = normalizeContactIdentifierOption(candidate);
    if (
      !option ||
      systems.some(
        (other) =>
          !contactIdentifierSystemMatches(option, other) &&
          !contactIdentifierSystemMatches(other, option)
      )
    )
      return () => false;
    systems.push(option);
  }
  return (identifiers) =>
    identifiers?.some(
      (identifier) =>
        identifier.value === parts.value &&
        !!findContactIdentifierOption(systems, identifier)
    ) ?? false;
}

export function contactIdentifierTypeLabel(type: ContactIdentifier['type']) {
  return type.text || type.coding[0]?.display || type.coding[0]?.code;
}

/** Supplies a readable fallback for an identifier outside the current picker. */
export function formatContactIdentifierLabel(
  identifier: Pick<
    ContactIdentifier,
    'system' | 'type' | 'assigner' | 'authority'
  >
) {
  return [
    identifier.authority?.longName ||
      identifier.assigner?.display ||
      identifier.system,
    contactIdentifierTypeLabel(identifier.type),
  ]
    .filter(Boolean)
    .join(' · ');
}

function contactIdentifier(input: unknown): ContactIdentifier | undefined {
  if (!isRecord(input) || !isContactIdentifierValue(input.value)) return;
  const system = identifierSystem(input);
  if (system) return { ...system, value: input.value };
}

export function contactPhone(input: unknown): string | undefined {
  const value = cleanText(input, 80);
  if (
    value &&
    /^[+\d(][\d ()+.,#*;xet=-]*$/iu.test(value) &&
    value.replace(/\D/g, '').length >= 7
  )
    return value;
}

export function contactEmail(input: unknown) {
  const value = cleanText(input, 254);
  if (value && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/u.test(value)) return value;
}

function contactWebsite(input: unknown) {
  const value = cleanText(input, 500);
  if (!value || !/^https?:\/\//iu.test(value)) return;
  try {
    const url = new URL(value);
    if (url.hostname && !url.username && !url.password) return value;
  } catch {
    /* Invalid URLs are omitted from suggested fields. */
  }
}

const methodValidators = {
  phones: contactPhone,
  emails: contactEmail,
  urls: contactWebsite,
};

export function normalizeContactMethodValue(
  field: ContactMethodField,
  value: unknown
) {
  return methodValidators[field](value);
}

/** Reads both legacy values and the richer entries used by the editor. */
export function getContactMethods(
  draft: ContactDraft,
  field: ContactMethodField
): ContactMethod[] {
  return (
    draft.methods?.[field] ?? (draft[field] ?? []).map((value) => ({ value }))
  );
}

function contactMetadata(
  input: Record<string, unknown>
): ContactMethodMetadata {
  const metadata: ContactMethodMetadata = {};
  if (Array.isArray(input.types)) {
    const types = new Set<string>();
    for (const type of input.types.slice(0, 16)) {
      if (typeof type === 'string' && /^[A-Za-z0-9-]{1,64}$/u.test(type))
        types.add(type.toLowerCase());
    }
    if (types.size) metadata.types = [...types];
  }
  const rank = input.preference;
  if (
    typeof rank === 'number' &&
    Number.isInteger(rank) &&
    rank >= 1 &&
    rank <= 100
  )
    metadata.preference = rank;
  const label = cleanText(input.label, 100);
  if (label) metadata.label = label;
  return metadata;
}

/** RFC 6350 gives a lower PREF value precedence. Ties retain entry order. */
export function preferredContactMethodValue(methods: readonly ContactMethod[]) {
  let preferred: ContactMethod | undefined;
  for (const method of methods) {
    if (
      !preferred ||
      (method.preference ?? Infinity) < (preferred.preference ?? Infinity)
    ) {
      preferred = method;
    }
  }
  return preferred?.value;
}

function contactAddress(input: unknown): ContactAddress | undefined {
  if (!isRecord(input)) return;
  const address: ContactAddress = {};
  for (const field of [
    'poBox',
    'extendedAddress',
    'street',
    'city',
    'state',
    'postalCode',
    'country',
  ] as const) {
    const value = cleanText(
      input[field],
      field === 'street' || field === 'extendedAddress' ? 300 : 100
    );
    if (value) address[field] = value;
  }
  if (Object.keys(address).length)
    return { ...address, ...contactMetadata(input) };
}

function contactMethods(
  input: Record<string, unknown>,
  field: ContactMethodField
): ContactMethod[] {
  const entries = isRecord(input.methods) ? input.methods[field] : undefined;
  const source = Array.isArray(entries) ? entries : input[field];
  if (!Array.isArray(source)) return [];
  const methods: ContactMethod[] = [];
  for (const raw of source.slice(0, MAX_CONTACT_ENTRIES)) {
    const typed = Array.isArray(entries) && isRecord(raw) ? raw : undefined;
    const value = normalizeContactMethodValue(field, typed ? typed.value : raw);
    if (value)
      methods.push(typed ? { value, ...contactMetadata(typed) } : { value });
  }
  return methods;
}

/** Builds a fresh allowlisted value at the editor boundary. Raw text and Notes are separate. */
export function normalizeContactDraft(input: unknown): ContactDraft {
  const draft: ContactDraft = {};
  if (!isRecord(input)) return draft;
  for (const field of [
    'namePrefix',
    'firstName',
    'middleName',
    'lastName',
    'nameSuffix',
    'company',
    'jobTitle',
  ] as const) {
    const value = cleanText(input[field], 200);
    if (value) draft[field] = value;
  }
  for (const field of ['phones', 'emails', 'urls'] as const) {
    const rows = contactMethods(input, field);
    if (!rows.length) continue;
    draft[field] = [...new Set(rows.map(({ value }) => value))];
    if (
      rows.some(({ types, label, preference }) => types || label || preference)
    ) {
      (draft.methods ??= {})[field] = rows;
    }
  }
  if (Array.isArray(input.addresses)) {
    const addresses = input.addresses
      .slice(0, MAX_CONTACT_ENTRIES)
      .map(contactAddress)
      .filter((address) => address !== undefined);
    if (addresses.length) draft.addresses = addresses;
  }
  if (Array.isArray(input.identifiers)) {
    const identifiers = input.identifiers
      .slice(0, MAX_CONTACT_ENTRIES)
      .map(contactIdentifier)
      .filter((entry) => entry !== undefined);
    if (identifiers.length) draft.identifiers = identifiers;
  }
  return draft;
}
