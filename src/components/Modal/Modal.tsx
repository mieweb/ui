import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../utils/cn';
import { isStorybookDocsMode } from '../../utils/environment';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect';
import { Animated, AnimatedPresence, useMotionRuntime } from '../../motion';

/**
 * Modal scroll lock state manager.
 * Uses a singleton pattern with ref-like storage to track open modals
 * and manage body scroll locking across multiple modal instances.
 * Includes reset capability for testing environments.
 */
const scrollLockState = {
  count: 0,
  originalOverflow: null as string | null,
  reset() {
    this.count = 0;
    this.originalOverflow = null;
  },
};

// Export for testing environments
export const __resetScrollLockState = () => scrollLockState.reset();

const modalOverlayVariants = cva(
  ['fixed inset-0', 'bg-black/50 backdrop-blur-sm'],
  {
    variants: {},
    defaultVariants: {},
  }
);

/**
 * Entry keyframes for the CSS path only.
 *
 * Kept out of the `cva` base so they never run alongside the motion runtime —
 * both drive opacity and transform, and applied together they fight.
 *
 * Entry only: there is no CSS exit. The component unmounts the moment `open`
 * flips to false, so `data-state` is hardcoded `"open"` and closed keyframes
 * would be unreachable dead code. That missing exit is the clearest thing the
 * motion opt-in buys back.
 */
const MODAL_OVERLAY_FALLBACK_ANIMATION = 'animate-in fade-in-0';

const MODAL_CONTENT_FALLBACK_ANIMATION =
  'duration-200 animate-in fade-in-0 zoom-in-95';

