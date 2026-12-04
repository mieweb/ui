'use client';

/**
 * Docked toolbar of capture actions, grouped `Record: … Capture: …`.
 * Shared by chat and document editors. Strings go through `useMessages`,
 * so hosts translate via `MessagesProvider`.
 */
import * as React from 'react';
import { PinOff } from 'lucide-react';
import { Tooltip } from '../Tooltip';
import { cn } from '../../utils/cn';
import { useMessages } from '../../utils/messages';
import type { CaptureAction, CaptureGroup } from './captureCore';

const groupOrder: CaptureGroup[] = ['record', 'capture'];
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
  const rtl = getComputedStyle(toolbar).direction === 'rtl';
  const previous = rtl ? 'ArrowRight' : 'ArrowLeft';
  const next = rtl ? 'ArrowLeft' : 'ArrowRight';
  if (![previous, next, 'Home', 'End'].includes(event.key)) return;
  const buttons = Array.from(toolbar.querySelectorAll('button'));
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
  const groups = groupOrder
    .map((group) => ({
      group,
      items: captures.filter((c) => (c.group ?? 'capture') === group),
    }))
    .filter(({ items }) => items.length > 0);
  return (
    <div
      role="toolbar"
      aria-label={m('Record and capture')}
      data-slot="capture-ribbon"
      {...rest}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (!event.defaultPrevented) moveToolbarFocus(event);
      }}
      className={cn(
        'mx-4 -mb-px flex items-center gap-1 overflow-x-auto rounded-t-xl border border-b-0 px-1.5 py-1',
        'border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800',
        className
      )}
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
          {items.map((c) => (
            <Tooltip key={c.id} content={c.label} placement="top">
              <button
                type="button"
                onClick={c.run}
                aria-label={c.label}
                aria-pressed={c.active}
                className={cn(
                  'flex h-7 min-w-7 shrink-0 items-center justify-center gap-1 rounded-lg px-1.5 text-xs font-medium tabular-nums',
                  'focus-visible:ring-primary-500 focus-visible:ring-2 focus-visible:outline-none',
                  c.active
                    ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
                    : 'text-neutral-700 hover:bg-neutral-200 dark:text-neutral-300 dark:hover:bg-neutral-700'
                )}
              >
                {c.icon}
                {c.badge && <span aria-hidden="true">{c.badge}</span>}
              </button>
            </Tooltip>
          ))}
        </div>
      ))}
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
