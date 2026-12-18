import * as React from 'react';
import { PanelRightClose, PanelRightOpen, X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { canClaimInert, claimInert, releaseInert } from '../../utils/inert';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { Button } from '../Button';
import { ResizeHandle } from '../ResizeHandle/ResizeHandle';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../Tabs';

export interface SidePanelTab {
  /** Stable id; may contain any characters (file paths, URLs). */
  id: string;
  label: string;
  icon?: React.ReactNode;
  /** Host-rendered content. Stays mounted while the tab is open. */
  content: React.ReactNode;
  /** Shows a close button and enables Delete / Backspace. Default `true`. */
  closable?: boolean;
  /** Rendered in the panel header while this tab is active. */
  actions?: React.ReactNode;
}

export interface SidePanelLabels {
  /** Accessible name of the `<aside>`. */
  region: string;
  /** Accessible name of the tab list. */
  tabList: string;
  /** Accessible name of the toggle button while the panel is open. */
  hide: string;
  /** Accessible name of the toggle button while the panel is collapsed. */
  show: string;
  /** Accessible name of a tab's close button. */
  close: (tabLabel: string) => string;
  /** Accessible name of the resize separator. */
  resize: string;
}

export const defaultSidePanelLabels: SidePanelLabels = {
  region: 'Side panel',
  tabList: 'Open items',
  hide: 'Hide panel',
  show: 'Show panel',
  close: (tabLabel) => `Close ${tabLabel}`,
  resize: 'Resize panel',
};

export interface SidePanelProps extends Omit<
  React.HTMLAttributes<HTMLElement>,
  'children' | 'title'
> {
  tabs: SidePanelTab[];
  /** Controlled active tab; falls back to the first tab when undefined or unknown. */
  activeTabId?: string;
  onActiveTabChange: (id: string) => void;
  /** The panel never removes tabs itself; the host updates `tabs`. */
  onTabClose?: (id: string) => void;
  /**
   * Controlled visibility. A closed panel collapses to a rail holding only the
   * toggle button; its tabs and content stay mounted.
   */
  open: boolean;
  /** The toggle button calls `onOpenChange(!open)`. */
  onOpenChange: (open: boolean) => void;
  /** Controlled width in px; uncontrolled when undefined. */
  width?: number;
  defaultWidth?: number;
  minWidth?: number;
  maxWidth?: number;
  /** Called with the final clamped width after a drag ends or a key press. */
  onWidthChange?: (width: number) => void;
  /** Panel-level header actions, rendered before the toggle button. */
  actions?: React.ReactNode;
  /** Shown when `tabs` is empty. */
  empty?: React.ReactNode;
  labels?: Partial<SidePanelLabels>;
}

/** Tailwind's `md`: from here the panel is an in-flow column, not an overlay. */
const IN_FLOW_QUERY = '(min-width: 768px)';

/** Width (px) the host's primary content keeps beside an in-flow panel. */
const MIN_PRIMARY_WIDTH = 320;

/**
 * DOM-safe, injective encoding of a tab id: TabsTrigger builds element ids
 * from the value, and tab ids may hold `/`, spaces or anything else.
 */
function encodeTabId(id: string): string {
  return Array.from(id, (ch) =>
    /[A-Za-z0-9-]/.test(ch) ? ch : `_${ch.codePointAt(0)!.toString(16)}_`
  ).join('');
}

/**
 * A tabbed panel at the inline end of a layout: switchable, closable tabs of
 * host-rendered content, a resize handle on its inline-start edge, and a
 * toggle button that collapses it to a rail. Content of every open tab stays
 * mounted, including while collapsed.
 */
const SidePanel = React.forwardRef<HTMLElement, SidePanelProps>(
  (
    {
      tabs,
      activeTabId,
      onActiveTabChange,
      onTabClose,
      open,
      onOpenChange,
      width: controlledWidth,
      defaultWidth = 384,
      minWidth = 280,
      maxWidth = 960,
      onWidthChange,
      actions,
      empty,
      labels: labelOverrides,
      className,
      style,
      onKeyDown,
      ...rest
    },
    ref
  ) => {
    const labels = { ...defaultSidePanelLabels, ...labelOverrides };
    // Prefix every tab value so two panels on a page never share DOM ids.
    const instanceId = encodeTabId(React.useId());
    const valueOf = React.useCallback(
      (id: string) => `side-panel-${instanceId}-${encodeTabId(id)}`,
      [instanceId]
    );

    const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];

    // The panel's own node, shared with the forwarded ref.
    const asideRef = React.useRef<HTMLElement | null>(null);
    const setAsideRef = React.useCallback(
      (node: HTMLElement | null) => {
        asideRef.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) ref.current = node;
      },
      [ref]
    );

    // From md the panel sits in flow beside the host's content, so it can't
    // grow past what leaves that content MIN_PRIMARY_WIDTH. Measure the
    // container so the width shown, dragged and announced is the one rendered.
    const [availableWidth, setAvailableWidth] = React.useState<number>();
    React.useLayoutEffect(() => {
      const container = asideRef.current?.parentElement;
      if (!container || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(([entry]) => {
        if (entry?.contentRect) setAvailableWidth(entry.contentRect.width);
      });
      observer.observe(container);
      return () => observer.disconnect();
    }, []);
    const widest =
      availableWidth === undefined
        ? maxWidth
        : Math.max(
            minWidth,
            Math.min(maxWidth, availableWidth - MIN_PRIMARY_WIDTH)
          );

    const clamp = (w: number) => Math.min(widest, Math.max(minWidth, w));
    const [uncontrolledWidth, setUncontrolledWidth] =
      React.useState(defaultWidth);
    // Live width while a drag is in progress; the owner only hears the end.
    const [dragWidth, setDragWidth] = React.useState<number | null>(null);
    const width = clamp(dragWidth ?? controlledWidth ?? uncontrolledWidth);

    const resize = (next: number, final: boolean) => {
      const clamped = clamp(next);
      if (!final) {
        setDragWidth(clamped);
        return;
      }
      setDragWidth(null);
      if (controlledWidth === undefined) setUncontrolledWidth(clamped);
      onWidthChange?.(clamped);
    };

    // After a close, move focus to a neighbour once the host has actually
    // removed the tab, so focus never falls back to <body>.
    const hideButtonRef = React.useRef<HTMLButtonElement>(null);
    const pendingFocus = React.useRef<{ closed: string; next?: string } | null>(
      null
    );
    React.useEffect(() => {
      const pending = pendingFocus.current;
      if (!pending || tabs.some((t) => t.id === pending.closed)) return;
      pendingFocus.current = null;
      // The host or user may have moved focus elsewhere before removing it.
      const current = document.activeElement;
      if (
        current &&
        current !== document.body &&
        !asideRef.current?.contains(current)
      ) {
        return;
      }
      const next =
        pending.next !== undefined
          ? document.getElementById(`tab-${valueOf(pending.next)}`)
          : null;
      (next ?? hideButtonRef.current)?.focus();
    }, [tabs, valueOf]);

    // Where focus returns when the panel hides, at either breakpoint.
    // Recorded in a layout effect so it runs before the overlay pulls focus in.
    const openerRef = React.useRef<HTMLElement | null>(null);
    React.useLayoutEffect(() => {
      if (!open) return;
      const focused = document.activeElement;
      openerRef.current =
        focused instanceof HTMLElement &&
        focused !== document.body &&
        !asideRef.current?.contains(focused)
          ? focused
          : null;
    }, [open]);

    // Below md the open panel covers its siblings in the host container, so
    // they leave the tab order and the accessibility tree while it does, and
    // focus moves in. Hiding, unmounting or widening past md lets them go.
    const overlay = !useMediaQuery(IN_FLOW_QUERY);
    React.useEffect(() => {
      const aside = asideRef.current;
      const container = aside?.parentElement;
      if (!open || !overlay || !aside || !container) return;
      // Sibling panels are left alone: two overlays inerting each other would
      // leave neither reachable.
      const claimed = new Set<Element>();
      const claim = (child: Element) => {
        if (
          child === aside ||
          claimed.has(child) ||
          child.matches('[data-slot="side-panel"]') ||
          !canClaimInert(child)
        ) {
          return;
        }
        claimInert(child);
        claimed.add(child);
      };
      for (const child of Array.from(container.children)) claim(child);
      // The host may add or swap siblings while the panel stays open.
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          for (const node of Array.from(record.removedNodes)) {
            if (node instanceof Element && claimed.delete(node)) {
              releaseInert(node);
            }
          }
          for (const node of Array.from(record.addedNodes)) {
            if (node instanceof Element) claim(node);
          }
        }
      });
      observer.observe(container, { childList: true });
      if (!aside.contains(document.activeElement)) {
        const target =
          aside.querySelector<HTMLElement>(
            '[role="tab"][aria-selected="true"]'
          ) ?? hideButtonRef.current;
        target?.focus();
      }
      return () => {
        observer.disconnect();
        for (const child of claimed) releaseInert(child);
      };
    }, [open, overlay]);

    // Declared after the overlay effect so its cleanup runs once the opener
    // is no longer inert.
    React.useEffect(() => {
      const aside = asideRef.current;
      // The same element toggles in both states.
      const toggle = hideButtonRef.current;
      if (!open || !aside) return;
      return () => {
        const current = document.activeElement;
        // Focus is on the toggle, which stays visible, or the host already
        // moved it elsewhere: leave it there.
        const lost =
          !current ||
          current === document.body ||
          (aside.contains(current) && current !== toggle);
        if (!lost) return;
        const opener = openerRef.current;
        (opener?.isConnected ? opener : toggle)?.focus();
      };
    }, [open]);

    const closeTab = (id: string) => {
      const index = tabs.findIndex((t) => t.id === id);
      pendingFocus.current = {
        closed: id,
        next: (tabs[index + 1] ?? tabs[index - 1])?.id,
      };
      onTabClose?.(id);
    };

    const handleValueChange = (value: string) => {
      const tab = tabs.find((t) => valueOf(t.id) === value);
      if (tab) onActiveTabChange(tab.id);
    };

    const isClosable = (tab: SidePanelTab) =>
      tab.closable !== false && onTabClose !== undefined;

    // Everything but the toggle button leaves the layout and the a11y tree
    // while collapsed, and stays mounted.
    const collapse = (className: string) => ({
      hidden: !open,
      inert: !open || undefined,
      className: cn(className, !open && 'hidden'),
    });

    const header = (tabList?: React.ReactNode) => (
      <div
        data-slot="side-panel-header"
        className={cn(
          'border-border flex shrink-0 items-center gap-1 border-b pe-2',
          !open && 'border-b-0 py-0.5 ps-2'
        )}
      >
        <div {...collapse('min-w-0 flex-1')}>{tabList}</div>
        {open && activeTab && isClosable(activeTab) && (
          // The tab strip's × is pointer-only and Delete needs a keyboard, so
          // touch screen-reader users close the active tab here. Visually
          // hidden until focused.
          <button
            type="button"
            data-slot="side-panel-close-active"
            onClick={() => closeTab(activeTab.id)}
            className="bg-background text-foreground hover:bg-muted focus-visible:ring-ring sr-only min-w-0 rounded-md text-sm focus:not-sr-only focus:px-2 focus:py-1 focus-visible:ring-2 focus-visible:outline-none"
          >
            <span className="block truncate">
              {labels.close(activeTab.label)}
            </span>
          </button>
        )}
        <div {...collapse('contents')}>
          {activeTab?.actions}
          {actions}
        </div>
        <Button
          ref={hideButtonRef}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={open ? labels.hide : labels.show}
          title={open ? labels.hide : labels.show}
          onClick={() => onOpenChange(!open)}
        >
          {open ? (
            <PanelRightClose aria-hidden="true" className="rtl:-scale-x-100" />
          ) : (
            <PanelRightOpen aria-hidden="true" className="rtl:-scale-x-100" />
          )}
        </Button>
      </div>
    );

    return (
      // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- keydown only hears Escape bubbling from focusable controls inside, to dismiss the overlay
      <aside
        ref={setAsideRef}
        aria-label={labels.region}
        data-slot="side-panel"
        data-state={open ? 'open' : 'collapsed'}
        className={cn(
          'bg-background text-foreground flex flex-col',
          open
            ? [
                // Below md: an overlay filling the host's `relative` container.
                'absolute inset-0 z-20 w-full',
                // md+: an in-flow column at the chosen width.
                'md:border-border md:relative md:inset-auto md:z-auto md:w-[var(--side-panel-width)] md:shrink-0 md:border-s',
              ]
            : // Collapsed: an in-flow rail holding the toggle button.
              'border-border relative shrink-0 border-s',
          className
        )}
        style={
          {
            '--side-panel-width': `${width}px`,
            ...style,
          } as React.CSSProperties
        }
        {...rest}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          // Escape dismisses the overlay, unless something inside handled it.
          if (e.key === 'Escape' && open && overlay && !e.defaultPrevented) {
            e.preventDefault();
            onOpenChange(false);
          }
        }}
      >
        {open && (
          <ResizeHandle
            width={width}
            minWidth={minWidth}
            maxWidth={widest}
            onResize={resize}
            onReset={() => resize(defaultWidth, true)}
            label={labels.resize}
            side="start"
            slot="side-panel-resize-handle"
            // The overlay fills the container below md: nothing to resize.
            className="absolute inset-y-0 start-0 hidden md:block"
          />
        )}
        {/* Tabs wraps the empty state too, so the header and its focused
            toggle stay mounted when the first tab arrives or the last leaves. */}
        <Tabs
          value={activeTab ? valueOf(activeTab.id) : ''}
          onValueChange={handleValueChange}
          className="flex min-h-0 flex-1 flex-col"
        >
          {header(
            activeTab && (
              <TabsList
                aria-label={labels.tabList}
                className="overflow-x-auto border-b-0"
              >
                {tabs.map((tab) => {
                  const closable = isClosable(tab);
                  return (
                    <div
                      key={tab.id}
                      data-slot="side-panel-tab"
                      className="flex shrink-0 items-center"
                    >
                      <TabsTrigger
                        value={valueOf(tab.id)}
                        icon={tab.icon}
                        aria-keyshortcuts={closable ? 'Delete' : undefined}
                        className={cn('text-sm', closable && 'pe-1')}
                        onKeyDown={(e) => {
                          if (
                            closable &&
                            (e.key === 'Delete' || e.key === 'Backspace')
                          ) {
                            e.preventDefault();
                            closeTab(tab.id);
                          }
                        }}
                      >
                        <span className="max-w-[12rem] truncate">
                          {tab.label}
                        </span>
                      </TabsTrigger>
                      {closable && (
                        // A tablist may only hold tabs, so this is a pointer
                        // target; keyboard and assistive tech close with Delete
                        // on the tab (WAI-ARIA tabs pattern).
                        <button
                          type="button"
                          data-slot="side-panel-tab-close"
                          aria-hidden="true"
                          title={labels.close(tab.label)}
                          tabIndex={-1}
                          onClick={() => closeTab(tab.id)}
                          className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring me-1 inline-flex size-6 shrink-0 items-center justify-center rounded-md focus-visible:ring-2 focus-visible:outline-none"
                        >
                          <X aria-hidden="true" className="size-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </TabsList>
            )
          )}
          {activeTab ? (
            <div key="tabs" {...collapse('contents')}>
              {tabs.map((tab) => (
                <TabsContent
                  key={tab.id}
                  value={valueOf(tab.id)}
                  forceMount
                  data-slot="side-panel-content"
                  className="mt-0 min-h-0 flex-1 overflow-auto rounded-none"
                >
                  {tab.content}
                </TabsContent>
              ))}
            </div>
          ) : (
            <div
              key="empty"
              data-slot="side-panel-content"
              {...collapse('min-h-0 flex-1 overflow-auto')}
            >
              {empty}
            </div>
          )}
        </Tabs>
      </aside>
    );
  }
);

SidePanel.displayName = 'SidePanel';

export { SidePanel };