const modalContentVariants = cva(
  [
    'relative w-full bg-card text-card-foreground',
    'border border-border shadow-lg',
    // Full-screen on mobile, rounded on larger screens
    'rounded-none sm:rounded-xl',
    'flex flex-col',
    // Full viewport height on mobile, constrained on larger screens
    'max-h-dvh sm:max-h-[calc(100dvh-2rem)]',
    'min-h-dvh sm:min-h-0',
    // Full-screen on mobile covers the status bar and home indicator, so
    // clear the safe areas there. Overridable for tests and native shells.
    'pt-[var(--mieweb-safe-area-top,env(safe-area-inset-top))] sm:pt-0',
    'pb-[var(--mieweb-safe-area-bottom,env(safe-area-inset-bottom))] sm:pb-0',
    // If a <form> is used as a direct child (wrapping ModalBody + ModalFooter),
    // make it participate in the flex column layout so overflow constraints work.
    '[&>form]:flex [&>form]:flex-col [&>form]:flex-1 [&>form]:min-h-0',
    'focus:outline-none',
  ],
  {
    variants: {
      size: {
        sm: 'sm:max-w-sm',
        md: 'sm:max-w-md',
        lg: 'sm:max-w-lg',
        xl: 'sm:max-w-xl',
        '2xl': 'sm:max-w-2xl',
        '3xl': 'sm:max-w-3xl',
        '4xl': 'sm:max-w-4xl',
        full: 'max-w-[calc(100vw-2rem)]',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  }
);

/** User-facing text in a Modal, for localization. */
export interface ModalLabels {
  /** Accessible name of `ModalClose`. */
  close: string;
}

export const defaultModalLabels: ModalLabels = {
  close: 'Close',
};

export interface ModalProps extends VariantProps<typeof modalContentVariants> {
  /** Whether the modal is open */
  open: boolean;
  /** Callback when the modal should close */
  onOpenChange: (open: boolean) => void;
  /** Modal content */
  children: React.ReactNode;
  /** Whether to close when clicking the overlay */
  closeOnOverlayClick?: boolean;
  /** Whether to close when pressing Escape */
  closeOnEscape?: boolean;
  /** Additional class name for the modal content */
  className?: string;
  /** ID for the modal, used for accessibility */
  id?: string;
  /** Accessible label for the modal */
  'aria-label'?: string;
  /** ID of the element that labels the modal */
  'aria-labelledby'?: string;
  /** ID of the element that describes the modal */
  'aria-describedby'?: string;
  /**
   * Element to focus when the modal closes. By default focus returns to the
   * element that had it when the modal opened. Pass this when that element
   * may be gone by then, for example a row the dialog deletes.
   */
  returnFocusRef?: React.RefObject<HTMLElement | null>;
  /** Overrides for user-facing text, for localization. */
  labels?: Partial<ModalLabels>;
}

/**
 * An accessible modal/dialog component.
 *
 * @example
 * ```tsx
 * <Modal open={isOpen} onOpenChange={setIsOpen} size="lg">
 *   <ModalHeader>
 *     <ModalTitle>Confirm Action</ModalTitle>
 *     <ModalClose />
 *   </ModalHeader>
 *   <ModalBody>
 *     Are you sure you want to continue?
 *   </ModalBody>
 *   <ModalFooter>
 *     <Button variant="secondary" onClick={() => setIsOpen(false)}>Cancel</Button>
 *     <Button onClick={handleConfirm}>Confirm</Button>
 *   </ModalFooter>
 * </Modal>
 * ```
 */
function Modal({
  open,
  onOpenChange,
  children,
  size,
  closeOnOverlayClick = true,
  closeOnEscape = true,
  className,
  id,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
  returnFocusRef,
  labels: labelOverrides,
}: ModalProps) {
  const generatedId = React.useId();
  const modalId = id || generatedId;
  const labels = { ...defaultModalLabels, ...labelOverrides };

  // `aria-labelledby` points at the default title id, which a rendered
  // ModalTitle always carries (on a span inside it when it has its own id), so
  // the name is there from the first commit, before any focus lands. The
  // attribute is dropped only once a commit shows no ModalTitle rendered:
  // `hasTitle` is `undefined` until then.
  const [hasTitle, setHasTitle] = React.useState<boolean>();
  const renderedTitles = React.useRef(0);
  const registerTitle = React.useCallback(() => {
    renderedTitles.current += 1;
    setHasTitle(true);
    return () => {
      renderedTitles.current -= 1;
      if (renderedTitles.current === 0) setHasTitle(false);
    };
  }, []);
  const pointerDownOnOverlay = React.useRef(false);

  /*
   * The dialog outlives `open`.
   *
   * With a motion runtime, `AnimatedPresence` keeps the subtree on screen until
   * its exit animation finishes. Guards keyed on `open` alone would therefore
   * release while a `role="dialog" aria-modal="true"` element is still visible:
   * Tab could reach the page behind it and body scrolling would resume under
   * it. `isGuarded` stays true until presence reports the exit is done.
   *
   * Only tracked when a runtime is actually animating. Without one the subtree
   * unmounts on the same frame, and `onExitComplete` would never fire to clear
   * the flag.
   */
  const runtime = useMotionRuntime();
  const animatesExit = Boolean(runtime?.enabled);
  const [isExiting, setIsExiting] = React.useState(false);
  const [prevOpen, setPrevOpen] = React.useState(open);

  // Derived synchronously during render (React's "adjust state when props
  // change" pattern), not in an effect. An effect runs after commit, which
  // would leave one committed frame with the dialog still on screen but
  // `isGuarded` false — the focus trap would tear down, restore focus, then
  // re-arm and yank focus into the closing dialog, with the scroll lock
  // flickering alongside. Setting state during render re-renders before
  // commit, so the guards never observe the gap.
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (open) setHasTitle(undefined);
    if (!open && animatesExit) {
      setIsExiting(true);
    }
  }

  // If the runtime disappears or is disabled mid-exit, `onExitComplete` will
  // never fire — the subtree is already gone. Without this reset the guards
  // (and the body scroll lock with them) would be held forever.
  React.useEffect(() => {
    if (!animatesExit && isExiting) {
      setIsExiting(false);
    }
  }, [animatesExit, isExiting]);

  const isGuarded = open || isExiting;

  // ModalTitle registers in its own layout effect, which runs before this one.
  // With no title rendered, drop the default `aria-labelledby` so it doesn't
  // point at an element that isn't there.
  useIsomorphicLayoutEffect(() => {
    if (open && renderedTitles.current === 0) setHasTitle(false);
  }, [open]);

  // Focus trap. Typed as `HTMLElement` because the content element is supplied
  // by `Animated`, which is element-agnostic. Focus returns to the opener when
  // the trap turns off.
  const focusTrapRef = useFocusTrap<HTMLElement>(isGuarded, {
    restoreFocus: true,
    returnFocusRef,
  });

  // Handle escape key — exclusive, so a stacked overlay above this modal
  // (nested modal, linked-section resolver) owns Escape and only the topmost
  // layer dismisses per keypress. The content ref resolves stacking from DOM
  // depth — nested modals mounting open in the same commit register their
  // effects child-first, so registration order alone would be inverted.
  useEscapeKey(
    () => {
      if (closeOnEscape && open) {
        onOpenChange(false);
      }
    },
    open,
    focusTrapRef
  );

  // Handle overlay click
  const handleOverlayClick = React.useCallback(
    (e: React.MouseEvent) => {
      const startedOnOverlay = pointerDownOnOverlay.current;
      pointerDownOnOverlay.current = false;
      if (
        closeOnOverlayClick &&
        startedOnOverlay &&
        e.target === e.currentTarget
      ) {
        onOpenChange(false);
      }
    },
    [closeOnOverlayClick, onOpenChange]
  );

  // Prevent body scroll while the modal is on screen (handles multiple modals).
  // Keyed on `isGuarded`, not `open`, so scrolling does not resume underneath a
  // dialog that is still animating out.
  // Skip scroll lock in Storybook docs mode where multiple stories render inline
  React.useEffect(() => {
    // Skip scroll lock entirely in Storybook docs mode
    if (!isGuarded || isStorybookDocsMode()) {
      return undefined;
    }

    scrollLockState.count++;
    // Only capture and set overflow when first modal opens
    if (scrollLockState.count === 1) {
      scrollLockState.originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }

    return () => {
      scrollLockState.count--;
      // Only restore overflow when last modal closes
      if (
        scrollLockState.count === 0 &&
        scrollLockState.originalOverflow !== null
      ) {
        document.body.style.overflow = scrollLockState.originalOverflow;
        scrollLockState.originalOverflow = null;
      }
    };
  }, [isGuarded]);

  return (
    <ModalContext.Provider
      value={{
        onClose: () => onOpenChange(false),
        modalId,
        labels,
        registerTitle,
      }}
    >
      {/*
        The `open` check lives inside `AnimatedPresence` rather than as an early
        `return null` above. On the CSS path this is identical — the tree
        unmounts immediately. With a motion runtime the subtree is held on
        screen until the overlay and content finish their exit animations.
      */}
      <AnimatedPresence onExitComplete={() => setIsExiting(false)}>
        {open && (
          <div
            key="modal-root"
            data-slot="modal-root"
            className="fixed inset-0 z-50"
          >
            {/* Overlay backdrop */}
            <Animated
              preset="overlay"
              mode="presence"
              className={cn(modalOverlayVariants())}
              fallbackClassName={MODAL_OVERLAY_FALLBACK_ANIMATION}
              data-state="open"
              aria-hidden="true"
            />
            {/* Scrollable centering container — click outside to close */}
            <div className="fixed inset-0 overflow-y-auto">
              {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
              <div
                className="flex min-h-full items-center justify-center p-0 sm:p-4"
                onPointerDown={(e) => {
                  pointerDownOnOverlay.current = e.target === e.currentTarget;
                }}
                onPointerUp={(e) => {
                  if (e.target !== e.currentTarget) {
                    pointerDownOnOverlay.current = false;
                  }
                }}
                onClick={handleOverlayClick}
              >
                {/* Content */}
                <Animated
                  ref={focusTrapRef}
                  preset="modalContent"
                  mode="presence"
                  role="dialog"
                  aria-modal="true"
                  aria-label={ariaLabel}
                  aria-labelledby={
                    ariaLabelledBy ||
                    (hasTitle === false ? undefined : `${modalId}-title`)
                  }
                  aria-describedby={ariaDescribedBy}
                  id={modalId}
                  tabIndex={-1}
                  data-state="open"
                  data-slot="modal"
                  className={cn(modalContentVariants({ size }), className)}
                  fallbackClassName={MODAL_CONTENT_FALLBACK_ANIMATION}
                  onClick={(e) => e.stopPropagation()}
                >
                  {children}
                </Animated>
              </div>
            </div>
          </div>
        )}
      </AnimatedPresence>
    </ModalContext.Provider>
  );
}

Modal.displayName = 'Modal';

// ============================================================================
// Modal Context
// ============================================================================

interface ModalContextValue {
  onClose: () => void;
  modalId: string;
  labels: ModalLabels;
  /** Called by ModalTitle when it mounts; returns the unregister function. */
  registerTitle: () => () => void;
}

const ModalContext = React.createContext<ModalContextValue | undefined>(
  undefined
);

function useModalContext() {
  const context = React.useContext(ModalContext);
  if (!context) {
    throw new Error('Modal components must be used within a Modal');
  }
  return context;
}

// ============================================================================
// Modal Header
// ============================================================================

export type ModalHeaderProps = React.HTMLAttributes<HTMLDivElement>;

/**
 * Header section of a Modal.
 */
const ModalHeader = React.forwardRef<HTMLDivElement, ModalHeaderProps>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      data-slot="modal-header"
      className={cn(
        'flex shrink-0 items-center justify-between',
        'border-border border-b px-6 py-4',
        className
      )}
      {...props}
    />
  )
);

