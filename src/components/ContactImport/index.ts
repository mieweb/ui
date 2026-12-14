export {
  ContactImportDialog,
  type ContactImportDialogProps,
  type ContactImportCloseReason,
  type NewContact,
  type ContactDestination,
} from './ContactImportDialog';
export {
  parseScannedContact,
  normalizeContactDraft,
  getContactMethods,
  normalizeContactMethodValue,
  CONTACT_IDENTIFIER_TYPE_SYSTEM,
  MAX_CONTACT_IDENTIFIER_VALUE_LENGTH,
  isContactIdentifierValue,
  normalizeContactIdentifierOption,
  findContactIdentifierOption,
  createContactIdentifierLookup,
  formatContactIdentifierLabel,
  formatContactIdentifierValue,
  splitContactIdentifierQuery,
  normalizeContactAuthorityOid,
  normalizeContactAuthorityShortName,
  normalizeContactAuthorityUuid,
  type ContactIdentifierAuthority,
  MAX_CONTACT_ENTRIES,
  type ContactMethod,
  type ContactMethodField,
  type ContactMethodMetadata,
  type ContactDraft,
  type ContactAddress,
  type ContactIdentifier,
  type ContactIdentifierOption,
  type ContactIdentifierOptionRequest,
  type ContactIdentifierPickerOptions,
  type ContactCaptureAdapter,
  type ContactScanCapabilities,
  type ContactScanCapability,
  type ScanMode,
  type ScanResult,
} from './contactImport';
export { formatScanDetails, type ScanDetails } from './scanDetails';
export {
  findContactDuplicates,
  type DuplicateCandidate,
  type ContactDuplicate,
} from './contactDuplicates';
export type { ContactImportLabels } from './contactImportLabels';
export type { FormDefinition as ContactRegistrationTemplate } from '@esheet/core';
export type { ContactIdentifierRequest } from './contactRegistrationPolicy';
