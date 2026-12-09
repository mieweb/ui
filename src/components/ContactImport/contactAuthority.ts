import type {
  ContactIdentifier,
  ContactIdentifierOption,
} from './contactDraft';

/** Registry metadata for this numbering system. The issuer may operate several systems. */
export interface ContactIdentifierAuthority {
  longName: string;
  shortName: string;
  /** Bare UUID. A mapped OID can be added later while the UUID stays stable. */
  uuid?: string;
  /** Bare dotted-decimal OID, supplied by the authority or a trusted registry. */
  oid?: string;
}

export const MAX_CONTACT_IDENTIFIER_VALUE_LENGTH = 256;

/** Identifier values are opaque strings; retain punctuation, spacing and leading zeros. */
export function isContactIdentifierValue(input: unknown): input is string {
  return (
    typeof input === 'string' &&
    input.length <= MAX_CONTACT_IDENTIFIER_VALUE_LENGTH &&
    input.trim().length > 0 &&
    !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(input)
  );
}

export function normalizeContactAuthorityUuid(
  input: unknown
): string | undefined {
  if (typeof input !== 'string') return;
  const uuid = input.trim().replace(/^urn:uuid:/i, '');
  if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(uuid))
    return uuid.toLowerCase();
}

export function normalizeContactAuthorityOid(
  input: unknown
): string | undefined {
  if (typeof input !== 'string' || input.length > 2048) return;
  const oid = input.trim().replace(/^urn:oid:/i, '');
  if (!/^[012](?:\.(?:0|[1-9][0-9]*))+$/.test(oid)) return;
  // ASN.1 assigns second arcs 0–39 under roots 0 and 1. Root 2 is unbounded.
  if (oid[0] !== '2' && Number(oid.split('.')[1]) > 39) return;
  return oid;
}

/** A short name is a display/search code. Hyphens delimit the opaque identifier value. */
export function normalizeContactAuthorityShortName(
  input: unknown
): string | undefined {
  if (typeof input !== 'string') return;
  const name = input.trim().normalize('NFC');
  if (/^[\p{L}\p{N}][\p{L}\p{N}\p{M}]{0,31}$/u.test(name)) return name;
}

/** Preserve ordinary system URIs; compare UUID/OID URNs in their canonical forms. */
export function canonicalContactSystem(system: string): string | undefined {
  if (/^urn:uuid(?::|$)/i.test(system)) {
    const uuid = normalizeContactAuthorityUuid(system);
    return uuid && 'urn:uuid:' + uuid;
  }
  if (/^urn:oid(?::|$)/i.test(system)) {
    const oid = normalizeContactAuthorityOid(system);
    return oid && 'urn:oid:' + oid;
  }
  return system;
}

/** Explicit registry IDs must agree with a UUID or OID already used as the namespace. */
export function contactAuthorityIds(
  system: string,
  authority?: { uuid?: unknown; oid?: unknown }
): Pick<ContactIdentifierAuthority, 'uuid' | 'oid'> | undefined {
  const systemUuid = system.startsWith('urn:uuid:')
    ? system.slice(9)
    : undefined;
  const systemOid = system.startsWith('urn:oid:') ? system.slice(8) : undefined;
  const uuid =
    authority?.uuid === undefined
      ? systemUuid
      : normalizeContactAuthorityUuid(authority.uuid);
  const oid =
    authority?.oid === undefined
      ? systemOid
      : normalizeContactAuthorityOid(authority.oid);
  if (
    (authority?.uuid !== undefined && !uuid) ||
    (authority?.oid !== undefined && !oid) ||
    (systemUuid && uuid !== systemUuid) ||
    (systemOid && oid !== systemOid)
  )
    return;
  return { ...(uuid && { uuid }), ...(oid && { oid }) };
}

type IdentifierNamespace = Pick<ContactIdentifier, 'system' | 'authority'>;

/** Only the host's option can assert aliases for the identifier's stored system. */
export function contactIdentifierSystemMatches(
  option: IdentifierNamespace,
  identifier: IdentifierNamespace
) {
  const currentSystem = canonicalContactSystem(option.system);
  const savedSystem = canonicalContactSystem(identifier.system);
  if (!currentSystem || !savedSystem) return false;
  const current = contactAuthorityIds(currentSystem, option.authority);
  const saved = contactAuthorityIds(savedSystem, identifier.authority);
  if (
    !current ||
    !saved ||
    (current.uuid && saved.uuid && current.uuid !== saved.uuid) ||
    (current.oid && saved.oid && current.oid !== saved.oid)
  )
    return false;
  return (
    currentSystem === savedSystem ||
    (!!current.uuid && savedSystem === 'urn:uuid:' + current.uuid) ||
    (!!current.oid && savedSystem === 'urn:oid:' + current.oid)
  );
}

export function contactIdentifierPrefix(
  identifier: ContactIdentifier,
  option?: ContactIdentifierOption
) {
  return normalizeContactAuthorityShortName(
    (option?.authority ?? identifier.authority)?.shortName
  );
}

/** Pass a resolved catalog option to use its current short name for an older identifier. */
export function formatContactIdentifierValue(
  identifier: ContactIdentifier,
  option?: ContactIdentifierOption
) {
  const prefix = contactIdentifierPrefix(identifier, option);
  return prefix ? prefix + '-' + identifier.value : identifier.value;
}

/** The first hyphen separates the authority code from an opaque value, which can contain hyphens. */
export function splitContactIdentifierQuery(query: string) {
  const separator = query.indexOf('-');
  if (separator <= 0) return;
  const code = query.slice(0, separator);
  const shortName = normalizeContactAuthorityShortName(code);
  const value = query.slice(separator + 1);
  if (shortName && code === code.trim() && isContactIdentifierValue(value))
    return { shortName, value };
}

/** A qualified query matches the authority case-insensitively and the complete value exactly. */
export function matchesContactIdentifierQuery(
  identifier: ContactIdentifier,
  query: string,
  option?: ContactIdentifierOption
) {
  const parts = splitContactIdentifierQuery(query);
  const prefix = contactIdentifierPrefix(identifier, option);
  return (
    !!parts &&
    !!prefix &&
    parts.shortName.toLowerCase() === prefix.toLowerCase() &&
    parts.value === identifier.value
  );
}
