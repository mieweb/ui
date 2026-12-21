import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../utils/cn';

const inputVariants = cva(
  [
    'w-full px-3 py-2',
    'border border-input rounded-lg',
    'bg-background text-foreground',
    'placeholder:text-muted-foreground',
    'transition-colors duration-200',
    'focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent',
    'disabled:cursor-not-allowed disabled:opacity-50',
  ],
  {
    variants: {
      size: {
        sm: 'h-8 text-sm [@media(any-pointer:coarse)]:text-[max(16px,0.875rem)]',
        md: 'h-10 text-base',
        lg: 'h-12 text-lg',
      },
      hasError: {
        true: 'border-destructive focus:ring-destructive',
        false: '',
      },
      labelVariant: {
        stacked: '',
        floating: 'peer placeholder:text-transparent',
      },
    },
    compoundVariants: [
      // Floating labels need extra height and asymmetric padding so both
      // the floated label and the entered text fit inside the field.
      { labelVariant: 'floating', size: 'sm', className: 'h-11 pt-4 pb-1' },
      { labelVariant: 'floating', size: 'md', className: 'h-14 pt-5 pb-1.5' },
      { labelVariant: 'floating', size: 'lg', className: 'h-16 pt-6 pb-2' },
    ],
    defaultVariants: {
      size: 'md',
      hasError: false,
      labelVariant: 'stacked',
    },
  }
);

// Bordered field box for group controls (RadioGroup / CheckboxGroup) rendered
// with labelVariant="floating". Mirrors the floating input's box metrics so
// mixed forms stay vertically aligned.
const floatingGroupVariants = cva(
  ['relative rounded-lg border border-input bg-background px-3'],
  {
    variants: {
      size: {
        sm: 'min-h-11 pt-4 pb-1',
        md: 'min-h-14 pt-5 pb-1.5',
        lg: 'min-h-16 pt-6 pb-2',
      },
      hasError: {
        true: 'border-destructive',
        false: '',
      },
    },
    defaultVariants: {
      size: 'md',
      hasError: false,
    },
  }
);

// Group label fixed in the floated position (groups have no empty state to
// float from, so the label never animates). Metrics match the floated state
// of floatingLabelVariants.
const floatingGroupLabelVariants = cva(
  ['absolute start-3 pointer-events-none select-none'],
  {
    variants: {
      size: {
        sm: 'top-0.5 text-[0.65rem]',
        md: 'top-1 text-xs',
        lg: 'top-1.5 text-sm',
      },
      hasError: {
        true: 'text-destructive',
        false: 'text-muted-foreground',
      },
    },
    defaultVariants: {
      size: 'md',
      hasError: false,
    },
  }
);

const floatingLabelVariants = cva(
  [
    'absolute start-3 pointer-events-none select-none',
    'transition-all duration-200 ease-out',
    // Rest state: vertically centered, placeholder-sized (input is empty and unfocused).
    'top-1/2 -translate-y-1/2',
    // Floated state: focused, has a value, or was autofilled → shrink and move to the top,
    // staying inside the field.
    'peer-focus:translate-y-0 peer-[:not(:placeholder-shown)]:translate-y-0 peer-autofill:translate-y-0',
  ],
  {
    variants: {
      size: {
        sm: [
          'text-sm',
          'peer-focus:top-0.5 peer-[:not(:placeholder-shown)]:top-0.5 peer-autofill:top-0.5',
          'peer-focus:text-[0.65rem] peer-[:not(:placeholder-shown)]:text-[0.65rem] peer-autofill:text-[0.65rem]',
        ],
        md: [
          'text-base',
          'peer-focus:top-1 peer-[:not(:placeholder-shown)]:top-1 peer-autofill:top-1',
          'peer-focus:text-xs peer-[:not(:placeholder-shown)]:text-xs peer-autofill:text-xs',
        ],
        lg: [
          'text-lg',
          'peer-focus:top-1.5 peer-[:not(:placeholder-shown)]:top-1.5 peer-autofill:top-1.5',
          'peer-focus:text-sm peer-[:not(:placeholder-shown)]:text-sm peer-autofill:text-sm',
        ],
      },
      hasError: {
        true: 'text-destructive',
        false: 'text-muted-foreground',
      },
    },
    defaultVariants: {
      size: 'md',
      hasError: false,
    },
  }
);

