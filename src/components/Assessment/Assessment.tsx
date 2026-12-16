'use client';

import { useMessages } from '../../utils/messages';

import * as React from 'react';
import { isRtl } from '../../hooks/useDirection';
import { cn } from '../../utils/cn';
import { Badge } from '../Badge/Badge';
import { Button } from '../Button';
import { Checkbox } from '../Checkbox';
import { Input } from '../Input';
import { Tooltip } from '../Tooltip';
import { Card, CardHeader, CardContent } from '../Card/Card';
import {
  PencilIcon,
  RefreshIcon,
  LinkIcon,
  PlusIcon,
  PillIcon,
  TestTubeIcon,
  ScanIcon,
  StethoscopeIcon,
  SendIcon,
  AlertCircleIcon,
  GripVerticalIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  MoreVerticalIcon,
  TrashIcon,
} from '../Icons';
import { Dropdown, DropdownItem, DropdownSeparator } from '../Dropdown';
import { RowActionToolbar, RowIconButton } from '../RowActionToolbar';
import {
  CodingChips,
  type ConditionAssertion,
  type ConditionCoding,
  type ConditionConcern,
} from '../ProblemList';
import {
  useDragReorder,
  dragIndicatorClasses,
  reorderIds,
} from '../../hooks/useDragReorder';
import { useLiveAnnouncement } from '../../hooks/useLiveAnnouncement';
import {
  useCodeLookupConfig,
  type AssessmentCodingConfig,
  type CodingPurpose,
  type CodeLookupProviderConfig,
} from '../CodeLookup/context';
import type { CodifyDomain } from '../CodeLookup/CodeLookup';
import { AddCodingForm, CodingPurposeSelect } from './AddCodingForm';
import { diagnosisCoding, useCodingPurpose } from './assessmentCoding';

// =============================================================================
// Types
// =============================================================================

/** Order categories that can nest under an assessed problem. */
export type OrderType =
  | 'medication'
  | 'lab'
  | 'imaging'
  | 'procedure'
  | 'referral';

/**
 * An order placed this visit. Links to a problem via concernId (durable
 * IndicationLink) — orders without a concernId collect in the unlinked bucket.
 */
export interface AssessmentOrder {
  orderId: string;
  type: OrderType;
  /** Display text, e.g. "insulin glargine 10 units qhs" */
  display: string;
  /** Durable link to the problem this order is for */
  concernId?: string;
  /** Secondary display text, e.g. status or sig */
  detail?: string;
  /** Coding from the code lookup, when the order was picked from it */
  code?: { fullid: string; codetype: string; fullcode: string };
  /** Urgency — routine when omitted */
  priority?: 'routine' | 'urgent' | 'stat';
  /** When to perform/collect, e.g. 'in 3 months', 'next visit' */
  timing?: string;
  /** Why the order is placed (diagnosis / reason) */
  indication?: string;
  /** Notes to the performing party (lab, radiology, consultant) */
  notes?: string;
  /** Imaging/procedure: body site, e.g. 'chest, PA and lateral', 'left knee' */
  bodySite?: string;
  /** Referral: target specialty or provider */
  referTo?: string;
}

/** A code picked from a lookup (structurally matches CodifyResult). */
export interface OrderCodePick {
  fullid: string;
  label: string;
  codetype: string;
  fullcode: string;
  /** Release supplied by the loaded catalog, if known. */
  catalogRelease?: string;
}

/** What the unified add row hands back: a coded pick or free text. */
export interface AssessmentAddPick {
  label: string;
  /** Absent for free-text entries */
  code?: {
    fullid: string;
    codetype: string;
    fullcode: string;
    version?: string;
    purpose?: CodingPurpose;
  };
}

/**
 * Render-prop that draws the add-order / add-problem code search. `domains`
 * reflects the user's order-type filter ('auto' = undefined = search
 * everything) and `placeholder` is context-specific; call `onPick` with the
 * chosen code (or `onFreeText` when free text is supported).
 */
export type RenderOrderSearch = (args: {
  domains?: string[];
  /** Rank results from these domains first (auto mode: concerns before orders) */
  preferDomains?: string[];
  /** Boost these coding systems (assessments prefer ICD-10 over SNOMED) */
  preferCodetypes?: string[];
  /** Restrict condition results to billable (leaf) ICD-10 codes */
  billableOnly?: boolean;
  /** Applied only to diagnosis results. Omitted for order lookups. */
  codingPurpose?: CodingPurpose;
  whoIndexUrl?: string;
  placeholder: string;
  onPick: (pick: OrderCodePick) => void;
  /** Present when free-text entry is supported in this context */
  onFreeText?: (text: string) => void;
}) => React.ReactNode;

/** Infer the order type from the picked code's coding system. */
export function orderTypeForCodetype(codetype: string): OrderType {
  const ct = codetype.toUpperCase();
  if (['RXNORM', 'FDB', 'FDB MEDNAME', 'NDC', 'CVX'].includes(ct)) {
    return 'medication';
  }
  if (ct.startsWith('LOINC') || ct.endsWith('ORDER')) return 'lab';
  return 'procedure'; // HCPCS, ICD10PCS, … (imaging is a manual choice)
}

/**
 * Default order/problem search built from an ambient `CodeLookupProvider`: a
 * bare lookup that forwards the caller's domain/preference hints to the
 * injected CodeLookup. Used when no explicit `renderOrderSearch` prop is given.
 */
function contextOrderSearch(ctx: CodeLookupProviderConfig): RenderOrderSearch {
  const ContextOrderSearch: RenderOrderSearch = ({
    domains,
    preferDomains,
    preferCodetypes,
    billableOnly,
    codingPurpose,
    whoIndexUrl,
    placeholder,
    onPick,
    onFreeText,
  }) => {
    const Lookup = ctx.component;
    return (
      <Lookup
        indexUrl={ctx.indexUrl}
        locale={ctx.locale}
        domains={domains as CodifyDomain[] | undefined}
        preferDomains={preferDomains as CodifyDomain[] | undefined}
        preferCodetypes={preferCodetypes}
        billableOnly={billableOnly}
        codingPurpose={codingPurpose}
        whoIndexUrl={whoIndexUrl}
        bare
        clearOnSelect
        placeholder={placeholder}
        onSelect={(result) =>
          onPick({
            fullid: result.fullid,
            label: result.label,
            codetype: result.codetype,
            fullcode: result.fullcode,
            catalogRelease: result.catalogRelease,
          })
        }
        onFreeText={onFreeText}
      />
    );
  };
  return ContextOrderSearch;
}

function isProgram(codetype: string): boolean {
  return ['OSHA', 'FMCSA', 'NFPA', 'FAA'].includes(codetype.toUpperCase());
}

/** Occupational surveillance programs are also concerns. Their required
 * orders link to the program on the problem list. */
