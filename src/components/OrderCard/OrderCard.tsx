'use client';

import * as React from 'react';
import { DateTime } from 'luxon';
import { Avatar } from '../Avatar/Avatar';
import { Badge } from '../Badge/Badge';
import { Card } from '../Card/Card';

export type OrderStatus =
  | 'pending'
  | 'active'
  | 'scheduled'
  | 'in-progress'
  | 'completed'
  | 'rejected'
  | 'invoiced'
  | 'expired'
  | 'cancelled';

export interface OrderService {
  id: string;
  name: string;
  price?: number;
  status?: 'pending' | 'completed' | 'cancelled';
}

export interface OrderEmployee {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
}

export interface OrderEmployer {
  id: string;
  name: string;
}

export interface OrderCardProps {
  /** Unique order ID */
  id: string;
  /** Order number for display */
  orderNumber: string;
  /** Current order status */
  status: OrderStatus;
  /** Employee associated with the order */
  employee: OrderEmployee;
  /** Employer who placed the order */
  employer?: OrderEmployer;
  /** Services included in the order */
  services: OrderService[];
  /** Order creation date */
  createdAt: Date;
  /** Scheduled appointment date */
  scheduledDate?: Date;
  /** Completed date */
  completedDate?: Date;
  /** Total order amount */
  totalAmount?: number;
  /** Rejection reason if rejected */
  rejectionReason?: string;
  /** Whether the card is selected */
  selected?: boolean;
  /** Click handler for the card */
  onClick?: (id: string) => void;
  /** Click handler for view action */
  onView?: (id: string) => void;
  /** Click handler for accept action */
  onAccept?: (id: string) => void;
  /** Click handler for reject action */
  onReject?: (id: string) => void;
  /** Additional CSS classes */
  className?: string;
  /** Locale for relative dates and currency. */
  locale?: string;
  /** Translated labels and an optional order-specific status. */
  labels?: {
    status?: string;
    services?: string;
    more?: string;
    viewDetails?: string;
    scheduled?: string;
    reason?: string;
    accept?: string;
    reject?: string;
  };
  /** Currency code for formatting */
  currency?: string;
}

const statusConfig: Record<
  OrderStatus,
  {
    label: string;
    variant: 'default' | 'success' | 'warning' | 'danger' | 'secondary';
  }
> = {
  pending: { label: 'Pending', variant: 'warning' },
  active: { label: 'Active', variant: 'default' },
  scheduled: { label: 'Scheduled', variant: 'default' },
  'in-progress': { label: 'In Progress', variant: 'default' },
  completed: { label: 'Completed', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'danger' },
  invoiced: { label: 'Invoiced', variant: 'success' },
  expired: { label: 'Expired', variant: 'secondary' },
  cancelled: { label: 'Cancelled', variant: 'secondary' },
};

function orderDate(date: Date, locale: string): string {
  const value = DateTime.fromJSDate(date).setLocale(locale);
  return value.isValid ? value.toLocaleString(DateTime.DATE_MED) : '';
}

function relativeDate(date: Date, locale: string): string {
  const value = DateTime.fromJSDate(date).setLocale(locale);
  if (!value.isValid) return '';
  const days = Math.round(
    value.startOf('day').diff(DateTime.local().startOf('day'), 'days').days
  );
  if (Math.abs(days) >= 30) return orderDate(date, locale);
  return value.toRelativeCalendar({ unit: 'days' }) ?? orderDate(date, locale);
}

/**
 * OrderCard displays a summary of an order/referral with employee info,
 * services, status, and quick actions.
 */
