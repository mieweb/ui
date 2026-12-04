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
  MAX_CONTACT_ENTRIES,
  type ContactMethod,
  type ContactMethodField,
  type ContactMethodMetadata,
  type ContactDraft,
  type ContactAddress,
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
