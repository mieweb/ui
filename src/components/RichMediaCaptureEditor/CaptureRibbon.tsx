'use client';

/**
 * Docked toolbar of capture actions, grouped `Record: … Capture: …`.
 * Shared by chat and document editors. Strings go through `useMessages`,
 * so hosts translate via `MessagesProvider`.
 */
import * as React from 'react';
import { Ellipsis, PinOff } from 'lucide-react';
import { Tooltip } from '../Tooltip';
import {
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownLabel,
} from '../Dropdown';
import { cn } from '../../utils/cn';
import { useMessages } from '../../utils/messages';
import type { CaptureAction, CaptureGroup } from './captureCore';

const groupOrder: CaptureGroup[] = ['record', 'capture'];
const enabledMenuItem = '[role="menuitem"]:not(:disabled)';
const groupLabels: Record<CaptureGroup, string> = {
  record: 'Record:',
  capture: 'Capture:',
};

export interface CaptureRibbonProps extends React.HTMLAttributes<HTMLDivElement> {
  captures: CaptureAction[];
  /** Renders an undock pin at the ribbon's end. Omit for a fixed ribbon. */
  onUndock?: () => void;
}

/** Arrow keys (mirrored in RTL), Home and End move between the buttons. */
function moveToolbarFocus(event: React.KeyboardEvent<HTMLDivElement>) {
  const toolbar = event.currentTarget;
  if (!toolbar.contains(event.target as Node)) return;
  const rtl = getComputedStyle(toolbar).direction === 'rtl';
  const previous = rtl ? 'ArrowRight' : 'ArrowLeft';
  const next = rtl ? 'ArrowLeft' : 'ArrowRight';
  if (![previous, next, 'Home', 'End'].includes(event.key)) return;
  const buttons = Array.from(toolbar.querySelectorAll('button')).filter(
    (button) => !button.disabled && !button.closest('[inert]')
  );
  if (!buttons.length) return;
  const last = buttons.length - 1;
  const index = buttons.findIndex(
    (button) => button === toolbar.ownerDocument.activeElement
  );
  let destination: number;
  if (event.key === 'Home') destination = 0;
  else if (event.key === 'End') destination = last;
  else if (event.key === next) destination = index >= last ? 0 : index + 1;
  else destination = index <= 0 ? last : index - 1;
  event.preventDefault();
  buttons[destination].focus();
}

