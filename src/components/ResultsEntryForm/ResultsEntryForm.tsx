import * as React from 'react';
import { cn } from '../../utils/cn';
import {
  Modal,
  ModalHeader,
  ModalTitle,
  ModalBody,
  ModalFooter,
} from '../Modal/Modal';
import { Input } from '../Input';
import { TextAreaPlain } from '../TextAreaPlain';
import { RadioGroup, Radio } from '../Radio';
import { Checkbox } from '../Checkbox';
import { Button } from '../Button';
import { FileUp, X, AlertCircle } from 'lucide-react';

// ============================================================================
// Types
// ============================================================================

export type ResultStatus = 'passed' | 'failed' | 'sent_to_lab' | null;

export interface ProviderContact {
  /** Contact ID */
  id: string;
  /** First name */
  firstName: string;
  /** Last name */
  lastName: string;
  /** Degree (MD, DO, NP, etc.) */
  degree?: string;
  /** Position title */
  positionTitle?: string;
}

export interface ResultsEntryData {
  /** Test result status */
  result: ResultStatus;
  /** Alternate results text */
  alternateText?: string;
  /** Date the sample was drawn/collected */
  dateDrawn?: string;
  /** Date testing was completed */
  dateCompleted?: string;
  /** Provider recommendations/notes */
  recommendations?: string;
  /** Uploaded file names */
  files?: File[];
  /** Selected provider contact IDs */
  providerContacts?: string[];
  /** Apply results to all services */
  applyToAllServices?: boolean;
}

/** Ref handle for imperative form control */
export interface ResultsEntryFormRef {
  /** Validate and submit the form */
  submit: () => void;
}

export interface ResultsEntryFormProps {
  /** Service name (used by modal wrapper, not displayed in form) */
  serviceName?: string;
  /** Employee first name */
  employeeFirstName?: string;
  /** Employee last name */
  employeeLastName?: string;
  /** Initial form data */
  initialData?: Partial<ResultsEntryData>;
  /** Available provider contacts */
  providerContacts?: ProviderContact[];
  /** Whether to show file upload section */
  showFileUpload?: boolean;
  /** Whether to show "apply to all services" option */
  showApplyToAll?: boolean;
  /** Whether to offer the preliminary "Sent to Lab" result */
  showSentToLab?: boolean;
  /** Callback when form is submitted */
  onSubmit: (data: ResultsEntryData) => void;
  /** Callback when form is cancelled */
  onCancel?: () => void;
  /** Open contact management without discarding the result draft. */
  onAddProviderContact?: () => void;
  /** Labels for i18n */
  labels?: {
    testResults?: string;
    passed?: string;
    failed?: string;
    sentToLab?: string;
    alternateResultsText?: string;
    dateDrawn?: string;
    dateCompleted?: string;
    useResultsForAllServices?: string;
    providerRecommendations?: string;
    results?: string;
    browseFiles?: string;
    selectedFiles?: string;
    noFiles?: string;
    removeFile?: string;
    contactUnavailable?: string;
    removeUnavailable?: string;
    provider?: string;
    /** Optional guidance read with the contact group before selecting a name. */
    providerDescription?: string;
    employee?: string;
    selectProvider?: string;
    noProviderContacts?: string;
    noProviderContactsMessage?: string;
    addProviderContact?: string;
    submit?: string;
    close?: string;
    pleaseSelectResult?: string;
  };
  /** Custom className */
  className?: string;
}

// ============================================================================
// ResultsEntryForm Component
// ============================================================================

/**
 * A form for entering test/service results including pass/fail status,
 * dates, recommendations, file uploads, and provider selection.
 *
 * @example
 * ```tsx
 * <ResultsEntryForm
 *   serviceName="Drug Screen - 5 Panel"
 *   employeeFirstName="John"
 *   employeeLastName="Doe"
 *   providerContacts={contacts}
 *   showFileUpload
 *   onSubmit={(data) => saveResults(data)}
 *   onCancel={() => closeModal()}
 * />
 * ```
 */