ModalHeader.displayName = 'ModalHeader';

// ============================================================================
// Modal Title
// ============================================================================

export type ModalTitleProps = React.HTMLAttributes<HTMLHeadingElement>;

/**
 * Title for a Modal.
 */
const ModalTitle = React.forwardRef<HTMLHeadingElement, ModalTitleProps>(
  ({ className, children, id, ...props }, ref) => {
    const { modalId, registerTitle } = useModalContext();
    const defaultTitleId = `${modalId}-title`;
    useIsomorphicLayoutEffect(() => registerTitle(), [registerTitle]);
    return (
      <h2
        ref={ref}
        id={id ?? defaultTitleId}
        data-slot="modal-title"
        className={cn(
          'text-lg leading-none font-semibold tracking-tight',
          className
        )}
        {...props}
      >
        {id && id !== defaultTitleId ? (
          // `contents`: no box of its own, so a flex title keeps its layout.
          <span id={defaultTitleId} className="contents">
            {children}
          </span>
        ) : (
          children
        )}
      </h2>
    );
  }
);

ModalTitle.displayName = 'ModalTitle';

// ============================================================================
// Modal Close Button
// ============================================================================

export type ModalCloseProps = React.ButtonHTMLAttributes<HTMLButtonElement>;

/**
 * Close button for a Modal.
 */
