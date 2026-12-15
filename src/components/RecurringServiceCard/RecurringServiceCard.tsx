'use client';

import * as React from 'react';
import { cn } from '../../utils';
import { Button } from '../Button';
import { Checkbox } from '../Checkbox';
import { Input } from '../Input';
import {
  Modal,
  ModalHeader,
  ModalTitle,
  ModalClose,
  ModalBody,
  ModalFooter,
} from '../Modal';
import { Select } from '../Select';

export interface RecurringService {
  /** Service ID */
  id: string;
  /** Service name */
  serviceName: string;
  /** Service ID reference */
  serviceId: string;
  /** Provider name (optional, for non-branded portals) */
  providerName?: string;
  /** Provider ID reference */
  providerId?: string;
  /** Occurrence frequency */
  occurrence: 'monthly' | 'quarterly' | 'semi-annually' | 'annually' | string;
  /** Optional units per order */
  quantity?: number;
  /** Status or explanation specific to this schedule */
  note?: string;
  /** Hide all changes to a schedule while leaving its information legible */
  readOnly?: boolean;
  /** Next scheduled order date */
  nextOrder?: Date | string;
  /** Whether consent is overridden (no email to employee) */
  overrideConsent?: boolean;
}

/** Card state variants */
export type RecurringServiceCardState =
  | 'default'
  | 'success'
  | 'primary'
  | 'warning'
  | 'error'
  | 'disabled';

export interface RecurringServiceCardProps {
  /** The recurring service data */
  service: RecurringService;
  /** Callback when delete is clicked */
  onDelete?: (service: RecurringService) => void;
  /** Callback when card is clicked for editing */
  onEdit?: (service: RecurringService) => void;
  /** Whether to show provider name */
  showProvider?: boolean;
  /** Card state - controls border color and status icon */
  state?: RecurringServiceCardState;
  /** Custom intervals and their localized labels */
  occurrences?: { value: string; label: string }[];
  /** Use when the caller needs an exact calendar date or a different locale */
  formatNextOrder?: (date: Date | string) => string;
  /** Custom class name */
  className?: string;
  /** Labels */
  labels?: {
    provider?: string;
    occurrence?: string;
    nextOrder?: string;
    consentNote?: string;
    quantity?: string;
    edit?: string;
    delete?: string;
  };
}

const occurrenceLabels: Record<string, string> = {
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  'semi-annually': 'Semi-Annually',
  annually: 'Annually',
};

