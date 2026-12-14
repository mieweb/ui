'use client';

import * as React from 'react';
import { DateTime } from 'luxon';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { cn } from '../../utils/cn';
import { Button } from '../Button/Button';
import { Badge } from '../Badge/Badge';

export interface OrderSidebarProps {
  /** Order ID */
  orderId?: string;
  /** Current order status */
  status?: string;
  /** Patient/Employee name */
  patientName?: string;
  /** Employer name */
  employerName?: string;
  /** Optional location where services will be performed. */
  providerName?: string;
  /** Locale for formatting dates. */
  locale?: string;
  /** Translated labels for a read-only summary. */
  labels?: {
    title?: string;
    close?: string;
    patient?: string;
    employer?: string;
    provider?: string;
    service?: string;
    created?: string;
    scheduled?: string;
    notSet?: string;
    notes?: string;
    priority?: string;
  };
  /** Service name */
  serviceName?: string;
  /** Order creation date */
  createdAt?: Date | string;
  /** Scheduled date */
  scheduledDate?: Date | string;
  /** Include the recorded time. ISO strings without an offset retain their wall time. */
  showScheduledTime?: boolean;
  /** Priority level */
  priority?: 'normal' | 'urgent' | 'stat';
  /** Notes about the order */
  notes?: string;
  /** Whether the sidebar is open */
  open?: boolean;
  /** Handler for closing the sidebar */
  onClose?: () => void;
  /** Actions available for this order */
  actions?: Array<{
    id: string;
    label: string;
    onClick: () => void;
    variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
    disabled?: boolean;
  }>;
  /** Additional content to render */
  children?: React.ReactNode;
  /** Additional CSS classes */
  className?: string;
}

/**
 * OrderSidebar displays order details in a slide-out panel.
 */
export function OrderSidebar({
  orderId,
  status,
  patientName,
  employerName,
  providerName,
  serviceName,
  labels,
  locale = 'en-US',
  createdAt,
  scheduledDate,
  showScheduledTime = false,
  priority = 'normal',
  notes,
  open = false,
  onClose,
  actions = [],
  children,
  className = '',
}: OrderSidebarProps) {
  // Save the trigger before useFocusTrap moves focus into the dialog.
  React.useEffect(() => {
    if (!open) return;
    const trigger = document.activeElement;
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [open]);
  const focusTrap = useFocusTrap<HTMLDivElement>(open);
  useEscapeKey(() => onClose?.(), open && !!onClose);

  const formatDate = (date: Date | string | undefined, withTime = false) => {
    const missing = labels?.notSet ?? 'Not set';
    if (!date) return missing;
    const value =
      typeof date === 'string'
        ? DateTime.fromISO(date, withTime ? { zone: 'utc', setZone: true } : {})
        : DateTime.fromJSDate(date);
    return value.isValid
      ? value
          .setLocale(locale)
          .toLocaleString(withTime ? DateTime.DATETIME_MED : DateTime.DATE_MED)
      : missing;
  };

  const getStatusVariant = (
    s?: string
  ): 'default' | 'secondary' | 'success' | 'warning' | 'danger' => {
    switch (s?.toLowerCase()) {
      case 'completed':
        return 'success';
      case 'pending':
      case 'in progress':
        return 'warning';
      case 'cancelled':
      case 'rejected':
        return 'danger';
      default:
        return 'default';
    }
  };

  const getPriorityColor = () => {
    switch (priority) {
      case 'stat':
        return 'text-red-700 dark:text-red-400';
      case 'urgent':
        return 'text-orange-700 dark:text-orange-400';
      default:
        return 'text-muted-foreground';
    }
  };

  if (!open) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        data-slot="order-sidebar-backdrop"
        className="fixed inset-0 z-40 bg-black/50 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sidebar */}
      <div
        ref={focusTrap}
        data-slot="order-sidebar"
        className={cn(
          'bg-background text-foreground fixed end-0 top-0 z-50 flex h-dvh w-full max-w-md flex-col [overflow-wrap:anywhere] shadow-xl',
          className
        )}
        role="dialog"
        aria-modal="true"
        aria-label={labels?.title ?? 'Order details'}
      >
        {/* Header */}
        <div
          data-slot="order-sidebar-header"
          className="border-border flex shrink-0 items-center justify-between gap-2 border-b p-4"
        >
          <div>
            <h2 className="text-foreground text-lg font-semibold">
              {labels?.title ?? 'Order Details'}
            </h2>
            {orderId && (
              <p className="text-muted-foreground text-sm">
                <bdi dir="ltr">#{orderId}</bdi>
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="hover:bg-muted focus-visible:ring-ring shrink-0 rounded-lg p-2 transition-colors focus-visible:ring-2"
            type="button"
            aria-label={labels?.close ?? 'Close sidebar'}
          >
            <svg
              aria-hidden="true"
              className="text-muted-foreground h-5 w-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div
          data-slot="order-sidebar-content"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"
        >
          {/* Status & Priority */}
          <div
            data-slot="order-sidebar-status"
            className="mb-4 flex items-center gap-2"
          >
            {status && (
              <Badge variant={getStatusVariant(status)}>{status}</Badge>
            )}
            {priority !== 'normal' && (
              <span
                className={`text-xs font-medium uppercase ${getPriorityColor()}`}
              >
                {labels?.priority ?? priority}
              </span>
            )}
          </div>

          {/* Details */}
          <dl
            data-slot="order-sidebar-details"
            className="grid grid-cols-2 gap-4"
          >
            {(
              [
                ['patient', labels?.patient ?? 'Patient', patientName],
                ['employer', labels?.employer ?? 'Employer', employerName],
                ['provider', labels?.provider ?? 'Provider', providerName],
                ['service', labels?.service ?? 'Service', serviceName],
              ] as const
            ).map(
              ([key, label, value]) =>
                value && (
                  <div
                    key={key}
                    data-slot="order-sidebar-detail"
                    className="col-span-2"
                  >
                    <dt className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                      {label}
                    </dt>
                    <dd className="text-foreground mt-1 text-sm">{value}</dd>
                  </div>
                )
            )}

            <div data-slot="order-sidebar-detail">
              <dt className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                {labels?.created ?? 'Created'}
              </dt>
              <dd className="text-foreground mt-1 text-sm">
                <bdi>{formatDate(createdAt)}</bdi>
              </dd>
            </div>
            <div data-slot="order-sidebar-detail">
              <dt className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                {labels?.scheduled ?? 'Scheduled'}
              </dt>
              <dd className="text-foreground mt-1 text-sm">
                <bdi>{formatDate(scheduledDate, showScheduledTime)}</bdi>
              </dd>
            </div>

            {notes && (
              <div data-slot="order-sidebar-detail" className="col-span-2">
                <dt className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  {labels?.notes ?? 'Notes'}
                </dt>
                <dd
                  data-slot="order-sidebar-notes"
                  className="text-muted-foreground bg-muted mt-1 rounded-lg p-3 text-sm"
                >
                  {notes}
                </dd>
              </div>
            )}
          </dl>

          {/* Additional content */}
          {children && <div className="mt-6">{children}</div>}
        </div>

        {/* Actions */}
        {actions.length > 0 && (
          <div
            data-slot="order-sidebar-footer"
            className="border-border shrink-0 border-t p-4"
          >
            <div className="flex flex-wrap gap-2">
              {actions.map((action) => (
                <Button
                  key={action.id}
                  variant={action.variant || 'primary'}
                  onClick={action.onClick}
                  disabled={action.disabled}
                  className="h-auto min-h-10 flex-1 whitespace-normal"
                >
                  {action.label}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

export default OrderSidebar;