const ModalClose = React.forwardRef<HTMLButtonElement, ModalCloseProps>(
  ({ className, children, onClick, ...props }, ref) => {
    const { onClose, labels } = useModalContext();

    const handleClick = React.useCallback(
      (e: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(e);
        if (!e.defaultPrevented) {
          onClose();
        }
      },
      [onClick, onClose]
    );

    return (
      <button
        ref={ref}
        type="button"
        onClick={handleClick}
        data-slot="modal-close"
        className={cn(
          'inline-flex h-8 w-8 items-center justify-center rounded-lg',
          'text-muted-foreground hover:text-foreground',
          'hover:bg-muted transition-colors',
          'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none',
          className
        )}
        aria-label={labels.close}
        {...props}
      >
        {children || <CloseIcon />}
      </button>
    );
  }
);

ModalClose.displayName = 'ModalClose';

// ============================================================================
// Modal Body
// ============================================================================

export type ModalBodyProps = React.HTMLAttributes<HTMLDivElement>;

/**
 * Main content area of a Modal.
 */
const ModalBody = React.forwardRef<HTMLDivElement, ModalBodyProps>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      data-slot="modal-body"
      className={cn('min-h-0 flex-1 overflow-y-auto px-6 py-4', className)}
      {...props}
    />
  )
);

ModalBody.displayName = 'ModalBody';

// ============================================================================
// Modal Footer
// ============================================================================

export type ModalFooterProps = React.HTMLAttributes<HTMLDivElement>;

/**
 * Footer section of a Modal, typically for action buttons.
 */
const ModalFooter = React.forwardRef<HTMLDivElement, ModalFooterProps>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      data-slot="modal-footer"
      className={cn(
        'flex shrink-0 items-center justify-end gap-3',
        'border-border border-t px-6 py-4',
        className
      )}
      {...props}
    />
  )
);

ModalFooter.displayName = 'ModalFooter';

// ============================================================================
// Close Icon
// ============================================================================

function CloseIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export {
  Modal,
  ModalHeader,
  ModalTitle,
  ModalClose,
  ModalBody,
  ModalFooter,
  modalContentVariants,
  modalOverlayVariants,
};
