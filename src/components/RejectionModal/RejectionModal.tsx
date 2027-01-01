'use client';

import * as React from 'react';
import {
  Modal,
  ModalHeader,
  ModalTitle,
  ModalBody,
  ModalFooter,
} from '../Modal/Modal';
import { Button } from '../Button/Button';
import { cn } from '../../utils';

export interface RejectionReason {
  id: string;
  label: string;
  requiresDetails?: boolean;
}

export interface RejectionModalProps {
  /** Whether the modal is open */
  open: boolean;
  /** Handler for closing the modal */
  onOpenChange: (open: boolean) => void;
  /** Handler for submitting the rejection */
  onSubmit?: (data: { reasonId: string; details?: string }) => void;
  /** Title for the modal */
  title?: string;
  /** Description text */
  description?: string;
  /** Item being rejected (for display) */
  itemDescription?: string;
  /** Available rejection reasons */
  reasons?: RejectionReason[];
  /** Whether to show a free-form details field */
  showDetails?: boolean;
  /** Details field label */
  detailsLabel?: string;
  /** Details field placeholder */
  detailsPlaceholder?: string;
  /** Whether details are required */
  requireDetails?: boolean;
  /** Submit button text */
  submitLabel?: string;
  /** Cancel button text */
  cancelLabel?: string;
  /** Whether submission is in progress */
  isSubmitting?: boolean;
  /** Variant for styling */
  variant?: 'default' | 'danger';
}

const defaultReasons: RejectionReason[] = [
  { id: 'incomplete', label: 'Incomplete information' },
  { id: 'invalid', label: 'Invalid request' },
  { id: 'duplicate', label: 'Duplicate entry' },
  { id: 'policy', label: 'Does not meet policy requirements' },
  { id: 'other', label: 'Other', requiresDetails: true },
];

/**
 * RejectionModal provides a form for rejecting items with reason and details.
 */
export function RejectionModal({
  open,
  onOpenChange,
  onSubmit,
  title = 'Reject Item',
  description,
  itemDescription,
  reasons = defaultReasons,
  showDetails = true,
  detailsLabel = 'Additional Details',
  detailsPlaceholder = 'Provide additional context for this rejection...',
  requireDetails = false,
  submitLabel = 'Reject',
  cancelLabel = 'Cancel',
  isSubmitting = false,
  variant = 'danger',
}: RejectionModalProps) {
  const [selectedReasonId, setSelectedReasonId] = React.useState('');
  const reasonsId = React.useId();
  const detailsId = React.useId();
  const errorId = React.useId();
  const [details, setDetails] = React.useState('');

  // Reset form when modal closes
  React.useEffect(() => {
    if (!open) {
      setSelectedReasonId('');
      setDetails('');
    }
  }, [open]);

  const selectedReason = reasons.find((r) => r.id === selectedReasonId);
  const needsDetails = requireDetails || selectedReason?.requiresDetails;
  const missingDetails = needsDetails && !details.trim();
  const isValid = selectedReasonId && !missingDetails;
  const showDetailsError = Boolean(selectedReasonId && missingDetails);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid || !onSubmit) return;

    onSubmit({
      reasonId: selectedReasonId,
      details: details.trim() || undefined,
    });
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} size="md">
      <form onSubmit={handleSubmit}>
        <ModalHeader>
          <ModalTitle>{title}</ModalTitle>
        </ModalHeader>

        <ModalBody className="space-y-4">
          {/* Description or item info */}
          {(description || itemDescription) && (
            <div
              className="bg-muted rounded-lg p-3"
              data-slot="rejection-modal-info"
            >
              {description && (
                <p className="text-sm text-neutral-600 dark:text-neutral-400">
                  {description}
                </p>
              )}
              {itemDescription && (
                <p className="text-foreground mt-1 text-sm font-medium">
                  {itemDescription}
                </p>
              )}
            </div>
          )}

          {/* Warning message */}
          {variant === 'danger' && (
            <div
              className="border-destructive/30 bg-destructive/10 flex items-start gap-3 rounded-lg border p-3"
              data-slot="rejection-modal-warning"
            >
              <svg
                aria-hidden="true"
                className="text-destructive-700 dark:text-destructive-300 mt-0.5 h-5 w-5 flex-shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
              <p className="text-destructive-700 dark:text-destructive-300 text-sm">
                This action cannot be undone. The affected party will be
                notified of this rejection.
              </p>
            </div>
          )}

          {/* Reason selection */}
          <div data-slot="rejection-modal-reasons">
            <span
              id={reasonsId}
              className="text-foreground mb-2 block text-sm font-medium"
            >
              Reason for rejection
            </span>
            <div
              className="space-y-2"
              role="radiogroup"
              aria-labelledby={reasonsId}
            >
              {reasons.map((reason) => (
                <label
                  key={reason.id}
                  data-slot="rejection-modal-reason"
                  className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors',
                    selectedReasonId === reason.id
                      ? 'border-primary bg-primary/10'
                      : 'border-border hover:border-muted-foreground/50'
                  )}
                >
                  <input
                    type="radio"
                    name="rejection-reason"
                    value={reason.id}
                    checked={selectedReasonId === reason.id}
                    onChange={(e) => setSelectedReasonId(e.target.value)}
                    className="text-primary focus:ring-primary border-border h-4 w-4"
                  />
                  <span className="text-foreground text-sm">
                    {reason.label}
                  </span>
                  {reason.requiresDetails && (
                    <span className="text-muted-foreground text-xs">
                      (requires details)
                    </span>
                  )}
                </label>
              ))}
            </div>
          </div>

          {/* Details textarea */}
          {showDetails && (
            <div data-slot="rejection-modal-details">
              <label
                htmlFor={detailsId}
                className="text-foreground mb-1 block text-sm font-medium"
              >
                {detailsLabel}
                {needsDetails && (
                  <span aria-hidden="true" className="text-destructive ms-1">
                    *
                  </span>
                )}
              </label>
              <textarea
                id={detailsId}
                aria-invalid={showDetailsError || undefined}
                aria-describedby={showDetailsError ? errorId : undefined}
                className="bg-background text-foreground border-input focus:ring-ring w-full rounded-md border px-3 py-2 shadow-sm focus:ring-2 focus:outline-none"
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder={detailsPlaceholder}
                required={needsDetails}
              />
              {showDetailsError && (
                <p id={errorId} className="text-destructive mt-1 text-xs">
                  Please provide additional details for this rejection reason.
                </p>
              )}
            </div>
          )}
        </ModalBody>

        <ModalFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            variant={variant === 'danger' ? 'danger' : 'primary'}
            disabled={!isValid || isSubmitting}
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
              submitLabel
            )}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

export default RejectionModal;