export interface InputProps
  extends
    Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'>,
    Omit<VariantProps<typeof inputVariants>, 'labelVariant'> {
  /** Error message to display below the input */
  error?: string;
  /** Helper text to display below the input */
  helperText?: string;
  /** Label for the input */
  label?: string;
  /**
   * How the label is rendered.
   * - `stacked` (default): label above the input.
   * - `floating`: label rests inside the input like a placeholder and floats
   *   to the top of the field (staying inside it) when focused or filled.
   *   Ignores `placeholder`; when `hideLabel` is set, falls back to a
   *   visually-hidden stacked label.
   */
  labelVariant?: 'stacked' | 'floating';
  /** Whether the label should be visually hidden (still accessible) */
  hideLabel?: boolean;
  /** Whether the input is required */
  required?: boolean;
  /**
   * Color of the required asterisk.
   * - `default`: destructive (hard requirement).
   * - `warning`: warning color (soft requirement / recommended).
   */
  requiredVariant?: RequiredMarkVariant;
}

type RequiredMarkVariant = 'default' | 'warning';

/** Asterisk rendered next to a label when the field is required. */
function RequiredMark({
  variant = 'default',
}: {
  variant?: RequiredMarkVariant;
}) {
  return (
    <span
      className={cn(
        'ms-1',
        variant === 'warning' ? 'text-warning' : 'text-destructive'
      )}
      aria-hidden="true"
    >
      *
    </span>
  );
}

/**
 * A styled input component with support for labels, errors, and helper text.
 *
 * @example
 * ```tsx
 * <Input label="Email" type="email" placeholder="you@example.com" />
 * <Input label="Password" type="password" error="Password is required" hasError />
 * <Input label="Account number" labelVariant="floating" />
 * ```
 */
const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      size,
      hasError,
      error,
      helperText,
      label,
      labelVariant = 'stacked',
      hideLabel,
      required,
      requiredVariant,
      disabled,
      id,
      placeholder,
      'aria-describedby': ariaDescribedBy,
      ...props
    },
    ref
  ) => {
    const generatedId = React.useId();
    const inputId = id || generatedId;
    const errorId = `${inputId}-error`;
    const helperId = `${inputId}-helper`;

    const describedByIds = [
      error ? errorId : null,
      helperText && !error ? helperId : null,
      ariaDescribedBy,
    ]
      .filter(Boolean)
      .join(' ');

    const isFloating = labelVariant === 'floating' && !!label && !hideLabel;

    const requiredMark = required && <RequiredMark variant={requiredVariant} />;

    const inputElement = (
      <input
        data-slot="input"
        id={inputId}
        ref={ref}
        className={cn(
          inputVariants({
            size,
            hasError: hasError || !!error,
            labelVariant: isFloating ? 'floating' : 'stacked',
          }),
          className
        )}
        aria-invalid={hasError || !!error}
        aria-describedby={describedByIds || undefined}
        required={required}
        disabled={disabled}
        // A single-space placeholder keeps :placeholder-shown reliable so the
        // label can float via CSS alone; a user placeholder would clash with
        // the resting label.
        placeholder={isFloating ? ' ' : placeholder}
        {...props}
      />
    );

    return (
      <div
        data-slot="input-wrapper"
        className={cn('flex flex-col gap-1.5', disabled && 'opacity-50')}
      >
        {label && !isFloating && (
          <label
            data-slot="input-label"
            htmlFor={inputId}
            className={cn(
              'text-foreground text-sm font-medium',
              hideLabel && 'sr-only'
            )}
          >
            {label}
            {requiredMark}
          </label>
        )}
        {isFloating ? (
          <div className="relative">
            {inputElement}
            <label
              data-slot="input-label"
              htmlFor={inputId}
              className={floatingLabelVariants({
                size,
                hasError: hasError || !!error,
              })}
            >
              {label}
              {requiredMark}
            </label>
          </div>
        ) : (
          inputElement
        )}
        {error && (
          <p
            id={errorId}
            data-slot="input-error"
            className="text-destructive-700 dark:text-destructive-400 text-sm"
            role="alert"
          >
            {error}
          </p>
        )}
        {helperText && !error && (
          <p
            id={helperId}
            data-slot="input-helper"
            className="text-muted-foreground text-sm"
          >
            {helperText}
          </p>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';

export {
  Input,
  RequiredMark,
  inputVariants,
  floatingLabelVariants,
  floatingGroupVariants,
  floatingGroupLabelVariants,
};
export type { RequiredMarkVariant };
