import * as React from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight as ChevronRightIcon } from 'lucide-react';
import { cn } from '../../utils/cn';
import { useClickOutside } from '../../hooks/useClickOutside';
import { isRtl, useDirection } from '../../hooks/useDirection';
import { tabbablesIn } from '../../hooks/useFocusTrap';
import { usePopoverFocus } from '../../hooks/usePopoverFocus';
import {
  useAnchoredPosition,
  type AnchoredPlacement,
  type AnchoredSide,
} from '../../hooks/useAnchoredPosition';
import { Animated, AnimatedPresence } from '../../motion';
import { inputVariants } from '../Input';
import {
  MENU_ITEM,
  menuItemForKey,
  menuItemsIn,
  type TypeAhead,
} from './menuKeys';

export type DropdownPlacement = AnchoredPlacement;

export interface DropdownProps {
  /** The trigger element (usually a button) */
  trigger: React.ReactElement<{
    id?: string;
    onClick?: () => void;
    disabled?: boolean;
    'aria-haspopup'?: string;
    'aria-expanded'?: boolean;
    'aria-controls'?: string;
  }>;
  /** Dropdown content */
  children: React.ReactNode;
  /** Controlled open state */
  open?: boolean;
  /** Callback when open state changes */
  onOpenChange?: (open: boolean) => void;
  /**
   * Placement of the dropdown. On the vertical placements, `-start`/`-end`
   * are logical: they resolve against the trigger's computed direction, so
   * `bottom-start` aligns to the right edge inside a `dir="rtl"` subtree.
   * `left*`/`right*` are physical sides.
   */
  placement?: DropdownPlacement;
  /** Gap between the trigger and the menu, in px (default 8) */
  offset?: number;
  /** Additional class name for the dropdown menu */
  className?: string;
  /** Width of the dropdown menu */
  width?: 'auto' | 'trigger' | number;
  /** Whether the dropdown is disabled */
  disabled?: boolean;
  /** Whether to render a search field at the top of the dropdown */
  searchable?: boolean;
  /** Placeholder text for the search input */
  searchPlaceholder?: string;
  /** Accessible label for the search input */
  searchAriaLabel?: string;
  /** Content to render when no items match the search query */
  searchEmptyState?: React.ReactNode;
  /** Whether dropdown items support multi-select checkboxes */
  multiSelect?: boolean;
  /** Selected item values for controlled multi-select dropdowns */
  selectedValues?: string[];
  /** Initial selected item values for uncontrolled multi-select dropdowns */
  defaultSelectedValues?: string[];
  /** Callback fired when selected values change in multi-select mode */
  onSelectedValuesChange?: (values: string[]) => void;
  /** Whether to render a select-all control for multi-select dropdowns */
  showSelectAll?: boolean;
  /** Label for the select-all control */
  selectAllLabel?: React.ReactNode;
}

/**
 * How long (ms) after the visual viewport resizes a scroll still counts as the
 * on-screen keyboard's: iOS scrolls to keep the focused search field in view
 * as the keyboard opens, and that must not close the menu.
 */
const keyboardScrollWindow = 300;

/**
 * How long (ms) after opening a scroll is still the one that brought the
 * trigger into view: a browser sends scroll events a frame late, so a scroll
 * just before the tap (scrollIntoView, a fling the tap stopped) arrives after.
 */
const openingScrollWindow = 300;

/**
 * Scale origin per resolved side, so the menu grows out of its trigger rather
 * than out of its own middle. Written as whole literal class names because
 * Tailwind's scanner only matches complete strings.
 */
const menuTransformOrigin: Record<AnchoredSide, string> = {
  bottom: 'origin-top',
  top: 'origin-bottom',
  right: 'origin-left',
  left: 'origin-right',
};

/**
 * CSS stand-in used when no motion runtime is active.
 *
 * Note this replaces `animate-in fade-in zoom-in-95 duration-100`, which was
 * dead markup: those are `tailwindcss-animate` utilities and that plugin is not
 * installed, so none of them were ever emitted into the stylesheet. `animate-fade-in`
 * is a real utility from this package's own Tailwind preset.
 */
const DROPDOWN_FALLBACK_ANIMATION = 'animate-fade-in';

interface DropdownContextValue {
  multiSelect: boolean;
  selectedValues: string[];
  toggleSelectedValue: (value: string) => void;
  /**
   * Registers a portaled descendant (submenu panel) with the root dropdown's
   * click-outside detection so clicks inside it don't close the menu.
   * Returns an unregister function.
   */
  registerOutsideRef: (ref: React.RefObject<HTMLElement | null>) => () => void;
}

const DropdownContext = React.createContext<DropdownContextValue | null>(null);

function getNodeText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }

  if (Array.isArray(node)) {
    return node.map(getNodeText).join(' ');
  }

  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return getNodeText(node.props.children);
  }

  return '';
}

function isDropdownElement<P>(
  node: React.ReactNode,
  component: React.JSXElementConstructor<P>
): node is React.ReactElement<P> {
  return React.isValidElement(node) && node.type === component;
}