export const ResultsEntryForm = React.forwardRef<
  ResultsEntryFormRef,
  ResultsEntryFormProps
>(function ResultsEntryForm(
  {
    initialData = {},
    providerContacts = [],
    showFileUpload = false,
    showApplyToAll = true,
    showSentToLab = false,
    onSubmit,
    onAddProviderContact,
    labels = {},
    className,
  },
  ref
) {
  const {
    testResults = 'Test Results',
    passed = 'Passed',
    failed = 'Failed',
    sentToLab = 'Sent to Lab',
    alternateResultsText = 'Alternate Results Text',
    dateDrawn = 'Date Drawn',
    dateCompleted = 'Date Completed',
    useResultsForAllServices = 'Use results for all services',
    providerRecommendations = 'Provider Recommendations',
    results = 'Results',
    browseFiles = 'Browse',
    selectedFiles = 'Selected result files',
    noFiles = 'No files selected',
    removeFile = 'Remove file',
    contactUnavailable = 'A selected contact is no longer available. Review your choices before saving.',
    removeUnavailable = 'Remove unavailable contacts',
    provider = 'Provider',
    noProviderContacts = 'No Provider Contacts',
    noProviderContactsMessage = 'You do not have providers associated to your provider organization.',
    addProviderContact = 'Click here to add a provider contact',
    pleaseSelectResult = 'Please select a result',
  } = labels;

  // Form state
  const [selection, setResult] = React.useState<ResultStatus>(
    initialData.result ?? null
  );
  // The submit ref and radio group must agree when a clinic no longer
  // accepts preliminary results. Keep the rest of the draft intact.
  const result =
    selection === 'sent_to_lab' && !showSentToLab ? null : selection;
  React.useEffect(() => {
    if (!showSentToLab && selection === 'sent_to_lab') setResult(null);
  }, [selection, showSentToLab]);
  const [alternateText, setAlternateText] = React.useState(
    initialData.alternateText ?? ''
  );
  const [dateDrawnValue, setDateDrawnValue] = React.useState(
    initialData.dateDrawn ?? ''
  );
  const [dateCompletedValue, setDateCompletedValue] = React.useState(
    initialData.dateCompleted ?? ''
  );
  const [recommendations, setRecommendations] = React.useState(
    initialData.recommendations ?? ''
  );
  const [files, setFiles] = React.useState<File[]>(initialData.files ?? []);
  const [selectedContacts, setSelectedContacts] = React.useState<string[]>(
    initialData.providerContacts ?? []
  );
  const [applyToAll, setApplyToAll] = React.useState(
    initialData.applyToAllServices ?? false
  );
  const [showError, setShowError] = React.useState(false);

  const groupId = React.useId();
  const firstResult = React.useRef<HTMLInputElement>(null);
  const reviewContacts = React.useRef<HTMLButtonElement>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const browseRef = React.useRef<HTMLButtonElement>(null);
  const fileList = React.useRef<HTMLDivElement>(null);
  const removedIndex = React.useRef<number | null>(null);

  React.useLayoutEffect(() => {
    const index = removedIndex.current;
    if (index === null) return;
    removedIndex.current = null;
    const actions = fileList.current?.querySelectorAll<HTMLButtonElement>(
      '[data-slot="ref-file-remove"]'
    );
    (actions?.[index] ?? actions?.[index - 1] ?? browseRef.current)?.focus();
  }, [files]);
  const available = new Set(providerContacts.map((contact) => contact.id));
  const stale = selectedContacts.some((id) => !available.has(id));

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const added = Array.from(e.target.files || []);
    setFiles((prev) => [...prev, ...added]);
    // Reset input so same file can be selected again
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeFileAt = (index: number) => {
    removedIndex.current = index;
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleContactToggle = (contactId: string) => {
    setSelectedContacts((prev) =>
      prev.includes(contactId)
        ? prev.filter((id) => id !== contactId)
        : [...prev, contactId]
    );
  };

  // Helper to validate and submit
  const validateAndSubmit = React.useCallback(() => {
    if (!result) {
      setShowError(true);
      firstResult.current?.focus();
      return;
    }
    if (stale) {
      reviewContacts.current?.focus();
      return;
    }
    setShowError(false);

    onSubmit({
      result,
      alternateText: alternateText || undefined,
      dateDrawn: dateDrawnValue || undefined,
      dateCompleted: dateCompletedValue || undefined,
      recommendations: recommendations || undefined,
      files: files.length > 0 ? files : undefined,
      providerContacts:
        selectedContacts.length > 0 ? selectedContacts : undefined,
      applyToAllServices: applyToAll,
    });
  }, [
    result,
    alternateText,
    dateDrawnValue,
    dateCompletedValue,
    recommendations,
    files,
    selectedContacts,
    stale,
    applyToAll,
    onSubmit,
  ]);

  // Expose submit method via ref for parent components
  React.useImperativeHandle(
    ref,
    () => ({
      submit: validateAndSubmit,
    }),
    [validateAndSubmit]
  );

  return (
    <div className={cn('space-y-6', className)} data-slot="ref-form">
      {/* Test Results Section */}
      <div
        className="flex flex-col gap-4 sm:flex-row sm:items-center"
        data-slot="ref-row"
      >
        <div className="sm:w-1/2">
          <RadioGroup
            name={`result-${groupId}`}
            label={testResults}
            value={result ?? ''}
            onValueChange={(value) => {
              setResult(value as ResultStatus);
              setShowError(false);
            }}
            orientation="horizontal"
            error={showError ? pleaseSelectResult : undefined}
          >
            <Radio ref={firstResult} value="passed" label={passed} />
            <Radio value="failed" label={failed} />
            {showSentToLab && <Radio value="sent_to_lab" label={sentToLab} />}
          </RadioGroup>
        </div>
        <div className="sm:w-1/2">
          <Input
            label={alternateResultsText}
            value={alternateText}
            onChange={(e) => setAlternateText(e.target.value)}
            placeholder={alternateResultsText}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2" data-slot="ref-row">
        <Input
          type="date"
          label={dateDrawn}
          value={dateDrawnValue}
          onChange={(e) => setDateDrawnValue(e.target.value)}
        />
        <Input
          type="date"
          label={dateCompleted}
          value={dateCompletedValue}
          onChange={(e) => setDateCompletedValue(e.target.value)}
        />
      </div>

      {/* Apply to All Services */}
      {showApplyToAll && (
        <div className="flex justify-end" data-slot="ref-apply-all">
          <Checkbox
            id={`apply-to-all-${groupId}`}
            label={useResultsForAllServices}
            checked={applyToAll}
            onChange={(e) => setApplyToAll(e.target.checked)}
            labelPosition="left"
          />
        </div>
      )}

      {/* Recommendations */}
      <div>
        <TextAreaPlain
          label={providerRecommendations}
          value={recommendations}
          onChange={(e) => setRecommendations(e.target.value)}
          rows={4}
          placeholder={providerRecommendations}
        />
      </div>

      {/* File Upload */}
      {showFileUpload && (
        <div data-slot="ref-file-upload">
          <div className="flex items-stretch gap-0" data-slot="ref-file-row">
            <span
              className="bg-muted border-input rounded-s-md border border-e-0 px-3 py-2 text-sm font-medium"
              data-slot="ref-file-badge"
            >
              {results}
            </span>
            <div className="min-w-0 flex-1">
              <Input
                value={files.map((f) => f.name).join(', ')}
                readOnly
                className="h-full rounded-none border-s-0 border-e-0"
                aria-label={selectedFiles}
                placeholder={noFiles}
              />
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={handleFileSelect}
            />
            <Button
              type="button"
              variant="secondary"
              className="rounded-s-none"
              ref={browseRef}
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp className="me-2 h-4 w-4" />
              {browseFiles}
            </Button>
          </div>

          {/* File List */}
          {files.length > 0 && (
            <div
              ref={fileList}
              className="mt-2 space-y-1"
              data-slot="ref-file-list"
            >
              {files.map((file, index) => (
                <div
                  key={index}
                  className="bg-muted/50 flex items-center justify-between rounded px-3 py-1.5 text-sm"
                  data-slot="ref-file-item"
                >
                  <span className="truncate">{file.name}</span>
                  <button
                    type="button"
                    aria-label={`${removeFile} ${file.name}`}
                    onClick={() => removeFileAt(index)}
                    className="text-muted-foreground hover:text-destructive ms-2 flex size-7 shrink-0 items-center justify-center rounded"
                    data-slot="ref-file-remove"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Provider Contacts */}
      {providerContacts.length > 0 ? (
        <div
          data-slot="ref-providers"
          role="group"
          aria-labelledby={`${groupId}-heading`}
          aria-describedby={
            labels.providerDescription ? `${groupId}-description` : undefined
          }
        >
          <h5
            id={`${groupId}-heading`}
            className="mb-2 font-semibold"
            data-slot="ref-provider-heading"
          >
            {provider}
          </h5>
          {labels.providerDescription && (
            <p
              id={`${groupId}-description`}
              className="text-muted-foreground mb-3 text-sm"
            >
              {labels.providerDescription}
            </p>
          )}
          <hr className="mb-3" data-slot="ref-provider-divider" />
          <div
            className="max-h-40 space-y-2 overflow-y-auto"
            data-slot="ref-contact-list"
          >
            {providerContacts.map((contact) => (
              <div
                key={contact.id}
                className="hover:bg-muted/50 flex items-center gap-3 rounded px-3 py-2"
                data-slot="ref-contact-row"
              >
                <Checkbox
                  id={`${groupId}-contact-${contact.id}`}
                  checked={selectedContacts.includes(contact.id)}
                  onChange={() => handleContactToggle(contact.id)}
                />
                <label
                  htmlFor={`${groupId}-contact-${contact.id}`}
                  className="min-w-0 cursor-pointer text-sm [overflow-wrap:anywhere]"
                  data-slot="ref-contact-label"
                >
                  {contact.firstName} {contact.lastName}
                  {contact.degree && (
                    <span className="text-muted-foreground">
                      {' '}
                      | {contact.degree}
                    </span>
                  )}
                  {contact.positionTitle && (
                    <span className="text-muted-foreground">
                      {' '}
                      | {contact.positionTitle}
                    </span>
                  )}
                </label>
              </div>
            ))}
          </div>
        </div>
      ) : (
        showFileUpload && (
          <div
            className="bg-warning/10 border-warning/30 rounded-lg border p-4"
            data-slot="ref-no-providers"
          >
            <h4
              className="flex items-center gap-2 font-semibold"
              data-slot="ref-no-providers-heading"
            >
              <AlertCircle className="text-warning h-5 w-5" />
              {noProviderContacts}
            </h4>
            <p className="text-muted-foreground mt-1 text-sm">
              {noProviderContactsMessage}
            </p>
            {onAddProviderContact && (
              <button
                type="button"
                onClick={onAddProviderContact}
                className="text-primary-800 dark:text-primary-400 mt-2 inline-block text-sm hover:underline"
              >
                {addProviderContact}
              </button>
            )}
          </div>
        )
      )}

      {stale && (
        <div className="space-y-2">
          <p
            role="alert"
            id={`${groupId}-unavailable`}
            className="text-destructive text-sm"
          >
            {contactUnavailable}
          </p>
          <Button
            type="button"
            ref={reviewContacts}
            variant="outline"
            aria-describedby={`${groupId}-unavailable`}
            onClick={() =>
              setSelectedContacts((ids) =>
                ids.filter((id) => available.has(id))
              )
            }
          >
            {removeUnavailable}
          </Button>
        </div>
      )}
    </div>
  );
});

// ============================================================================
// ResultsEntryModal - Pre-built modal wrapper
// ============================================================================

export interface ResultsEntryModalProps extends Omit<
  ResultsEntryFormProps,
  'onCancel'
> {
  /** Whether modal is open */
  open: boolean;
  /** Handler for closing the modal */
  onOpenChange: (open: boolean) => void;
  /** Whether submission is in progress */
  isSubmitting?: boolean;
}

/**
 * ResultsEntryForm wrapped in a proper Modal component.
 * Follows the same pattern as RejectionModal and InviteUserModal.
 */
export function ResultsEntryModal({
  serviceName,
  employeeFirstName,
  employeeLastName,
  open,
  onOpenChange,
  onSubmit,
  isSubmitting = false,
  labels = {},
  ...props
}: ResultsEntryModalProps) {
  const { submit = 'Submit', close = 'Close' } = labels;
  const formRef = React.useRef<ResultsEntryFormRef>(null);

  const employeeName =
    employeeFirstName || employeeLastName
      ? `${employeeFirstName ?? ''} ${employeeLastName ?? ''}`.trim()
      : undefined;

  const handleSubmitClick = () => {
    // Trigger form validation and submission via ref
    formRef.current?.submit();
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} size="2xl">
      <ModalHeader>
        <ModalTitle>{serviceName}</ModalTitle>
      </ModalHeader>

      <ModalBody>
        {employeeName && (
          <div
            className="bg-muted mb-4 rounded-lg p-3"
            data-slot="ref-employee-banner"
          >
            <p
              className="text-muted-foreground text-sm"
              data-slot="ref-employee-text"
            >
              {labels.employee ?? 'Employee'}{' '}
              <span className="text-foreground font-medium">
                {employeeName}
              </span>
            </p>
          </div>
        )}
        <ResultsEntryForm
          ref={formRef}
          onSubmit={onSubmit}
          labels={labels}
          {...props}
        />
      </ModalBody>

      <ModalFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
          disabled={isSubmitting}
        >
          {close}
        </Button>
        <Button
          type="button"
          onClick={handleSubmitClick}
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <>
              <svg
                aria-hidden="true"
                className="-ms-1 me-2 h-4 w-4 animate-spin"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                />
              </svg>
              Processing...
            </>
          ) : (
            submit
          )}
        </Button>
      </ModalFooter>
    </Modal>
  );
}

// ============================================================================
// Legacy ResultsEntryCard - Backward compatible wrapper
// ============================================================================

/**
 * @deprecated Use ResultsEntryModal instead. This wrapper provides backward
 * compatibility with the old isOpen/onClose API.
 */
export interface ResultsEntryCardProps extends Omit<
  ResultsEntryModalProps,
  'open' | 'onOpenChange'
> {
  /** Legacy prop: whether the card/modal is open */
  isOpen: boolean;
  /** Legacy prop: called when the card/modal requests to close */
  onClose: () => void;
}

/**
 * @deprecated Use ResultsEntryModal instead.
 * Legacy wrapper that translates the old isOpen/onClose API to the new open/onOpenChange API.
 * Also maintains the old behavior of auto-closing after submit.
 */
export function ResultsEntryCard({
  isOpen,
  onClose,
  onSubmit,
  ...restProps
}: ResultsEntryCardProps) {
  // Wrap onSubmit to auto-close after submit (old behavior)
  const handleSubmit = (data: ResultsEntryData) => {
    onSubmit(data);
    onClose();
  };

  return (
    <ResultsEntryModal
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
      onSubmit={handleSubmit}
      {...restProps}
    />
  );
}

export default ResultsEntryForm;
