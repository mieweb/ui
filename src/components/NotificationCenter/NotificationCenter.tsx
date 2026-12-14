'use client';

import * as React from 'react';
import { Badge } from '../Badge/Badge';
import { Button } from '../Button/Button';
import { Avatar } from '../Avatar/Avatar';

export interface Notification {
  id: string;
  type: 'order' | 'invoice' | 'claim' | 'message' | 'system' | 'alert';
  title: string;
  message: string;
  timestamp: Date | string;
  isRead: boolean;
  actionUrl?: string;
  actionLabel?: string;
  senderName?: string;
  senderAvatar?: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
}

export interface NotificationCenterLabels {
  title: string;
  markAllRead: string;
  clearAll: string;
  dismiss: string;
  seeAll: string;
  unread: string;
  urgent: string;
  high: string;
  loading: string;
  justNow: string;
}

const defaultLabels: NotificationCenterLabels = {
  title: 'Notifications',
  markAllRead: 'Mark all read',
  clearAll: 'Clear all',
  dismiss: 'Dismiss notification',
  seeAll: 'See all notifications',
  unread: 'Unread',
  urgent: 'Urgent',
  high: 'High',
  loading: 'Loading notifications',
  justNow: 'Just now',
};

export interface NotificationCenterProps {
  /** List of notifications */
  notifications: Notification[];
  /** Handler for marking notification as read */
  onMarkRead?: (notificationId: string) => void;
  /** Handler for marking all as read */
  onMarkAllRead?: () => void;
  /** Handler for clicking a notification */
  onNotificationClick?: (notification: Notification) => void;
  /** Handler for dismissing a notification */
  onDismiss?: (notificationId: string) => void;
  /** Handler for clearing all notifications */
  onClearAll?: () => void;
  /** Whether data is loading */
  isLoading?: boolean;
  /** Maximum notifications to show before "See all" */
  maxVisible?: number;
  /** Handler for "See all" click */
  onSeeAll?: () => void;
  /** Show the link to the full inbox even if this page fits in the panel. */
  seeAllVisibility?: 'overflow' | 'always';
  /** Empty state message */
  emptyMessage?: string;
  /** Translated heading, actions, status and accessible names. */
  labels?: Partial<NotificationCenterLabels>;
  /** Locale for dates, relative time and counts. */
  locale?: string;
  /** Unread total across all pages. Defaults to the number in the supplied list. */
  unreadCount?: number;
  /** Additional CSS classes */
  className?: string;
}

/**
 * NotificationCenter displays a list of notifications with actions.
 */
