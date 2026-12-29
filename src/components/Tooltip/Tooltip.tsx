import * as React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../utils/cn';
import { useDirection } from '../../hooks/useDirection';
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';

export type TooltipPlacement =
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'start'
  | 'end';

/** Physical placements — what `start`/`end` resolve to at position time. */
type PhysicalPlacement = 'top' | 'bottom' | 'left' | 'right';

export interface TooltipProps {
  /** The content to display in the tooltip */
  content: React.ReactNode;
  /** The element that triggers the tooltip */
  children: React.ReactElement<{
    onFocus?: () => void;
    onBlur?: () => void;
    'aria-describedby'?: string;
  }>;
  /**
   * Preferred placement of the tooltip relative to the trigger. Will flip if
   * not enough space. `left`/`right` are physical; `start`/`end` are logical
   * (they follow the trigger's text direction, so `start` is right in RTL).
   */
  placement?: TooltipPlacement;
  /** Delay in ms before showing the tooltip */
  delay?: number;
  /** Whether the tooltip is disabled */
  disabled?: boolean;
  /** Controlled open state */
  open?: boolean;
  /** Callback when open state changes */
  onOpenChange?: (open: boolean) => void;
  /** Additional class name for the tooltip content */
  className?: string;
  /** Maximum width of the tooltip in pixels. Set to 'none' for no limit. Default: 250 */
  maxWidth?: number | 'none';
  /** Offset from the trigger element in pixels. Default: 8 */
  offset?: number;
}

const DEFAULT_OFFSET = 8;
const VIEWPORT_PADDING = 8;

/**
 * An accessible tooltip that opens on hover or keyboard focus.
 * Features smart positioning that automatically flips to avoid going off-screen.
 *
 * @example
 * ```tsx
 * <Tooltip content="This is a tooltip">
 *   <Button>Hover me</Button>
 * </Tooltip>
 * ```
 *
 * @example
 * ```tsx
 * // With multi-line content
 * <Tooltip content="This is a longer description that will wrap nicely" maxWidth={200}>
 *   <Button>Info</Button>
 * </Tooltip>
 * ```
 */
