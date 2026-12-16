import { cva, type VariantProps } from 'class-variance-authority';
import { Phone as PhoneIcon } from 'lucide-react';
import * as React from 'react';

import { cn } from '../../utils/cn';
import { formatPhoneNumber as formatNanp } from '../../utils/phone';

// =============================================================================
// Types
// =============================================================================

export type PhoneNumberType = 'Cell' | 'Home' | 'Work' | 'Other' | string;

/** Structured phone number entry (matches BlueHive API shape). */
export interface PhoneNumberEntry {
  number: string;
  type?: PhoneNumberType;
  extension?: string;
}

// =============================================================================
// Utility Functions
// =============================================================================

// Accept the displayed local, North American and international forms only.
// Removing arbitrary text could send a caller to a different number.
function dialNumber(value: string): string {
  const number = value.trim().replace(/[ ().-]/g, '');
  if (/^\d{7}$/.test(number)) return number;
  if (/^\d{10}$/.test(number)) return `+1${number}`;
  if (/^1\d{10}$/.test(number)) return `+${number}`;
  if (/^\+1\d{10}$/.test(number) || /^\+[2-9]\d{6,14}$/.test(number))
    return number;
  return '';
}

/**
 * Format a phone number for display.
 *
 * Handles:
 * - 10-digit US numbers:       "(317) 555-0123"
 * - 11-digit US (leading 1):   "+1 (317) 555-0123"
 * - E.164 / international:     returns the original (already canonical)
 * - Anything else:             returns the input unchanged
 *
 * This function is pure and safe to call with any string. Invalid input
 * is returned as-is so the caller can still display something.
 */
export function formatPhoneNumber(value: string | null | undefined): string {
  if (!value) return '';
  const trimmed = String(value).trim();
  if (!dialNumber(trimmed)) return trimmed;

  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) return formatNanp(digits);
  if (trimmed.startsWith('+')) return trimmed;
  if (digits.length === 10) return formatNanp(digits);
  if (digits.length === 7) {
    return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  }

  // Unknown format — return caller's input unchanged so it's still visible.
  return trimmed;
}

/**
 * Build an RFC 3966 / `tel:` URI from a phone number, preserving the
 * extension if provided. Return an empty string for an invalid destination.
 */
export function toTelHref(value: string, extension?: string): string {
  const destination = dialNumber(value);
  if (!destination) return '';
  const digits = extension?.trim();
  if (digits && !/^\d+$/.test(digits)) return '';
  const ext = digits ? `;ext=${digits}` : '';
  return `tel:${destination}${ext}`;
}

// =============================================================================
// Variants
// =============================================================================

const phoneNumberVariants = cva('inline-flex items-center gap-1.5', {
  variants: {
    size: {
      xs: 'text-xs',
      sm: 'text-sm',
      md: 'text-base',
      lg: 'text-lg',
    },
    /**
     * Visual tone of the link.
     * - `muted`: muted foreground that brightens on hover (best on list rows)
     * - `link`:  primary-colored link (best on standalone pages)
     * - `plain`: inherits color (no distinct link styling)
     */
    tone: {
      muted:
        'text-muted-foreground hover:text-foreground focus-visible:text-foreground',
      link: 'text-primary-800 hover:text-primary-900 dark:text-primary-300 dark:hover:text-primary-100 hover:underline focus-visible:underline',
      plain: 'text-inherit hover:underline',
    },
  },
  defaultVariants: {
    size: 'sm',
    tone: 'muted',
  },
});

// =============================================================================
// Component
// =============================================================================

type AnchorProps = Omit<
  React.AnchorHTMLAttributes<HTMLAnchorElement>,
  'href' | 'children'
>;