export function CaptureRibbon({
  captures,
  onUndock,
  onKeyDown,
  className,
  ...rest
}: CaptureRibbonProps) {
  const m = useMessages();
  const ribbonRef = React.useRef<HTMLDivElement>(null);
  const fullRef = React.useRef<HTMLDivElement>(null);
  const moreRef = React.useRef<HTMLButtonElement>(null);
  const pendingPromotionFocus = React.useRef<{
    id: CaptureAction['id'];
    trigger: HTMLButtonElement;
  } | null>(null);
  const pendingStopFocus = React.useRef<HTMLButtonElement | null>(null);
  const [compact, setCompact] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const available = captures.filter((capture) => capture.available !== false);
  const primary = available.filter(
    (capture) =>
      capture.id === 'image' ||
      capture.id === 'file' ||
      capture.keepVisible ||
      capture.active
  );
  const overflow = available.filter((capture) => !primary.includes(capture));

  React.useLayoutEffect(() => {
    const stopped = pendingStopFocus.current;
    if (stopped && !stopped.isConnected) {
      pendingStopFocus.current = null;
      if (stopped.ownerDocument.activeElement === stopped.ownerDocument.body)
        moreRef.current?.focus();
    }
    const pending = pendingPromotionFocus.current;
    if (!pending || !primary.some((c) => c.id === pending.id && c.active))
      return;
    pendingPromotionFocus.current = null;
    const document = pending.trigger.ownerDocument;
    if (
      !pending.trigger.isConnected &&
      (document.activeElement === document.body ||
        document.activeElement === pending.trigger)
    ) {
      ribbonRef.current
        ?.querySelector<HTMLButtonElement>(
          `button[data-capture-action="${pending.id}"]:not([inert] *)`
        )
        ?.focus();
    }
  });

  React.useLayoutEffect(() => {
    const ribbon = ribbonRef.current;
    const full = fullRef.current;
    if (!ribbon || !full) return;
    const measure = () => {
      // Measure the full layout even while compact, including translated labels.
      if (!ribbon.clientWidth) return;
      const style = getComputedStyle(ribbon);
      const padding =
        (parseFloat(style.paddingInlineStart) || 0) +
        (parseFloat(style.paddingInlineEnd) || 0);
      setCompact(
        full.scrollWidth + (onUndock ? 32 : 0) + padding > ribbon.clientWidth
      );
    };
    measure();
    if (typeof globalThis.ResizeObserver === 'undefined') return;
    const observer = new globalThis.ResizeObserver(measure);
    observer.observe(ribbon);
    observer.observe(full);
    return () => observer.disconnect();
  });

  React.useEffect(() => {
    if (!compact || !overflow.length) setMenuOpen(false);
  }, [compact, overflow.length]);

  const focusFirstItem = React.useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    // Keep Escape and Tab working even when all overflow items are busy.
    const focus = () =>
      (node.querySelector<HTMLButtonElement>(enabledMenuItem) ?? node).focus();
    focus();
    requestAnimationFrame(() => {
      if (node.isConnected) focus();
    });
  }, []);

  const closeMenu = () => {
    setMenuOpen(false);
    moreRef.current?.focus();
  };
  const renderButton = (c: CaptureAction) => (
    <Tooltip key={c.id} content={c.label} placement="top">
      <button
        type="button"
        data-capture-action={c.id}
        disabled={c.disabled}
        onClick={(event) => {
          if (
            compact &&
            c.active &&
            event.currentTarget === document.activeElement
          )
            pendingStopFocus.current = event.currentTarget;
          c.run();
        }}
        aria-label={c.label}
        aria-pressed={c.active}
        className={cn(
          'flex h-7 min-w-7 shrink-0 items-center justify-center gap-1 rounded-lg px-1.5 text-xs font-medium tabular-nums',
          'focus-visible:ring-primary-500 focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50',
          c.active
            ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
            : 'text-neutral-700 hover:bg-neutral-200 dark:text-neutral-300 dark:hover:bg-neutral-700'
        )}
      >
        {c.icon}
        {c.badge && <span aria-hidden="true">{c.badge}</span>}
      </button>
    </Tooltip>
  );
  const groups = groupOrder
    .map((group) => ({
      group,
      items: available.filter((c) => (c.group ?? 'capture') === group),
    }))
    .filter(({ items }) => items.length > 0);
  return (
    <div
      ref={ribbonRef}
      role="toolbar"
      aria-label={m('Record and capture')}
      data-slot="capture-ribbon"
      {...rest}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (!event.defaultPrevented) moveToolbarFocus(event);
      }}
      className={cn(
        'relative mx-4 -mb-px flex items-center gap-1 rounded-t-xl border border-b-0 px-1.5 py-1',
        'border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800',
        className
      )}
    >
      <div
        ref={fullRef}
        className="flex shrink-0 items-center gap-1"
        aria-hidden={compact || undefined}
        inert={compact || undefined}
        style={
          compact
            ? {
                position: 'fixed',
                insetInlineStart: 0,
                top: 0,
                visibility: 'hidden',
                width: 'max-content',
                pointerEvents: 'none',
              }
            : undefined
        }
      >
        {groups.map(({ group, items }, index) => (
          <div
            key={group}
            role="group"
            aria-label={m(groupLabels[group].replace(':', ''))}
            className={cn(
              'flex shrink-0 items-center gap-0.5',
              index > 0 &&
                'ms-1 border-s border-neutral-200 ps-2 dark:border-neutral-700'
            )}
          >
            <span
              aria-hidden="true"
              // dir="auto" keeps the colon after the label text in RTL pages.
              dir="auto"
              className="pe-1 text-xs font-semibold text-neutral-500 dark:text-neutral-400"
            >
              {m(groupLabels[group])}
            </span>
            {items.map(renderButton)}
          </div>
        ))}
      </div>
      {compact && (
        <>
          {primary.map(renderButton)}
          {overflow.length > 0 && (
            <Dropdown
              open={menuOpen}
              onOpenChange={setMenuOpen}
              placement="top-end"
              trigger={
                <button
                  ref={moreRef}
                  type="button"
                  aria-label={m('More capture actions')}
                  className="focus-visible:ring-primary-500 flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg text-neutral-700 hover:bg-neutral-200 focus-visible:ring-2 focus-visible:outline-none dark:text-neutral-300 dark:hover:bg-neutral-700"
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                      event.preventDefault();
                      setMenuOpen(true);
                    }
                  }}
                >
                  <Ellipsis className="h-4 w-4" aria-hidden="true" />
                </button>
              }
            >
              <DropdownContent
                ref={focusFirstItem}
                tabIndex={-1}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.key === 'Escape' || event.key === 'Tab') {
                    if (event.key === 'Escape') event.preventDefault();
                    closeMenu();
                    return;
                  }
                  if (
                    !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)
                  )
                    return;
                  event.preventDefault();
                  const items = Array.from(
                    event.currentTarget.querySelectorAll<HTMLButtonElement>(
                      enabledMenuItem
                    )
                  );
                  if (!items.length) return;
                  const index = items.indexOf(
                    document.activeElement as HTMLButtonElement
                  );
                  // Focus can still be on the menu if every item was disabled on open.
                  let next: number;
                  if (event.key === 'Home') next = 0;
                  else if (event.key === 'End') next = items.length - 1;
                  else if (event.key === 'ArrowDown')
                    next = (index + 1) % items.length;
                  else next = index <= 0 ? items.length - 1 : index - 1;
                  items[next]?.focus();
                }}
              >
                {groupOrder.map((group) => {
                  const items = overflow.filter(
                    (capture) => (capture.group ?? 'capture') === group
                  );
                  return (
                    items.length > 0 && (
                      <React.Fragment key={group}>
                        <DropdownLabel>
                          {m(groupLabels[group].replace(':', ''))}
                        </DropdownLabel>
                        {items.map((capture) => (
                          <DropdownItem
                            key={capture.id}
                            aria-label={capture.label}
                            disabled={capture.disabled}
                            icon={capture.icon}
                            onClick={() => {
                              if (moreRef.current)
                                pendingPromotionFocus.current = {
                                  id: capture.id,
                                  trigger: moreRef.current,
                                };
                              closeMenu();
                              capture.run();
                            }}
                          >
                            {capture.label}
                          </DropdownItem>
                        ))}
                      </React.Fragment>
                    )
                  );
                })}
              </DropdownContent>
            </Dropdown>
          )}
        </>
      )}
      {onUndock && (
        <button
          type="button"
          onClick={onUndock}
          aria-label={m('Undock capture ribbon')}
          title={m('Undock capture ribbon')}
          className="focus-visible:ring-primary-500 ms-auto shrink-0 rounded-lg p-1 text-neutral-500 hover:bg-neutral-200 focus-visible:ring-2 focus-visible:outline-none dark:hover:bg-neutral-700"
        >
          <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