function Tooltip({
  content,
  children,
  placement: preferredPlacement = 'top',
  delay = 200,
  disabled = false,
  open: controlledOpen,
  onOpenChange,
  className,
  maxWidth = 250,
  offset = DEFAULT_OFFSET,
}: TooltipProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const [position, setPosition] = React.useState<{
    top: number;
    left: number;
    actualPlacement: PhysicalPlacement;
    arrowOffset: number;
  } | null>(null);
  const [isDarkMode, setIsDarkMode] = React.useState(false);

  const showTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const hideTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const [pendingHover, setPendingHover] = React.useState(false);
  const touchFocus = React.useRef(false);
  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const tooltipRef = React.useRef<HTMLDivElement>(null);
  const tooltipId = React.useId();
  const prefersReducedMotion = usePrefersReducedMotion();

  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen;

  const setOpen = React.useCallback(
    (value: boolean) => {
      if (!isControlled) {
        setUncontrolledOpen(value);
      }
      onOpenChange?.(value);
    },
    [isControlled, onOpenChange]
  );

  const clearTimeouts = React.useCallback(() => {
    if (showTimeoutRef.current) {
      clearTimeout(showTimeoutRef.current);
      showTimeoutRef.current = null;
    }
    if (hideTimeoutRef.current) {
      clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = null;
    }
  }, []);

  // Calculate optimal position for tooltip. `useDirection` is reactive, so an
  // open tooltip repositions immediately when the nearest `dir` changes.
  const direction = useDirection(wrapperRef);
  const calculatePosition = React.useCallback(() => {
    if (!wrapperRef.current || !tooltipRef.current) return;

    const triggerRect = wrapperRef.current.getBoundingClientRect();
    const tooltipRect = tooltipRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    // Resolve logical placements against the trigger's text direction.
    const rtl = direction === 'rtl';
    const resolvedPlacement: PhysicalPlacement =
      preferredPlacement === 'start'
        ? rtl
          ? 'right'
          : 'left'
        : preferredPlacement === 'end'
          ? rtl
            ? 'left'
            : 'right'
          : preferredPlacement;

    // Helper to check if placement fits
    const fitsPlacement = (p: PhysicalPlacement): boolean => {
      switch (p) {
        case 'top':
          return (
            triggerRect.top - tooltipRect.height - offset >= VIEWPORT_PADDING
          );
        case 'bottom':
          return (
            triggerRect.bottom + tooltipRect.height + offset <=
            viewportHeight - VIEWPORT_PADDING
          );
        case 'left':
          return (
            triggerRect.left - tooltipRect.width - offset >= VIEWPORT_PADDING
          );
        case 'right':
          return (
            triggerRect.right + tooltipRect.width + offset <=
            viewportWidth - VIEWPORT_PADDING
          );
      }
    };

    // Determine actual placement (flip if preferred doesn't fit)
    let actualPlacement = resolvedPlacement;
    if (!fitsPlacement(resolvedPlacement)) {
      const opposites: Record<PhysicalPlacement, PhysicalPlacement> = {
        top: 'bottom',
        bottom: 'top',
        left: 'right',
        right: 'left',
      };
      const opposite = opposites[resolvedPlacement];
      if (fitsPlacement(opposite)) {
        actualPlacement = opposite;
      } else {
        // Try perpendicular placements
        const perpendicular: PhysicalPlacement[] =
          resolvedPlacement === 'top' || resolvedPlacement === 'bottom'
            ? ['right', 'left']
            : ['bottom', 'top'];
        for (const p of perpendicular) {
          if (fitsPlacement(p)) {
            actualPlacement = p;
            break;
          }
        }
      }
    }

    // Calculate base position
    let top = 0;
    let left = 0;
    const triggerCenterX = triggerRect.left + triggerRect.width / 2;
    const triggerCenterY = triggerRect.top + triggerRect.height / 2;

    switch (actualPlacement) {
      case 'top':
        top = triggerRect.top - tooltipRect.height - offset;
        left = triggerCenterX - tooltipRect.width / 2;
        break;
      case 'bottom':
        top = triggerRect.bottom + offset;
        left = triggerCenterX - tooltipRect.width / 2;
        break;
      case 'left':
        top = triggerCenterY - tooltipRect.height / 2;
        left = triggerRect.left - tooltipRect.width - offset;
        break;
      case 'right':
        top = triggerCenterY - tooltipRect.height / 2;
        left = triggerRect.right + offset;
        break;
    }

    // Calculate arrow offset for when tooltip is constrained
    let arrowOffset = 0;
    const idealLeft = left;

    // Constrain to viewport (horizontal)
    if (left < VIEWPORT_PADDING) {
      left = VIEWPORT_PADDING;
    } else if (left + tooltipRect.width > viewportWidth - VIEWPORT_PADDING) {
      left = viewportWidth - tooltipRect.width - VIEWPORT_PADDING;
    }

    // Calculate arrow offset based on how much we shifted
    if (actualPlacement === 'top' || actualPlacement === 'bottom') {
      arrowOffset = idealLeft - left;
    }

    // Constrain to viewport (vertical)
    if (top < VIEWPORT_PADDING) {
      top = VIEWPORT_PADDING;
    } else if (top + tooltipRect.height > viewportHeight - VIEWPORT_PADDING) {
      top = viewportHeight - tooltipRect.height - VIEWPORT_PADDING;
    }

    setPosition({ top, left, actualPlacement, arrowOffset });
  }, [preferredPlacement, offset, direction]);

  // Detect dark mode from document
  React.useEffect(() => {
    if (typeof document === 'undefined') return;

    const checkDarkMode = () => {
      setIsDarkMode(document.documentElement.classList.contains('dark'));
    };

    checkDarkMode();

    // Watch for class changes on document
    const observer = new window.MutationObserver(checkDarkMode);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    return () => observer.disconnect();
  }, []);

  // Recalculate position when opened or resized.
  React.useEffect(() => {
    if (!isOpen) {
      setPosition(null);
      return;
    }

    // Initial calculation after render
    const rafId = window.requestAnimationFrame(() => {
      calculatePosition();
    });

    const handleUpdate = () => calculatePosition();
    window.addEventListener('resize', handleUpdate);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleUpdate);
    };
  }, [isOpen, calculatePosition]);

  const dismiss = React.useCallback(() => {
    clearTimeouts();
    setPendingHover(false);
    if (isOpen) setOpen(false);
  }, [clearTimeouts, isOpen, setOpen]);

  // Listen only while visible or waiting for the hover delay. A scroll in
  // a nested container or a press elsewhere can move focus under a dialog.
  React.useEffect(() => {
    if (!isOpen && !pendingHover) return;
    if (disabled) {
      clearTimeouts();
      setPendingHover(false);
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('pointerdown', dismiss, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('pointerdown', dismiss, true);
    };
  }, [clearTimeouts, disabled, dismiss, isOpen, pendingHover]);

  React.useEffect(() => clearTimeouts, [clearTimeouts]);

  // Pointer events let a mouse on a touch-capable device still hover,
  // without interpreting a tap's compatibility mouse events as hover.
  const handlePointerEnter = (event: React.PointerEvent) => {
    if (disabled || event.pointerType === 'touch') return;
    clearTimeouts();
    if (isOpen) return;
    setPendingHover(true);
    showTimeoutRef.current = setTimeout(() => {
      setPendingHover(false);
      setOpen(true);
    }, delay);
  };

  const handlePointerLeave = (event: React.PointerEvent) => {
    if (event.pointerType === 'touch') return;
    clearTimeouts();
    setPendingHover(false);
    if (isOpen) hideTimeoutRef.current = setTimeout(() => setOpen(false), 100);
  };

  // A click handler or a closing dialog can restore focus well after a tap.
  // Text inputs still match :focus-visible then. Tab can start elsewhere.
  const resetTouchFocus = React.useCallback(function reset() {
    touchFocus.current = false;
    window.removeEventListener('keydown', reset, true);
  }, []);
  React.useEffect(() => resetTouchFocus, [resetTouchFocus]);

  const handleFocus = (event: React.FocusEvent) => {
    if (
      disabled ||
      touchFocus.current ||
      !event.target.matches(':focus-visible')
    )
      return;
    clearTimeouts();
    setPendingHover(false);
    if (!isOpen) setOpen(true);
  };

  // Listen on the wrapper so the trigger keeps its own focus handlers.
  const description = children.props['aria-describedby'];
  const trigger = React.cloneElement(children, {
    'aria-describedby':
      isOpen && !disabled
        ? [description, tooltipId].filter(Boolean).join(' ')
        : description,
  });

  // Arrow styles based on actual placement - using inline styles for border triangle
  // Arrow color matches tooltip background (neutral-900 in light mode, neutral-100 in dark mode)
  const getArrowStyle = (isDark: boolean): React.CSSProperties => {
    if (!position) return {};
    const { actualPlacement, arrowOffset } = position;

    const baseStyle: React.CSSProperties = {
      position: 'absolute',
      width: 0,
      height: 0,
      borderStyle: 'solid',
      // Must use content-box for CSS border triangle to work (Tailwind sets border-box globally)
      boxSizing: 'content-box',
    };

    const arrowSize = 5;
    // Match tooltip background colors: bg-neutral-900 (#171717) / dark:bg-neutral-100 (#f5f5f5)
    const arrowColor = isDark ? '#f5f5f5' : '#171717';

    // Use arrowSize for positioning to create slight overlap with tooltip body
    const arrowOffset2 = arrowSize;

    switch (actualPlacement) {
      case 'top':
        return {
          ...baseStyle,
          bottom: -arrowOffset2,
          left: `calc(50% + ${arrowOffset}px)`,
          transform: 'translateX(-50%)',
          borderWidth: `${arrowSize}px ${arrowSize}px 0 ${arrowSize}px`,
          borderColor: `${arrowColor} transparent transparent transparent`,
        };
      case 'bottom':
        return {
          ...baseStyle,
          top: -arrowOffset2,
          left: `calc(50% + ${arrowOffset}px)`,
          transform: 'translateX(-50%)',
          borderWidth: `0 ${arrowSize}px ${arrowSize}px ${arrowSize}px`,
          borderColor: `transparent transparent ${arrowColor} transparent`,
        };
      case 'left':
        return {
          ...baseStyle,
          right: -arrowOffset2,
          top: '50%',
          transform: 'translateY(-50%)',
          borderWidth: `${arrowSize}px 0 ${arrowSize}px ${arrowSize}px`,
          borderColor: `transparent transparent transparent ${arrowColor}`,
        };
      case 'right':
        return {
          ...baseStyle,
          left: -arrowOffset2,
          top: '50%',
          transform: 'translateY(-50%)',
          borderWidth: `${arrowSize}px ${arrowSize}px ${arrowSize}px 0`,
          borderColor: `transparent ${arrowColor} transparent transparent`,
        };
    }
  };

  return (
    <div
      ref={wrapperRef}
      className="relative inline-flex"
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onPointerDownCapture={(event) => {
        if (event.pointerType !== 'touch') {
          resetTouchFocus();
          return;
        }
        touchFocus.current = true;
        window.addEventListener('keydown', resetTouchFocus, true);
      }}
      onPointerCancel={resetTouchFocus}
      onFocus={handleFocus}
      onBlur={dismiss}
    >
      {trigger}
      {isOpen &&
        !disabled &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            data-slot="tooltip"
            aria-hidden={!isOpen}
            style={{
              position: 'fixed',
              top: position?.top ?? -9999,
              // rtl-ignore -- fixed viewport coordinate; direction is handled
              left: position?.left ?? -9999,
              maxWidth: maxWidth === 'none' ? undefined : maxWidth,
              visibility: position ? 'visible' : 'hidden',
              // Use inline styles to ensure they work in portals (rendered outside React tree)
              backgroundColor: isDarkMode ? '#f5f5f5' : '#171717', // neutral-100 / neutral-900
              color: isDarkMode ? '#171717' : '#ffffff', // neutral-900 / white
              fontFamily:
                'var(--mieweb-font-sans, ui-sans-serif, system-ui, sans-serif)',
            }}
            className={cn(
              'pointer-events-none z-[9999] px-3 py-1.5 text-xs',
              'rounded-md shadow-md',
              'leading-normal font-semibold',
              !prefersReducedMotion && position && 'animate-fade-in',
              className
            )}
          >
            {content}
            {position && (
              <span style={getArrowStyle(isDarkMode)} aria-hidden="true" />
            )}
          </div>,
          document.body
        )}
    </div>
  );
}

Tooltip.displayName = 'Tooltip';

export { Tooltip };
