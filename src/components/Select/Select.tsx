import * as React from 'react';
import { createPortal } from 'react-dom';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../utils/cn';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { useClickOutside } from '../../hooks/useClickOutside';
import { useAnchoredPosition } from '../../hooks/useAnchoredPosition';
import { RequiredMark, type RequiredMarkVariant } from '../Input';

// ============================================================================
// Types
// ============================================================================

export interface SelectOption {
  /** Unique value for the option */
  value: string;
  /** Display label for the option */
  label: string;
  /**
   * Secondary text shown under the label in the list, e.g. what the option
   * does. Exposed as the option's description, not part of its name; the
   * trigger, search and typeahead use the label only.
   */
  description?: string;
  /** Whether the option is disabled */
  disabled?: boolean;
  /** Optional group this option belongs to */
  group?: string;
}

export interface SelectGroup {
  /** Group label */
  label: string;
  /** Options in this group */
  options: SelectOption[];
}

// ============================================================================
// Variants
// ============================================================================

const selectTriggerVariants = cva(
  [
    'flex w-full items-center justify-between gap-2',
    'border border-input rounded-lg',
    'bg-background text-foreground',
    'transition-colors duration-200',
    'focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent',
    'disabled:cursor-not-allowed disabled:opacity-50',
  ],
  {
    variants: {
      size: {
        sm: 'h-8 px-3 text-sm',
        md: 'h-10 px-3 text-base',
        lg: 'h-12 px-4 text-lg',
      },
      hasError: {
        true: 'border-destructive focus:ring-destructive',
        false: '',
      },
      labelVariant: {
        stacked: '',
        floating: 'peer',
      },
    },
    compoundVariants: [
      { labelVariant: 'floating', size: 'sm', className: 'h-11' },
      { labelVariant: 'floating', size: 'md', className: 'h-14' },
      { labelVariant: 'floating', size: 'lg', className: 'h-16' },
    ],
    defaultVariants: {
      size: 'md',
      hasError: false,
      labelVariant: 'stacked',
    },
  }
);

const floatingLabelVariants = cva(
  [
    'absolute start-3 pointer-events-none select-none',
    'transition-all duration-200 ease-out',
  ],
  {
    variants: {
      size: {
        sm: [
          'peer-focus:top-0.5 peer-focus:translate-y-0 peer-focus:text-[0.65rem]',
        ],
        md: ['peer-focus:top-1 peer-focus:translate-y-0 peer-focus:text-xs'],
        lg: ['peer-focus:top-1.5 peer-focus:translate-y-0 peer-focus:text-sm'],
      },
      floated: {
        true: '',
        false: 'top-1/2 -translate-y-1/2',
      },
      hasError: {
        true: 'text-destructive',
        false: 'text-muted-foreground',
      },
    },
    compoundVariants: [
      { size: 'sm', floated: false, className: 'text-sm' },
      { size: 'md', floated: false, className: 'text-base' },
      { size: 'lg', floated: false, className: 'text-lg' },
      {
        size: 'sm',
        floated: true,
        className: 'top-0.5 translate-y-0 text-[0.65rem]',
      },
      { size: 'md', floated: true, className: 'top-1 translate-y-0 text-xs' },
      { size: 'lg', floated: true, className: 'top-1.5 translate-y-0 text-sm' },
    ],
    defaultVariants: {
      size: 'md',
      floated: false,
      hasError: false,
    },
  }
);

const floatingValuePadding = {
  sm: 'pt-4 pb-1',
  md: 'pt-5 pb-1.5',
  lg: 'pt-6 pb-2',
} as const;

// ============================================================================
// Select Component
// ============================================================================

/**
 * Props shared by both single- and multiple-selection modes. Exported so
 * wrapper components can extend the common shape (`SelectProps` itself is a
 * discriminated union, which interfaces cannot extend).
 */
export interface SelectBaseProps extends Omit<
  VariantProps<typeof selectTriggerVariants>,
  'labelVariant'