export function isConditionCodetype(codetype: string): boolean {
  const ct = codetype.toUpperCase();
  return (
    ct === 'ICD10' ||
    ct === 'ICD10WHO' ||
    ct === 'ICD-10-CM' ||
    ct === 'ICD10CM' ||
    ct === 'ICD9' ||
    ct === 'SNOMED US' ||
    isProgram(ct)
  );
}

/** Code-lookup domains to search for an order-type filter. */
export const ORDER_TYPE_SEARCH_DOMAINS: Record<OrderType, string[]> = {
  medication: ['med', 'vaccine'],
  lab: ['lab'],
  imaging: ['procedure'],
  procedure: ['procedure'],
  referral: ['procedure'],
};

/** Context-specific search placeholder per order-type filter. */
const ORDER_TYPE_PLACEHOLDERS: Record<'auto' | OrderType, string> = {
  auto: 'Search medications, labs, imaging, procedures…',
  medication: 'Search medications… (try "lasix")',
  lab: 'Search labs… (try "a1c")',
  imaging: 'Search imaging… (try "chest x")',
  procedure: 'Search procedures…',
  referral: 'Search referrals & consults…',
};

/** One assessed problem this visit. */
export interface AssessmentItem {
  concernId: string;
  /** Today's assertion for the concern (even a no-change "addressed today" one) */
  assertionId: string;
  note?: string;
}

/** Actions available on an assessed problem. */
export type AssessmentAction = 'refine' | 'revise' | 'add-order';
export type AssessmentRowAction =
  | AssessmentAction
  | 'add-coding'
  | 'remove'
  | 'move';
export type AssessmentOrderAction = 'edit' | 'remove' | 'move';
export type AssessmentAddMode = 'auto' | 'problem' | 'order';

export interface AssessmentProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  'className' | 'title'
> {
  /** Concerns addressed this visit (with their assertion history) */
  concerns: ConditionConcern[];
  /** Assessment entries — one per assessed concern (controlled) */
  items: AssessmentItem[];
  /** Orders placed this visit */
  orders?: AssessmentOrder[];
  /** Header title (pass null to hide) */
  title?: string | null;
  /** Show the plan (orders nested under each problem). Default true. */
  showPlan?: boolean;
  /** Called when the plan toggle changes (omit to hide the toggle) */
  onShowPlanChange?: (show: boolean) => void;
  /** Called when a row action is clicked */
  onAction?: (item: AssessmentItem, action: AssessmentAction) => void;
  /** Actions available on assessment rows. */
  rowActions?: readonly AssessmentRowAction[];
  /** Actions available on existing order rows. */
  orderActions?: readonly AssessmentOrderAction[];
  /** Modes available in the global add row. */
  addModes?: readonly AssessmentAddMode[];
  /** Hide the mode selector when only one executable mode is available. Default false. */
  hideSingleAddModeSelector?: boolean;
  /** Accessible label for the global capture form; distinguish multiple editors on one page. */
  addFormLabel?: string;
  /** Rendered at the start of the global add row (e.g. an assertion date input). */
  addFormStart?: React.ReactNode;
  /** Remove a problem from this visit's assessment, not its longitudinal record. */
  onRemoveAssessment?: (item: AssessmentItem) => void;
  /**
   * Called when a new order is created from the inline order form.
   * Enables the "Add order" affordances — `item` is null when the order is
   * added from the unlinked bucket. The new order should come back in via
   * `orders` (with `concernId` set to the item's concern when linked).
   */
  onAddOrder?: (
    item: AssessmentItem | null,
    order: { type: OrderType; display: string; code?: AssessmentOrder['code'] }
  ) => void;
  /**
   * Called when a diagnosis (coded or free text) is added as a new problem
   * via the unified add row. Enables it together with renderOrderSearch.
   */
  onAddAssessment?: (pick: AssessmentAddPick) => void;
  /** Opt in to separate WHO clinical and US billing searches. */
  assessmentCoding?: AssessmentCodingConfig;
  /** Add an explicitly selected coding to the displayed concern. */
  onAddCoding?: (item: AssessmentItem, coding: ConditionCoding) => void;
  /** For a concern owned elsewhere, direct the user to that section. */
  codingOwner?: (item: AssessmentItem) => string | undefined;
  /**
   * Render a code-lookup search for the add-order / add-problem forms
   * (dependency-injected so the library build doesn't bundle the lookup's
   * worker — pass e.g. a CodeLookup wired to your index). Defaults to the
   * ambient `CodeLookupProvider`; pass `false` to fall back to free-text
   * order entry.
   */
  renderOrderSearch?: RenderOrderSearch | false;
  /** Called when an unlinked order is linked to a problem — also used when an
   * order is dragged onto another problem (re-link = move) */
  onLinkOrder?: (order: AssessmentOrder, concernId: string) => void;
  /**
   * Called when the user chooses Edit on an order, before the built-in
   * inline form opens. Return true to take over editing — e.g. open a
   * `MedicationEditor` for medication orders — and feed the change back in
   * via `orders`. Anything falsy falls through to the inline display/detail
   * form (when `onEditOrder` is set).
   */
  onEditOrderStart?: (order: AssessmentOrder) => boolean | void;
  /**
   * Called with the edited display/detail when an order's inline edit is
   * saved — enables the Edit action on every order row (any type).
   * Persist and feed the change back in via `orders`.
   */
  onEditOrder?: (
    order: AssessmentOrder,
    changes: { display: string; detail?: string }
  ) => void;
  /** Called when an order is removed — enables the Remove action on order rows */
  onRemoveOrder?: (order: AssessmentOrder) => void;
  /**
   * Called with the full new order-id sequence after an order is dragged to a
   * new position — enables drag & drop reordering of orders within a plan.
   * Orders render in `orders` array order per problem; persist and feed back.
   */
  onReorderOrders?: (orderIds: string[]) => void;
  /**
   * Called with the new concernId order after a problem block is dragged —
   * enables drag & drop reordering of the assessment. The list renders in
   * `items` order; persist and feed the order back in.
   */
  onReorderItems?: (concernIds: string[]) => void;
  /** Hide all controls (display only) */
  readOnly?: boolean;
  /**
   * Initial mode of the unified add row's "What to add" selector.
   * Default 'auto' (the pick's coding system decides concern vs order).
   */
  defaultAddMode?: AssessmentAddMode;
  /**
   * Restrict concern searches to billable (leaf) ICD-10 codes — category
   * roots (E11) and SNOMED synonyms are dropped. Forwarded to
   * renderOrderSearch as `billableOnly`.
   */
  billableOnly?: boolean;
  /** Additional CSS classes */
  className?: string;
  /** Test ID for testing */
  'data-testid'?: string;
}

// =============================================================================
// Constants
// =============================================================================

export const ORDER_TYPE_META: Record<
  OrderType,
  { label: string; icon: React.ComponentType<{ size?: number | string }> }
> = {
  medication: { label: 'Medication', icon: PillIcon },
  lab: { label: 'Lab', icon: TestTubeIcon },
  imaging: { label: 'Imaging', icon: ScanIcon },
  procedure: { label: 'Procedure', icon: StethoscopeIcon },
  referral: { label: 'Referral', icon: SendIcon },
};

