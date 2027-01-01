'use client';

import type { ReactNode } from 'react';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../Table/Table';
import { Badge } from '../Badge/Badge';
import { Button } from '../Button/Button';
import { Avatar } from '../Avatar/Avatar';
import { Dropdown, DropdownItem, DropdownSeparator } from '../Dropdown';
import { MoreVerticalIcon, SendIcon, PencilIcon, TrashIcon } from '../Icons';

// Native container queries also work in Tailwind 3 without an extra plugin.
const wideColumn = 'hidden [@container(min-width:42rem)]:table-cell';

const defaultLabels = {
  user: 'User',
  role: 'Role',
  status: 'Status',
  lastActive: 'Last Active',
  actions: 'Actions',
  actionsFor: (name: string) => 'Actions for ' + name,
  resendInvite: 'Resend Invite',
  editRole: 'Edit Role',
  remove: 'Remove',
  active: 'Active',
  pending: 'Pending',
  inactive: 'Inactive',
  invited: (date: string) => 'Invited ' + date,
  you: '(you)',
  empty: 'No users found',
  loading: 'Loading users',
};

export interface ProviderUser {
  id: string;
  name: string;
  email: string;
  role: string;
  status?: 'active' | 'pending' | 'inactive';
  avatarUrl?: string;
  lastActive?: Date | string;
  invitedAt?: Date | string;
  /** Set false to hide a disallowed action for this user. */
  canEditRole?: boolean;
  canRemove?: boolean;
}

export interface ProviderUsersTableProps {
  /** List of users to display */
  users: ProviderUser[];
  /** Render a profile link only for members the caller can open. */
  renderUserName?: (user: ProviderUser) => ReactNode;
  /** Omit when the directory does not publish activity. */
  showLastActive?: boolean;
  labels?: Partial<typeof defaultLabels>;
  locale?: string;
  /** Handler for editing a user's role */
  onEditRole?: (user: ProviderUser) => void;
  /** Handler for removing a user */
  onRemove?: (user: ProviderUser) => void;
  /** Handler for resending invitation */
  onResendInvite?: (user: ProviderUser) => void;
  /** Current user ID (to disable self-removal) */
  currentUserId?: string;
  /** Whether to show the actions column */
  showActions?: boolean;
  /** Whether the table is loading */
  isLoading?: boolean;
  /** Empty state message */
  emptyMessage?: string;
  /** Additional CSS classes */
  className?: string;
}

type Actions = Pick<
  ProviderUsersTableProps,
  'onEditRole' | 'onRemove' | 'onResendInvite'
>;

/** Row actions never allow users to change their own access. */
function RowActionsMenu({
  user,
  labels,
  onEditRole,
  onRemove,
  onResendInvite,
}: Actions & { user: ProviderUser; labels: typeof defaultLabels }) {
  if (!onEditRole && !onRemove && !onResendInvite) return null;

  return (
    <Dropdown
      focusOnOpen
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={labels.actionsFor(user.name || user.email)}
          className="h-7 w-7"
        >
          <MoreVerticalIcon size={16} />
        </Button>
      }
      placement="bottom-end"
    >
      {onResendInvite && (
        <DropdownItem
          icon={<SendIcon size={14} />}
          onClick={() => onResendInvite(user)}
        >
          {labels.resendInvite}
        </DropdownItem>
      )}
      {onEditRole && (
        <DropdownItem
          icon={<PencilIcon size={14} />}
          onClick={() => onEditRole(user)}
        >
          {labels.editRole}
        </DropdownItem>
      )}
      {(onResendInvite || onEditRole) && onRemove && <DropdownSeparator />}
      {onRemove && (
        <DropdownItem
          variant="danger"
          icon={<TrashIcon size={14} />}
          onClick={() => onRemove?.(user)}
        >
          {labels.remove}
        </DropdownItem>
      )}
    </Dropdown>
  );
}

/**
 * ProviderUsersTable displays a table of users associated with a provider.
 */