> {
  /** Array of options or groups */
  options: (SelectOption | SelectGroup)[];
  /** Placeholder text */
  placeholder?: string;
  /** Whether the select is disabled */
  disabled?: boolean;
  /** Label for the select */
  label?: string;
  /** Hide the label visually */
  hideLabel?: boolean;
  /**
   * Visual style of the label.
   * - `stacked` (default): label sits above the trigger.
   * - `floating`: label rests inside the trigger like a placeholder and
   *   floats up (staying inside the trigger) when open or a value is
   *   selected. The `placeholder` prop is ignored in this mode.
   */
  labelVariant?: 'stacked' | 'floating';
  /** Error message */
  error?: string;
  /** Helper text */
  helperText?: string;
  /** Whether a selection is required (shows an asterisk next to the label) */
  required?: boolean;
  /**
   * Color of the required asterisk.
   * - `default`: destructive (hard requirement).
   * - `warning`: warning color (soft requirement / recommended).
   */
  requiredVariant?: RequiredMarkVariant;
  /** Enable search/filter */
  searchable?: boolean;
  /** Search placeholder */
  searchPlaceholder?: string;
  /** No results text */
  noResultsText?: string;
  /** Accessible label for the trigger (used when no `label` prop is provided) */
  'aria-label'?: string;
  /** Additional class name */
  className?: string;
  /** ID for the select */
  id?: string;
}

export interface SelectSingleProps extends SelectBaseProps {
  /** Single-selection mode (default). */
  multiple?: false;
  /** Controlled value */
  value?: string;
  /** Default value (uncontrolled) */
  defaultValue?: string;
  /** Callback when value changes */
  onValueChange?: (value: string) => void;
}

export interface SelectMultipleProps extends SelectBaseProps {
  /** Multiple-selection mode: selecting an option toggles it and keeps the dropdown open. */
  multiple: true;
  /** Controlled values */
  value?: string[];
  /** Default values (uncontrolled) */
  defaultValue?: string[];
  /** Callback when values change */
  onValueChange?: (value: string[]) => void;
}

export type SelectProps = SelectSingleProps | SelectMultipleProps;

/**
 * An accessible select/dropdown component with search support.
 *
 * @example
 * ```tsx
 * <Select
 *   label="Country"
 *   placeholder="Select a country"
 *   options={[
 *     { value: 'us', label: 'United States' },
 *     { value: 'ca', label: 'Canada' },
 *     { value: 'uk', label: 'United Kingdom' },
 *   ]}
 *   onValueChange={(value) => console.log(value)}
 * />
 *
 * // Multiple selection — value/onValueChange use string[]
 * <Select
 *   multiple
 *   label="Symptoms"
 *   options={options}
 *   onValueChange={(values) => console.log(values)}
 * />
 * ```
 */
