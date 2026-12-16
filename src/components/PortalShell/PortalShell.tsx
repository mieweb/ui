'use client';

import * as React from 'react';

import { cn } from '../../utils/cn';
import { AppHeader, AppHeaderSection } from '../AppHeader/AppHeader';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMobileToggle,
  SidebarNav,
  SidebarNavGroup,
  SidebarNavItem,
  type SidebarNavItemProps,
  SidebarToggle,
} from '../Sidebar/Sidebar';
import { SidebarProvider, useSidebar } from '../Sidebar/SidebarProvider';

// =============================================================================
// Types
// =============================================================================

export interface PortalNavItem {
  /** Unique key (used for active-match and React key). */
  key: string;
  /** Display label. */
  label: string;
  /** Icon (rendered 20x20). */
  icon?: React.ReactNode;
  /** Destination (href). */
  href: string;
  /** Optional badge (count or label). */
  badge?: string | number;
  /** Called when clicked instead of following href (e.g. SPA navigation). */
  onClick?: () => void;
  /** Hide this item conditionally (e.g. missing permission). */
  hidden?: boolean;
  /** Sub-nav items (renders the item as a group). */
  children?: PortalNavItem[];
}

export interface PortalNavGroup {
  /** Optional group label; when omitted, items render flat. */
  label?: string;
  /** Optional icon rendered beside the group label (and used as the rail
   *  affordance when the sidebar is collapsed). Size 20x20 recommended. */
  icon?: React.ReactNode;
  items: PortalNavItem[];
}

export interface PortalShellProps {
  /** Sidebar brand slot (logo). Rendered inside `SidebarHeader`. */
  brand: React.ReactNode;
  /** Label of the keyboard shortcut to main content. */
  skipLinkLabel?: string;
  /** Nav groups for the sidebar. */
  navGroups: PortalNavGroup[];
  /**
   * Determines whether a nav item is active. Receives the item; by default
   * items are active when `window.location.pathname === item.href`.
   * Provide a router matcher for asynchronous or non-pathname navigation.
   */
  isItemActive?: (item: PortalNavItem) => boolean;
  /** Called when a nav item is activated (click or keyboard). */
  onNavigate?: (item: PortalNavItem) => void;
  /** Content rendered in the top bar, left side (after mobile toggle). */
  topBarLeft?: React.ReactNode;
  /** Content rendered in the top bar, right side. */
  topBarRight?: React.ReactNode;
  /** Optional content rendered centered in the top bar (e.g. breadcrumbs). */
  topBarCenter?: React.ReactNode;
  /**
   * Optional content rendered in a secondary bar directly below the top
   * `AppHeader`. Ideal for page-level context such as breadcrumbs, tab
   * strips, or filter controls that should persist across the whole page
   * but are distinct from the app-wide top bar.
   */
  subHeader?: React.ReactNode;
  /**
   * Optional mobile bottom navigation. Rendered only on small screens
   * (`lg:hidden`) as a flex child beneath the scrolling content, so it
   * reserves its own space and never overlaps content. On desktop the
   * sidebar remains the primary navigation.
   */
  bottomNav?: React.ReactNode;
  /** Optional footer content rendered inside the sidebar (above default toggle). */
  sidebarFooter?: React.ReactNode;
  /** When true, hide the default `SidebarToggle` in the footer. */
  hideDefaultSidebarToggle?: boolean;
  /** Storage key for the sidebar collapsed state. */
  storageKey?: string;
  /** Content area. */
  children: React.ReactNode;
  /** Optional className for the main content wrapper. */
  contentClassName?: string;
  /** If provided, content renders inside a max-width wrapper; default `'7xl'`. Pass `null` to disable. */
  contentMaxWidth?:
    | 'none'
    | 'xl'
    | '2xl'
    | '3xl'
    | '4xl'
    | '5xl'
    | '6xl'
    | '7xl'
    | null;
}

// =============================================================================
// Helpers
// =============================================================================

const MAX_WIDTH_CLASS: Record<string, string> = {
  none: 'max-w-none',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
  '3xl': 'max-w-3xl',
  '4xl': 'max-w-4xl',
  '5xl': 'max-w-5xl',
  '6xl': 'max-w-6xl',
  '7xl': 'max-w-7xl',
};

function hasVisibleDestination(item: PortalNavItem): boolean {
  return (
    !item.hidden &&
    (!item.children?.length || item.children.some(hasVisibleDestination))
  );
}

const noSubscription = () => () => {};
const readPath = () => window.location.pathname;
const noPath = () => null;

// =============================================================================
// Component
// =============================================================================

/**
 * PortalShell — shared authenticated-portal chrome.
 *
 * Composes `AppHeader` + `Sidebar` + a scrolling content area. Consumers
 * supply nav groups, brand, and top-bar slots; PortalShell handles the
 * responsive wiring, persistence, and layout.
 */
