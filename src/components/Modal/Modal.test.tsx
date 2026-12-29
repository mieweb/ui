import * as React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Modal, ModalClose, ModalHeader, ModalTitle } from './Modal';
import { MotionProvider } from '../../motion/MotionProvider';

describe('Modal overlay dismissal', () => {
  it.each([
    {
      pressOnOverlay: false,
      releaseOnOverlay: true,
      shouldClose: false,
      description: 'keeps the modal open when dragging from input to overlay',
    },
    {
      pressOnOverlay: true,
      releaseOnOverlay: true,
      shouldClose: true,
      description:
        'closes the modal when pressing and releasing on the overlay',
    },
    {
      pressOnOverlay: true,
      releaseOnOverlay: false,
      shouldClose: false,
      description: 'keeps the modal open when dragging from overlay to input',
    },
    {
      pressOnOverlay: false,
      releaseOnOverlay: false,
      shouldClose: false,
      description: 'keeps the modal open when clicking the input',
    },
  ])(
    '$description',
    async ({ pressOnOverlay, releaseOnOverlay, shouldClose }) => {
      const user = userEvent.setup();
      const onOpenChange = vi.fn();
      render(
        <Modal open onOpenChange={onOpenChange} aria-label="Edit text">
          <input aria-label="Text" defaultValue="Keep this text" />
        </Modal>
      );
      const input = screen.getByRole('textbox');
      const overlay = screen.getByRole('dialog').parentElement!;

      await user.pointer([
        {
          target: pressOnOverlay ? overlay : input,
          keys: '[MouseLeft>]',
        },
        {
          target: releaseOnOverlay ? overlay : input,
          keys: '[/MouseLeft]',
        },
      ]);

      if (shouldClose) {
        expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
      } else {
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(input).toHaveValue('Keep this text');
      }
    }
  );

  it('respects closeOnOverlayClick=false', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Modal
        open
        onOpenChange={onOpenChange}
        closeOnOverlayClick={false}
        aria-label="Edit text"
      >
        <input aria-label="Text" />
      </Modal>
    );

    await user.click(screen.getByRole('dialog').parentElement!);

    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

/**
 * Both modals mount open in the same commit — React runs the inner modal's
 * passive effect before the outer's, so Escape ownership must be resolved
 * from DOM depth, not effect registration order.
 */
function NestedModals() {
  const [outer, setOuter] = React.useState(true);
  const [inner, setInner] = React.useState(true);
  return (
    <Modal open={outer} onOpenChange={setOuter} aria-label="Outer host">
      <p>Outer content</p>
      <Modal open={inner} onOpenChange={setInner} aria-label="Inner dialog">
        <p>Inner content</p>
      </Modal>
    </Modal>
  );
}

describe('Modal Escape ownership', () => {
  it('dismisses initially-open nested modals one layer per Escape', async () => {
    render(<NestedModals />);
    expect(
      screen.getByRole('dialog', { name: 'Inner dialog' })
    ).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Inner dialog' })
      ).not.toBeInTheDocument()
    );
    expect(
      screen.getByRole('dialog', { name: 'Outer host' })
    ).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Outer host' })
      ).not.toBeInTheDocument()
    );
  });
});

/** A page button that opens a modal, as most consumers wire it. */
function Opener({
  children,
  returnFocusRef,
  labels,
}: {
  children?: React.ReactNode;
  returnFocusRef?: React.RefObject<HTMLElement | null>;
  labels?: React.ComponentProps<typeof Modal>['labels'];
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        returnFocusRef={returnFocusRef}
        labels={labels}
      >
        <ModalHeader>
          <ModalTitle>Edit allergy</ModalTitle>
          <ModalClose />
        </ModalHeader>
        {children}
        <button type="button" onClick={() => setOpen(false)}>
          Done
        </button>
      </Modal>
    </>
  );
}