function Select(props: SelectProps) {
  const {
    options,
    placeholder = 'Select an option',
    disabled = false,
    label,
    hideLabel = false,
    labelVariant = 'stacked',
    error,
    helperText,
    required = false,
    requiredVariant,
    size,
    hasError,
    'aria-label': ariaLabel,
    searchable = false,
    searchPlaceholder = 'Search...',
    noResultsText = 'No results found',
    className,
    id,
  } = props;
  const multiple = props.multiple === true;
  // The discriminated union types onValueChange as either a string or string[]
  // callback; widen it once here so handlers can use it without referencing
  // the whole `props` object. Runtime calls stay consistent with `multiple`.
  const onValueChange = props.onValueChange as
    | ((value: string | string[]) => void)
    | undefined;
  const [isOpen, setIsOpen] = React.useState(false);
  const [uncontrolledValues, setUncontrolledValues] = React.useState<string[]>(
    () => toValueArray(props.defaultValue)
  );
  const [searchQuery, setSearchQuery] = React.useState('');
  const [highlightedIndex, setHighlightedIndex] = React.useState(-1);

  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const listRef = React.useRef<HTMLUListElement>(null);
  const dropdownRef = React.useRef<HTMLDivElement>(null);
  const typeaheadRef = React.useRef<{ query: string; timer: number | null }>({
    query: '',
    timer: null,
  });

  const generatedId = React.useId();
  const selectId = id || generatedId;
  const listboxId = `${selectId}-listbox`;
  const errorId = `${selectId}-error`;
  const helperId = `${selectId}-helper`;

  const isControlled = props.value !== undefined;
  const controlledValue = props.value;
  // Memoize the controlled normalization: toValueArray allocates a fresh
  // array when value is a string, which would otherwise churn callback
  // identities (handleValueChange depends on selectedValues) every render.
  const controlledValues = React.useMemo(
    () => toValueArray(controlledValue),
    [controlledValue]
  );
  const selectedValues = isControlled ? controlledValues : uncontrolledValues;

  // Flatten options for easy access
  const flatOptions = React.useMemo(() => {
    const result: SelectOption[] = [];
    for (const item of options) {
      if ('options' in item) {
        result.push(...item.options);
      } else {
        result.push(item);
      }
    }
    return result;
  }, [options]);

  // Filter options based on search query
  const filteredOptions = React.useMemo(() => {
    if (!searchQuery) return options;

    const query = searchQuery.toLowerCase();
    const result: (SelectOption | SelectGroup)[] = [];

    for (const item of options) {
      if ('options' in item) {
        const filteredGroupOptions = item.options.filter((opt) =>
          opt.label.toLowerCase().includes(query)
        );
        if (filteredGroupOptions.length > 0) {
          result.push({ ...item, options: filteredGroupOptions });
        }
      } else {
        if (item.label.toLowerCase().includes(query)) {
          result.push(item);
        }
      }
    }

    return result;
  }, [options, searchQuery]);

  // Get filtered flat options for keyboard navigation
  const filteredFlatOptions = React.useMemo(() => {
    const result: SelectOption[] = [];
    for (const item of filteredOptions) {
      if ('options' in item) {
        result.push(...item.options.filter((opt) => !opt.disabled));
      } else if (!item.disabled) {
        result.push(item);
      }
    }
    return result;
  }, [filteredOptions]);
  const optionId = (option: SelectOption) =>
    `${listboxId}-option-${flatOptions.indexOf(option)}`;
  const activeOption = filteredFlatOptions[highlightedIndex];
  const activeOptionId = activeOption ? optionId(activeOption) : undefined;

  // Get selected options (in selection order)
  const selectedOptions = selectedValues
    .map((v) => flatOptions.find((opt) => opt.value === v))
    .filter((opt): opt is SelectOption => opt !== undefined);
  const hasSelection = selectedOptions.length > 0;
  const displayLabel = selectedOptions.map((opt) => opt.label).join(', ');

  // Close dropdown on click outside (handles both container and portaled dropdown)
  const outsideRefs = React.useMemo(() => [containerRef, dropdownRef], []);
  useClickOutside(outsideRefs, () => setIsOpen(false), isOpen);

  useEscapeKey(() => {
    if (isOpen) {
      setIsOpen(false);
      triggerRef.current?.focus();
    }
  }, isOpen);

  // Track trigger position for portal dropdown
  const {
    anchorRef,
    floatingRef,
    style: dropdownStyle,
  } = useAnchoredPosition<HTMLButtonElement, HTMLDivElement>({
    open: isOpen,
    matchWidth: true,
    maxHeight: 300,
  });

  // Handle option selection: single mode replaces and closes; multiple mode
  // toggles the option and keeps the dropdown open.
  const handleValueChange = React.useCallback(
    (optionValue: string) => {
      if (multiple) {
        const next = selectedValues.includes(optionValue)
          ? selectedValues.filter((v) => v !== optionValue)
          : [...selectedValues, optionValue];
        if (!isControlled) {
          setUncontrolledValues(next);
        }
        onValueChange?.(next);
        // The dropdown stays open; a mouse click focuses the option <li>,
        // which only handles Enter/Space. Restore focus so arrow-key
        // navigation and typeahead keep working.
        if (searchable) {
          searchInputRef.current?.focus();
        } else {
          triggerRef.current?.focus();
        }
        return;
      }
      if (!isControlled) {
        setUncontrolledValues([optionValue]);
      }
      onValueChange?.(optionValue);
      setIsOpen(false);
      setSearchQuery('');
      triggerRef.current?.focus();
    },
    [isControlled, multiple, onValueChange, searchable, selectedValues]
  );

  // Handle keyboard navigation
  const handleKeyDown = React.useCallback(
    (e: React.KeyboardEvent) => {
      // Typeahead (native-select style): when not using the dedicated search
      // input, typing printable characters jumps to the first option whose
      // label starts with the typed string. Repeating the same key cycles
      // through matches. The buffer clears after a short pause.
      if (
        !searchable &&
        e.key.length === 1 &&
        e.key !== ' ' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        e.preventDefault();
        if (!isOpen) setIsOpen(true);

        const hadPendingQuery = typeaheadRef.current.query !== '';
        if (typeaheadRef.current.timer !== null) {
          window.clearTimeout(typeaheadRef.current.timer);
        }
        const query = (typeaheadRef.current.query + e.key).toLowerCase();
        typeaheadRef.current.query = query;
        typeaheadRef.current.timer = window.setTimeout(() => {
          typeaheadRef.current.query = '';
          typeaheadRef.current.timer = null;
        }, 600);

        const len = filteredFlatOptions.length;
        if (len > 0) {
          const allSameChar = query.split('').every((c) => c === query[0]);
          const needle = allSameChar ? query[0] : query;
          const matches = (opt: SelectOption) =>
            opt.label.toLowerCase().startsWith(needle);

          // A fresh keystroke (or refining a multi-char query) searches from
          // the current option inclusive so typing "car" stays on "Cardiology";
          // repeating the same key cycles to the next match.
          const startInclusive = !hadPendingQuery || !allSameChar;
          const base = startInclusive
            ? Math.max(highlightedIndex, 0)
            : highlightedIndex + 1;

          for (let i = 0; i < len; i++) {
            const idx = (base + i) % len;
            if (matches(filteredFlatOptions[idx])) {
              setHighlightedIndex(idx);
              break;
            }
          }
        }
        return;
      }

      // Let Space type normally in the search input (e.g. "new york")
      // instead of being captured by the open/select handler below.
      if (e.key === ' ' && e.target === searchInputRef.current) {
        return;
      }

      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          if (!isOpen) {
            setIsOpen(true);
          } else {
            setHighlightedIndex((prev) =>
              filteredFlatOptions.length === 0
                ? -1
                : prev < filteredFlatOptions.length - 1
                  ? prev + 1
                  : 0
            );
          }
          break;
        case 'ArrowUp':
          e.preventDefault();
          if (!isOpen) {
            setIsOpen(true);
          } else {
            setHighlightedIndex((prev) =>
              prev > 0 ? prev - 1 : filteredFlatOptions.length - 1
            );
          }
          break;
        case 'Enter':
        case ' ':
          e.preventDefault();
          if (isOpen && highlightedIndex >= 0) {
            const option = filteredFlatOptions[highlightedIndex];
            if (option) handleValueChange(option.value);
          } else if (!isOpen) {
            setIsOpen(true);
          }
          break;
        case 'Home':
          e.preventDefault();
          setHighlightedIndex(filteredFlatOptions.length > 0 ? 0 : -1);
          break;
        case 'End':
          e.preventDefault();
          setHighlightedIndex(filteredFlatOptions.length - 1);
          break;
      }
    },
    [
      isOpen,
      highlightedIndex,
      filteredFlatOptions,
      handleValueChange,
      searchable,
    ]
  );

  // Browsers cannot focus the search until the positioned popup is visible.
  React.useEffect(() => {
    if (isOpen && searchable && dropdownStyle.visibility !== 'hidden') {
      searchInputRef.current?.focus({ preventScroll: true });
    }
  }, [isOpen, searchable, dropdownStyle.visibility]);

  // Reset highlighted index when search changes
  React.useEffect(() => {
    setHighlightedIndex(filteredFlatOptions.length > 0 ? 0 : -1);
  }, [searchQuery, filteredFlatOptions.length]);

  // Keep the highlighted option visible within the listbox during keyboard
  // navigation. We adjust only the list's own scrollTop instead of calling the
  // native scrollIntoView: the dropdown is portaled to <body> with
  // position: fixed, and scrollIntoView would also scroll ancestor/window,
  // yanking the whole page.
  React.useEffect(() => {
    if (!isOpen || highlightedIndex < 0) return;
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>('[data-highlighted="true"]');
    if (!list || !el) return;
    const listRect = list.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    if (elRect.top < listRect.top) {
      list.scrollTop -= listRect.top - elRect.top;
    } else if (elRect.bottom > listRect.bottom) {
      list.scrollTop += elRect.bottom - listRect.bottom;
    }
  }, [highlightedIndex, isOpen]);

  // Reset the typeahead buffer whenever the dropdown closes (Escape, click
  // outside, selection) so a stale query doesn't carry over on a quick reopen,
  // and clear any pending timer on unmount.
  const resetTypeahead = React.useCallback(() => {
    if (typeaheadRef.current.timer !== null) {
      window.clearTimeout(typeaheadRef.current.timer);
      typeaheadRef.current.timer = null;
    }
    typeaheadRef.current.query = '';
  }, []);

  React.useEffect(() => {
    if (!isOpen) resetTypeahead();
  }, [isOpen, resetTypeahead]);

  React.useEffect(() => resetTypeahead, [resetTypeahead]);

  // Build aria-describedby
  const describedByIds = [
    error ? errorId : null,
    helperText && !error ? helperId : null,
  ]
    .filter(Boolean)
    .join(' ');

  const isFloating = labelVariant === 'floating' && !!label && !hideLabel;
  const isFloated = isOpen || hasSelection;
  const resolvedSize = size ?? 'md';

  const requiredMark = required && <RequiredMark variant={requiredVariant} />;

  return (
    <div
      data-slot="select-wrapper"
      className={cn('flex flex-col gap-1.5', className)}
    >
      {label && !isFloating && (
        <label
          data-slot="select-label"
          htmlFor={selectId}
          className={cn(
            'text-foreground text-sm font-medium',
            hideLabel && 'sr-only'
          )}
        >
          {label}
          {requiredMark}
        </label>
      )}

      <div ref={containerRef} className="relative">
        {/* Trigger Button */}
        <button
          data-slot="select-trigger"
          ref={(node) => {
            triggerRef.current = node;
            anchorRef.current = node;
          }}
          id={selectId}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          // Only reference the listbox while it exists in the DOM (it is
          // portaled and unmounted when closed) so the ID is always valid.
          aria-controls={isOpen ? listboxId : undefined}
          aria-activedescendant={isOpen ? activeOptionId : undefined}
          aria-invalid={hasError || !!error}
          aria-required={required || undefined}
          aria-label={!label ? ariaLabel : undefined}
          aria-describedby={describedByIds || undefined}
          disabled={disabled}
          onClick={() => setIsOpen(!isOpen)}
          onKeyDown={handleKeyDown}
          className={cn(
            selectTriggerVariants({
              size,
              hasError: hasError || !!error,
              labelVariant: isFloating ? 'floating' : 'stacked',
            })
          )}
        >
          <span
            className={cn(
              'truncate',
              !hasSelection && 'text-muted-foreground',
              isFloating && floatingValuePadding[resolvedSize]
            )}
          >
            {isFloating
              ? hasSelection
                ? displayLabel
                : '\u00A0'
              : hasSelection
                ? displayLabel
                : placeholder}
          </span>
          <ChevronDownIcon
            className={cn(
              'text-muted-foreground h-4 w-4 shrink-0 transition-transform',
              isOpen && 'rotate-180'
            )}
          />
        </button>

        {/* Floating label (rendered after the trigger so `peer-focus` applies) */}
        {isFloating && (
          <label
            data-slot="select-label"
            htmlFor={selectId}
            className={floatingLabelVariants({
              size: resolvedSize,
              floated: isFloated,
              hasError: hasError || !!error,
            })}
          >
            {label}
            {requiredMark}
          </label>
        )}

        {/* Keep modal popups within their focus and accessibility scope. */}
        {isOpen &&
          createPortal(
            <div
              data-slot="select-dropdown"
              ref={(node) => {
                dropdownRef.current = node;
                floatingRef.current = node;
                // The top layer keeps viewport positioning valid inside transformed dialogs.
                node?.showPopover?.();
              }}
              popover={
                typeof HTMLElement !== 'undefined' &&
                'showPopover' in HTMLElement.prototype
                  ? 'manual'
                  : undefined
              }
              // Cancel the popover UA `inset: 0` per side, not with the
              // `inset` shorthand: when the popup flips, React removes the
              // unused `top`/`bottom` longhand, which would drop the
              // shorthand's override and pin that edge to the viewport.
              style={{
                top: 'auto',
                // rtl-ignore -- cancels the popover UA physical inset; the hook positions in viewport coordinates
                right: 'auto',
                bottom: 'auto',
                // rtl-ignore -- cancels the popover UA physical inset; the hook positions in viewport coordinates
                left: 'auto',
                margin: 0,
                padding: 0,
                ...dropdownStyle,
              }}
              className={cn(
                'border-border bg-card text-card-foreground rounded-lg border shadow-lg',
                'flex flex-col overflow-hidden',
                'animate-in fade-in zoom-in-95 duration-100'
              )}
            >
              {/* Search Input */}
              {searchable && (
                <div
                  data-slot="select-search"
                  className="border-border border-b p-2"
                >
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={searchPlaceholder}
                    className={cn(
                      'border-input bg-background w-full rounded-md border px-3 py-2 text-sm',
                      'placeholder:text-muted-foreground',
                      'focus:ring-ring focus:ring-2 focus:outline-none'
                    )}
                    aria-label="Search options"
                    aria-controls={listboxId}
                    aria-autocomplete="list"
                    aria-activedescendant={activeOptionId}
                  />
                </div>
              )}

              {/* Options List */}
              <ul
                ref={listRef}
                id={listboxId}
                role="listbox"
                aria-label={label || 'Options'}
                aria-multiselectable={multiple || undefined}
                data-slot="select-listbox"
                className="flex-1 overflow-auto p-1"
              >
                {filteredFlatOptions.length === 0 ? (
                  <li className="text-muted-foreground px-3 py-2 text-center text-sm">
                    {noResultsText}
                  </li>
                ) : (
                  filteredOptions.map((item) => {
                    if ('options' in item) {
                      // Render group
                      return (
                        <li key={`group-${item.label}`} role="presentation">
                          <div
                            data-slot="select-group-label"
                            className="text-muted-foreground px-3 py-1.5 text-xs font-semibold tracking-wider uppercase"
                          >
                            {item.label}
                          </div>
                          <ul role="group" aria-label={item.label}>
                            {item.options.map((option) => (
                              <SelectOptionItem
                                key={option.value}
                                id={optionId(option)}
                                option={option}
                                isSelected={selectedValues.includes(
                                  option.value
                                )}
                                isHighlighted={
                                  filteredFlatOptions[highlightedIndex]
                                    ?.value === option.value
                                }
                                onSelect={() => handleValueChange(option.value)}
                                onMouseEnter={() => {
                                  const idx = filteredFlatOptions.findIndex(
                                    (o) => o.value === option.value
                                  );
                                  setHighlightedIndex(idx);
                                }}
                              />
                            ))}
                          </ul>
                        </li>
                      );
                    }

                    // Render single option
                    return (
                      <SelectOptionItem
                        key={item.value}
                        id={optionId(item)}
                        option={item}
                        isSelected={selectedValues.includes(item.value)}
                        isHighlighted={
                          filteredFlatOptions[highlightedIndex]?.value ===
                          item.value
                        }
                        onSelect={() => handleValueChange(item.value)}
                        onMouseEnter={() => {
                          const idx = filteredFlatOptions.findIndex(
                            (o) => o.value === item.value
                          );
                          setHighlightedIndex(idx);
                        }}
                      />
                    );
                  })
                )}
              </ul>
            </div>,
            triggerRef.current?.closest(
              '[role="dialog"], [role="alertdialog"], dialog'
            ) ?? document.body
          )}
      </div>

      {/* Error Message */}
      {error && (
        <p
          id={errorId}
          data-slot="select-error"
          className="text-destructive-700 dark:text-destructive-400 text-sm"
          role="alert"
        >
          {error}
        </p>
      )}

      {/* Helper Text */}
      {helperText && !error && (
        <p
          id={helperId}
          data-slot="select-helper"
          className="text-muted-foreground text-sm"
        >
          {helperText}
        </p>
      )}
    </div>
  );
}