export interface PhoneNumberProps
  extends VariantProps<typeof phoneNumberVariants>, AnchorProps {
  /**
   * The phone number to display. Accepts either a string or a structured
   * entry (`{ number, type, extension }`). Invalid / non-numeric input is
   * rendered as plain text (no `tel:` link) so your UI never breaks.
   */
  value: string | PhoneNumberEntry | null | undefined;
  /**
   * Optional extension. Ignored when `value` is a `PhoneNumberEntry` that
   * already carries an `extension`.
   */
  extension?: string;
  /**
   * Optional label (e.g. "Cell", "Work") shown after the number.
   * When `value` is a `PhoneNumberEntry`, its `type` is used by default.
   * Set to `false` to suppress.
   */
  label?: string | false;
  /** Show a phone icon before the number. Defaults to `false`. */
  showIcon?: boolean;
  /** Custom icon to use (overrides the default phone icon). */
  icon?: React.ReactNode;
  /**
   * When `true` (default), clicking/tapping the number opens the user's
   * dialer via `tel:`. Set to `false` to render as plain text.
   */
  clickable?: boolean;
  /**
   * Fallback content shown when `value` is empty. Defaults to `—`.
   */
  fallback?: React.ReactNode;
  /** Localize the call action, extension and fallback announcement. */
  labels?: {
    call?: string;
    extension?: string;
    shortExtension?: string;
    unavailable?: string;
  };
  /**
   * Stop click events from bubbling (useful inside clickable rows/cards
   * so tapping the phone doesn't also trigger row navigation).
   * Defaults to `true`.
   */
  stopPropagation?: boolean;
}

/**
 * Renders a phone number that is always formatted consistently and
 * hyperlinked via `tel:` so it opens the device dialer on click.
 *
 * Safe to use anywhere a phone number appears — it handles formatting,
 * accessibility, empty values, and event bubbling for you.
 *
 * @example
 * ```tsx
 * // Bare string — auto-formats to "(317) 555-0123"
 * <PhoneNumber value="3175550123" />
 *
 * // Structured entry from the API
 * <PhoneNumber value={{ number: "3175550123", type: "Cell" }} showIcon />
 *
 * // Standalone link style on a detail page
 * <PhoneNumber value={employer.phone} tone="link" size="md" />
 *
 * // Non-clickable display (e.g. printed invoices)
 * <PhoneNumber value={phone} clickable={false} />
 * ```
 */
export function PhoneNumber({
  value,
  extension,
  label,
  showIcon = false,
  icon,
  clickable = true,
  fallback = '—',
  labels,
  stopPropagation = true,
  size,
  tone,
  className,
  onClick,
  ...anchorProps
}: PhoneNumberProps) {
  // Normalize input
  const entry: PhoneNumberEntry | null = React.useMemo(() => {
    if (!value) return null;
    if (typeof value === 'string') {
      return value.trim() ? { number: value } : null;
    }
    if (!value.number || !String(value.number).trim()) return null;
    return value;
  }, [value]);

  if (!entry) {
    const announcement =
      labels?.unavailable ?? (fallback === '—' ? 'No phone number' : undefined);
    return (
      <span className={cn('text-muted-foreground text-xs italic', className)}>
        {announcement ? (
          <>
            <span aria-hidden="true">{fallback}</span>
            <span className="sr-only">{announcement}</span>
          </>
        ) : (
          fallback
        )}
      </span>
    );
  }

  const ext = entry.extension ?? extension;
  const formatted = formatPhoneNumber(entry.number);
  const href = clickable ? toTelHref(entry.number, ext) : '';
  const derivedLabel = label === false ? undefined : (label ?? entry.type);

  const iconEl = showIcon
    ? (icon ?? (
        <PhoneIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ))
    : null;

  const body = (
    <>
      {iconEl}
      <span className="truncate">
        <bdi dir="ltr">{formatted}</bdi>
        {ext ? (
          <span className="ms-1">
            {labels?.shortExtension ?? 'ext.'} {ext}
          </span>
        ) : null}
        {derivedLabel ? (
          <span className="ms-1 text-xs">({derivedLabel})</span>
        ) : null}
      </span>
    </>
  );

  // Include the visible number and its context in the accessible name.
  const ariaLabel = [
    labels?.call ?? 'Call',
    formatted || entry.number,
    ext ? `${labels?.extension ?? 'extension'} ${ext}` : null,
    derivedLabel ? `(${derivedLabel})` : null,
  ]
    .filter(Boolean)
    .join(' ');

  if (!href) {
    return (
      <span
        className={cn(
          phoneNumberVariants({ size, tone: tone ?? 'plain' }),
          'cursor-default',
          className
        )}
      >
        {body}
      </span>
    );
  }

  const handleClick: React.MouseEventHandler<HTMLAnchorElement> = (e) => {
    if (stopPropagation) e.stopPropagation();
    onClick?.(e);
  };

  return (
    <a
      href={href}
      onClick={handleClick}
      aria-label={ariaLabel}
      className={cn(phoneNumberVariants({ size, tone }), className)}
      {...anchorProps}
    >
      {body}
    </a>
  );
}

PhoneNumber.displayName = 'PhoneNumber';