export function RecurringServiceCard({
  service,
  onDelete,
  onEdit,
  showProvider = true,
  state,
  occurrences,
  formatNextOrder,
  className,
  labels = {},
}: RecurringServiceCardProps) {
  // Guard against undefined service
  if (!service) {
    return null;
  }

  const {
    provider = 'Provider',
    occurrence = 'Occurrence',
    nextOrder = 'Next Order',
    quantity = 'Quantity',
    edit = 'Edit',
    consentNote = 'Email will be sent to employee for consent',
    delete: deleteLabel = 'Delete',
  } = labels;

  const formatDate = (date?: Date | string) => {
    if (!date) return '--';
    const d = typeof date === 'string' ? new Date(date) : date;
    if (Number.isNaN(d.getTime())) return '--';
    if (formatNextOrder) return formatNextOrder(date);
    const now = new Date();

    // Check if date is in the past
    if (d < now) {
      return '--';
    }

    // Format as relative time
    const diffDays = Math.ceil(
      (d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
    );
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Tomorrow';
    if (diffDays < 7) return `In ${diffDays} days`;
    if (diffDays < 30) return `In ${Math.ceil(diffDays / 7)} weeks`;
    return d.toLocaleDateString();
  };

  const getOccurrenceLabel = (occ: string) => {
    return (
      occurrences?.find((item) => item.value === occ)?.label ??
      occurrenceLabels[occ] ??
      occ
    );
  };

  // Determine effective state - explicit state prop takes precedence
  // Otherwise use neutral 'default' styling (gray, no icon)
  const effectiveState: RecurringServiceCardState = state ?? 'default';

  // State-based styling
  const stateStyles: Record<
    RecurringServiceCardState,
    { border: string; icon: React.ReactNode; showNote: boolean }
  > = {
    default: {
      border: 'border-border',
      icon: null,
      showNote: !service?.overrideConsent, // Still show consent note if needed
    },
    success: {
      border: 'border-success/30',
      icon: (
        <span className="bg-success text-success-foreground flex h-5 w-5 shrink-0 items-center justify-center rounded-full">
          <svg
            aria-hidden="true"
            className="h-3 w-3"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={3}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M5 13l4 4L19 7"
            />
          </svg>
        </span>
      ),
      showNote: false,
    },
    primary: {
      border: 'border-primary/30',
      icon: (
        <span className="bg-primary-800 text-primary-foreground flex h-5 w-5 shrink-0 items-center justify-center rounded-full">
          <svg
            aria-hidden="true"
            className="h-3 w-3"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
        </span>
      ),
      showNote: false,
    },
    warning: {
      border: 'border-warning/30',
      icon: (
        <span className="bg-warning text-warning-foreground flex h-5 w-5 shrink-0 items-center justify-center rounded-full">
          <svg
            aria-hidden="true"
            className="h-3 w-3"
            fill="currentColor"
            viewBox="0 0 24 24"
          >
            <circle cx="12" cy="12" r="10" fill="currentColor" />
            <circle cx="12" cy="12" r="4" className="fill-warning" />
          </svg>
        </span>
      ),
      showNote: true,
    },
    error: {
      border: 'border-destructive/30',
      icon: (
        <span className="bg-destructive text-destructive-foreground flex h-5 w-5 shrink-0 items-center justify-center rounded-full">
          <svg
            aria-hidden="true"
            className="h-3 w-3"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={3}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </span>
      ),
      showNote: true,
    },
    disabled: {
      border: 'border-border',
      icon: null,
      showNote: false,
    },
  };

  const currentStyle = stateStyles[effectiveState];
  const isDisabled = effectiveState === 'disabled';

  return (
    <div
      data-slot="recurring-service-card"
      className={cn(
        'bg-card text-card-foreground relative rounded-xl border-2 shadow-sm',
        currentStyle.border,
        isDisabled && 'pointer-events-none grayscale',
        onEdit &&
          !service.readOnly &&
          !isDisabled &&
          'transition-shadow hover:shadow-md',
        className
      )}
    >
      {/* Card Header - matches CSVColumnMapper style */}
      <div
        data-slot="recurring-service-header"
        className="flex items-center gap-2 px-4 py-3"
      >
        {/* Status Icon */}
        {currentStyle.icon}
        <h6
          className="truncate text-sm font-semibold"
          title={service.serviceName}
        >
          {service.serviceName}
        </h6>
        {/* Keyboard-accessible edit trigger */}
        {onEdit && !service.readOnly && !isDisabled && (
          <button
            type="button"
            className="absolute inset-0 z-0 cursor-pointer"
            aria-label={`${edit} ${service.serviceName}`}
            onClick={() => onEdit(service)}
            tabIndex={0}
          />
        )}
      </div>

      {/* Card Body - matches CSVColumnMapper style */}
      <div data-slot="recurring-service-body" className="space-y-4 px-4 pb-4">
        {/* Provider */}
        {showProvider && service.providerName && (
          <div>
            <span className="text-muted-foreground mb-1 block text-xs font-semibold tracking-wider uppercase">
              {provider}
            </span>
            <div className="bg-muted truncate rounded-md px-3 py-2 text-sm">
              {service.providerName}
            </div>
          </div>
        )}

        {/* Occurrence */}
        <div>
          <span className="text-muted-foreground mb-1 block text-xs font-semibold tracking-wider uppercase">
            {occurrence}
          </span>
          <div className="bg-muted rounded-md px-3 py-2 text-sm">
            {getOccurrenceLabel(service.occurrence)}
          </div>
        </div>

        {service.quantity !== undefined && (
          <div>
            <span className="text-muted-foreground mb-1 block text-xs font-semibold tracking-wider uppercase">
              {quantity}
            </span>
            <div className="bg-muted rounded-md px-3 py-2 text-sm">
              {service.quantity}
            </div>
          </div>
        )}
        {/* Next Order */}
        <div>
          <span className="text-muted-foreground mb-1 block text-xs font-semibold tracking-wider uppercase">
            {nextOrder}
          </span>
          <div
            className="bg-muted rounded-md px-3 py-2 text-sm"
            title={service.nextOrder?.toString()}
          >
            {formatDate(service.nextOrder)}
          </div>
        </div>

        {service.note && (
          <p className="text-muted-foreground text-sm">{service.note}</p>
        )}
        {/* State-based note */}
        {effectiveState === 'warning' && (
          <div className="bg-warning/10 text-warning-800 dark:text-warning-200 rounded-md px-3 py-2 text-xs">
            <i className="fas fa-exclamation-triangle me-1" />
            {consentNote}
          </div>
        )}
        {effectiveState === 'error' && (
          <div className="bg-destructive/10 text-destructive-800 dark:text-destructive-200 rounded-md px-3 py-2 text-xs">
            <i className="fas fa-times-circle me-1" />
            {consentNote}
          </div>
        )}

        {/* Delete Action - matches CSVColumnMapper "Ignore Column" style */}
        {onDelete && !service.readOnly && !isDisabled && (
          <button
            type="button"
            aria-label={`${deleteLabel} ${service.serviceName}`}
            onClick={(e) => {
              e.stopPropagation();
              onDelete?.(service);
            }}
            className="text-muted-foreground hover:text-destructive relative z-10 mx-auto flex items-center gap-1 text-xs transition-colors"
          >
            <svg
              aria-hidden="true"
              className="h-3 w-3"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
              />
            </svg>
            {deleteLabel}
          </button>
        )}
      </div>
    </div>
  );
}

/* Add New Card Placeholder */

export interface RecurringServiceAddCardProps {
  /** Callback when clicked */
  onClick?: () => void;
  /** Custom class name */
  className?: string;
  /** Label text */
  label?: string;
}

export function RecurringServiceAddCard({
  onClick,
  className,
  label = 'Setup Recurring Service',
}: RecurringServiceAddCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-slot="recurring-service-add"
      className={cn(
        'text-muted-foreground hover:border-primary hover:bg-primary/5 hover:text-primary border-border bg-muted/50 flex min-h-[200px] w-full flex-col items-center justify-center rounded-xl border-2 border-dashed p-4 transition-colors',
        className
      )}
    >
      <i className="fas fa-calendar-plus mb-2 text-2xl" />
      <span>{label}</span>
    </button>
  );
}