type AssessmentToolbarAction = 'refine' | 'revise' | 'add-order';

const ACTION_META: Record<
  AssessmentToolbarAction,
  { label: string; icon: React.ComponentType<{ size?: number | string }> }
> = {
  refine: { label: 'Refine (more specific)', icon: PencilIcon },
  revise: { label: 'Revise (prior was wrong)', icon: RefreshIcon },
  'add-order': { label: 'Add order', icon: PlusIcon },
};

// =============================================================================
// Sub-components
// =============================================================================

function OrderContent({ order }: { order: AssessmentOrder }) {
  const m = useMessages();
  const meta = ORDER_TYPE_META[order.type];
  const Icon = meta.icon;
  return (
    <span className="text-muted-foreground flex items-center gap-2 text-sm">
      <Tooltip content={m(meta.label)}>
        <Icon size={14} />
      </Tooltip>
      {/* the tooltip is pointer-only — give non-pointer users the label */}
      <span className="sr-only">{m(meta.label)}</span>
      <span className="text-foreground">{order.display}</span>
      {order.priority && order.priority !== 'routine' && (
        <Badge
          variant={order.priority === 'stat' ? 'danger' : 'warning'}
          size="sm"
        >
          {m(order.priority)}
        </Badge>
      )}
      {order.detail && <span className="text-xs">{order.detail}</span>}
      {order.timing && <span className="text-xs">{order.timing}</span>}
    </span>
  );
}

/** Drag state shared by the order rows and the problem-block drop targets. */
interface OrderDrag {
  draggingId: string | null;
  over:
    | { type: 'order'; id: string; after: boolean }
    | { type: 'concern'; concernId: string }
    | null;
  rowProps: (order: AssessmentOrder) => React.HTMLAttributes<HTMLElement>;
  enabled: boolean;
}

/** Keyboard + menu controls for an order row (the non-pointer path for DnD). */
interface OrderControls {
  /** Reorder within the current plan (Alt+↑/↓, menu) */
  moveWithin?: (order: AssessmentOrder, dir: -1 | 1) => void;
  /** Re-link to another problem (Alt+←/→, menu) */
  moveToProblem?: (order: AssessmentOrder, concernId: string) => void;
  /** Take over editing before the inline form opens (returns true = handled) */
  editStart?: (order: AssessmentOrder) => boolean | void;
  /** Save an inline edit of the order's display/detail (menu: Edit) */
  edit?: (
    order: AssessmentOrder,
    changes: { display: string; detail?: string }
  ) => void;
  /** Remove the order (menu: Remove) */
  remove?: (order: AssessmentOrder) => void;
  /** The problem before/after the order's current one, if any */
  adjacentProblem: (
    order: AssessmentOrder,
    dir: -1 | 1
  ) => { concernId: string; label: string } | null;
  /** All problems (for the Move to… menu) */
  targets: { concernId: string; label: string }[];
}

function OrderRow({
  order,
  drag,
  controls,
}: {
  order: AssessmentOrder;
  drag: OrderDrag;
  controls?: OrderControls;
}) {
  const m = useMessages();
  const interactive = Boolean(
    controls?.moveWithin ||
    controls?.moveToProblem ||
    controls?.edit ||
    controls?.editStart ||
    controls?.remove
  );
  const canEdit = Boolean(controls?.edit || controls?.editStart);
  const [editing, setEditing] = React.useState<{
    display: string;
    detail: string;
  } | null>(null);
  // Controlled so picking an item closes the menu (it otherwise only closes
  // on outside click/Escape — it would linger behind an editor modal).
  const [menuOpen, setMenuOpen] = React.useState(false);

  const pick = (fn: () => void) => () => {
    setMenuOpen(false);
    fn();
  };

  const beginEdit = () => {
    // A takeover handler (e.g. MedicationEditor for medication orders) wins;
    // otherwise fall back to the inline display/detail form.
    if (controls?.editStart?.(order)) return;
    if (controls?.edit) {
      setEditing({ display: order.display, detail: order.detail ?? '' });
    }
  };

  const saveEdit = () => {
    if (!editing) return;
    const display = editing.display.trim();
    if (display) {
      controls?.edit?.(order, {
        display,
        detail: editing.detail.trim() || undefined,
      });
    }
    setEditing(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget || !controls) return;
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      controls.moveWithin?.(order, e.key === 'ArrowUp' ? -1 : 1);
    } else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      // Problem columns are laid out by the document flow, so ←/→ are
      // visual: invert under RTL.
      const back = isRtl(e.currentTarget) ? 'ArrowRight' : 'ArrowLeft';
      const adj = controls.adjacentProblem(order, e.key === back ? -1 : 1);
      if (adj) controls.moveToProblem?.(order, adj.concernId);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      // Roving focus between order rows in the same plan
      e.preventDefault();
      const list = e.currentTarget.closest('ul');
      if (!list) return;
      const rows = Array.from(
        list.querySelectorAll<HTMLElement>('li[data-order-id]')
      );
      const i = rows.indexOf(e.currentTarget as HTMLElement);
      rows[
        e.key === 'ArrowUp'
          ? Math.max(0, i - 1)
          : Math.min(rows.length - 1, i + 1)
      ]?.focus();
    }
  };

  return (
    // Order rows are focus stops so the drag interactions have a full keyboard
    // equivalent: Alt+↑/↓ reorders, Alt+←/→ moves between problems (508).
    <li
      data-order-id={order.orderId}
      tabIndex={interactive && !editing ? 0 : undefined}
      onKeyDown={interactive && !editing ? handleKeyDown : undefined}
      aria-label={
        interactive && !editing
          ? m(
              '{name}. Alt plus up or down to reorder; Alt plus left or right to move to another problem.',
              { name: order.display }
            )
          : undefined
      }
      {...(editing ? {} : drag.rowProps(order))}
      className={cn(
        'group/order relative flex items-center gap-1.5 py-1',
        'focus-visible:ring-ring rounded focus-visible:ring-2 focus-visible:outline-none',
        drag.enabled && !editing && 'cursor-grab active:cursor-grabbing',
        drag.draggingId === order.orderId && 'opacity-40',
        drag.over?.type === 'order' &&
          drag.over.id === order.orderId &&
          (drag.over.after
            ? 'shadow-[inset_0_-2px_0_0_var(--color-primary-500,#3b82f6)]'
            : 'shadow-[inset_0_2px_0_0_var(--color-primary-500,#3b82f6)]')
      )}
    >
      {drag.enabled && !editing && (
        <GripVerticalIcon
          size={12}
          aria-hidden
          className="text-muted-foreground/40 shrink-0"
        />
      )}
      {editing ? (
        <div
          role="form"
          aria-label={m('Edit order {name}', { name: order.display })}
          className="flex flex-1 flex-wrap items-center gap-1.5"
        >
          <div className="min-w-40 flex-1">
            <Input
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              size="sm"
              value={editing.display}
              onChange={(e) =>
                setEditing((prev) =>
                  prev ? { ...prev, display: e.target.value } : prev
                )
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveEdit();
                else if (e.key === 'Escape') setEditing(null);
              }}
              aria-label={m('Order description')}
              className="h-7"
            />
          </div>
          <div className="w-40">
            <Input
              size="sm"
              value={editing.detail}
              onChange={(e) =>
                setEditing((prev) =>
                  prev ? { ...prev, detail: e.target.value } : prev
                )
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveEdit();
                else if (e.key === 'Escape') setEditing(null);
              }}
              placeholder={m('detail (sig, timing…)')}
              aria-label={m('Order detail')}
              className="h-7 text-xs"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={saveEdit}
            disabled={!editing.display.trim()}
            className="h-7 text-xs"
          >
            {m('Save')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setEditing(null)}
            className="h-7 text-xs"
          >
            {m('Cancel')}
          </Button>
        </div>
      ) : (
        <>
          <OrderContent order={order} />
          {interactive && (
            <RowActionToolbar
              label={m('Actions for {name}', { name: order.display })}
              group="order"
            >
              {canEdit && (
                <RowIconButton
                  label={m('Edit')}
                  icon={PencilIcon}
                  size="sm"
                  onClick={beginEdit}
                />
              )}
              {(controls?.moveWithin ||
                (controls?.moveToProblem &&
                  controls.targets.some(
                    (t) => t.concernId !== order.concernId
                  ))) && (
                <Dropdown
                  open={menuOpen}
                  onOpenChange={setMenuOpen}
                  trigger={
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={m('Move {name}', { name: order.display })}
                      className="h-7 w-7 shrink-0"
                    >
                      <MoreVerticalIcon size={14} />
                    </Button>
                  }
                  placement="bottom-end"
                >
                  {controls?.moveWithin && (
                    <>
                      <DropdownItem
                        icon={<ChevronUpIcon size={14} />}
                        onClick={pick(() => controls.moveWithin?.(order, -1))}
                      >
                        {m('Move up')}
                      </DropdownItem>
                      <DropdownItem
                        icon={<ChevronDownIcon size={14} />}
                        onClick={pick(() => controls.moveWithin?.(order, 1))}
                      >
                        {m('Move down')}
                      </DropdownItem>
                    </>
                  )}
                  {controls?.moveToProblem &&
                    controls.targets.some(
                      (t) => t.concernId !== order.concernId
                    ) && (
                      <>
                        {controls.moveWithin && <DropdownSeparator />}
                        {controls.targets
                          .filter((t) => t.concernId !== order.concernId)
                          .map((t) => (
                            <DropdownItem
                              key={t.concernId}
                              icon={<LinkIcon size={14} />}
                              onClick={pick(() =>
                                controls.moveToProblem?.(order, t.concernId)
                              )}
                            >
                              {m('Move to: {name}', { name: t.label })}
                            </DropdownItem>
                          ))}
                      </>
                    )}
                </Dropdown>
              )}
              {controls?.remove && (
                <RowIconButton
                  label={m('Remove')}
                  icon={TrashIcon}
                  size="sm"
                  onClick={() => controls.remove?.(order)}
                />
              )}
            </RowActionToolbar>
          )}
        </>
      )}
    </li>
  );
}

