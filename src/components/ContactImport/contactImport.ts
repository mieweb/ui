import { readBusinessCard } from './readBusinessCard';
import { readContactQr } from './readContactQr';
import { readLicenseContact } from './readLicenseContact';

import {
  normalizeContactDraft,
  type ScanMode,
  type ScanResult,
  type ContactDraft,
} from './contactDraft';
export {
  normalizeContactDraft,
  getContactMethods,
  normalizeContactMethodValue,
  CONTACT_IDENTIFIER_TYPE_SYSTEM,
  MAX_CONTACT_IDENTIFIER_VALUE_LENGTH,
  isContactIdentifierValue,
  normalizeContactIdentifierOption,
  findContactIdentifierOption,
  createContactIdentifierLookup,
  contactIdentifierTypeLabel,
  formatContactIdentifierLabel,
  MAX_CONTACT_ENTRIES,
} from './contactDraft';
export {
  formatContactIdentifierValue,
  matchesContactIdentifierQuery,
  splitContactIdentifierQuery,
  normalizeContactAuthorityOid,
  normalizeContactAuthorityShortName,
  normalizeContactAuthorityUuid,
  type ContactIdentifierAuthority,
} from './contactAuthority';
export type {
  ContactDraft,
  ContactAddress,
  ContactIdentifier,
  ContactIdentifierOption,
  ContactIdentifierOptionRequest,
  ContactIdentifierPickerOptions,
  ContactMethodField,
  ContactMethod,
  ContactMethodMetadata,
  ScanMode,
  ScanResult,
  ContactCaptureAdapter,
  ContactScanCapabilities,
  ContactScanCapability,
} from './contactDraft';

export function captureText(mode: ScanMode, result: ScanResult): string {
  if (result?.status === 'cancelled') throw new Error('scanCancelled');
  if (
    result?.status !== 'captured' ||
    typeof result.value !== 'string' ||
    !result.value.trim()
  )
    throw new Error('scanInvalid');
  const kind = {
    businessCard: 'text',
    qr: 'barcode',
    driversLicense: 'barcode',
  }[mode];
  if (!kind || kind !== result.kind) throw new Error('scanUnsupported');
  return result.value;
}

export function parseScannedContact(
  mode: ScanMode,
  result: ScanResult
): ContactDraft {
  const raw = captureText(mode, result);
  if (raw.length > 16_384) throw new Error('scanInvalid');
  if (
    mode !== 'driversLicense' &&
    /\p{Cc}/u.test(raw.replace(/[\t\r\n\u0080-\u009f]/gu, ''))
  )
    throw new Error('scanInvalid');
  const parse = {
    businessCard: readBusinessCard,
    qr: readContactQr,
    driversLicense: readLicenseContact,
  }[mode];
  const draft = normalizeContactDraft(
    parse(mode === 'driversLicense' ? raw : raw.trim())
  );
  if (!Object.keys(draft).length) throw new Error('scanNoContactDetails');
  return draft;
}