export function PortalShell({
  brand,
  navGroups,
  isItemActive,
  skipLinkLabel = 'Skip to content',
  onNavigate,
  topBarLeft,
  topBarRight,
  topBarCenter,
  subHeader,
  bottomNav,
  sidebarFooter,
  hideDefaultSidebarToggle = false,
  storageKey,
  children,
  contentClassName,
  contentMaxWidth = '7xl',
}: PortalShellProps): React.JSX.Element {
  // Hydrate with the same inactive fallback used on the server. A router
  // that supplies its own matcher already handles route subscriptions.
  const refreshPath = React.useRef<(() => void) | null>(null);
  const subscribeToPath = React.useCallback((change: () => void) => {
    refreshPath.current = change;
    window.addEventListener('popstate', change);
    const navigation = (
      window as Window & { navigation?: globalThis.EventTarget }
    ).navigation;
    navigation?.addEventListener('currententrychange', change);
    return () => {
      refreshPath.current = null;
      window.removeEventListener('popstate', change);
      navigation?.removeEventListener('currententrychange', change);
    };
  }, []);
  const pathname = React.useSyncExternalStore<string | null>(
    isItemActive ? noSubscription : subscribeToPath,
    isItemActive ? noPath : readPath,
    noPath
  );
  const matches = (item: PortalNavItem) =>
    isItemActive ? isItemActive(item) : pathname === item.href;
  const activeKey = (item: PortalNavItem): string | undefined => {
    if (!hasVisibleDestination(item)) return undefined;
    for (const child of item.children ?? []) {
      const key = activeKey(child);
      if (key !== undefined) return key;
    }
    return matches(item) ? item.key : undefined;
  };
  const activeGroup = navGroups.find(
    (group) =>
      group.label && group.items.some((item) => activeKey(item) !== undefined)
  )?.label;

  const handleActivate = (item: PortalNavItem) => {
    if (item.onClick) item.onClick();
    else if (onNavigate) onNavigate(item);
    // Older browsers do not fire popstate for synchronous pushState calls.
    refreshPath.current?.();
  };

  const renderItem = (item: PortalNavItem): React.ReactNode => {
    if (!hasVisibleDestination(item)) return null;
    if (item.children?.length) {
      const destination = activeKey(item);
      return (
        <SidebarNavGroup
          key={item.key}
          defaultExpanded={destination !== undefined}
          revealItemKey={destination}
          label={item.label}
          icon={item.icon}
        >
          {item.children.map(renderItem)}
        </SidebarNavGroup>
      );
    }
    const active = matches(item);
    const props: SidebarNavItemProps = {
      label: item.label,
      icon: item.icon,
      href: item.href,
      isActive: active,
      badge: item.badge,
      onClick:
        item.onClick || onNavigate
          ? (event) => {
              event.preventDefault();
              handleActivate(item);
            }
          : undefined,
    };
    return <SidebarNavItem key={item.key} {...props} />;
  };

  return (
    <SidebarProvider
      storageKey={storageKey}
      defaultExpandedGroup={activeGroup ?? null}
    >
      <div className="bg-background text-foreground flex h-dvh overflow-hidden">
        {/* Keyboard skip link — first focusable element so keyboard/AT users
         *  can jump past the sidebar straight to the page content. */}
        <a
          href="#portal-main-content"
          onClick={() =>
            document.getElementById('portal-main-content')?.focus()
          }
          className="focus:ring-primary-500 focus:bg-primary-600 sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-3 focus:z-[100] focus:inline-flex focus:items-center focus:rounded-md focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg focus:ring-2 focus:outline-none"
        >
          {skipLinkLabel}
        </a>
        <Sidebar>
          <SidebarHeader>{brand}</SidebarHeader>
          <SidebarContent>
            <SidebarNav>
              {navGroups.map((group, gi) => {
                const visibleItems = group.items.filter(hasVisibleDestination);
                if (visibleItems.length === 0) return null;
                if (!group.label) {
                  return (
                    <React.Fragment key={`g-${gi}`}>
                      {visibleItems.map(renderItem)}
                    </React.Fragment>
                  );
                }
                return (
                  <SidebarNavGroup
                    key={group.label}
                    label={group.label}
                    icon={group.icon}
                    groupId={group.label}
                  >
                    {visibleItems.map(renderItem)}
                  </SidebarNavGroup>
                );
              })}
            </SidebarNav>
          </SidebarContent>

          {(sidebarFooter || !hideDefaultSidebarToggle) && (
            <SidebarFooter>
              {sidebarFooter}
              {!hideDefaultSidebarToggle && <SidebarToggle />}
            </SidebarFooter>
          )}
        </Sidebar>

        <PortalBody>
          <AppHeader>
            <AppHeaderSection align="left">
              <SidebarMobileToggle className="lg:hidden" />
              {topBarLeft}
            </AppHeaderSection>
            {topBarCenter && (
              <AppHeaderSection align="center" className="hidden md:flex">
                {topBarCenter}
              </AppHeaderSection>
            )}
            {topBarRight && (
              <AppHeaderSection align="right">{topBarRight}</AppHeaderSection>
            )}
          </AppHeader>

          {subHeader && (
            <div className="bg-background/60 supports-[backdrop-filter]:bg-background/60 border-border border-b backdrop-blur">
              <div
                className={cn(
                  'mx-auto flex w-full items-center gap-3 px-4 py-2 sm:px-6',
                  contentMaxWidth && MAX_WIDTH_CLASS[contentMaxWidth]
                )}
              >
                {subHeader}
              </div>
            </div>
          )}

          <main
            className="bg-muted/30 min-h-0 flex-1 overflow-y-auto focus:outline-none"
            id="portal-main-content"
            tabIndex={-1}
          >
            <div
              className={cn(
                'mx-auto w-full p-4 sm:p-6',
                contentMaxWidth && MAX_WIDTH_CLASS[contentMaxWidth],
                contentClassName
              )}
            >
              {children}
            </div>
          </main>

          {bottomNav && <div className="shrink-0 lg:hidden">{bottomNav}</div>}
        </PortalBody>
      </div>
    </SidebarProvider>
  );
}

function PortalBody({ children }: { children: React.ReactNode }) {
  const { isMobileViewport, isMobileOpen } = useSidebar();
  return (
    <div
      className="flex min-w-0 flex-1 flex-col"
      inert={isMobileViewport && isMobileOpen ? true : undefined}
    >
      {children}
    </div>
  );
}