export function OrderCard({
  id,
  orderNumber,
  status,
  employee,
  employer,
  services,
  createdAt,
  scheduledDate,
  totalAmount,
  rejectionReason,
  selected = false,
  onClick,
  onView,
  onAccept,
  onReject,
  className = '',
  labels,
  locale = 'en-US',
  currency = 'USD',
}: OrderCardProps) {
  const statusInfo = statusConfig[status];
  const showActions = status === 'pending' && (onAccept || onReject);

  const handleCardClick = () => {
    if (onClick) {
      onClick(id);
    }
  };

  const handleViewClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onView) {
      onView(id);
    }
  };

  const handleAcceptClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onAccept) {
      onAccept(id);
    }
  };

  const handleRejectClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onReject) {
      onReject(id);
    }
  };

  return (
    <Card
      className={`transition-all duration-200 ${onClick ? 'cursor-pointer hover:shadow-md' : ''} ${selected ? 'ring-primary ring-2' : ''} ${className} `.trim()}
      onClick={onClick ? handleCardClick : undefined}
    >
      <div className="p-4">
        {/* Header */}
        <div className="mb-3 flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-foreground font-semibold [overflow-wrap:anywhere]">
                <bdi dir="ltr">#{orderNumber}</bdi>
              </span>
              <Badge variant={statusInfo.variant}>
                {labels?.status ?? statusInfo.label}
              </Badge>
            </div>
            <p
              className="text-muted-foreground mt-1 text-sm"
              title={orderDate(createdAt, locale)}
            >
              <bdi>{relativeDate(createdAt, locale)}</bdi>
            </p>
          </div>
          {totalAmount !== undefined && (
            <div className="flex-shrink-0 text-end">
              <p className="text-foreground font-semibold">
                {new Intl.NumberFormat(locale, {
                  style: 'currency',
                  currency,
                }).format(totalAmount)}
              </p>
            </div>
          )}
        </div>

        {/* Employee Info */}
        <div className="mb-3">
          <div className="flex items-center gap-2">
            <Avatar
              name={`${employee.firstName} ${employee.lastName}`}
              size="sm"
            />
            <div className="min-w-0">
              <p className="text-foreground truncate font-medium">
                {employee.firstName} {employee.lastName}
              </p>
              {employer && (
                <p className="text-muted-foreground truncate text-sm">
                  {employer.name}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Services */}
        <div className="mb-3">
          <p className="text-muted-foreground mb-1 text-xs font-medium tracking-wider uppercase">
            {labels?.services ?? 'Services'} ({services.length})
          </p>
          <div className="flex flex-wrap gap-1">
            {services.slice(0, 3).map((service) => (
              <span
                key={service.id}
                className="bg-muted text-foreground inline-flex max-w-full items-center rounded px-2 py-0.5 text-xs font-medium [overflow-wrap:anywhere]"
              >
                {service.name}
              </span>
            ))}
            {services.length > 3 && (
              <span className="bg-muted text-muted-foreground inline-flex items-center rounded px-2 py-0.5 text-xs font-medium">
                +{services.length - 3} {labels?.more ?? 'more'}
              </span>
            )}
          </div>
        </div>

        {/* Scheduled Date */}
        {scheduledDate && (
          <div className="text-muted-foreground mb-3 flex items-center gap-2 text-sm">
            <svg
              aria-hidden="true"
              className="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
              />
            </svg>
            <span>
              {labels?.scheduled ?? 'Scheduled'}:{' '}
              <bdi>{orderDate(scheduledDate, locale)}</bdi>
            </span>
          </div>
        )}

        {/* Rejection Reason */}
        {status === 'rejected' && rejectionReason && (
          <div className="bg-destructive/10 text-destructive-700 dark:text-destructive-400 mb-3 rounded p-2 text-sm">
            <span className="font-medium">{labels?.reason ?? 'Reason'}:</span>{' '}
            {rejectionReason}
          </div>
        )}

        {/* Actions */}
        <div className="border-border flex items-center justify-between border-t pt-3">
          {onView && (
            <button
              type="button"
              aria-label={`${labels?.viewDetails ?? 'View Details'} #${orderNumber}`}
              onClick={handleViewClick}
              className="text-primary-800 hover:text-primary-800/80 dark:text-primary-400 focus-visible:ring-ring rounded-sm text-sm font-medium focus-visible:ring-2"
            >
              {labels?.viewDetails ?? 'View Details'}
            </button>
          )}
          {showActions && (
            <div className="ms-auto flex gap-2">
              {onReject && (
                <button
                  type="button"
                  onClick={handleRejectClick}
                  className="text-destructive hover:bg-destructive/10 rounded-md px-3 py-1.5 text-sm font-medium transition-colors"
                >
                  {labels?.reject ?? 'Reject'}
                </button>
              )}
              {onAccept && (
                <button
                  type="button"
                  onClick={handleAcceptClick}
                  className="bg-primary-800 hover:bg-primary-900 rounded-md px-3 py-1.5 text-sm font-medium text-white transition-colors"
                >
                  {labels?.accept ?? 'Accept'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

export default OrderCard;