describe('Modal focus return', () => {
  it.each([
    [
      'Escape',
      async (user: ReturnType<typeof userEvent.setup>) =>
        user.keyboard('{Escape}'),
    ],
    [
      'the close button',
      async (user: ReturnType<typeof userEvent.setup>) =>
        user.click(screen.getByRole('button', { name: 'Close' })),
    ],
    [
      'a footer button',
      async (user: ReturnType<typeof userEvent.setup>) =>
        user.click(screen.getByRole('button', { name: 'Done' })),
    ],
  ])('returns focus to the opener when closed with %s', async (_, close) => {
    const user = userEvent.setup();
    render(<Opener />);
    const open = screen.getByRole('button', { name: 'Open' });
    await user.click(open);
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    await close(user);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(open).toHaveFocus();
  });

  it('returns focus to the opener when a field inside autofocuses', async () => {
    const user = userEvent.setup();
    render(
      <Opener>
        {/* eslint-disable-next-line jsx-a11y/no-autofocus -- tests the autofocus path */}
        <input aria-label="Reaction" autoFocus />
      </Opener>
    );
    const open = screen.getByRole('button', { name: 'Open' });
    await user.click(open);
    await user.keyboard('{Escape}');
    expect(open).toHaveFocus();
  });

  it('focuses returnFocusRef instead of the opener', async () => {
    const user = userEvent.setup();
    function WithFallback() {
      const ref = React.useRef<HTMLButtonElement>(null);
      return (
        <>
          <button type="button" ref={ref}>
            Allergies
          </button>
          <Opener returnFocusRef={ref} />
        </>
      );
    }
    render(<WithFallback />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Allergies' })).toHaveFocus();
  });

  it('returns focus to the inner opener, then the page, with nested modals', async () => {
    const user = userEvent.setup();
    function Nested() {
      const [outer, setOuter] = React.useState(false);
      const [inner, setInner] = React.useState(false);
      return (
        <>
          <button type="button" onClick={() => setOuter(true)}>
            Open outer
          </button>
          <Modal open={outer} onOpenChange={setOuter} aria-label="Outer">
            <button type="button" onClick={() => setInner(true)}>
              Open inner
            </button>
            <Modal open={inner} onOpenChange={setInner} aria-label="Inner">
              <button type="button">Inner action</button>
            </Modal>
          </Modal>
        </>
      );
    }
    render(<Nested />);
    await user.click(screen.getByRole('button', { name: 'Open outer' }));
    await user.click(screen.getByRole('button', { name: 'Open inner' }));
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Open inner' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Open outer' })).toHaveFocus();
  });

  it('keeps focus that moved outside the modal before it closed', async () => {
    function ClosedElsewhere() {
      const [open, setOpen] = React.useState(true);
      return (
        <>
          <button type="button">Opener</button>
          <button type="button" onClick={() => setOpen(false)}>
            Elsewhere
          </button>
          <Modal open={open} onOpenChange={setOpen} aria-label="Edit">
            <button type="button">Inside</button>
          </Modal>
        </>
      );
    }
    render(<ClosedElsewhere />);
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
    elsewhere.focus();
    fireEvent.click(elsewhere);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(elsewhere).toHaveFocus();
  });
});

describe('Modal naming', () => {
  it('is named by its ModalTitle', () => {
    render(
      <Modal open onOpenChange={vi.fn()}>
        <ModalTitle>Edit allergy</ModalTitle>
      </Modal>
    );
    expect(
      screen.getByRole('dialog', { name: 'Edit allergy' })
    ).toBeInTheDocument();
  });

  it('does not point aria-labelledby at a title that is not rendered', () => {
    render(
      <Modal open onOpenChange={vi.fn()} aria-label="Compose">
        <button type="button">Send</button>
      </Modal>
    );
    const dialog = screen.getByRole('dialog', { name: 'Compose' });
    expect(dialog).not.toHaveAttribute('aria-labelledby');
  });

  it('keeps an aria-labelledby the caller passes', () => {
    render(
      <>
        <h2 id="custom-heading">Custom heading</h2>
        <Modal open onOpenChange={vi.fn()} aria-labelledby="custom-heading">
          <button type="button">Send</button>
        </Modal>
      </>
    );
    expect(
      screen.getByRole('dialog', { name: 'Custom heading' })
    ).toBeInTheDocument();
  });

  it('names ModalClose "Close" by default, from labels, or from aria-label', () => {
    const { rerender } = render(
      <Modal open onOpenChange={vi.fn()} aria-label="Edit">
        <ModalClose />
      </Modal>
    );
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    rerender(
      <Modal
        open
        onOpenChange={vi.fn()}
        aria-label="Edit"
        labels={{ close: 'Fermer' }}
      >
        <ModalClose />
      </Modal>
    );
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeInTheDocument();
    rerender(
      <Modal
        open
        onOpenChange={vi.fn()}
        aria-label="Edit"
        labels={{ close: 'Fermer' }}
      >
        <ModalClose aria-label="Cerrar" />
      </Modal>
    );
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeInTheDocument();
  });
});

