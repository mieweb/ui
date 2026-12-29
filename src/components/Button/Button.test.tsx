import * as React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithTheme } from '../../test/test-utils';
import { Button } from './Button';

describe('Button', () => {
  it('renders children correctly', () => {
    renderWithTheme(<Button>Click me</Button>);
    expect(
      screen.getByRole('button', { name: /click me/i })
    ).toBeInTheDocument();
  });

  it('handles click events', () => {
    const handleClick = vi.fn();
    renderWithTheme(<Button onClick={handleClick}>Click me</Button>);

    fireEvent.click(screen.getByRole('button'));
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it('applies variant classes correctly', () => {
    const { rerender } = renderWithTheme(
      <Button variant="primary">Primary</Button>
    );
    expect(screen.getByRole('button')).toHaveClass('bg-primary-800');

    rerender(<Button variant="secondary">Secondary</Button>);
    expect(screen.getByRole('button')).toHaveClass('bg-neutral-200');

    rerender(<Button variant="outline">Outline</Button>);
    expect(screen.getByRole('button')).toHaveClass('border-primary-800');
  });

  it('applies size classes correctly', () => {
    const { rerender } = renderWithTheme(<Button size="sm">Small</Button>);
    expect(screen.getByRole('button')).toHaveClass('h-8');

    rerender(<Button size="md">Medium</Button>);
    expect(screen.getByRole('button')).toHaveClass('h-10');

    rerender(<Button size="lg">Large</Button>);
    expect(screen.getByRole('button')).toHaveClass('h-12');
  });

  it('applies hover effect classes and exposes data-variant', () => {
    const { rerender } = renderWithTheme(<Button effect="sheen">Sheen</Button>);
    const button = screen.getByRole('button');
    expect(button).toHaveClass('mie-fx-sheen');
    expect(button).toHaveAttribute('data-variant', 'primary');

    rerender(
      <Button variant="outline" effect="orbit">
        Orbit
      </Button>
    );
    expect(screen.getByRole('button')).toHaveClass('mie-fx-orbit');
    expect(screen.getByRole('button')).toHaveAttribute(
      'data-variant',
      'outline'
    );

    rerender(<Button>Plain</Button>);
    expect(screen.getByRole('button')).not.toHaveClass('mie-fx-sheen');
  });

  it('disables button when disabled prop is true', () => {
    renderWithTheme(<Button disabled>Disabled</Button>);
    const button = screen.getByRole('button');

    expect(button).toBeDisabled();
    expect(button).not.toHaveAttribute('aria-busy', 'true');
  });

  it('shows loading state correctly', () => {
    renderWithTheme(<Button isLoading>Loading</Button>);
    const button = screen.getByRole('button');

    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button.querySelector('svg')).toBeInTheDocument(); // Loading spinner
  });

  it('shows custom loading text', () => {
    renderWithTheme(
      <Button isLoading loadingText="Saving...">
        Save
      </Button>
    );
    expect(screen.getByText('Saving...')).toBeInTheDocument();
  });

  it('supports custom className', () => {
    renderWithTheme(<Button className="custom-class">Button</Button>);
    expect(screen.getByRole('button')).toHaveClass('custom-class');
  });

  it('forwards ref correctly', () => {
    const ref = vi.fn();
    renderWithTheme(<Button ref={ref}>Button</Button>);
    expect(ref).toHaveBeenCalledWith(expect.any(HTMLButtonElement));
  });

  it('supports different button types', () => {
    renderWithTheme(<Button type="submit">Submit</Button>);
    expect(screen.getByRole('button')).toHaveAttribute('type', 'submit');
  });

  it('renders left and right icons', () => {
    const LeftIcon = () => <span data-testid="left-icon">Left</span>;
    const RightIcon = () => <span data-testid="right-icon">Right</span>;

    renderWithTheme(
      <Button leftIcon={<LeftIcon />} rightIcon={<RightIcon />}>
        Button Text
      </Button>
    );

    expect(screen.getByTestId('left-icon')).toBeInTheDocument();
    expect(screen.getByTestId('right-icon')).toBeInTheDocument();
    expect(screen.getByText('Button Text')).toBeInTheDocument();
  });

  it('injects critical structural styles exactly once', () => {
    renderWithTheme(
      <>
        <Button>One</Button>
        <Button>Two</Button>
      </>
    );

    const styles = document.querySelectorAll('#mieweb-ui-button-critical');
    expect(styles).toHaveLength(1);
    expect(styles[0].textContent).toContain(
      ":where(button[data-slot='button'])"
    );
    expect(styles[0].textContent).toContain('white-space:nowrap');
    // Icons passed as children must flow inline within the label span
    expect(styles[0].textContent).toContain(
      "[data-slot='button-label'] svg{display:inline-block"
    );
  });

  it('renders SVG icons passed as children inside the inline-flow label', () => {
    renderWithTheme(
      <Button>
        <svg data-testid="child-icon" />
        Filter by Date
      </Button>
    );

    const label = screen
      .getByRole('button')
      .querySelector("[data-slot='button-label']");
    expect(label).toContainElement(screen.getByTestId('child-icon'));
    expect(label).toHaveClass('[&_svg]:inline-block', '[&_svg]:align-middle');
  });

  describe('accessibility', () => {
    it('has proper ARIA attributes', () => {
      renderWithTheme(<Button aria-label="Custom label">Button</Button>);
      expect(screen.getByRole('button')).toHaveAttribute(
        'aria-label',
        'Custom label'
      );
    });

    it('is keyboard navigable', async () => {
      const user = userEvent.setup();
      const handleClick = vi.fn();
      renderWithTheme(<Button onClick={handleClick}>Button</Button>);

      const button = screen.getByRole('button');
      button.focus();
      await user.keyboard('{Enter}');

      expect(handleClick).toHaveBeenCalled();
    });
  });

  describe('while loading', () => {
    it('keeps keyboard focus when loading starts and ends', async () => {
      const user = userEvent.setup();
      function Save() {
        const [saving, setSaving] = React.useState(false);
        return (
          <>
            <Button isLoading={saving} onClick={() => setSaving(true)}>
              Save
            </Button>
            <button type="button" onClick={() => setSaving(false)}>
              Finish
            </button>
          </>
        );
      }
      renderWithTheme(<Save />);
      const button = screen.getByRole('button', { name: 'Save' });

      await user.tab();
      await user.keyboard('{Enter}');
      expect(button).toHaveAttribute('aria-busy', 'true');
      // Browsers drop focus from a natively disabled button; jsdom doesn't.
      expect(button).not.toBeDisabled();
      expect(button).toHaveFocus();

      fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
      expect(button).not.toHaveAttribute('aria-disabled');
      expect(button).toHaveFocus();
    });

    it('stays in the tab order', async () => {
      const user = userEvent.setup();
      renderWithTheme(<Button isLoading>Save</Button>);
      await user.tab();
      expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
    });

    it('ignores clicks, Enter and Space, and hides them from ancestors', async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      const onAncestorClick = vi.fn();
      renderWithTheme(
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
        <div onClick={onAncestorClick}>
          <Button isLoading onClick={onClick}>
            Save
          </Button>
        </div>
      );
      const button = screen.getByRole('button');

      fireEvent.click(button);
      button.focus();
      await user.keyboard('{Enter}');
      await user.keyboard(' ');

      expect(onClick).not.toHaveBeenCalled();
      expect(onAncestorClick).not.toHaveBeenCalled();
    });

    it('stops Enter and Space at the button and forwards other keys', () => {
      const onKeyDown = vi.fn();
      const onAncestorKeyDown = vi.fn();
      const ui = (isLoading: boolean) => (
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions
        <div onKeyDown={onAncestorKeyDown}>
          <Button isLoading={isLoading} onKeyDown={onKeyDown}>
            Save
          </Button>
        </div>
      );
      const { rerender } = renderWithTheme(ui(true));
      const button = screen.getByRole('button');

      // fireEvent returns false when the default action was prevented, which
      // also keeps the pressed (`:active`) style from showing.
      expect(fireEvent.keyDown(button, { key: ' ' })).toBe(false);
      expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(false);
      expect(onKeyDown).not.toHaveBeenCalled();
      expect(onAncestorKeyDown).not.toHaveBeenCalled();

      for (const key of ['Tab', 'ArrowDown', 'Escape']) {
        expect(fireEvent.keyDown(button, { key })).toBe(true);
      }
      expect(onKeyDown).toHaveBeenCalledTimes(3);
      expect(onAncestorKeyDown).toHaveBeenCalledTimes(3);

      rerender(ui(false));
      expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
      expect(onKeyDown).toHaveBeenCalledTimes(4);
    });

    it('does not submit its form from the button or from a field', async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn((event: React.FormEvent) =>
        event.preventDefault()
      );
      const form = (isLoading: boolean) => (
        <form onSubmit={onSubmit}>
          <input aria-label="Name" />
          <Button type="submit" isLoading={isLoading}>
            Save
          </Button>
        </form>
      );
      const { rerender } = renderWithTheme(form(true));

      fireEvent.click(screen.getByRole('button'));
      await user.type(screen.getByLabelText('Name'), 'Ada{Enter}');
      expect(onSubmit).not.toHaveBeenCalled();

      rerender(form(false));
      await user.type(screen.getByLabelText('Name'), '{Enter}');
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    it('cannot be re-enabled by a consumer aria-disabled', () => {
      renderWithTheme(
        <Button isLoading aria-disabled={false}>
          Save
        </Button>
      );
      expect(screen.getByRole('button')).toHaveAttribute(
        'aria-disabled',
        'true'
      );
    });

    it('stays natively disabled when it is also disabled', () => {
      renderWithTheme(
        <Button isLoading disabled>
          Save
        </Button>
      );
      expect(screen.getByRole('button')).toBeDisabled();
    });

    it('is dimmed like a disabled button', () => {
      const { rerender } = renderWithTheme(<Button isLoading>Save</Button>);
      const loading = [
        'aria-disabled:opacity-50',
        'aria-disabled:pointer-events-none',
      ];
      expect(screen.getByRole('button')).toHaveClass(...loading);

      // A consumer's own aria-disabled keeps the look it has today.
      rerender(<Button aria-disabled>Save</Button>);
      for (const name of loading) {
        expect(screen.getByRole('button')).not.toHaveClass(name);
      }
    });
  });

  describe('loadingText announcement', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const wait = () => act(() => vi.advanceTimersByTime(1000));
    const spoken = (root: Element = document.body) =>
      root.querySelector(':scope > [data-slot="status-announcer"]');

    it('is announced from a live region outside the button, then cleared', () => {
      const { rerender } = renderWithTheme(
        <Button loadingText="Saving…">Save</Button>
      );
      wait();
      expect(spoken()?.textContent ?? '').toBe('');

      rerender(
        <Button isLoading loadingText="Saving…">
          Save
        </Button>
      );
      // The region has to exist before its text changes to be announced.
      expect(spoken()).toHaveAttribute('aria-live', 'polite');
      expect(spoken()).toHaveTextContent('');
      wait();
      expect(spoken()).toHaveTextContent('Saving…');
      expect(screen.getByRole('button')).toHaveAccessibleName('Saving…');

      rerender(<Button loadingText="Saving…">Save</Button>);
      expect(spoken()).toHaveTextContent('');
    });

    it('is announced inside the modal dialog that holds the button', () => {
      renderWithTheme(
        <div role="dialog" aria-modal="true" aria-label="Edit">
          <Button isLoading loadingText="Saving…">
            Save
          </Button>
        </div>
      );
      wait();
      expect(spoken(screen.getByRole('dialog'))).toHaveTextContent('Saving…');
      expect(spoken()?.textContent ?? '').toBe('');
    });

    it('is announced outside a busy live region that holds the button', () => {
      // MediaFeed's Retry: the region holds its own updates back while busy.
      renderWithTheme(
        <div role="status" aria-busy="true">
          <Button isLoading loadingText="Retrying…">
            Retry
          </Button>
        </div>
      );
      wait();
      expect(spoken()).toHaveTextContent('Retrying…');
    });

    it('survives another button that starts later and finishes first', () => {
      const pair = (second: boolean) => (
        <>
          <Button isLoading loadingText="Saving…">
            Save
          </Button>
          <Button isLoading={second} loadingText="Deleting…">
            Delete
          </Button>
        </>
      );
      const { rerender } = renderWithTheme(pair(false));
      act(() => vi.advanceTimersByTime(50));
      rerender(pair(true));
      act(() => vi.advanceTimersByTime(20));
      rerender(pair(false));
      wait();
      expect(spoken()).toHaveTextContent(/^Saving…$/);
    });

    it('is announced for each button when loads overlap', () => {
      renderWithTheme(
        <>
          <Button isLoading loadingText="Saving…">
            Save
          </Button>
          <Button isLoading loadingText="Deleting…">
            Delete
          </Button>
        </>
      );
      wait();
      expect(spoken()).toHaveTextContent('Saving…');
      expect(spoken()).toHaveTextContent('Deleting…');
      // Each message is read on its own, not the whole region again.
      expect(spoken()).not.toHaveAttribute('aria-atomic', 'true');
    });

    it('does not cut off another button that is still loading', () => {
      const pair = (first: boolean) => (
        <>
          <Button isLoading={first} loadingText="Saving…">
            Save
          </Button>
          <Button isLoading={!first} loadingText="Deleting…">
            Delete
          </Button>
        </>
      );
      const { rerender } = renderWithTheme(pair(true));
      wait();
      rerender(pair(false));
      wait();
      expect(spoken()).toHaveTextContent('Deleting…');
    });
  });
});
