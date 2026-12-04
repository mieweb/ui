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
  type ContactDraft,
  type ContactAddress,
  type ContactCaptureAdapter,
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