/* Setup Modal */

export interface RecurringServiceSetupModalProps {
  /** Whether modal is open */
  open: boolean;
  /** Callback to close modal */
  onClose: () => void;
  /** Callback when service is saved */
  onSave: (data: RecurringServiceFormData) => void;
  /** Available providers */
  providers?: Array<{ id: string; name: string }>;
  /** Available services */
  services?: Array<{ id: string; name: string }>;
  /** Initial data for editing */
  initialData?: RecurringServiceFormData;
  /** Whether saving is in progress */
  saving?: boolean;
  /** Whether to show provider selector (hide for branded portals) */
  showProviderSelector?: boolean;
  /** Optional service and ZIP based provider lookup, performed by the caller */
  providerSearch?: {
    postalCode: string;
    onPostalCodeChange: (value: string) => void;
    onServiceChange: (value: string) => void;
    status?: React.ReactNode;
    loading?: boolean;
  };
  /** Hide this option for workflows that require the employee's own consent */
  showConsentOverride?: boolean;
  /** When enabled, require an ISO calendar date and a positive integer quantity */
  schedule?: { minDate?: string; maxQuantity: number };
  occurrences?: RecurringServiceCardProps['occurrences'];
  /** Optional helper text, policy or validation feedback below the fields */
  children?: React.ReactNode;
  /** Custom class name */
  className?: string;
  /** Labels */
  labels?: {
    title?: string;
    provider?: string;
    service?: string;
    occurrence?: string;
    overrideConsent?: string;
    overrideConsentNote?: string;
    selectProvider?: string;
    postalCode?: string;
    search?: string;
    selectService?: string;
    firstOrder?: string;
    quantity?: string;
    close?: string;
    saving?: string;
    cancel?: string;
    save?: string;
  };
}