export function NotificationCenter({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onNotificationClick,
  onDismiss,
  onClearAll,
  isLoading = false,
  maxVisible,
  onSeeAll,
  seeAllVisibility = 'overflow',
  emptyMessage = 'No new notifications',
  className = '',
  labels: overrides,
  locale,
  unreadCount: totalUnread,
}: NotificationCenterProps) {
  const labels = { ...defaultLabels, ...overrides };
  const prefix = React.useId();
  const center = React.useRef<HTMLDivElement>(null);
  const focused = React.useRef<{
    button: HTMLButtonElement;
    index: number;
  } | null>(null);

  // The host may remove a control immediately or after a server response.
  // Restore focus only when that removal left it on the document body.
  React.useLayoutEffect(() => {
    const previous = focused.current;
    const root = center.current;
    if (!previous || !root || previous.button.isConnected) return;
    focused.current = null;
    if (root.ownerDocument.activeElement !== root.ownerDocument.body) return;
    const rows = root.querySelectorAll(
      '[data-slot="notification-center-item"]'
    );
    const row = rows[Math.min(previous.index, rows.length - 1)];
    const dismiss = previous.button.hasAttribute('data-dismiss')
      ? row?.querySelector<HTMLButtonElement>('[data-dismiss]')
      : null;
    const target =
      dismiss ??
      row?.querySelector('button') ??
      root.querySelector<HTMLButtonElement>(
        '[data-slot="notification-center-footer"] button'
      ) ??
      root.querySelector('button') ??
      root.querySelector('h2');
    target?.focus();
  });

  const relative = React.useMemo(
    () =>
      new Intl.RelativeTimeFormat(locale, {
        numeric: 'always',
        style: 'short',
      }),
    [locale]
  );
  const dates = React.useMemo(() => new Intl.DateTimeFormat(locale), [locale]);
  const formatTimestamp = (timestamp: Date | string) => {
    const date =
      typeof timestamp === 'string' ? new Date(timestamp) : timestamp;
    if (!Number.isFinite(date.getTime())) return '';
    const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
    if (minutes < 0) return dates.format(date);
    if (minutes < 1) return labels.justNow;
    if (minutes < 60) return relative.format(-minutes, 'minute');
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return relative.format(-hours, 'hour');
    const days = Math.floor(hours / 24);
    return days < 7 ? relative.format(-days, 'day') : dates.format(date);
  };

  const getTypeIcon = (type: Notification['type']) => {
    switch (type) {
      case 'order':
        return (
          <svg
            aria-hidden="true"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
            />
          </svg>
        );
      case 'invoice':
        return (
          <svg
            aria-hidden="true"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
            />
          </svg>
        );
      case 'claim':
        return (
          <svg
            aria-hidden="true"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
            />
          </svg>
        );
      case 'message':
        return (
          <svg
            aria-hidden="true"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
            />
          </svg>
        );
      case 'alert':
        return (
          <svg
            aria-hidden="true"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
            />
          </svg>
        );
      default:
        return (
          <svg
            aria-hidden="true"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
            />
          </svg>
        );
    }
  };

  const getTypeColor = (
    type: Notification['type'],
    priority?: Notification['priority']
  ) => {
    if (priority === 'urgent')
      return 'text-red-500 bg-red-100 dark:bg-red-900/30';
    if (priority === 'high')
      return 'text-orange-500 bg-orange-100 dark:bg-orange-900/30';

    switch (type) {
      case 'order':
        return 'text-blue-500 bg-blue-100 dark:bg-blue-900/30';
      case 'invoice':
        return 'text-green-500 bg-green-100 dark:bg-green-900/30';
      case 'claim':
        return 'text-purple-500 bg-purple-100 dark:bg-purple-900/30';
      case 'message':
        return 'text-cyan-500 bg-cyan-100 dark:bg-cyan-900/30';
      case 'alert':
        return 'text-yellow-500 bg-yellow-100 dark:bg-yellow-900/30';
      default:
        return 'text-muted-foreground bg-gray-100 dark:bg-gray-800';
    }
  };

  const unreadCount =
    totalUnread ?? notifications.filter((n) => !n.isRead).length;
  const visibleNotifications = maxVisible
    ? notifications.slice(0, maxVisible)
    : notifications;
  const showSeeAll =
    seeAllVisibility === 'always' ||
    visibleNotifications.length < notifications.length;

  if (isLoading) {
    return (
      <div
        role="status"
        data-slot="notification-center"
        className={`space-y-2 ${className}`}
      >
        <span className="sr-only">{labels.loading}</span>
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-20 animate-pulse rounded-lg bg-gray-200 dark:bg-gray-700"
          />
        ))}
      </div>
    );
  }

  return (
    <div
      ref={center}
      data-slot="notification-center"
      onFocusCapture={({ target }) => {
        const button = target.closest('button');
        if (button) {
          const row = button.closest<HTMLElement>(
            '[data-slot="notification-center-item"]'
          );
          focused.current = { button, index: Number(row?.dataset.index ?? 0) };
        }
      }}
      onBlurCapture={({ relatedTarget }) => {
        if (relatedTarget) focused.current = null;
      }}
      className={`rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900 ${className}`}
    >
      {/* Header */}
      <div
        data-slot="notification-center-header"
        className="border-border flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b px-4 py-3"
      >
        <div className="flex min-w-0 items-center gap-2">
          <h2
            tabIndex={-1}
            className="text-foreground min-w-0 font-semibold [overflow-wrap:anywhere]"
          >
            {labels.title}
          </h2>
          <span role="status" aria-atomic="true">
            {unreadCount > 0 && (
              <Badge variant="default">
                <span className="sr-only">{labels.unread} </span>
                {unreadCount.toLocaleString(locale)}
              </Badge>
            )}
          </span>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {onMarkAllRead && unreadCount > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onMarkAllRead}
            >
              {labels.markAllRead}
            </Button>
          )}
          {onClearAll && notifications.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearAll}
            >
              {labels.clearAll}
            </Button>
          )}
        </div>
      </div>

      {/* Notifications List */}
      {notifications.length === 0 ? (
        <div
          data-slot="notification-center-empty"
          role="status"
          className="px-4 py-12 text-center [overflow-wrap:anywhere]"
        >
          <svg
            aria-hidden="true"
            className="text-muted-foreground dark:text-muted-foreground mx-auto mb-3 h-12 w-12"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
            />
          </svg>
          <p className="text-muted-foreground">{emptyMessage}</p>
        </div>
      ) : (
        <div
          data-slot="notification-center-list"
          className="max-h-[400px] divide-y divide-gray-100 overflow-y-auto dark:divide-gray-800"
        >
          {visibleNotifications.map((notification, index) => {
            const titleId = `${prefix}-title-${index}`;
            const detailsId = `${prefix}-details-${index}`;
            const timeId = `${prefix}-time-${index}`;
            const canOpen =
              onNotificationClick || (onMarkRead && !notification.isRead);
            const open = () => {
              onNotificationClick?.(notification);
              if (!notification.isRead) onMarkRead?.(notification.id);
            };

            return (
              <div
                key={notification.id}
                data-slot="notification-center-item"
                data-index={index}
                className={`group relative px-4 py-3 transition-colors ${canOpen ? 'hover:bg-muted' : ''} ${!notification.isRead ? 'bg-primary/5' : ''}`}
              >
                <div
                  data-slot="notification-center-item-row"
                  className="flex gap-3"
                >
                  {/* Icon or Avatar */}
                  {notification.senderAvatar || notification.senderName ? (
                    <Avatar
                      src={notification.senderAvatar}
                      name={notification.senderName}
                      size="sm"
                    />
                  ) : (
                    <div
                      data-slot="notification-center-icon"
                      className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full ${getTypeColor(notification.type, notification.priority)}`}
                    >
                      {getTypeIcon(notification.type)}
                    </div>
                  )}

                  {/* Content */}
                  <div
                    data-slot="notification-center-content"
                    className="min-w-0 flex-1"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p
                        id={titleId}
                        className={`text-foreground min-w-0 flex-1 basis-28 text-sm [overflow-wrap:anywhere] ${notification.isRead ? 'font-medium' : 'font-semibold'}`}
                      >
                        {canOpen ? (
                          <button
                            type="button"
                            className="focus-visible:after:ring-ring cursor-pointer text-start after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset"
                            onClick={open}
                            aria-describedby={`${detailsId} ${timeId}`}
                          >
                            {notification.title}
                          </button>
                        ) : (
                          notification.title
                        )}
                      </p>
                      <div
                        data-slot="notification-center-badges"
                        className="flex max-w-full flex-wrap items-center gap-2"
                      >
                        {notification.priority === 'urgent' && (
                          <Badge variant="danger">{labels.urgent}</Badge>
                        )}
                        {notification.priority === 'high' && (
                          <Badge variant="warning">{labels.high}</Badge>
                        )}
                        {!notification.isRead && (
                          <span className="bg-primary mt-1.5 h-2 w-2 shrink-0 rounded-full">
                            <span className="sr-only">{labels.unread}</span>
                          </span>
                        )}
                      </div>
                    </div>
                    <p
                      id={detailsId}
                      className="text-muted-foreground mt-0.5 line-clamp-2 text-sm [overflow-wrap:anywhere] empty:hidden"
                    >
                      {notification.message}
                    </p>
                    <div
                      data-slot="notification-center-meta"
                      className="mt-1 flex flex-wrap items-center justify-between gap-1"
                    >
                      <span
                        id={timeId}
                        className="text-muted-foreground text-xs"
                      >
                        {formatTimestamp(notification.timestamp)}
                      </span>
                      <div className="relative flex max-w-full items-center gap-2">
                        {notification.actionLabel && onNotificationClick && (
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            className="h-auto min-h-8 p-0 text-xs"
                            onClick={open}
                          >
                            {notification.actionLabel}
                          </Button>
                        )}
                        {onDismiss && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-muted-foreground h-8 w-8 shrink-0 p-1 text-base"
                            data-dismiss=""
                            aria-label={labels.dismiss}
                            aria-describedby={titleId}
                            onClick={() => onDismiss(notification.id)}
                          >
                            <span aria-hidden="true">×</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Footer */}
      {showSeeAll && onSeeAll && (
        <div
          data-slot="notification-center-footer"
          className="border-t border-gray-200 px-4 py-3 dark:border-gray-700"
        >
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={onSeeAll}
          >
            {labels.seeAll}
          </Button>
        </div>
      )}
    </div>
  );
}

export default NotificationCenter;