Select.displayName = 'Select';

/** Normalize a single/multiple value prop into an array of selected values. */
function toValueArray(value: string | string[] | undefined): string[] {
  if (value === undefined || value === '') return [];
  return Array.isArray(value) ? value : [value];
}

// ============================================================================
// Select Option Item (Internal)
// ============================================================================

interface SelectOptionItemProps {
  id: string;
  option: SelectOption;
  isSelected: boolean;
  isHighlighted: boolean;
  onSelect: () => void;
  onMouseEnter: () => void;
}

function SelectOptionItem({
  id,
  option,
  isSelected,
  isHighlighted,
  onSelect,
  onMouseEnter,
}: SelectOptionItemProps) {
  const descriptionId = React.useId();
  const stopPressPropagation = (event: React.SyntheticEvent) => {
    event.stopPropagation();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!option.disabled) {
        onSelect();
      }
    }
  };

  return (
    <li
      id={id}
      data-slot="select-option"
      role="option"
      aria-selected={isSelected}
      aria-disabled={option.disabled}
      aria-describedby={option.description ? descriptionId : undefined}
      data-highlighted={isHighlighted}
      data-disabled={option.disabled}
      tabIndex={isHighlighted ? 0 : -1}
      onMouseDown={stopPressPropagation}
      onTouchStart={stopPressPropagation}
      onClick={option.disabled ? undefined : onSelect}
      onKeyDown={handleKeyDown}
      onMouseEnter={option.disabled ? undefined : onMouseEnter}
      className={cn(
        'flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm',
        'transition-colors outline-none',
        isHighlighted && 'bg-muted',
        isSelected &&
          'bg-primary-50 text-primary-900 dark:bg-primary-950 dark:text-primary-100',
        option.disabled && 'cursor-not-allowed opacity-50'
      )}
    >
      {option.description ? (
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate">{option.label}</span>
          {/* Hidden from the option's name; announced via aria-describedby. */}
          <span
            id={descriptionId}
            aria-hidden="true"
            data-slot="select-option-description"
            className="text-muted-foreground text-xs whitespace-normal"
          >
            {option.description}
          </span>
        </span>
      ) : (
        <span className="flex-1 truncate">{option.label}</span>
      )}
      {isSelected && (
        <CheckIcon className="text-primary-800 h-4 w-4 shrink-0" />
      )}
    </li>
  );
}

// ============================================================================
// Icons
// ============================================================================

function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export { Select, selectTriggerVariants };