export interface RecurringServiceFormData {
  providerId?: string;
  serviceId: string;
  occurrence: string;
  overrideConsent: boolean;
  /** Calendar date in YYYY-MM-DD format */
  nextOrder?: string;
  quantity?: number;
}

const defaultOccurrences = Object.entries(occurrenceLabels).map(
  ([value, label]) => ({ value, label })
);

export function RecurringServiceSetupModal(
  props: RecurringServiceSetupModalProps
) {
  if (!props.open) return null;
  // A fresh form per opening. An equivalent initialData object on a parent
  // rerender must not discard a user's partially completed schedule.
  return (
    <RecurringServiceFields
      key={JSON.stringify(props.initialData)}
      {...props}
    />
  );
}

function RecurringServiceFields({
  open,
  onClose,
  onSave,
  providers = [],
  services = [],
  initialData,
  saving = false,
  showProviderSelector = true,
  providerSearch,
  occurrences = defaultOccurrences,
  showConsentOverride = true,
  schedule,
  children,
  className,
  labels = {},
}: RecurringServiceSetupModalProps) {
  const {
    title = 'Setup Recurring Service',
    provider = 'Provider Name',
    service = 'Service',
    occurrence = 'Occurrence',
    overrideConsent = 'Override Consent',
    overrideConsentNote = 'Check to skip employee consent email',
    selectProvider = 'Select provider',
    postalCode = 'ZIP code',
    search = 'Search',
    selectService = 'Select service',
    firstOrder = 'First order date',
    quantity = 'Quantity',
    close = 'Close',
    cancel = 'Cancel',
    save = 'Save',
    saving: savingLabel = 'Saving…',
  } = labels;

  const initialOccurrence =
    initialData?.occurrence ?? occurrences[0]?.value ?? '';
  const [draft, setDraft] = React.useState<RecurringServiceFormData>(() => ({
    occurrence: initialOccurrence,
    serviceId: '',
    providerId: '',
    overrideConsent: false,
    ...initialData,
  }));
  const [count, setCount] = React.useState(String(initialData?.quantity ?? 1));

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || saving) return;
    onSave({
      ...draft,
      overrideConsent: showConsentOverride && draft.overrideConsent,
      ...(schedule && { quantity: Number(count) }),
    });
  }

  const canSelectProvider =
    !providerSearch ||
    (!!draft.serviceId &&
      !providerSearch.loading &&
      /^[0-9]{5}$/.test(providerSearch.postalCode) &&
      providers.length > 0);
  const valid =
    (!showProviderSelector ||
      (canSelectProvider &&
        providers.some((item) => item.id === draft.providerId))) &&
    services.some((item) => item.id === draft.serviceId) &&
    occurrences.some((item) => item.value === draft.occurrence) &&
    (!schedule ||
      (!!draft.nextOrder &&
        (!schedule.minDate || draft.nextOrder >= schedule.minDate) &&
        Number.isSafeInteger(Number(count)) &&
        Number(count) > 0 &&
        Number(count) <= schedule.maxQuantity));

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !saving) onClose();
      }}
      className={className}
      closeOnEscape={!saving}
      closeOnOverlayClick={!saving}
    >
      <ModalHeader>
        <ModalTitle>{title}</ModalTitle>
        <ModalClose aria-label={close} disabled={saving} />
      </ModalHeader>
      <form
        onSubmit={handleSubmit}
        className="flex min-h-0 flex-col"
        data-slot="recurring-service-modal"
      >
        <ModalBody className="space-y-4">
          <Select
            label={service}
            value={draft.serviceId}
            placeholder={selectService}
            options={services.map(({ id, name }) => ({
              value: id,
              label: name,
            }))}
            searchable={services.length > 8}
            searchPlaceholder={search}
            onValueChange={(serviceId) => {
              setDraft((prev) => ({
                ...prev,
                serviceId,
                ...(providerSearch && { providerId: '' }),
              }));
              providerSearch?.onServiceChange(serviceId);
            }}
            required
            disabled={saving}
          />
          {showProviderSelector && providerSearch && (
            <>
              <Input
                label={postalCode}
                value={providerSearch.postalCode}
                inputMode="numeric"
                required
                pattern="[0-9]{5}"
                maxLength={5}
                onChange={(event) => {
                  setDraft((prev) => ({ ...prev, providerId: '' }));
                  providerSearch.onPostalCodeChange(event.target.value);
                }}
                disabled={saving}
              />
              <div role="status" className="text-muted-foreground text-sm">
                {providerSearch.status}
              </div>
            </>
          )}
          {showProviderSelector && (
            <Select
              label={provider}
              value={draft.providerId ?? ''}
              placeholder={selectProvider}
              searchable={providers.length > 8}
              searchPlaceholder={search}
              options={providers.map(({ id, name }) => ({
                value: id,
                label: name,
              }))}
              onValueChange={(providerId) =>
                setDraft((prev) => ({ ...prev, providerId }))
              }
              required
              disabled={saving || !canSelectProvider}
            />
          )}
          <Select
            label={occurrence}
            value={draft.occurrence}
            options={occurrences}
            onValueChange={(value) =>
              setDraft((prev) => ({ ...prev, occurrence: value }))
            }
            required
            disabled={saving}
          />
          {schedule && (
            <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
              <Input
                label={firstOrder}
                type="date"
                value={draft.nextOrder ?? ''}
                min={schedule.minDate}
                onChange={(event) =>
                  setDraft({ ...draft, nextOrder: event.target.value })
                }
                required
                disabled={saving}
              />
              <Input
                label={quantity}
                value={count}
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                max={schedule.maxQuantity}
                onChange={(event) => setCount(event.target.value)}
                required
                disabled={saving}
              />
            </div>
          )}
          {showConsentOverride && (
            <Checkbox
              label={overrideConsent}
              description={overrideConsentNote}
              checked={draft.overrideConsent}
              onChange={(event) =>
                setDraft({ ...draft, overrideConsent: event.target.checked })
              }
              disabled={saving}
            />
          )}
          {children}
        </ModalBody>
        <ModalFooter>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={saving}
          >
            {cancel}
          </Button>
          <Button
            type="submit"
            disabled={!valid || saving}
            isLoading={saving}
            loadingText={savingLabel}
          >
            {save}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