export function ProviderUsersTable({
  users,
  onEditRole,
  onRemove,
  onResendInvite,
  currentUserId,
  renderUserName,
  showLastActive = true,
  labels,
  locale,
  showActions = true,
  isLoading = false,
  emptyMessage,
  className = '',
}: ProviderUsersTableProps) {
  const text = { ...defaultLabels, ...labels };
  const formatDate = (date: Date | string | undefined) => {
    if (!date) return '—';
    const d = typeof date === 'string' ? new Date(date) : date;
    if (!Number.isFinite(d.getTime())) return '—';
    return d.toLocaleDateString(locale, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const getStatusVariant = (
    status?: string
  ): 'default' | 'success' | 'warning' | 'secondary' => {
    switch (status) {
      case 'active':
        return 'success';
      case 'pending':
        return 'warning';
      case 'inactive':
        return 'secondary';
      default:
        return 'default';
    }
  };

  if (isLoading) {
    return (
      <div className={`space-y-3 ${className}`}>
        <span className="sr-only" role="status">
          {text.loading}
        </span>
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-16 animate-pulse rounded bg-gray-100 dark:bg-gray-800"
          />
        ))}
      </div>
    );
  }

  if (users.length === 0) {
    return (
      <div className={`text-muted-foreground py-12 text-center ${className}`}>
        <svg
          aria-hidden="true"
          className="mx-auto h-12 w-12 text-gray-400"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
          />
        </svg>
        <p className="mt-2">{emptyMessage ?? text.empty}</p>
      </div>
    );
  }

  const rows = users.map((user) => {
    const self = currentUserId === user.id;
    const actions = {
      onEditRole: self || user.canEditRole === false ? undefined : onEditRole,
      onRemove: self || user.canRemove === false ? undefined : onRemove,
      onResendInvite:
        user.status === 'pending' && !self ? onResendInvite : undefined,
    };
    return { user, self, actions };
  });
  const actionsVisible =
    showActions &&
    rows.some(
      ({ actions }) =>
        actions.onEditRole || actions.onRemove || actions.onResendInvite
    );
  return (
    <div
      data-slot="provider-users-table"
      className={`[container-type:inline-size] ${className}`}
    >
      <Table responsive={false}>
        <TableHeader>
          <TableRow>
            <TableHead>{text.user}</TableHead>
            <TableHead className={wideColumn}>{text.role}</TableHead>
            <TableHead className={wideColumn}>{text.status}</TableHead>
            {showLastActive && (
              <TableHead className={wideColumn}>{text.lastActive}</TableHead>
            )}
            {actionsVisible && (
              <TableHead className="w-12">
                <span className="sr-only">{text.actions}</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ user, self, actions }) => {
            const status = (
              <Badge variant={getStatusVariant(user.status)}>
                {text[user.status ?? 'active']}
              </Badge>
            );
            const activity = showLastActive && (
              <span className="text-muted-foreground text-sm">
                {user.status === 'pending'
                  ? text.invited(formatDate(user.invitedAt))
                  : formatDate(user.lastActive)}
              </span>
            );
            return (
              <TableRow key={user.id}>
                <TableCell className="[overflow-wrap:anywhere]">
                  <div className="flex items-start gap-3 [@container(min-width:42rem)]:items-center">
                    <Avatar
                      className="shrink-0"
                      src={user.avatarUrl}
                      name={user.name}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-foreground flex flex-wrap items-baseline gap-x-1.5 font-medium">
                        <bdi>
                          {renderUserName ? renderUserName(user) : user.name}
                        </bdi>
                        {self && (
                          <span className="text-muted-foreground text-xs">
                            {text.you}
                          </span>
                        )}
                      </p>
                      {user.email && (
                        <p className="text-muted-foreground text-sm">
                          <bdi>{user.email}</bdi>
                        </p>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 [@container(min-width:42rem)]:hidden">
                        <span className="text-sm">{user.role}</span>
                        {status}
                        {activity}
                      </div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className={`${wideColumn} [overflow-wrap:anywhere]`}>
                  <span className="text-foreground text-sm">{user.role}</span>
                </TableCell>
                <TableCell className={wideColumn}>{status}</TableCell>
                {showLastActive && (
                  <TableCell className={wideColumn}>{activity}</TableCell>
                )}
                {actionsVisible && (
                  <TableCell className="ps-0 text-end">
                    <RowActionsMenu user={user} labels={text} {...actions} />
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export default ProviderUsersTable;