function hasVisibleDropdownContent(node: React.ReactNode): boolean {
  if (node == null || typeof node === 'boolean') {
    return false;
  }

  if (Array.isArray(node)) {
    return node.some(hasVisibleDropdownContent);
  }

  if (!React.isValidElement<{ children?: React.ReactNode }>(node)) {
    if (typeof node === 'string') {
      return node.trim().length > 0;
    }

    return true;
  }

  if (node.type === React.Fragment) {
    return React.Children.toArray(node.props.children).some(
      hasVisibleDropdownContent
    );
  }

  if (
    node.type === DropdownSeparator ||
    node.type === DropdownLabel ||
    node.type === DropdownHeader
  ) {
    return false;
  }

  if (node.type === DropdownContent) {
    return React.Children.toArray(node.props.children).some(
      hasVisibleDropdownContent
    );
  }

  return true;
}

function normalizeDropdownSiblings(
  children: React.ReactNode[]
): React.ReactNode[] {
  const hasContentBefore = (index: number) => {
    for (let current = index - 1; current >= 0; current -= 1) {
      const child = children[current];

      if (isDropdownElement(child, DropdownSeparator)) {
        return false;
      }

      if (hasVisibleDropdownContent(child)) {
        return true;
      }
    }

    return false;
  };

  const hasContentAfter = (index: number) => {
    for (let current = index + 1; current < children.length; current += 1) {
      const child = children[current];

      if (isDropdownElement(child, DropdownSeparator)) {
        return false;
      }

      if (hasVisibleDropdownContent(child)) {
        return true;
      }
    }

    return false;
  };

  return children.filter((child, index) => {
    if (isDropdownElement(child, DropdownSeparator)) {
      return hasContentBefore(index) && hasContentAfter(index);
    }

    if (isDropdownElement(child, DropdownLabel)) {
      return hasContentAfter(index);
    }

    return true;
  });
}