/** Inline per-problem order entry: type filter + code lookup (or free text). */
function AddOrderForm({
  id,
  problemText,
  onSubmit,
  onCancel,
  renderSearch,
}: {
  id: string;
  problemText: string;
  onSubmit: (order: {
    type: OrderType;
    display: string;
    code?: AssessmentOrder['code'];
  }) => void;
  onCancel: () => void;
  renderSearch?: AssessmentProps['renderOrderSearch'];
}) {
  const m = useMessages();
  const [type, setType] = React.useState<'auto' | OrderType>(
    renderSearch ? 'auto' : 'medication'
  );
  const [display, setDisplay] = React.useState('');
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const submit = () => {
    const text = display.trim();
    if (!text) return;
    onSubmit({ type: type === 'auto' ? 'procedure' : type, display: text });
    setDisplay('');
    inputRef.current?.focus();
  };

  const handlePick = (pick: OrderCodePick) => {
    onSubmit({
      type: type === 'auto' ? orderTypeForCodetype(pick.codetype) : type,
      display: pick.label,
      code: {
        fullid: pick.fullid,
        codetype: pick.codetype,
        fullcode: pick.fullcode,
      },
    });
  };

  return (
    <div
      id={id}
      role="form"
      aria-label={m('Add order for {name}', { name: problemText })}
      className="border-border bg-muted/40 ms-2.5 mt-1.5 flex flex-wrap items-center gap-1.5 rounded-md border border-dashed p-2"
    >
      <select
        aria-label={m('Order type filter')}
        data-slot="select-trigger"
        value={type}
        onChange={(e) => setType(e.target.value as 'auto' | OrderType)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel();
        }}
        className={cn(
          'border-border bg-background text-foreground rounded-md border px-1.5 text-sm',
          renderSearch ? 'h-10' : 'h-8',
          'focus:ring-ring focus:ring-2 focus:outline-none'
        )}
      >
        {renderSearch && <option value="auto">{m('Auto')}</option>}
        {(Object.keys(ORDER_TYPE_META) as OrderType[]).map((t) => (
          <option key={t} value={t}>
            {m(ORDER_TYPE_META[t].label)}
          </option>
        ))}
      </select>

      {renderSearch ? (
        <div className="min-w-64 flex-1">
          {renderSearch({
            domains:
              type === 'auto' ? undefined : ORDER_TYPE_SEARCH_DOMAINS[type],
            placeholder: m(ORDER_TYPE_PLACEHOLDERS[type]),
            onPick: handlePick,
            onFreeText: (text) => {
              const t = text.trim();
              if (!t) return;
              onSubmit({
                type: type === 'auto' ? 'procedure' : type,
                display: t,
              });
            },
          })}
        </div>
      ) : (
        <>
          <div className="min-w-48 flex-1">
            <Input
              ref={inputRef}
              size="sm"
              value={display}
              onChange={(e) => setDisplay(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submit();
                else if (e.key === 'Escape') onCancel();
              }}
              placeholder={m('e.g. lisinopril 10 mg tablet — 1 po daily')}
              aria-label={m('Order description')}
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={submit}
            disabled={!display.trim()}
            leftIcon={<PlusIcon size={12} />}
            className="h-8"
          >
            {m('Add')}
          </Button>
        </>
      )}
      <Button
        variant="ghost"
        size="sm"
        onClick={onCancel}
        className={renderSearch ? 'h-10' : 'h-8'}
      >
        {m('Done')}
      </Button>
    </div>
  );
}

// =============================================================================
// Assessment
// =============================================================================

