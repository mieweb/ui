import * as React from 'react';
import { createPortal, flushSync } from 'react-dom';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../utils/cn';
import { useAnchoredPosition } from '../../hooks/useAnchoredPosition';
import {
  controlledElements,
  isShown,
  isTabbable,
  tabbablesIn,
} from '../../hooks/useFocusTrap';
import { usePopoverFocus } from '../../hooks/usePopoverFocus';
import {
  MoreHorizontalIcon,
  ShareIcon,
  StethoscopeIcon,
  UserIcon,
  DownloadIcon,
  ExternalLinkIcon,
  ClockIcon,
  FileTextIcon,
  MailIcon,
  ChevronDownIcon,
} from '../Icons';
import {
  Modal,
  ModalHeader,
  ModalTitle,
  ModalClose,
  ModalBody,
  ModalFooter,
} from '../Modal';
import { Button } from '../Button';
import { Dropdown, DropdownItem } from '../Dropdown';
import { Input } from '../Input';

// =============================================================================
// Variants
// =============================================================================

const countBadgeVariants = cva(
  [
    'inline-flex items-center gap-2',
    'rounded-full',
    'border',
    'font-normal text-sm',
    'px-3 py-1',
    'transition-colors duration-150',
    'cursor-pointer select-none',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    'disabled:cursor-default disabled:opacity-50 disabled:pointer-events-none',
  ],
  {
    variants: {
      variant: {
        default: [
          'border-border/50 text-muted-foreground',
          'hover:border-border hover:bg-muted/50',
          'dark:border-border/40 dark:hover:border-border dark:hover:bg-muted/30',
        ],
        info: [
          'border-primary-200 text-primary-800',
          'hover:border-primary-300 hover:bg-primary-50',
          'dark:border-primary-800 dark:text-primary-300',
          'dark:hover:border-primary-700 dark:hover:bg-primary-950/50',
        ],
        informative: [
          'border-blue-200 text-blue-700',
          'hover:border-blue-300 hover:bg-blue-50',
          'dark:border-blue-800 dark:text-blue-300',
          'dark:hover:border-blue-700 dark:hover:bg-blue-950/50',
        ],
        success: [
          'border-green-200 text-green-700',
          'hover:border-green-300 hover:bg-green-50',
          'dark:border-green-800 dark:text-green-300',
          'dark:hover:border-green-700 dark:hover:bg-green-950/50',
        ],
        warning: [
          'border-yellow-200 text-yellow-700',
          'hover:border-yellow-300 hover:bg-yellow-50',
          'dark:border-yellow-800 dark:text-yellow-300',
          'dark:hover:border-yellow-700 dark:hover:bg-yellow-950/50',
        ],
        alert: [
          'border-red-200 text-red-700',
          'hover:border-red-300 hover:bg-red-50',
          'dark:border-red-800 dark:text-red-300',
          'dark:hover:border-red-700 dark:hover:bg-red-950/50',
        ],
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

const countChipVariants = cva(
  [
    'inline-flex items-center justify-center',
    'rounded px-1.5 py-0.5',
    'text-xs font-semibold',
    'min-w-[1.25rem]',
  ],
  {
    variants: {
      variant: {
        default:
          'bg-muted text-foreground/70 dark:bg-muted dark:text-foreground/70',
        info: 'bg-primary-100 text-primary-800 dark:bg-primary-900 dark:text-primary-200',
        informative:
          'bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300',
        success:
          'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
        warning:
          'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
        alert: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

// Status dot color mapping
const statusDotColor: Record<CountBadgeItemStatus, string> = {
  active: 'bg-green-500',
  pending: 'bg-yellow-500',
  overdue: 'bg-red-500',
  completed: 'bg-blue-500',
  cancelled: 'bg-neutral-400',
};

const statusLabel: Record<CountBadgeItemStatus, string> = {
  active: 'Active',
  pending: 'Pending',
  overdue: 'Overdue',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

// =============================================================================
// Types
// =============================================================================

/** Status options for items in the hover menu */
export type CountBadgeItemStatus =
  | 'active'
  | 'pending'
  | 'overdue'
  | 'completed'
  | 'cancelled';

/** A single item displayed as a row in the hover menu table */
export interface CountBadgeItem {
  /** Unique identifier for the item */
  id: string;
  /** Display label for the item */
  label: string;
  /** Current status */
  status: CountBadgeItemStatus;
}

/** Action menu item for the 3-dot overflow */
export interface CountBadgeAction {
  /** Unique key for the action */
  key: string;
  /** Display label */
  label: string;
  /** Optional icon */
  icon?: React.ReactNode;
  /** Visual variant */
  variant?: 'default' | 'danger';
  /** Callback when the action is clicked, receives the item */
  onClick: (item: CountBadgeItem) => void;
}

export interface CountBadgeProps
  extends
    Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'>,
    VariantProps<typeof countBadgeVariants> {
  /** The label text displayed in the badge */
  label: string;
  /** The count number displayed in the chip */
  count: number;
  /** Optional icon before the label */
  icon?: React.ReactNode;
  /** Items to display in the click menu table. When provided, clicking the badge shows a popover table. */
  items?: CountBadgeItem[];
  /** Actions available in each row's 3-dot overflow menu. Defaults to View / Edit / Delete. */
  actions?: CountBadgeAction[];
  /** Callback for the default "View" action (used when `actions` is not provided) */
  onView?: (item: CountBadgeItem) => void;
  /** Callback for the default "Edit" action (used when `actions` is not provided). Called with form data when the user saves. */
  onEdit?: (item: CountBadgeItem, formData?: Record<string, string>) => void;
  /** Callback for the default "Delete" action (used when `actions` is not provided). Called after the user confirms deletion in the modal. */
  onDelete?: (item: CountBadgeItem) => void;
  /** Label used in the delete confirmation dialog (e.g. "task", "encounter"). Defaults to "item". */
  deleteLabel?: string;
  /** Independent variant for the count chip. When set, overrides `variant` for just the number. */
  countVariant?: VariantProps<typeof countChipVariants>['variant'];
  /** Render the badge even when `count` is 0. By default zero-count badges are hidden. */
  showZero?: boolean;
}

// =============================================================================
// Internal: Row action overflow menu
// =============================================================================

function RowActionMenu({
  item,
  actions,
  open,
  onOpenChange,
  onAction,
}: {
  item: CountBadgeItem;
  actions: CountBadgeAction[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAction: () => void;
}) {
  return (
    // Keeps clicks here, and in the menu, from whatever holds the badge.
    /* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events */
    <div className="relative" onClick={(e) => e.stopPropagation()}>
      <Dropdown
        open={open}
        onOpenChange={onOpenChange}
        placement="bottom-end"
        offset={4}
        className="min-w-[10rem] rounded-lg py-1"
        trigger={
          <button
            type="button"
            className={cn(
              'inline-flex h-6 w-6 items-center justify-center rounded',
              'text-neutral-400 transition-colors',
              'hover:bg-neutral-100 hover:text-neutral-600',
              'dark:hover:bg-neutral-700 dark:hover:text-neutral-300',
              'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none'
            )}
            aria-label={`Actions for ${item.label}`}
          >
            <MoreHorizontalIcon size={14} />
          </button>
        }
      >
        {actions.map((action) => (
          <DropdownItem
            key={action.key}
            variant={action.variant}
            className="rounded-none py-1.5 text-xs"
            onClick={() => {
              // Close first, which puts focus back on the button, so a dialog
              // that the action opens can return it there.
              flushSync(() => onOpenChange(false));
              onAction();
              action.onClick(item);
            }}
          >
            <span className="flex items-center gap-2 font-normal">
              {action.icon && (
                <span className="h-3.5 w-3.5 shrink-0">{action.icon}</span>
              )}
              <span>{action.label}</span>
            </span>
          </DropdownItem>
        ))}
      </Dropdown>
    </div>
  );
}

// =============================================================================
// Internal: Hover menu popover
// =============================================================================

function HoverMenu({
  id,
  label,
  items,
  actions,
  variant,
  floatingRef,
  onRowFocus,
  onAction,
  style,
}: {
  id: string;
  label: string;
  items: CountBadgeItem[];
  actions: CountBadgeAction[];
  variant: CountBadgeProps['variant'];
  floatingRef: React.RefObject<HTMLDivElement | null>;
  onRowFocus: (button: HTMLElement, index: number) => void;
  onAction: () => void;
  style: React.CSSProperties;
}) {
  const [openRow, setOpenRow] = React.useState<string | null>(null);
  // Forget a row that is removed, so its menu isn't open if it comes back.
  if (openRow !== null && !items.some((item) => item.id === openRow))
    setOpenRow(null);

  // Variant-aware header accent
  const headerBg: Record<string, string> = {
    default: 'bg-neutral-50 dark:bg-neutral-800',
    info: 'bg-primary-50 dark:bg-primary-950/40',
    informative: 'bg-blue-50 dark:bg-blue-950/40',
    success: 'bg-green-50 dark:bg-green-950/40',
    warning: 'bg-yellow-50 dark:bg-yellow-950/40',
    alert: 'bg-red-50 dark:bg-red-950/40',
  };

  return (
    /* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */
    <div
      ref={floatingRef}
      id={id}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      style={style}
      data-slot="count-badge-menu"
      className={cn(
        'w-[320px] rounded-lg border border-neutral-200 bg-white shadow-xl',
        'dark:border-neutral-700 dark:bg-neutral-800',
        'flex flex-col overflow-hidden',
        'animate-in fade-in slide-in-from-top-1 duration-150',
        'focus:outline-none'
      )}
      onFocus={(e) => {
        const index = tabbablesIn(e.currentTarget).indexOf(e.target);
        if (index !== -1) onRowFocus(e.target, index);
      }}
      // Keep an overlay that holds the badge from closing: this list is outside
      // it on the page.
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div
        className={cn(
          'shrink-0 rounded-t-lg border-b border-neutral-200 px-3 py-2 dark:border-neutral-700',
          headerBg[variant ?? 'default']
        )}
      >
        <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
          {items.length} {items.length === 1 ? 'item' : 'items'}
        </span>
      </div>

      {/* Table */}
      <div
        // With no buttons inside, it takes focus itself so arrow keys scroll it.
        {...(actions.length === 0 && {
          role: 'group',
          'aria-label': label,
          tabIndex: 0,
        })}
        data-slot="count-badge-menu-scroll"
        className="focus-visible:ring-ring max-h-[240px] min-h-0 overflow-y-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset"
      >
        <table className="w-full text-start text-xs">
          <thead>
            <tr className="border-b border-neutral-100 dark:border-neutral-700">
              <th className="text-muted-foreground px-3 py-1.5 font-medium">
                #
              </th>
              <th className="text-muted-foreground px-3 py-1.5 font-medium">
                Label
              </th>
              <th className="text-muted-foreground px-3 py-1.5 font-medium">
                Status
              </th>
              <th className="w-8 px-1 py-1.5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr
                key={item.id}
                className="group dark:border-neutral-750 border-b border-neutral-50 last:border-0 hover:bg-neutral-50 dark:hover:bg-neutral-700/50"
              >
                <td className="px-3 py-1.5 text-neutral-500 tabular-nums dark:text-neutral-400">
                  {index + 1}
                </td>
                <td className="max-w-[140px] truncate px-3 py-1.5 font-medium text-neutral-800 dark:text-neutral-200">
                  {item.label}
                </td>
                <td className="px-3 py-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={cn(
                        'inline-block h-1.5 w-1.5 rounded-full',
                        statusDotColor[item.status]
                      )}
                    />
                    <span className="text-muted-foreground">
                      {statusLabel[item.status]}
                    </span>
                  </span>
                </td>
                <td className="px-1 py-1.5">
                  {actions.length > 0 && (
                    <RowActionMenu
                      item={item}
                      actions={actions}
                      open={openRow === item.id}
                      onOpenChange={(isOpen) =>
                        setOpenRow((row) =>
                          isOpen ? item.id : row === item.id ? null : row
                        )
                      }
                      onAction={onAction}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// =============================================================================
// Default actions factory
// =============================================================================

function buildDefaultActions(
  onView?: (item: CountBadgeItem) => void,
  onEdit?: (item: CountBadgeItem) => void,
  onDelete?: (item: CountBadgeItem) => void
): CountBadgeAction[] {
  const actions: CountBadgeAction[] = [];
  if (onView) {
    actions.push({ key: 'view', label: 'View', onClick: onView });
  }
  if (onEdit) {
    actions.push({ key: 'edit', label: 'Edit', onClick: onEdit });
  }
  if (onDelete) {
    actions.push({
      key: 'delete',
      label: 'Delete',
      variant: 'danger',
      onClick: onDelete,
    });
  }
  return actions;
}

// =============================================================================
// Internal: View modal action bar with Share dropdown
// =============================================================================

function ViewModalActions({
  viewTarget,
}: {
  viewTarget: CountBadgeItem | null;
}) {
  const [shareOpen, setShareOpen] = React.useState(false);
  const shareWith = (target: string) => {
    console.warn(target, viewTarget);
    setShareOpen(false);
  };
  const itemClass = 'rounded-none py-1.5';

  return (
    <div className="mb-4 flex items-center gap-1 border-b border-neutral-200 pb-3 dark:border-neutral-700">
      <Dropdown
        open={shareOpen}
        onOpenChange={setShareOpen}
        offset={4}
        className="min-w-[10rem] rounded-lg py-1"
        trigger={
          <Button variant="ghost" size="sm">
            <ShareIcon size={14} className="me-1.5" />
            Share
            <ChevronDownIcon
              size={12}
              className={cn(
                'ms-1 transition-transform duration-150',
                shareOpen && 'rotate-180'
              )}
            />
          </Button>
        }
      >
        <DropdownItem
          className={itemClass}
          onClick={() => shareWith('Share with physician')}
        >
          <span className="flex items-center gap-2 font-normal">
            <StethoscopeIcon size={14} />
            Physician
          </span>
        </DropdownItem>
        <DropdownItem
          className={itemClass}
          onClick={() => shareWith('Share with patient')}
        >
          <span className="flex items-center gap-2 font-normal">
            <UserIcon size={14} />
            Patient
          </span>
        </DropdownItem>
        <DropdownItem
          className={itemClass}
          onClick={() => shareWith('Share via email')}
        >
          <span className="flex items-center gap-2 font-normal">
            <MailIcon size={14} />
            Email
          </span>
        </DropdownItem>
      </Dropdown>

      <Button
        variant="ghost"
        size="sm"
        onClick={() => console.warn('Export', viewTarget)}
      >
        <DownloadIcon size={14} className="me-1.5" />
        Export
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => console.warn('Open in chart', viewTarget)}
      >
        <ExternalLinkIcon size={14} className="me-1.5" />
        Open in Chart
      </Button>
    </div>
  );
}

// =============================================================================
// Component
// =============================================================================

/**
 * A pill-shaped badge with a label and count chip, ideal for navigation
 * shortcuts like "Tasks 3" or "Open Enc 5".
 *
 * Supports six semantic variants: `default`, `info`, `informative`,
 * `success`, `warning`, and `alert`.
 *
 * When `items` are provided, clicking the badge reveals a small popover
 * table with one row per item, each with a 3-dot overflow menu.
 *
 * @example
 * ```tsx
 * <CountBadge label="Tasks" count={3} />
 * <CountBadge label="Open Enc" count={5} variant="info" />
 * <CountBadge label="Due List" count={4} variant="warning" />
 * <CountBadge label="eSign" count={7} variant="alert" />
 *
 * // With hover menu
 * <CountBadge
 *   label="Tasks"
 *   count={3}
 *   items={[
 *     { id: '1', label: 'Review labs', status: 'active' },
 *     { id: '2', label: 'Sign order', status: 'pending' },
 *     { id: '3', label: 'Update meds', status: 'overdue' },
 *   ]}
 *   onView={(item) => console.log('View', item)}
 *   onEdit={(item) => console.log('Edit', item)}
 *   onDelete={(item) => console.log('Delete', item)}
 * />
 * ```
 */
const CountBadge = React.forwardRef<HTMLButtonElement, CountBadgeProps>(
  (
    {
      className,
      variant,
      label,
      count,
      icon,
      items,
      actions: actionsProp,
      onView,
      onEdit,
      onDelete,
      deleteLabel,
      countVariant,
      showZero = false,
      ...props
    },
    ref
  ) => {
    const [open, setOpen] = React.useState(false);
    const containerRef = React.useRef<HTMLDivElement>(null);
    const [deleteTarget, setDeleteTarget] =
      React.useState<CountBadgeItem | null>(null);
    const [editTarget, setEditTarget] = React.useState<CountBadgeItem | null>(
      null
    );
    const [editForm, setEditForm] = React.useState<Record<string, string>>({});
    const [viewTarget, setViewTarget] = React.useState<CountBadgeItem | null>(
      null
    );

    const showMenu = items && items.length > 0;
    const hidden = count === 0 && !showZero;
    const listShown = Boolean(showMenu && open && !hidden);

    // Close the list when there is nothing to show, so it doesn't reappear and
    // take focus if the items come back.
    React.useEffect(() => {
      if (hidden || !showMenu) setOpen(false);
    }, [hidden, showMenu]);

    // Portal + fixed positioning so the menu escapes overflow-hidden ancestors.
    const {
      anchorRef,
      floatingRef,
      style: menuStyle,
    } = useAnchoredPosition<HTMLDivElement, HTMLDivElement>({
      open: listShown,
      placement: 'bottom-end',
      offset: 8,
    });

    // Wrap onDelete to show confirmation modal instead of firing immediately
    const handleDeleteRequest = React.useCallback((item: CountBadgeItem) => {
      setDeleteTarget(item);
    }, []);

    // Wrap onView to show detail modal instead of firing immediately
    const handleViewRequest = React.useCallback((item: CountBadgeItem) => {
      setViewTarget(item);
    }, []);

    // Wrap onEdit to show form modal instead of firing immediately
    const handleEditRequest = React.useCallback((item: CountBadgeItem) => {
      setEditTarget(item);
      setEditForm({
        label: item.label,
        status: item.status,
        priority: 'Normal',
        assignedTo: 'Dr. Smith',
        dueDate: new Date().toISOString().split('T')[0],
        notes: '',
      });
    }, []);

    const resolvedActions =
      actionsProp ??
      buildDefaultActions(
        onView ? handleViewRequest : undefined,
        onEdit ? handleEditRequest : undefined,
        onDelete ? handleDeleteRequest : undefined
      );

    const listId = React.useId();
    const badgeRef = React.useRef<HTMLButtonElement | null>(null);
    const setBadgeRef = React.useCallback(
      (node: HTMLButtonElement | null) => {
        badgeRef.current = node;
        // React 19 lets a ref callback return a cleanup function.
        if (typeof ref === 'function') return ref(node);
        if (ref) ref.current = node;
      },
      [ref]
    );
    const openedByKeyboard = React.useRef(false);

    // The open "⋯" menu, which a portal puts outside the list.
    const rowMenuRefs = React.useMemo(
      () => [
        {
          get current() {
            const button = floatingRef.current?.querySelector(
              '[aria-haspopup="menu"][aria-expanded="true"]'
            );
            const menu = button && controlledElements(button)[0];
            return (
              menu?.closest<HTMLElement>('[data-slot="dropdown-menu"]') ?? null
            );
          },
        },
      ],
      [floatingRef]
    );
    usePopoverFocus({
      open: listShown,
      onClose: () => setOpen(false),
      triggerRef: badgeRef,
      popoverRef: floatingRef,
      nestedRefs: rowMenuRefs,
      // With the mouse, focus the list itself so no button gets a ring.
      initialFocus: () => (openedByKeyboard.current ? 'first' : floatingRef),
    });

    // Where focus goes when a dialog closes, or its row is deleted: the row's
    // "⋯" button, one that's left, the badge, or the nearest control on the
    // page if the badge is hidden too.
    const lastRow = React.useRef<{ button: HTMLElement; index: number } | null>(
      null
    );
    const nearbyControls = React.useRef<HTMLElement[]>([]);
    const returnFocusRef = React.useMemo(
      () => ({
        get current() {
          const row = lastRow.current;
          const list = floatingRef.current;
          const buttons = list ? tabbablesIn(list) : [];
          return (
            [
              row?.button,
              buttons[row?.index ?? 0],
              buttons.at(-1),
              badgeRef.current,
              ...nearbyControls.current,
            ].find((element) => element?.isConnected && isTabbable(element)) ??
            null
          );
        },
      }),
      [floatingRef]
    );
    React.useEffect(() => {
      const root = containerRef.current;
      if (!listShown || !root) return;
      lastRow.current = null;
      const scope = root.closest('[role="dialog"]') ?? document.body;
      const outside = tabbablesIn(scope).filter(
        (element) =>
          !root.contains(element) && !floatingRef.current?.contains(element)
      );
      const isAfter = (element: HTMLElement) =>
        Boolean(
          root.compareDocumentPosition(element) &
          Node.DOCUMENT_POSITION_FOLLOWING
        );
      nearbyControls.current = [
        ...outside.filter(isAfter),
        ...outside.filter((element) => !isAfter(element)).reverse(),
      ];
    }, [listShown, floatingRef]);

    // A dialog the host opens for an action can't return focus to a button that
    // was removed with its row, or with the list. So from choosing an action
    // until focus moves on, watch for the dialog to close and leave focus on
    // the page. It may close without this component rendering.
    const stopWatching = React.useRef<(() => void) | null>(null);
    React.useEffect(() => () => stopWatching.current?.(), []);
    const watchForDialog = () => {
      stopWatching.current?.();
      const openDialogs = () =>
        [
          ...document.querySelectorAll('[aria-modal="true"], dialog[open]'),
        ].filter(isShown);
      // The badge may be in a dialog itself.
      const alreadyOpen = openDialogs();
      const isDialogOpen = () =>
        openDialogs().some((dialog) => !alreadyOpen.includes(dialog));
      const handleMove = () => {
        if (!isDialogOpen()) stop();
      };
      let timer = 0;
      const handleChange = () => {
        if (timer || isDialogOpen()) return;
        // Later, as the dialog may return focus itself, and browsers take it
        // from something hidden a frame after.
        timer = window.setTimeout(() => {
          timer = 0;
          if (document.activeElement !== document.body || isDialogOpen())
            return;
          stop();
          returnFocusRef.current?.focus();
        }, 50);
      };
      const observer = new MutationObserver(handleChange);
      const stop = () => {
        window.clearTimeout(timer);
        observer.disconnect();
        document.removeEventListener('focusin', handleMove, true);
        document.removeEventListener('pointerdown', handleMove, true);
        document.removeEventListener('transitionend', handleChange, true);
        stopWatching.current = null;
      };
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributeFilter: ['aria-modal', 'class', 'hidden', 'open', 'style'],
      });
      document.addEventListener('focusin', handleMove, true);
      document.addEventListener('pointerdown', handleMove, true);
      document.addEventListener('transitionend', handleChange, true);
      stopWatching.current = stop;
    };

    // The host may remove a row some time after its dialog closed, or while its
    // menu is open, and the badge goes with the last one. Read during render,
    // before the commit takes away what has focus.
    const hasFocus = (ref: { current: HTMLElement | null }) =>
      typeof document !== 'undefined' &&
      Boolean(ref.current?.contains(document.activeElement));
    const focusInList = [floatingRef, ...rowMenuRefs].some(hasFocus);
    const focusOnBadge = hasFocus(badgeRef);
    React.useEffect(() => {
      if (document.activeElement !== document.body) return;
      if ((open && focusInList) || focusOnBadge)
        returnFocusRef.current?.focus();
    });

    const entityLabel = deleteLabel ?? 'item';

    // Hide zero-count badges unless explicitly opted in. Placed after all
    // hooks so the hook order stays stable when `count` changes.
    if (hidden) return null;

    return (
      <>
        <div
          ref={(node) => {
            containerRef.current = node;
            anchorRef.current = node;
          }}
          data-slot="count-badge-root"
          className="relative inline-flex"
        >
          <button
            ref={setBadgeRef}
            type="button"
            data-slot="count-badge"
            data-count-badge=""
            className={cn(countBadgeVariants({ variant }), className)}
            onClick={(e) => {
              if (showMenu) {
                // Enter and Space click with detail 0.
                openedByKeyboard.current = e.detail === 0;
                setOpen((prev) => !prev);
              }
              props.onClick?.(e);
            }}
            aria-haspopup={showMenu ? 'dialog' : undefined}
            aria-expanded={showMenu ? open : undefined}
            aria-controls={listShown ? listId : undefined}
            {...props}
          >
            {icon && <span className="shrink-0">{icon}</span>}
            <span>{label}</span>
            <span
              data-slot="count-chip"
              className={cn(
                countChipVariants({ variant: countVariant ?? variant })
              )}
            >
              {count}
            </span>
          </button>

          {showMenu &&
            open &&
            createPortal(
              <HoverMenu
                id={listId}
                label={label}
                items={items}
                actions={resolvedActions}
                variant={variant}
                floatingRef={floatingRef}
                onRowFocus={(button, index) => {
                  lastRow.current = { button, index };
                }}
                onAction={watchForDialog}
                style={menuStyle}
              />,
              document.body
            )}
        </div>

        {/* Delete confirmation modal */}
        <Modal
          open={!!deleteTarget}
          returnFocusRef={returnFocusRef}
          onOpenChange={(isOpen) => {
            if (!isOpen) setDeleteTarget(null);
          }}
          size="sm"
        >
          <ModalHeader>
            <ModalTitle>Delete {entityLabel}</ModalTitle>
            <ModalClose />
          </ModalHeader>
          <ModalBody>
            <p className="text-muted-foreground">
              Are you sure you want to delete{' '}
              <span className="text-foreground font-medium">
                {deleteTarget?.label}
              </span>
              ? This action cannot be undone.
            </p>
          </ModalBody>
          <ModalFooter>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (deleteTarget && onDelete) {
                  onDelete(deleteTarget);
                }
                setDeleteTarget(null);
              }}
            >
              Delete
            </Button>
          </ModalFooter>
        </Modal>

        {/* Edit form modal */}
        <Modal
          open={!!editTarget}
          returnFocusRef={returnFocusRef}
          onOpenChange={(isOpen) => {
            if (!isOpen) {
              setEditTarget(null);
              setEditForm({});
            }
          }}
          size="md"
        >
          <ModalHeader>
            <ModalTitle>
              {label}: {editTarget?.label}
            </ModalTitle>
            <ModalClose />
          </ModalHeader>
          <ModalBody>
            <form className="space-y-4" onSubmit={(e) => e.preventDefault()}>
              <Input
                label="Label"
                value={editForm.label ?? ''}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, label: e.target.value }))
                }
              />

              <div>
                <label
                  htmlFor="cb-edit-status"
                  className="text-foreground mb-1.5 block text-sm font-medium"
                >
                  Status
                </label>
                <select
                  id="cb-edit-status"
                  value={editForm.status ?? ''}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, status: e.target.value }))
                  }
                  className={cn(
                    'border-input bg-background text-foreground w-full rounded-lg border px-3 py-2 text-base',
                    'transition-colors duration-200',
                    'focus:ring-ring focus:border-transparent focus:ring-2 focus:outline-none'
                  )}
                >
                  <option value="active">Active</option>
                  <option value="pending">Pending</option>
                  <option value="overdue">Overdue</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="cb-edit-priority"
                  className="text-foreground mb-1.5 block text-sm font-medium"
                >
                  Priority
                </label>
                <select
                  id="cb-edit-priority"
                  value={editForm.priority ?? 'Normal'}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, priority: e.target.value }))
                  }
                  className={cn(
                    'border-input bg-background text-foreground w-full rounded-lg border px-3 py-2 text-base',
                    'transition-colors duration-200',
                    'focus:ring-ring focus:border-transparent focus:ring-2 focus:outline-none'
                  )}
                >
                  <option value="Low">Low</option>
                  <option value="Normal">Normal</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </div>

              <Input
                label="Assigned To"
                value={editForm.assignedTo ?? ''}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, assignedTo: e.target.value }))
                }
              />

              <Input
                label="Due Date"
                type="date"
                value={editForm.dueDate ?? ''}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, dueDate: e.target.value }))
                }
              />

              <div>
                <label
                  htmlFor="cb-edit-notes"
                  className="text-foreground mb-1.5 block text-sm font-medium"
                >
                  Notes
                </label>
                <textarea
                  id="cb-edit-notes"
                  rows={3}
                  value={editForm.notes ?? ''}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, notes: e.target.value }))
                  }
                  className={cn(
                    'border-input bg-background text-foreground w-full rounded-lg border px-3 py-2 text-base',
                    'placeholder:text-muted-foreground',
                    'transition-colors duration-200',
                    'focus:ring-ring focus:border-transparent focus:ring-2 focus:outline-none'
                  )}
                  placeholder="Add notes…"
                />
              </div>
            </form>
          </ModalBody>
          <ModalFooter>
            <Button
              variant="secondary"
              onClick={() => {
                setEditTarget(null);
                setEditForm({});
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (editTarget && onEdit) {
                  onEdit(editTarget, editForm);
                }
                setEditTarget(null);
                setEditForm({});
              }}
            >
              Save
            </Button>
          </ModalFooter>
        </Modal>

        {/* View detail modal */}
        <Modal
          open={!!viewTarget}
          returnFocusRef={returnFocusRef}
          onOpenChange={(isOpen) => {
            if (!isOpen) setViewTarget(null);
          }}
          size="md"
        >
          <ModalHeader>
            <ModalTitle>
              {label}: {viewTarget?.label}
            </ModalTitle>
            <ModalClose />
          </ModalHeader>
          <ModalBody>
            {/* Quick-action buttons */}
            <ViewModalActions viewTarget={viewTarget} />

            {/* Detail fields */}
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-foreground font-medium">Label</dt>
                <dd className="text-muted-foreground">{viewTarget?.label}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-foreground font-medium">Status</dt>
                <dd>
                  {viewTarget && (
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={cn(
                          'inline-block h-2 w-2 rounded-full',
                          statusDotColor[viewTarget.status]
                        )}
                      />
                      <span className="text-muted-foreground">
                        {statusLabel[viewTarget.status]}
                      </span>
                    </span>
                  )}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-foreground font-medium">Priority</dt>
                <dd className="text-muted-foreground">Normal</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-foreground font-medium">Assigned To</dt>
                <dd className="text-muted-foreground">Dr. Smith</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-foreground font-medium">Due Date</dt>
                <dd className="text-muted-foreground">
                  {new Date().toLocaleDateString()}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-foreground font-medium">Created</dt>
                <dd className="text-muted-foreground inline-flex items-center gap-1">
                  <ClockIcon size={13} />
                  Feb 10, 2026 at 9:15 AM
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-foreground font-medium">Last Modified</dt>
                <dd className="text-muted-foreground inline-flex items-center gap-1">
                  <ClockIcon size={13} />
                  Feb 22, 2026 at 3:42 PM
                </dd>
              </div>
            </dl>

            {/* Activity / audit trail */}
            <div className="mt-4 border-t border-neutral-200 pt-3 dark:border-neutral-700">
              <h4 className="text-muted-foreground mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
                <FileTextIcon size={13} />
                Recent Activity
              </h4>
              <ul className="text-muted-foreground space-y-2 text-xs">
                <li className="flex items-start gap-2">
                  <span className="bg-primary-400 mt-0.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full" />
                  <span>
                    <span className="text-foreground font-medium">
                      Dr. Smith
                    </span>{' '}
                    updated status to{' '}
                    <span className="font-medium">
                      {viewTarget && statusLabel[viewTarget.status]}
                    </span>{' '}
                    &mdash; 1 day ago
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-neutral-300 dark:bg-neutral-600" />
                  <span>
                    <span className="text-foreground font-medium">System</span>{' '}
                    created this {entityLabel} &mdash; 13 days ago
                  </span>
                </li>
              </ul>
            </div>
          </ModalBody>
          <ModalFooter>
            <Button variant="secondary" onClick={() => setViewTarget(null)}>
              Close
            </Button>
            {onEdit && (
              <Button
                onClick={() => {
                  if (viewTarget) {
                    // Transition to edit modal
                    setViewTarget(null);
                    handleEditRequest(viewTarget);
                  }
                }}
              >
                Edit
              </Button>
            )}
          </ModalFooter>
        </Modal>
      </>
    );
  }
);

CountBadge.displayName = 'CountBadge';

export { CountBadge, countBadgeVariants, countChipVariants };