function filterDropdownChildren(
  children: React.ReactNode,
  query: string
): React.ReactNode[] {
  const normalizedQuery = query.trim().toLowerCase();

  if (!normalizedQuery) {
    return React.Children.toArray(children);
  }

  const filteredChildren = React.Children.toArray(children)
    .map((child) => {
      if (!React.isValidElement<{ children?: React.ReactNode }>(child)) {
        if (typeof child === 'string' || typeof child === 'number') {
          return String(child).toLowerCase().includes(normalizedQuery)
            ? child
            : null;
        }

        return null;
      }

      if (child.type === React.Fragment) {
        const fragmentChildren = filterDropdownChildren(
          child.props.children,
          normalizedQuery
        );

        return fragmentChildren.length > 0
          ? React.cloneElement(child, undefined, fragmentChildren)
          : null;
      }

      if (isDropdownElement(child, DropdownHeader)) {
        return child;
      }

      if (isDropdownElement(child, DropdownItem)) {
        const searchText = [
          getNodeText(child.props.children),
          child.props.searchText,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        return searchText.includes(normalizedQuery) ? child : null;
      }

      if (isDropdownElement(child, DropdownSubmenu)) {
        const searchText = [
          getNodeText(child.props.label),
          child.props.searchText,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        // Keep the whole submenu when its label matches; otherwise filter its
        // items and keep it only when something inside still matches.
        if (searchText.includes(normalizedQuery)) {
          return child;
        }

        const submenuChildren = filterDropdownChildren(
          child.props.children,
          normalizedQuery
        );

        return hasVisibleDropdownContent(submenuChildren)
          ? React.cloneElement(child, undefined, submenuChildren)
          : null;
      }

      if (isDropdownElement(child, DropdownContent)) {
        const contentChildren = filterDropdownChildren(
          child.props.children,
          normalizedQuery
        );

        return hasVisibleDropdownContent(contentChildren)
          ? React.cloneElement(child, undefined, contentChildren)
          : null;
      }

      if (isDropdownElement(child, DropdownSeparator)) {
        return child;
      }

      if (isDropdownElement(child, DropdownLabel)) {
        return child;
      }

      const nestedChildren = child.props.children;

      if (nestedChildren === undefined) {
        return child;
      }

      const filteredNestedChildren = filterDropdownChildren(
        nestedChildren,
        normalizedQuery
      );

      return filteredNestedChildren.length > 0
        ? React.cloneElement(child, undefined, filteredNestedChildren)
        : null;
    })
    .filter((child) => child !== null);

  return normalizeDropdownSiblings(filteredChildren);
}

function getSelectableValues(children: React.ReactNode): string[] {
  return React.Children.toArray(children).flatMap((child) => {
    if (
      !React.isValidElement<{ children?: React.ReactNode; value?: unknown }>(
        child
      )
    ) {
      return [];
    }

    if (child.type === React.Fragment || child.type === DropdownContent) {
      return getSelectableValues(child.props.children);
    }

    if (isDropdownElement(child, DropdownItem)) {
      return typeof child.props.value === 'string' ? [child.props.value] : [];
    }

    return child.props.children !== undefined
      ? getSelectableValues(child.props.children)
      : [];
  });
}

/** The children with fragments replaced by what is in them. */
function flattenFragments(children: React.ReactNode): React.ReactNode[] {
  return React.Children.toArray(children).flatMap((node) => {
    if (
      !React.isValidElement<{ children?: React.ReactNode }>(node) ||
      node.type !== React.Fragment
    )
      return [node];
    return flattenFragments(node.props.children).map((child) =>
      React.isValidElement(child)
        ? React.cloneElement(child, { key: `${node.key}${child.key}` })
        : child
    );
  });
}

/**
 * Groups the items after each `DropdownLabel` or `DropdownHeader` under it. A
 * screen reader in a menu reads only what has focus, so it would skip that text
 * unless it names a group. A label's group ends at the next separator or label.
 */
function groupMenuItems(
  children: React.ReactNode,
  idPrefix: string
): React.ReactNode {
  const nodes = flattenFragments(children);
  const isHeader = (node: React.ReactNode) =>
    isDropdownElement(node, DropdownHeader);
  const isLabel = (node: React.ReactNode) =>
    isDropdownElement(node, DropdownLabel);
  if (!nodes.some((n) => isHeader(n) || isLabel(n))) return children;

  const grouped: React.ReactNode[] = [];
  let index = 0;
  while (index < nodes.length) {
    const node = nodes[index];
    const id = `${idPrefix}-${index}`;
    index += 1;
    if (!isHeader(node) && !isLabel(node)) {
      grouped.push(node);
      continue;
    }
    let end = nodes.length;
    if (isLabel(node)) {
      const next = nodes.findIndex(
        (n, i) =>
          i >= index && (isLabel(n) || isDropdownElement(n, DropdownSeparator))
      );
      if (next !== -1) end = next;
    }
    const heading = node as React.ReactElement<{ id?: string }>;
    const headingId = heading.props.id ?? id;
    grouped.push(React.cloneElement(heading, { id: headingId }));
    if (end > index) {
      grouped.push(
        // `contents`: the group must not change how its items are laid out.
        <div
          key={`${headingId}-group`}
          role="group"
          aria-labelledby={headingId}
          className="contents"
        >
          {groupMenuItems(nodes.slice(index, end), id)}
        </div>
      );
    }
    index = end;
  }
  return grouped;
}

function MenuGroups({ children }: { children: React.ReactNode }) {
  return <>{groupMenuItems(children, React.useId())}</>;
}

/**
 * An accessible dropdown menu component.
 *
 * Opened from the keyboard (Enter, Space or an arrow key on the trigger), it
 * moves focus to an item; opened with the mouse, it leaves focus alone. Arrow
 * keys, Home, End and letters move between items. Escape closes it and returns
 * focus to the trigger. Tab closes it and carries on from the trigger, after
 * any fields in it.
 *
 * @example
 * ```tsx
 * <Dropdown
 *   trigger={<Button>Options</Button>}
 * >
 *   <DropdownItem onClick={() => console.log('Edit')}>Edit</DropdownItem>
 *   <DropdownItem onClick={() => console.log('Delete')} variant="danger">Delete</DropdownItem>
 * </Dropdown>
 * ```
 */
function Dropdown({
  trigger,
  children,
  open: controlledOpen,
  onOpenChange,
  placement = 'bottom-start',
  offset = 8,
  className,
  width = 'auto',
  disabled = false,
  searchable = false,
  searchPlaceholder = 'Search...',
  searchAriaLabel = 'Search dropdown items',
  searchEmptyState = 'No results found',
  multiSelect = false,
  selectedValues: controlledSelectedValues,
  defaultSelectedValues = [],
  onSelectedValuesChange,
  showSelectAll = false,
  selectAllLabel = 'Select all',
}: DropdownProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const [uncontrolledSelectedValues, setUncontrolledSelectedValues] =
    React.useState(defaultSelectedValues);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [extraOutsideRefs, setExtraOutsideRefs] = React.useState<
    ReadonlyArray<React.RefObject<HTMLElement | null>>
  >([]);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const menuId = React.useId();
  const generatedTriggerId = React.useId();
  const triggerId = trigger.props.id ?? generatedTriggerId;
  // The item to focus on open, set by the key that opened the menu.
  const openAtRef = React.useRef<'first' | 'last' | null>(null);
  const typeAheadRef = React.useRef<TypeAhead>({ text: '', at: 0 });

  const isControlled = controlledOpen !== undefined;
  const isSelectedValuesControlled = controlledSelectedValues !== undefined;
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen;
  const selectedValues = isSelectedValuesControlled
    ? controlledSelectedValues
    : uncontrolledSelectedValues;

  const setOpen = React.useCallback(
    (value: boolean) => {
      if (!isControlled) {
        setUncontrolledOpen(value);
      }
      onOpenChange?.(value);
    },
    [isControlled, onOpenChange]
  );

  const handleToggle = React.useCallback(
    (event?: React.MouseEvent) => {
      if (!disabled) {
        // Enter and Space click with detail 0.
        openAtRef.current = event?.detail === 0 ? 'first' : null;
        setOpen(!isOpen);
      }
    },
    [disabled, isOpen, setOpen]
  );

  const handleClose = React.useCallback(() => {
    setOpen(false);
  }, [setOpen]);

  const setSelectedValues = React.useCallback(
    (values: string[]) => {
      if (!isSelectedValuesControlled) {
        setUncontrolledSelectedValues(values);
      }
      onSelectedValuesChange?.(values);
    },
    [isSelectedValuesControlled, onSelectedValuesChange]
  );

  const toggleSelectedValue = React.useCallback(
    (value: string) => {
      if (!multiSelect) {
        return;
      }

      setSelectedValues(
        selectedValues.includes(value)
          ? selectedValues.filter((selectedValue) => selectedValue !== value)
          : [...selectedValues, value]
      );
    },
    [multiSelect, selectedValues, setSelectedValues]
  );

  const registerOutsideRef = React.useCallback(
    (ref: React.RefObject<HTMLElement | null>) => {
      setExtraOutsideRefs((prev) => [...prev, ref]);
      return () => setExtraOutsideRefs((prev) => prev.filter((r) => r !== ref));
    },
    []
  );

  const dropdownContext = React.useMemo<DropdownContextValue>(
    () => ({
      multiSelect,
      selectedValues,
      toggleSelectedValue,
      registerOutsideRef,
    }),
    [multiSelect, selectedValues, toggleSelectedValue, registerOutsideRef]
  );

  // The trigger's computed direction, not the document's: a dropdown inside
  // a local `dir` island must position and render to the island's direction.
  // Resolved from the trigger's own DOM node (the wrapper's only rendered
  // child), not the wrapper, so a `dir` set directly on the trigger element
  // is honored too. Lazy getter so a re-rendered trigger node never goes
  // stale. Reactive (not sampled at open) so an open menu tracks live flips.
  const triggerDomRef = React.useMemo(
    () => ({
      get current() {
        return (
          (containerRef.current?.firstElementChild as HTMLElement | null) ??
          containerRef.current
        );
      },
    }),
    []
  );
  const direction = useDirection(triggerDomRef);

  // `-start`/`-end` on the vertical placements are logical. The positioning
  // hook is deliberately physical (`-start` = left edge), so map here using
  // the resolved direction. Horizontal (`left*`/`right*`) placements keep
  // their suffix: there it means top/bottom alignment, which direction
  // never flips.
  const resolvedPlacement = React.useMemo<DropdownPlacement>(() => {
    if (
      direction !== 'rtl' ||
      placement.startsWith('left') ||
      placement.startsWith('right')
    ) {
      return placement;
    }
    if (placement.endsWith('-start')) {
      return placement.replace('-start', '-end') as DropdownPlacement;
    }
    if (placement.endsWith('-end')) {
      return placement.replace('-end', '-start') as DropdownPlacement;
    }
    return placement;
  }, [direction, placement]);

  // Portal + fixed positioning so the menu escapes overflow-hidden ancestors.
  const { anchorRef, floatingRef, style, actualSide, update } =
    useAnchoredPosition<HTMLDivElement, HTMLDivElement>({
      open: isOpen,
      placement: resolvedPlacement,
      offset,
      matchMinWidth: width === 'trigger',
    });

  // A live dir flip mirrors the page layout, which can move the trigger
  // without resizing it — invisible to the hook's scroll/resize/
  // ResizeObserver reposition triggers, and to its placement dependency when
  // the resolved placement is unchanged (`bottom`, `top`, `left*`, `right*`).
  // Reposition explicitly. Redundant with the placement-change reposition on
  // `-start`/`-end` swaps, but update() is idempotent.
  React.useEffect(() => {
    if (isOpen) update();
  }, [direction, isOpen, update]);

  const outsideRefs = React.useMemo(
    () => [containerRef, floatingRef, ...extraOutsideRefs],
    [floatingRef, extraOutsideRefs]
  );
  useClickOutside(outsideRefs, handleClose, isOpen);

  // The trigger element itself, or the control inside a wrapper around it.
  const triggerFocusRef = React.useMemo(
    () => ({
      get current() {
        const element = triggerDomRef.current;
        if (!element || element.tabIndex >= 0) return element;
        return tabbablesIn(element)[0] ?? element;
      },
    }),
    [triggerDomRef]
  );
  usePopoverFocus({
    open: isOpen,
    onClose: handleClose,
    triggerRef: triggerFocusRef,
    popoverRef: floatingRef,
    nestedRefs: extraOutsideRefs,
    initialFocus: () => {
      const openAt = openAtRef.current;
      openAtRef.current = null;
      return searchable ? searchInputRef : openAt;
    },
    tabBehavior: 'close',
    // useClickOutside above does.
    closeOnPressOutside: false,
  });

  // Keys on the trigger. The menu's keys come here too, through the portal.
  const handleTriggerKeyDown = (event: React.KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      !containerRef.current?.contains(target) ||
      target.closest('input, textarea, select, [contenteditable="true"]')
    )
      return;
    const openAt = { ArrowDown: 'first', ArrowUp: 'last' }[event.key] as
      | 'first'
      | 'last'
      | undefined;
    if (isOpen) {
      // Opened with the mouse, so focus is still here. The menu comes next.
      const isTab = event.key === 'Tab' && !event.shiftKey;
      if (!openAt && !isTab) return;
      const items = isTab ? [] : menuItemsIn(menuRef.current);
      const stops =
        items.length > 0 || !floatingRef.current
          ? items
          : tabbablesIn(floatingRef.current);
      const next = stops.at(openAt === 'last' ? -1 : 0);
      if (!next) return;
      next.focus();
    } else {
      if (
        !openAt ||
        disabled ||
        target !== triggerFocusRef.current ||
        target.getAttribute('aria-disabled') === 'true'
      )
        return;
      openAtRef.current = openAt;
      setOpen(true);
    }
    event.preventDefault();
    event.stopPropagation();
  };

  // Submenus' keys come here too, through their portals.
  const handleMenuKeyDown = (event: React.KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const target = event.target as HTMLElement;
    let next: HTMLElement | undefined;
    if (target === searchInputRef.current) {
      if (event.key === 'ArrowDown') next = menuItemsIn(menuRef.current)[0];
    } else if (target.matches(MENU_ITEM)) {
      next = menuItemForKey(event.key, target, typeAheadRef.current);
    }
    if (!next) return;
    event.preventDefault();
    // Handled, so a list or toolbar around the trigger must not move too.
    event.stopPropagation();
    next.focus();
  };

  // Scrolling what holds the trigger (a thread, a list) closes the menu: it's
  // fixed to the screen, so it would float on over whatever scrolled under.
  // Scrolling inside the menu or a submenu leaves it open, as do the scroll
  // that arrives just after opening (openingScrollWindow) and the one iOS
  // makes as the keyboard opens for the search field — told apart by the
  // visual viewport resizing just before (a searchable menu focuses its field
  // on open, so focus alone can't tell it).
  React.useEffect(() => {
    if (!isOpen) return;
    const openedAt = Date.now();
    const inMenu = (node: Node | null) =>
      !!node && outsideRefs.some((ref) => ref.current?.contains(node));
    let viewportResizedAt = -Infinity;
    const onViewportResize = () => {
      viewportResizedAt = Date.now();
    };
    const onScroll = (event: Event) => {
      const target = event.target;
      const trigger = containerRef.current;
      if (!(target instanceof Element) || !trigger) return;
      if (!target.contains(trigger) || inMenu(target)) return;
      if (Date.now() - openedAt < openingScrollWindow) return;
      if (Date.now() - viewportResizedAt < keyboardScrollWindow) return;
      handleClose();
    };
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', onViewportResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      viewport?.removeEventListener('resize', onViewportResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [isOpen, outsideRefs, handleClose]);

  React.useEffect(() => {
    if (!isOpen) setSearchQuery('');
  }, [isOpen]);

  // Clone trigger to add event handlers
  const triggerElement = React.cloneElement(trigger, {
    id: triggerId,
    onClick: handleToggle,
    'aria-haspopup': 'menu',
    'aria-expanded': isOpen,
    'aria-controls': isOpen ? menuId : undefined,
    disabled: disabled || trigger.props.disabled,
  });

  const widthStyle = typeof width === 'number' ? { width: `${width}px` } : {};

  const filteredChildren = React.useMemo(
    () => filterDropdownChildren(children, searchQuery),
    [children, searchQuery]
  );
  const visibleSelectableValues = React.useMemo(
    () => getSelectableValues(searchable ? filteredChildren : children),
    [children, filteredChildren, searchable]
  );
  const hasSearchResults = React.useMemo(
    () => hasVisibleDropdownContent(filteredChildren),
    [filteredChildren]
  );
  const allVisibleSelected =
    visibleSelectableValues.length > 0 &&
    visibleSelectableValues.every((value) => selectedValues.includes(value));
  const someVisibleSelected = visibleSelectableValues.some((value) =>
    selectedValues.includes(value)
  );

  const handleSelectAll = React.useCallback(() => {
    if (!multiSelect || visibleSelectableValues.length === 0) {
      return;
    }

    const visibleValueSet = new Set(visibleSelectableValues);

    setSelectedValues(
      allVisibleSelected
        ? selectedValues.filter((value) => !visibleValueSet.has(value))
        : Array.from(new Set([...selectedValues, ...visibleSelectableValues]))
    );
  }, [
    allVisibleSelected,
    multiSelect,
    selectedValues,
    setSelectedValues,
    visibleSelectableValues,
  ]);

  return (
    <DropdownContext.Provider value={dropdownContext}>
      {/* Only listens: the trigger inside is the control. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        ref={(node) => {
          containerRef.current = node;
          anchorRef.current = node;
        }}
        className="relative inline-flex"
        onKeyDown={handleTriggerKeyDown}
      >
        {triggerElement}
        {typeof document !== 'undefined' &&
          createPortal(
            <AnimatedPresence>
              {isOpen && (
                <Animated
                  key="dropdown-menu"
                  ref={floatingRef as React.Ref<HTMLElement>}
                  preset="menu"
                  mode="presence"
                  // Post-flip side, not the requested `placement`: a menu that
                  // flipped for want of room has to animate from where it
                  // actually landed.
                  custom={actualSide}
                  style={{ ...style, ...widthStyle }}
                  // The panel portals to <body>, escaping any local `dir`
                  // island around the trigger — carry the direction along.
                  dir={direction}
                  data-slot="dropdown-menu"
                  className={cn(
                    'flex min-w-[12rem] flex-col overflow-hidden',
                    'rounded-xl border border-neutral-200 bg-white shadow-lg',
                    'dark:border-neutral-700 dark:bg-neutral-800',
                    // Anchors the scale to the trigger. Static per side and never
                    // animated, so CSS owns it rather than the preset.
                    menuTransformOrigin[actualSide],
                    className
                  )}
                  fallbackClassName={DROPDOWN_FALLBACK_ANIMATION}
                  onKeyDown={handleMenuKeyDown}
                >
                  {searchable && (
                    <div
                      className="shrink-0 border-b border-neutral-200 p-2 dark:border-neutral-700"
                      data-slot="dropdown-search"
                    >
                      <input
                        ref={searchInputRef}
                        type="search"
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                        placeholder={searchPlaceholder}
                        aria-label={searchAriaLabel}
                        aria-controls={menuId}
                        aria-autocomplete="list"
                        data-slot="dropdown-search-input"
                        className={cn(
                          inputVariants({ size: 'sm' }),
                          'text-sm',
                          'dark:border-neutral-600 dark:bg-neutral-700 dark:text-neutral-100'
                        )}
                      />
                    </div>
                  )}
                  <div
                    ref={menuRef}
                    id={menuId}
                    role="menu"
                    aria-labelledby={triggerId}
                    className="min-h-0 overflow-y-auto"
                  >
                    {multiSelect &&
                      showSelectAll &&
                      visibleSelectableValues.length > 0 && (
                        <>
                          <div className="p-2" data-slot="dropdown-select-all">
                            <DropdownItem
                              checked={allVisibleSelected}
                              indeterminate={
                                !allVisibleSelected && someVisibleSelected
                              }
                              onClick={handleSelectAll}
                            >
                              {selectAllLabel}
                            </DropdownItem>
                          </div>
                          <DropdownSeparator />
                        </>
                      )}
                    {searchable ? (
                      hasSearchResults ? (
                        <MenuGroups>{filteredChildren}</MenuGroups>
                      ) : (
                        <div
                          className="text-muted-foreground px-3 py-4 text-center text-sm"
                          data-slot="dropdown-empty"
                        >
                          {searchEmptyState}
                        </div>
                      )
                    ) : (
                      <MenuGroups>{children}</MenuGroups>
                    )}
                  </div>
                </Animated>
              )}
            </AnimatedPresence>,
            document.body
          )}
      </div>
    </DropdownContext.Provider>
  );
}

Dropdown.displayName = 'Dropdown';

// ============================================================================
// Dropdown Header Component
// ============================================================================

export interface DropdownHeaderProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  'title'
> {
  /** Avatar element or image */
  avatar?: React.ReactNode;
  /** Primary text (e.g., user name) */
  title: React.ReactNode;
  /** Secondary text (e.g., email) */
  subtitle?: React.ReactNode;
}

/**
 * A header section for dropdown menus, typically used for user info.
 *
 * @example
 * ```tsx
 * <DropdownHeader
 *   avatar={<Avatar name="John Doe" />}
 *   title="John Doe"
 *   subtitle="john@example.com"
 * />
 * ```
 */
const DropdownHeader = React.forwardRef<HTMLDivElement, DropdownHeaderProps>(
  ({ className, avatar, title, subtitle, children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        data-slot="dropdown-header"
        className={cn(
          'border-b border-neutral-200 p-4 dark:border-neutral-700',
          className
        )}
        {...props}
      >
        <div
          className="flex items-center gap-3"
          data-slot="dropdown-header-row"
        >
          {avatar}
          <div className="min-w-0 flex-1">
            <p
              className="truncate text-sm font-semibold text-neutral-900 dark:text-white"
              data-slot="dropdown-header-title"
            >
              {title}
            </p>
            {subtitle && (
              <p
                className="text-muted-foreground truncate text-xs"
                data-slot="dropdown-header-subtitle"
              >
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {children}
      </div>
    );
  }
);

DropdownHeader.displayName = 'DropdownHeader';

// ============================================================================
// Dropdown Content Component
// ============================================================================

export type DropdownContentProps = React.HTMLAttributes<HTMLDivElement>;

/**
 * A container for dropdown menu items with proper padding.
 */
const DropdownContent = React.forwardRef<HTMLDivElement, DropdownContentProps>(
  ({ className, children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        data-slot="dropdown-content"
        className={cn('p-2', className)}
        {...props}
      >
        <MenuGroups>{children}</MenuGroups>
      </div>
    );
  }
);

DropdownContent.displayName = 'DropdownContent';

// ============================================================================
// Dropdown Item Component
// ============================================================================

export interface DropdownItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Icon to display before the label */
  icon?: React.ReactNode;
  /** Danger variant for destructive actions */
  variant?: 'default' | 'danger';
  /** Optional text used when filtering searchable dropdown items */
  searchText?: string;
  /** Checked state for multi-select items */
  checked?: boolean;
  /** Indeterminate state for multi-select items */
  indeterminate?: boolean;
  /** Callback fired when a multi-select item changes */
  onCheckedChange?: (checked: boolean) => void;
}

function DropdownItemCheckbox({
  checked,
  indeterminate = false,
}: {
  checked: boolean;
  indeterminate?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      data-slot="dropdown-checkbox"
      className={cn(
        'flex h-4 w-4 shrink-0 items-center justify-center rounded border-2 transition-colors duration-150',
        checked || indeterminate
          ? 'border-primary-500 bg-primary-800 text-white'
          : 'border-input bg-background text-transparent'
      )}
    >
      {indeterminate ? (
        <svg
          aria-hidden="true"
          className="h-3 w-3"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 16 16"
          fill="none"
        >
          <path
            d="M4 8h8"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg
          aria-hidden="true"
          className="h-3 w-3"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 16 16"
          fill="none"
        >
          <path
            d="M3.5 8.5 6.5 11.5 12.5 4.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  );
}

/**
 * An item within a Dropdown menu.
 */
const DropdownItem = React.forwardRef<HTMLButtonElement, DropdownItemProps>(
  (
    {
      className,
      icon,
      variant = 'default',
      children,
      searchText,
      checked,
      indeterminate = false,
      onCheckedChange,
      onClick,
      value,
      disabled,
      ...props
    },
    ref
  ) => {
    const dropdownContext = React.useContext(DropdownContext);
    const itemValue = typeof value === 'string' ? value : undefined;
    const contextSelectedValues = dropdownContext?.selectedValues ?? [];
    const isMultiSelectItem =
      (dropdownContext?.multiSelect === true && itemValue !== undefined) ||
      checked !== undefined ||
      indeterminate;
    const isChecked =
      checked ??
      (isMultiSelectItem
        ? itemValue !== undefined && contextSelectedValues.includes(itemValue)
        : false);

    const handleClick = React.useCallback(
      (event: React.MouseEvent<HTMLButtonElement>) => {
        if (
          dropdownContext &&
          isMultiSelectItem &&
          itemValue !== undefined &&
          !disabled
        ) {
          dropdownContext.toggleSelectedValue(itemValue);
          onCheckedChange?.(!isChecked);
        }

        onClick?.(event);
      },
      [
        disabled,
        dropdownContext,
        isChecked,
        isMultiSelectItem,
        itemValue,
        onCheckedChange,
        onClick,
      ]
    );

    return (
      <button
        ref={ref}
        type="button"
        role={isMultiSelectItem ? 'menuitemcheckbox' : 'menuitem'}
        aria-checked={
          isMultiSelectItem ? (indeterminate ? 'mixed' : isChecked) : undefined
        }
        disabled={disabled}
        data-slot="dropdown-item"
        className={cn(
          'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm',
          'transition-colors duration-150',
          'focus:outline-none',
          'focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-inset',
          variant === 'default' && [
            'text-neutral-700 dark:text-neutral-300',
            'hover:bg-neutral-100 dark:hover:bg-neutral-700',
            'focus:bg-neutral-100 dark:focus:bg-neutral-700',
          ],
          variant === 'danger' && [
            'text-red-600 dark:text-red-400',
            'hover:bg-red-50 dark:hover:bg-red-900/20',
            'focus:bg-red-50 dark:focus:bg-red-900/20',
          ],
          className
        )}
        data-search-text={searchText}
        onClick={handleClick}
        value={value}
        {...props}
      >
        {isMultiSelectItem && (
          <DropdownItemCheckbox
            checked={isChecked}
            indeterminate={indeterminate}
          />
        )}
        {icon && (
          <span className="h-4 w-4 shrink-0" data-slot="dropdown-item-icon">
            {icon}
          </span>
        )}
        <span className="font-medium" data-slot="dropdown-item-label">
          {children}
        </span>
      </button>
    );
  }
);

DropdownItem.displayName = 'DropdownItem';

// ============================================================================
// Dropdown Submenu Component
// ============================================================================

export interface DropdownSubmenuProps {
  /** The parent item's label */
  label: React.ReactNode;
  /** Icon to display before the label */
  icon?: React.ReactNode;
  /** Whether the submenu trigger is disabled */
  disabled?: boolean;
  /** Optional text used when filtering searchable dropdown items */
  searchText?: string;
  /** Additional class name for the submenu trigger item */
  className?: string;
  /** Submenu items */
  children: React.ReactNode;
}

/** Delay before a hover-opened submenu closes, allowing diagonal travel. */
const submenuCloseDelay = 150;

/**
 * A dropdown item that opens a nested flyout menu.
 *
 * Opens on hover or click, and from the keyboard via Enter/Space or the
 * arrow toward the inline-end (ArrowRight in LTR, ArrowLeft in RTL); the
 * opposite arrow or Escape closes just the submenu (Escape is stopped so the
 * root menu stays open) and returns focus to the trigger.
 *
 * @example
 * ```tsx
 * <Dropdown trigger={<Button>Options</Button>}>
 *   <DropdownItem onClick={copy}>Copy</DropdownItem>
 *   <DropdownSubmenu label="Copy as">
 *     <DropdownItem onClick={copyMarkdown}>Markdown</DropdownItem>
 *     <DropdownItem onClick={copyPlain}>Plain text</DropdownItem>
 *   </DropdownSubmenu>
 * </Dropdown>
 * ```
 */
function DropdownSubmenu({
  label,
  icon,
  disabled = false,
  className,
  children,
}: DropdownSubmenuProps) {
  const [open, setOpen] = React.useState(false);
  // The flyout opens toward the inline-end — physical left under RTL — so
  // the panel side matches the open key and the flipped chevron. Resolved
  // from the trigger (not the document) so local `dir` islands are honored,
  // and reactive so an open flyout tracks live dir flips.
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const direction = useDirection(triggerRef);
  const rtl = direction === 'rtl';
  const menuId = React.useId();
  const triggerId = React.useId();
  const dropdownContext = React.useContext(DropdownContext);
  const closeTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );

  const { anchorRef, floatingRef, style, actualSide } = useAnchoredPosition<
    HTMLButtonElement,
    HTMLDivElement
  >({ open, placement: rtl ? 'left-start' : 'right-start', offset: 4 });

  // Let the root dropdown treat clicks inside the portaled flyout as "inside"
  // so they don't dismiss the whole menu. Layout effect so the registration
  // flushes before the browser can deliver the next mousedown/touchstart —
  // a passive effect could lose a fast open-then-click race.
  const registerOutsideRef = dropdownContext?.registerOutsideRef;
  React.useLayoutEffect(() => {
    if (!open || !registerOutsideRef) return;
    return registerOutsideRef(floatingRef);
  }, [open, registerOutsideRef, floatingRef]);

  React.useEffect(() => () => clearTimeout(closeTimer.current), []);

  const cancelClose = () => clearTimeout(closeTimer.current);
  const openNow = () => {
    if (disabled) return;
    cancelClose();
    setOpen(true);
  };
  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = setTimeout(() => setOpen(false), submenuCloseDelay);
  };
  const closeAndRefocus = () => {
    cancelClose();
    setOpen(false);
    anchorRef.current?.focus();
  };

  const focusFirstItem = () => {
    // The flyout positions in a layout effect; wait a frame so it's measurable
    // and visible before moving focus.
    requestAnimationFrame(() => {
      menuItemsIn(floatingRef.current)[0]?.focus();
    });
  };

  return (
    <>
      <button
        ref={(node) => {
          anchorRef.current = node;
          triggerRef.current = node;
        }}
        id={triggerId}
        type="button"
        role="menuitem"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-slot="dropdown-submenu-trigger"
        className={cn(
          'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm',
          'transition-colors duration-150',
          'focus:outline-none',
          'focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-inset',
          'text-neutral-700 dark:text-neutral-300',
          'hover:bg-neutral-100 dark:hover:bg-neutral-700',
          'focus:bg-neutral-100 dark:focus:bg-neutral-700',
          open && 'bg-neutral-100 dark:bg-neutral-700',
          className
        )}
        onPointerEnter={(event) => {
          // Hover-open is a mouse affordance; touch taps go through onClick so
          // the flyout doesn't open-then-toggle on the same tap.
          if (event.pointerType === 'mouse') openNow();
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') scheduleClose();
        }}
        onClick={(event) => {
          openNow();
          // Keyboard activation (Enter/Space fire click with detail 0) moves
          // focus into the flyout; pointer clicks leave focus on the trigger.
          if (event.detail === 0) focusFirstItem();
        }}
        onKeyDown={(event) => {
          // The submenu opens toward the inline-end and its chevron flips
          // under RTL, so the open/close arrows are visual and invert too.
          const rtl = isRtl(event.currentTarget);
          const openKey = rtl ? 'ArrowLeft' : 'ArrowRight';
          const closeKey = rtl ? 'ArrowRight' : 'ArrowLeft';
          if (event.key === openKey) {
            event.preventDefault();
            openNow();
            focusFirstItem();
          } else if (
            open &&
            (event.key === closeKey || event.key === 'Escape')
          ) {
            event.preventDefault();
            // Keep the root menu open: stop Escape before it reaches the
            // document-level listener that closes the whole dropdown.
            event.stopPropagation();
            closeAndRefocus();
          }
        }}
      >
        {icon && (
          <span className="h-4 w-4 shrink-0" data-slot="dropdown-item-icon">
            {icon}
          </span>
        )}
        <span className="flex-1 font-medium" data-slot="dropdown-item-label">
          {label}
        </span>
        <ChevronRightIcon
          size={16}
          aria-hidden="true"
          className="shrink-0 text-neutral-400 rtl:-scale-x-100"
        />
      </button>
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatedPresence>
            {open && (
              <Animated
                key="dropdown-submenu"
                ref={floatingRef}
                style={style}
                preset="menu"
                mode="presence"
                // A submenu opens to the side and flips when it runs out of
                // room, so it has to animate from the side it actually landed
                // on — same contract as the root menu.
                custom={actualSide}
                // Portaled to <body>, so the trigger's local direction does
                // not inherit — carry it along (same as the root menu).
                dir={direction}
                id={menuId}
                role="menu"
                aria-labelledby={triggerId}
                // Programmatically focusable (a11y: interactive role); focus
                // lands on the menu items themselves.
                tabIndex={-1}
                data-slot="dropdown-submenu"
                className={cn(
                  // min() keeps the preferred width from beating the hook's
                  // maxWidth viewport clamp on very narrow screens.
                  'flex min-w-[min(10rem,calc(100vw-1rem))] flex-col overflow-hidden',
                  'rounded-xl border border-neutral-200 bg-white shadow-lg',
                  'dark:border-neutral-700 dark:bg-neutral-800',
                  // Anchors the scale to the trigger, as on the root menu.
                  menuTransformOrigin[actualSide]
                )}
                fallbackClassName={DROPDOWN_FALLBACK_ANIMATION}
                onPointerEnter={cancelClose}
                onPointerLeave={(event) => {
                  if (event.pointerType === 'mouse') scheduleClose();
                }}
                onKeyDown={(event) => {
                  // The panel is portaled to document.body, so computing the
                  // direction from event.currentTarget would miss a local dir
                  // override around the dropdown — reuse the direction sampled
                  // from the in-place trigger when the flyout opened.
                  const closeKey = rtl ? 'ArrowRight' : 'ArrowLeft';
                  if (event.key === closeKey || event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    closeAndRefocus();
                  }
                }}
              >
                <div className="min-h-0 overflow-y-auto">
                  <MenuGroups>{children}</MenuGroups>
                </div>
              </Animated>
            )}
          </AnimatedPresence>,
          document.body
        )}
    </>
  );
}

DropdownSubmenu.displayName = 'DropdownSubmenu';

// ============================================================================
// Dropdown Separator Component
// ============================================================================

/**
 * A separator between dropdown items.
 */
function DropdownSeparator({ className }: { className?: string }) {
  return (
    <hr
      data-slot="dropdown-separator"
      className={cn(
        'border-t border-neutral-200 dark:border-neutral-700',
        className
      )}
    />
  );
}

DropdownSeparator.displayName = 'DropdownSeparator';

// ============================================================================
// Dropdown Label Component
// ============================================================================

/**
 * A label/header for a group of dropdown items.
 */
function DropdownLabel({
  id,
  className,
  children,
}: {
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      id={id}
      data-slot="dropdown-label"
      className={cn(
        'px-3 py-1.5 text-xs font-semibold tracking-wider uppercase',
        'text-muted-foreground',
        className
      )}
    >
      {children}
    </div>
  );
}

DropdownLabel.displayName = 'DropdownLabel';

export {
  Dropdown,
  DropdownHeader,
  DropdownContent,
  DropdownItem,
  DropdownSubmenu,
  DropdownSeparator,
  DropdownLabel,
};