describe('Modal naming at first focus', () => {
  /** The dialog's name, read from inside the focus handler itself. */
  function nameAtFocus(event: React.FocusEvent) {
    const dialog = (event.target as HTMLElement).closest('[role="dialog"]');
    const id = dialog?.getAttribute('aria-labelledby');
    return id ? document.getElementById(id)?.textContent : undefined;
  }

  function OpenLater({
    autofocusField,
    titleId,
  }: {
    autofocusField: boolean;
    titleId?: string;
  }) {
    const [open, setOpen] = React.useState(false);
    const [names, setNames] = React.useState<(string | null | undefined)[]>([]);
    const record = (event: React.FocusEvent) => {
      const name = nameAtFocus(event);
      setNames((all) => [...all, name]);
    };
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Open
        </button>
        <output aria-label="Names">{names.join('|')}</output>
        <Modal open={open} onOpenChange={setOpen}>
          <ModalTitle id={titleId}>Edit allergy</ModalTitle>
          {autofocusField ? (
            // eslint-disable-next-line jsx-a11y/no-autofocus -- tests the autofocus path
            <input aria-label="Reaction" autoFocus onFocus={record} />
          ) : (
            <button type="button" onFocus={record}>
              First
            </button>
          )}
        </Modal>
      </>
    );
  }

  it.each([
    ['the trap moves focus in', false],
    ['a field autofocuses', true],
  ])('is named by its title when %s', (_, autofocusField) => {
    render(<OpenLater autofocusField={autofocusField} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('status', { name: 'Names' })).toHaveTextContent(
      /^Edit allergy/
    );
  });

  it.each([
    ['the trap moves focus in', false],
    ['a field autofocuses', true],
  ])('is named by a title with its own id when %s', (_, autofocusField) => {
    render(<OpenLater autofocusField={autofocusField} titleId="allergy" />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('status', { name: 'Names' })).toHaveTextContent(
      /^Edit allergy/
    );
    expect(document.getElementById('allergy')).toHaveTextContent(
      'Edit allergy'
    );
  });

  it('keeps its title name when reopened during the exit animation', async () => {
    const user = userEvent.setup();
    function Animated() {
      const [open, setOpen] = React.useState(false);
      return (
        <MotionProvider>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          <Modal open={open} onOpenChange={setOpen}>
            <ModalTitle id="allergy">Edit allergy</ModalTitle>
            <button type="button">Save</button>
          </Modal>
        </MotionProvider>
      );
    }
    render(<Animated />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(
      screen.getByRole('dialog', { name: 'Edit allergy' })
    ).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    // Still on screen, animating out, when it opens again.
    expect(screen.getByRole('dialog', { hidden: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open', hidden: true }));
    expect(
      screen.getByRole('dialog', { name: 'Edit allergy', hidden: true })
    ).toBeInTheDocument();
  });

  it('is named by its title again after reopening', () => {
    render(<OpenLater autofocusField={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('status', { name: 'Names' })).toHaveTextContent(
      'Edit allergy|Edit allergy'
    );
  });
});

describe('Modal title with its own id', () => {
  it('adds no layout box around the title content', () => {
    render(
      <Modal open onOpenChange={vi.fn()}>
        <ModalTitle id="allergy" className="flex items-center gap-2">
          <svg aria-hidden="true" />
          <span>Edit allergy</span>
        </ModalTitle>
      </Modal>
    );
    const title = document.getElementById('allergy')!;
    expect(title.children).toHaveLength(1);
    expect(title.firstElementChild).toHaveClass('contents');
    expect(
      screen.getByRole('dialog', { name: 'Edit allergy' })
    ).toBeInTheDocument();
  });
});

describe('Modal returnFocusRef changes', () => {
  it('keeps focus in the open modal when a new returnFocusRef is passed', () => {
    function App() {
      const [count, setCount] = React.useState(0);
      const [target, setTarget] = React.useState<HTMLButtonElement | null>(
        null
      );
      // A new ref object on every count, as an inline `{ current }` would be.
      const returnFocusRef = React.useMemo(
        () => ({ current: target, count }),
        [target, count]
      );
      return (
        <>
          <button type="button" ref={setTarget}>
            Target
          </button>
          <Modal
            open
            onOpenChange={vi.fn()}
            aria-label="Edit"
            returnFocusRef={returnFocusRef}
          >
            <button type="button" onClick={() => setCount(count + 1)}>
              Rerender
            </button>
          </Modal>
        </>
      );
    }
    render(<App />);
    const rerender = screen.getByRole('button', { name: 'Rerender' });
    rerender.focus();
    fireEvent.click(rerender);
    expect(rerender).toHaveFocus();
  });
});
