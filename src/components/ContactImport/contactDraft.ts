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

export interface ContactAddress {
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
  phones?: string[];
  emails?: string[];
  urls?: string[];
  addresses?: ContactAddress[];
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

function contactAddress(input: unknown) {
  if (!isRecord(input)) return;
  const address: ContactAddress = {};
  for (const field of [
    'street',
    'city',
    'state',
    'postalCode',
    'country',
  ] as const) {
    const value = cleanText(input[field], field === 'street' ? 300 : 100);
    if (value) address[field] = value;
  }
  return Object.keys(address).length ? address : undefined;
}

function list<T>(input: unknown, parse: (value: unknown) => T | undefined) {
  if (!Array.isArray(input)) return;
  const values = new Set<T>();
  for (const raw of input.slice(0, 8)) {
    const value = parse(raw);
    if (value !== undefined) values.add(value);
  }
  return values.size ? Array.from(values) : undefined;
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
  const phones = list(input.phones, contactPhone);
  const emails = list(input.emails, contactEmail);
  const urls = list(input.urls, contactWebsite);
  const addresses = list(input.addresses, contactAddress);
  if (phones) draft.phones = phones;
  if (emails) draft.emails = emails;
  if (urls) draft.urls = urls;
  if (addresses) draft.addresses = addresses;
  return draft;
}