export interface RecurringServiceGridProps extends Pick<
  RecurringServiceCardProps,
  'formatNextOrder' | 'occurrences'
> {
  labels?: RecurringServiceCardProps['labels'] & { add?: string };
  /** List of recurring services */
  services: RecurringService[];
  /** Callback when service is deleted */
  onDelete?: (service: RecurringService) => void;
  /** Callback when service is edited */
  onEdit?: (service: RecurringService) => void;
  /** Callback when add is clicked */
  onAdd?: () => void;
  /** Whether to show provider names */
  showProvider?: boolean;
  /** Custom class name */
  className?: string;
}

export function RecurringServiceGrid({
  services,
  onDelete,
  onEdit,
  onAdd,
  labels,
  formatNextOrder,
  occurrences,
  showProvider = true,
  className,
}: RecurringServiceGridProps) {
  return (
    <div
      data-slot="recurring-service-grid"
      className={cn('grid grid-cols-1 gap-4 md:grid-cols-2', className)}
    >
      {/* Add Card */}
      {onAdd && <RecurringServiceAddCard onClick={onAdd} label={labels?.add} />}

      {/* Service Cards */}
      {services.map((service) => (
        <RecurringServiceCard
          key={service.id}
          service={service}
          labels={labels}
          formatNextOrder={formatNextOrder}
          occurrences={occurrences}
          onDelete={onDelete}
          onEdit={onEdit}
          showProvider={showProvider}
        />
      ))}
    </div>
  );
}

export default RecurringServiceCard;