/**
 * Visit-specific Assessment (& Plan). One block per assessed problem showing
 * today's assertion; with the plan enabled, orders linked to the problem (via
 * concernId — the durable IndicationLink) render indented under it. Orders
 * without a problem link collect in an unlinked bucket with a one-click link
 * affordance.
 *
 * Controlled component: concerns, items and orders come in via props; every
 * user interaction is reported through callbacks.
 *
 * @example
 * ```tsx
 * <Assessment
 *   concerns={touchedConcerns}
 *   items={assessment}
 *   orders={orders}
 *   onAction={(item, action) => handleAction(item, action)}
 *   onLinkOrder={(order, concernId) => linkOrder(order.orderId, concernId)}
 * />
 * ```
 */
export const Assessment = React.forwardRef<HTMLDivElement, AssessmentProps>(
  (
    {
      concerns,
      items,
      orders = [],
      title = 'Assessment & plan',
      showPlan = true,
      onShowPlanChange,
      onAction,
      rowActions = [
        ...Object.keys(ACTION_META),
        'add-coding',
        'remove',
        'move',
      ] as AssessmentRowAction[],
      orderActions = ['edit', 'remove', 'move'],
      addModes,
      hideSingleAddModeSelector = false,
      addFormLabel = 'Add concern or order',
      addFormStart,
      onRemoveAssessment,
      onAddOrder,
      onAddAssessment,
      assessmentCoding,
      onAddCoding,
      codingOwner,
      onLinkOrder,
      onEditOrderStart,
      onEditOrder,
      onRemoveOrder,
      onReorderItems,
      onReorderOrders,
      renderOrderSearch,
      readOnly = false,
      defaultAddMode = 'auto',
      billableOnly = false,
      className,
      'data-testid': dataTestId,
      ...props
    },
    ref
  ) => {
    const m = useMessages();
    const instanceId = React.useId();
    const [addingFor, setAddingFor] = React.useState<string | null>(null);
    const [codingFor, setCodingFor] = React.useState<string | null>(null);
    const requestedAddModes: readonly AssessmentAddMode[] = addModes ?? [
      'auto',
      'problem',
      'order',
    ];
    const availableAddModes = requestedAddModes.filter((mode) => {
      if (mode === 'problem') return Boolean(onAddAssessment);
      if (mode === 'order') return Boolean(onAddOrder);
      return Boolean(onAddAssessment && onAddOrder);
    });
    const initialAddMode = availableAddModes.includes(defaultAddMode)
      ? defaultAddMode
      : (availableAddModes[0] ?? defaultAddMode);
    const [selectedAddMode, setSelectedAddMode] =
      React.useState<AssessmentAddMode>(initialAddMode);
    const addMode = availableAddModes.includes(selectedAddMode)
      ? selectedAddMode
      : (availableAddModes[0] ?? defaultAddMode);
    /** Free text typed in auto mode — we must ask what it is before adding */
    const [pendingFreeText, setPendingFreeText] = React.useState<string | null>(
      null
    );
    /** Draft in the no-search fallback input of the unified add row */
    const [freeDraft, setFreeDraft] = React.useState('');
    React.useEffect(() => {
      if (addMode !== 'auto') setPendingFreeText(null);
    }, [addMode]);
    /** Shared free-text routing for the search and the fallback input. */
    const handleAddFreeText = (text: string) => {
      if (addMode === 'problem') {
        onAddAssessment?.({ label: text });
      } else if (addMode === 'order') {
        onAddOrder?.(null, {
          type: 'procedure',
          display: text,
        });
      } else {
        setPendingFreeText(text); // auto: we have to ask
      }
    };
    // clears-then-sets so repeated identical messages re-announce
    const [announcement, setAnnouncement] = useLiveAnnouncement();

    // Default the code search to the ambient provider; `false` forces free text.
    const ambientCodeLookup = useCodeLookupConfig();
    const effectiveRenderOrderSearch: RenderOrderSearch | undefined =
      renderOrderSearch === false
        ? undefined
        : (renderOrderSearch ??
          (ambientCodeLookup
            ? contextOrderSearch(ambientCodeLookup)
            : undefined));

    const codingConfig =
      assessmentCoding ?? ambientCodeLookup?.assessmentCoding;
    const whoIndexUrl =
      effectiveRenderOrderSearch && codingConfig?.whoIndexUrl.trim();
    const [preferredPurpose, selectPurpose] = useCodingPurpose(
      whoIndexUrl && !billableOnly ? codingConfig : undefined
    );
    const codingPurpose =
      whoIndexUrl && addMode !== 'order'
        ? billableOnly
          ? 'billing'
          : preferredPurpose
        : undefined;

    const concernById = React.useMemo(
      () => new Map(concerns.map((c) => [c.concernId, c])),
      [concerns]
    );

    const assertionOf = (
      item: AssessmentItem
    ): ConditionAssertion | undefined =>
      concernById
        .get(item.concernId)
        ?.assertions.find((a) => a.id === item.assertionId);

    const unlinkedOrders = orders.filter(
      (o) => !o.concernId || !items.some((i) => i.concernId === o.concernId)
    );

    const toolbarActions = rowActions.filter(
      (action): action is AssessmentToolbarAction =>
        action in ACTION_META &&
        (action === 'add-order'
          ? Boolean(onAddOrder || onAction)
          : Boolean(onAction))
    );
    const showConcernToolbar =
      toolbarActions.length > 0 ||
      (rowActions.includes('remove') && Boolean(onRemoveAssessment));

    const drag = useDragReorder({
      ids: items.map((i) => i.concernId),
      onReorder:
        readOnly || !rowActions.includes('move') || !onReorderItems
          ? undefined
          : (ids) => {
              setAnnouncement(m('Assessment concerns reordered'));
              onReorderItems(ids);
            },
    });

    // ---- Keyboard + menu equivalents for order drag & drop (508) ----
    const problemLabel = React.useCallback(
      (concernId: string) =>
        concernById
          .get(concernId)
          ?.assertions.find((a) =>
            items.some(
              (i) => i.concernId === concernId && i.assertionId === a.id
            )
          )?.text ?? concernId,
      [concernById, items]
    );

    const orderControls: OrderControls | undefined = readOnly
      ? undefined
      : {
          moveWithin:
            orderActions.includes('move') && onReorderOrders
              ? (order, dir) => {
                  const planIds = orders
                    .filter((o) => o.concernId === order.concernId)
                    .map((o) => o.orderId);
                  const i = planIds.indexOf(order.orderId);
                  const target = planIds[i + dir];
                  if (!target) return;
                  onReorderOrders(
                    reorderIds(
                      orders.map((o) => o.orderId),
                      order.orderId,
                      target,
                      dir === 1
                    )
                  );
                  setAnnouncement(
                    m(dir === -1 ? '{name} moved up' : '{name} moved down', {
                      name: order.display,
                    })
                  );
                }
              : undefined,
          moveToProblem:
            orderActions.includes('move') && onLinkOrder
              ? (order, concernId) => {
                  onLinkOrder(order, concernId);
                  setAnnouncement(
                    m('{name} moved to {target}', {
                      name: order.display,
                      target: problemLabel(concernId),
                    })
                  );
                }
              : undefined,
          edit:
            orderActions.includes('edit') && onEditOrder
              ? (order, changes) => {
                  onEditOrder(order, changes);
                  setAnnouncement(
                    m('{name} updated', { name: changes.display })
                  );
                }
              : undefined,
          editStart: orderActions.includes('edit')
            ? onEditOrderStart
            : undefined,
          remove:
            orderActions.includes('remove') && onRemoveOrder
              ? (order) => {
                  onRemoveOrder(order);
                  setAnnouncement(m('{name} removed', { name: order.display }));
                }
              : undefined,
          adjacentProblem: (order, dir) => {
            const i = items.findIndex((it) => it.concernId === order.concernId);
            const adj = items[i + dir];
            return adj
              ? { concernId: adj.concernId, label: problemLabel(adj.concernId) }
              : null;
          },
          targets: items.map((it) => ({
            concernId: it.concernId,
            label: problemLabel(it.concernId),
          })),
        };

    // ---- Order-level drag & drop: reorder within a plan, or move to another
    // problem by dropping on its block (re-link) or between its orders. ----
    const orderDragEnabled =
      !readOnly &&
      orderActions.includes('move') &&
      Boolean(onReorderOrders || onLinkOrder);
    const [draggingOrderId, setDraggingOrderId] = React.useState<string | null>(
      null
    );
    // dragover/drop can fire before the dragstart state update is visible, so
    // the authoritative dragged id lives in a ref (set synchronously)
    const draggingOrderRef = React.useRef<string | null>(null);
    const [orderOver, setOrderOver] = React.useState<OrderDrag['over']>(null);

    const resetOrderDrag = () => {
      draggingOrderRef.current = null;
      setDraggingOrderId(null);
      setOrderOver(null);
    };

    /** Drop `dragged` relative to `target` (another order row). */
    const dropOnOrder = (
      dragged: AssessmentOrder,
      target: AssessmentOrder,
      after: boolean
    ) => {
      if (dragged.concernId !== target.concernId && target.concernId) {
        onLinkOrder?.(dragged, target.concernId); // move to the other problem
        setAnnouncement(
          m('{name} moved to {target}', {
            name: dragged.display,
            target: problemLabel(target.concernId),
          })
        );
      } else {
        setAnnouncement(m('{name} reordered', { name: dragged.display }));
      }
      onReorderOrders?.(
        reorderIds(
          orders.map((o) => o.orderId),
          dragged.orderId,
          target.orderId,
          after
        )
      );
    };

    const orderDrag: OrderDrag = {
      enabled: orderDragEnabled,
      draggingId: draggingOrderId,
      over: orderOver,
      rowProps: (order) =>
        orderDragEnabled
          ? {
              draggable: true,
              onDragStart: (e) => {
                e.stopPropagation(); // don't start a problem-block drag
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', order.orderId);
                draggingOrderRef.current = order.orderId;
                setDraggingOrderId(order.orderId);
              },
              onDragEnd: (e) => {
                e.stopPropagation();
                resetOrderDrag();
              },
              onDragOver: (e) => {
                const dragged = draggingOrderRef.current;
                if (!dragged || dragged === order.orderId) return;
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = 'move';
                const r = e.currentTarget.getBoundingClientRect();
                const after = e.clientY > r.top + r.height / 2;
                setOrderOver({ type: 'order', id: order.orderId, after });
              },
              onDrop: (e) => {
                const draggedId =
                  draggingOrderRef.current ??
                  e.dataTransfer.getData('text/plain');
                const dragged = orders.find((o) => o.orderId === draggedId);
                if (!dragged || dragged.orderId === order.orderId) return;
                e.preventDefault();
                e.stopPropagation();
                const r = e.currentTarget.getBoundingClientRect();
                const after = e.clientY > r.top + r.height / 2;
                dropOnOrder(dragged, order, after);
                resetOrderDrag();
              },
            }
          : {},
    };

    /** Problem blocks double as drop targets for orders (move-to-problem). */
    const blockProps = (
      concernId: string
    ): React.HTMLAttributes<HTMLElement> => {
      const itemProps = drag.rowProps(concernId);
      if (!orderDragEnabled) return itemProps;
      return {
        ...itemProps,
        onDragOver: (e) => {
          const draggingOrder = draggingOrderRef.current;
          if (draggingOrder) {
            const dragged = orders.find((o) => o.orderId === draggingOrder);
            if (dragged?.concernId === concernId) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setOrderOver({ type: 'concern', concernId });
            return;
          }
          itemProps.onDragOver?.(e);
        },
        onDragLeave: (e) => {
          if (draggingOrderRef.current) {
            setOrderOver((prev) =>
              prev?.type === 'concern' && prev.concernId === concernId
                ? null
                : prev
            );
            return;
          }
          itemProps.onDragLeave?.(e);
        },
        onDrop: (e) => {
          // An order drop on the block moves the order to this problem; any
          // other payload (a problem-block drag) falls through to item reorder.
          const payload =
            draggingOrderRef.current ?? e.dataTransfer.getData('text/plain');
          const dragged = orders.find((o) => o.orderId === payload);
          if (dragged) {
            e.preventDefault();
            if (dragged.concernId !== concernId) {
              onLinkOrder?.(dragged, concernId);
              setAnnouncement(
                m('{name} moved to {target}', {
                  name: dragged.display,
                  target: problemLabel(concernId),
                })
              );
            }
            resetOrderDrag();
            return;
          }
          itemProps.onDrop?.(e);
        },
      };
    };

    return (
      <Card
        ref={ref}
        padding="none"
        className={cn('w-full', className)}
        data-testid={dataTestId}
        {...props}
      >
        {title !== null && (
          <CardHeader className="border-border bg-muted/50 flex flex-row items-center justify-between border-b px-4 py-3">
            <h3 className="text-foreground text-sm font-semibold tracking-wide uppercase">
              {m(title)}
            </h3>
            {onShowPlanChange && (
              <Checkbox
                size="sm"
                checked={showPlan}
                onChange={(e) => onShowPlanChange(e.target.checked)}
                label={m('Show plan')}
              />
            )}
          </CardHeader>
        )}

        <CardContent className="space-y-4 px-4 py-4">
          {items.length === 0 && (
            <p className="text-muted-foreground text-sm">
              {m('No problems assessed this visit.')}
            </p>
          )}

          <ol className="space-y-3">
            {items.map((item, index) => {
              const assertion = assertionOf(item);
              if (!assertion) return null;
              const linkedOrders = orders.filter(
                (o) => o.concernId === item.concernId
              );
              const bp = blockProps(item.concernId);
              const canAddCoding =
                !readOnly &&
                Boolean(onAddCoding && whoIndexUrl) &&
                rowActions.includes('add-coding') &&
                !assertion.coding?.some((code) => isProgram(code.system));
              const codingOpen = canAddCoding && codingFor === item.concernId;
              const formOpen = addingFor === item.concernId || codingOpen;
              const addOrderFormId = `${instanceId}-add-order-${item.concernId}`;
              const addCodingFormId = `${instanceId}-add-coding-${item.concernId}`;
              return (
                <li
                  key={item.concernId}
                  data-slot="assessment-problem"
                  data-concern-id={item.concernId}
                  {...bp}
                  // While the add-order form is open the block body must yield
                  // to text selection/editing — the header row (below) stays a
                  // drag handle so the block can still be moved.
                  draggable={drag.enabled && !formOpen}
                  className={cn(
                    'group border-border/60 relative rounded-md border px-3 py-2',
                    drag.enabled &&
                      !formOpen &&
                      'cursor-grab active:cursor-grabbing',
                    dragIndicatorClasses(drag, item.concernId),
                    orderOver?.type === 'concern' &&
                      orderOver.concernId === item.concernId &&
                      'ring-primary-400 bg-primary-50/50 dark:bg-primary-950/50 ring-2'
                  )}
                >
                  <div
                    className={cn(
                      'flex flex-wrap items-center gap-x-2 gap-y-1',
                      drag.enabled &&
                        formOpen &&
                        'cursor-grab active:cursor-grabbing'
                    )}
                    // Header row remains a drag source while the form is open
                    draggable={drag.enabled && formOpen}
                    onDragStart={formOpen ? bp.onDragStart : undefined}
                    onDragEnd={formOpen ? bp.onDragEnd : undefined}
                  >
                    {drag.enabled && (
                      <GripVerticalIcon
                        size={14}
                        aria-hidden
                        className="text-muted-foreground/50 shrink-0"
                      />
                    )}
                    <span className="text-muted-foreground text-sm font-semibold tabular-nums">
                      {index + 1}.
                    </span>
                    <span className="text-foreground font-medium">
                      {assertion.text}
                    </span>
                    {assertion.verificationStatus !== 'confirmed' && (
                      <Badge variant="warning" size="sm">
                        {m(assertion.verificationStatus)}
                      </Badge>
                    )}
                    <CodingChips coding={assertion.coding} />

                    {canAddCoding && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        aria-expanded={Boolean(codingOpen)}
                        aria-controls={addCodingFormId}
                        onClick={() => {
                          setAddingFor(null);
                          setCodingFor(codingOpen ? null : item.concernId);
                        }}
                      >
                        {m('Add coding')}
                      </Button>
                    )}

                    {!readOnly && showConcernToolbar && (
                      <RowActionToolbar
                        label={m('Actions for {name}', {
                          name: assertion.text,
                        })}
                        align="top"
                        className={cn(
                          'pointer-fine:group-has-[[data-order-id]:hover]:pointer-events-none',
                          'pointer-fine:group-has-[[data-order-id]:hover]:opacity-0',
                          'pointer-fine:group-has-[[data-order-id]:focus-within]:pointer-events-none',
                          'pointer-fine:group-has-[[data-order-id]:focus-within]:opacity-0'
                        )}
                      >
                        {toolbarActions.map((action) => {
                          const meta = ACTION_META[action];
                          return (
                            <RowIconButton
                              key={action}
                              label={m(meta.label)}
                              icon={meta.icon}
                              size="sm"
                              expanded={
                                action === 'add-order' && onAddOrder
                                  ? addingFor === item.concernId
                                  : undefined
                              }
                              controls={
                                action === 'add-order' && onAddOrder
                                  ? addOrderFormId
                                  : undefined
                              }
                              onClick={() => {
                                if (action === 'add-order' && onAddOrder) {
                                  setCodingFor(null);
                                  setAddingFor((prev) =>
                                    prev === item.concernId
                                      ? null
                                      : item.concernId
                                  );
                                } else {
                                  onAction?.(item, action);
                                }
                              }}
                            />
                          );
                        })}
                        {rowActions.includes('remove') &&
                          onRemoveAssessment && (
                            <RowIconButton
                              label={m('Remove {name} from assessment', {
                                name: assertion.text,
                              })}
                              icon={TrashIcon}
                              size="sm"
                              onClick={() => {
                                onRemoveAssessment(item);
                                setAnnouncement(
                                  m('{name} removed from assessment', {
                                    name: assertion.text,
                                  })
                                );
                              }}
                            />
                          )}
                      </RowActionToolbar>
                    )}
                  </div>

                  {item.note && (
                    <p className="text-muted-foreground mt-1 ps-6 text-sm">
                      {item.note}
                    </p>
                  )}

                  {codingOpen &&
                    whoIndexUrl &&
                    effectiveRenderOrderSearch &&
                    onAddCoding && (
                      <AddCodingForm
                        key={item.assertionId}
                        id={addCodingFormId}
                        assertion={assertion}
                        owner={codingOwner?.(item)}
                        renderSearch={effectiveRenderOrderSearch}
                        whoIndexUrl={whoIndexUrl}
                        defaultPurpose={preferredPurpose}
                        billableOnly={billableOnly}
                        onPick={(coding) => {
                          onAddCoding(item, coding);
                          setCodingFor(null);
                          setAnnouncement(
                            m('Coding added to {name}', {
                              name: assertion.text,
                            })
                          );
                        }}
                        onCancel={() => setCodingFor(null)}
                      />
                    )}

                  {showPlan && linkedOrders.length > 0 && (
                    <ul
                      aria-label={m('Plan for {name}', {
                        name: assertion.text,
                      })}
                      className="border-border ms-2.5 mt-1.5 border-s ps-4"
                    >
                      {linkedOrders.map((order) => (
                        <OrderRow
                          key={order.orderId}
                          order={order}
                          drag={orderDrag}
                          controls={orderControls}
                        />
                      ))}
                    </ul>
                  )}

                  {!readOnly && onAddOrder && addingFor === item.concernId && (
                    <AddOrderForm
                      id={addOrderFormId}
                      problemText={assertion.text}
                      onSubmit={(order) => {
                        onAddOrder(item, order);
                        setAnnouncement(
                          m('{name} added to {target}', {
                            name: order.display,
                            target: assertion.text,
                          })
                        );
                        setAddingFor(null);
                      }}
                      onCancel={() => setAddingFor(null)}
                      renderSearch={effectiveRenderOrderSearch}
                    />
                  )}
                </li>
              );
            })}
          </ol>

          {/* Unified add row: a dx/program pick adds a concern, anything else
              adds an (unlinked) order — auto-detected from the coding system,
              or forced via the mode dropdown. Free text asks (in auto mode).
              Without a code search, a plain free-text input keeps capture
              available (matching ProblemList's no-catalog fallback). */}
          {!readOnly &&
            availableAddModes.length > 0 &&
            (onAddAssessment || onAddOrder) && (
              <div
                role="form"
                aria-label={m(addFormLabel)}
                className="border-border bg-muted/40 flex flex-col items-stretch gap-2 rounded-md border border-dashed p-2 sm:flex-row sm:flex-wrap sm:items-end"
              >
                {addFormStart}
                {(!hideSingleAddModeSelector ||
                  availableAddModes.length > 1) && (
                  <select
                    aria-label={m('What to add')}
                    data-slot="select-trigger"
                    value={addMode}
                    onChange={(e) => {
                      setSelectedAddMode(e.target.value as typeof addMode);
                      setPendingFreeText(null);
                    }}
                    className={cn(
                      'border-border bg-background text-foreground h-10 rounded-md border px-1.5 text-sm',
                      'focus:ring-ring focus:ring-2 focus:outline-none'
                    )}
                  >
                    {availableAddModes.includes('auto') && (
                      <option value="auto">{m('Add (auto)')}</option>
                    )}
                    {availableAddModes.includes('problem') &&
                      onAddAssessment && (
                        <option value="problem">{m('Add concern')}</option>
                      )}
                    {availableAddModes.includes('order') && onAddOrder && (
                      <option value="order">{m('Add order')}</option>
                    )}
                  </select>
                )}
                {codingPurpose && !billableOnly && (
                  <CodingPurposeSelect
                    value={codingPurpose}
                    onChange={selectPurpose}
                  />
                )}
                <div className="min-w-64 flex-1">
                  {effectiveRenderOrderSearch ? (
                    effectiveRenderOrderSearch({
                      domains:
                        addMode === 'problem'
                          ? ['condition', 'occupational']
                          : addMode === 'order'
                            ? ['med', 'lab', 'procedure', 'vaccine']
                            : undefined, // auto: everything — the pick decides
                      // auto: concerns rank ahead of orders — surveillance
                      // programs first (rare, high-value hits like "dot" or
                      // "hearing"), then diagnoses, then meds/labs/procedures.
                      // concern mode: programs still lead the diagnoses.
                      preferDomains:
                        addMode === 'auto'
                          ? ['occupational', 'condition']
                          : addMode === 'problem'
                            ? ['occupational']
                            : undefined,
                      // assessments code in ICD-10: boost it over SNOMED
                      preferCodetypes:
                        addMode === 'order'
                          ? undefined
                          : [
                              codingPurpose === 'clinical'
                                ? 'ICD10WHO'
                                : 'ICD10',
                            ],
                      billableOnly:
                        addMode !== 'order' &&
                        (billableOnly || codingPurpose === 'billing'),
                      codingPurpose,
                      whoIndexUrl: codingPurpose ? whoIndexUrl : undefined,
                      placeholder: m(
                        addMode === 'problem'
                          ? 'Search diagnoses & programs… (try "chf" or "hearing conservation")'
                          : addMode === 'order'
                            ? 'Search medications, labs, imaging, procedures…'
                            : 'Add concern or order… (a diagnosis or surveillance program becomes a concern; meds, labs & imaging become orders)'
                      ),
                      onPick: (pick) => {
                        const asProblem =
                          addMode === 'problem' ||
                          (addMode === 'auto' &&
                            isConditionCodetype(pick.codetype) &&
                            Boolean(onAddAssessment));
                        if (asProblem) {
                          const diagnosis =
                            codingPurpose && !isProgram(pick.codetype);
                          const coding =
                            diagnosis && diagnosisCoding(pick, codingPurpose);
                          if (diagnosis && !coding) return;
                          onAddAssessment?.({
                            label: pick.label,
                            code: {
                              fullid: pick.fullid,
                              codetype: pick.codetype,
                              fullcode: pick.fullcode,
                              ...(coding && {
                                purpose: coding.purpose,
                                version: coding.version,
                              }),
                            },
                          });
                        } else {
                          onAddOrder?.(null, {
                            type: orderTypeForCodetype(pick.codetype),
                            display: pick.label,
                            code: {
                              fullid: pick.fullid,
                              codetype: pick.codetype,
                              fullcode: pick.fullcode,
                            },
                          });
                        }
                      },
                      onFreeText: handleAddFreeText,
                    })
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        data-slot="input"
                        value={freeDraft}
                        onChange={(e) => setFreeDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && freeDraft.trim()) {
                            handleAddFreeText(freeDraft.trim());
                            setFreeDraft('');
                          }
                        }}
                        placeholder={m('Type a name and press Enter…')}
                        aria-label={m('Add as free text')}
                        className={cn(
                          'border-border bg-background text-foreground placeholder:text-muted-foreground',
                          'h-10 w-full rounded-md border px-2.5 text-sm',
                          'focus:ring-ring focus:ring-2 focus:outline-none'
                        )}
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          handleAddFreeText(freeDraft.trim());
                          setFreeDraft('');
                        }}
                        disabled={!freeDraft.trim()}
                        leftIcon={<PlusIcon size={12} />}
                        className="h-10"
                      >
                        {m('Add')}
                      </Button>
                    </div>
                  )}
                </div>

                {/* Free text in auto mode: ask what it is */}
                {addMode === 'auto' && pendingFreeText !== null && (
                  <div
                    role="group"
                    aria-label={m('Add "{name}" as', { name: pendingFreeText })}
                    className="flex w-full flex-wrap items-center gap-1.5 ps-1"
                  >
                    <span className="text-muted-foreground text-sm">
                      {m('Add')}{' '}
                      <span className="text-foreground font-medium">
                        “{pendingFreeText}”
                      </span>{' '}
                      {m('as:')}
                    </span>
                    {onAddAssessment && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => {
                          onAddAssessment({ label: pendingFreeText });
                          setPendingFreeText(null);
                        }}
                      >
                        {m('Concern')}
                      </Button>
                    )}
                    {onAddOrder && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => {
                          onAddOrder(null, {
                            type: 'procedure',
                            display: pendingFreeText,
                          });
                          setPendingFreeText(null);
                        }}
                      >
                        {m('Order')}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => setPendingFreeText(null)}
                    >
                      {m('Cancel')}
                    </Button>
                  </div>
                )}
              </div>
            )}

          {/* Unlinked orders bucket — only takes space once something is in it */}
          {showPlan && unlinkedOrders.length > 0 && (
            <section
              aria-label={m('Orders not linked to a concern')}
              className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 dark:border-amber-700 dark:bg-amber-950"
            >
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-amber-900 dark:text-amber-200">
                <AlertCircleIcon size={14} />
                {m('Orders not linked to a concern')}
              </h4>
              <ul className="mt-1">
                {unlinkedOrders.map((order) => (
                  // Same row component as linked orders: focusable, Alt+arrow
                  // keyboard moves, and the Move menu (508 parity with drag)
                  <OrderRow
                    key={order.orderId}
                    order={order}
                    drag={orderDrag}
                    controls={orderControls}
                  />
                ))}
              </ul>
            </section>
          )}
        </CardContent>

        {/* Move/reorder announcements for screen readers */}
        <div aria-live="polite" className="sr-only">
          {announcement}
        </div>
      </Card>
    );
  }
);

Assessment.displayName = 'Assessment';

export default Assessment;
