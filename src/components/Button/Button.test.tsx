import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Plus } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';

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

    expect(button).toBeDisabled();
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

  it('keeps inline icon children visible and clickable', () => {
    const handleClick = vi.fn();
    renderWithTheme(
      <Button onClick={handleClick}>
        <Plus data-testid="inline-icon" aria-hidden="true" />
        Add Employee
      </Button>
    );

    const button = screen.getByRole('button', { name: 'Add Employee' });
    const icon = screen.getByTestId('inline-icon');
    expect(button).toContainElement(icon);
    expect(icon.closest('[data-slot="button-label"]')).toHaveClass(
      '[&_svg]:inline-block'
    );
    fireEvent.click(icon);
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it('preserves wrapped icons and text supplied through a fragment', () => {
    renderWithTheme(
      <Button>
        <>
          <span data-testid="icon-slot" aria-hidden="true">
            <Plus />
          </span>
          Order Testing
        </>
      </Button>
    );

    const button = screen.getByRole('button', { name: 'Order Testing' });
    expect(button).toContainElement(screen.getByTestId('icon-slot'));
  });

  it('retains truncation for text labels with explicit icon props', () => {
    renderWithTheme(
      <Button leftIcon={<Plus aria-hidden="true" />}>A long label</Button>
    );

    const button = screen.getByRole('button', { name: 'A long label' });
    const label = button.querySelector('[data-slot="button-label"]');
    expect(label).toHaveClass('truncate');
    expect(label).toHaveTextContent('A long label');
    expect(label?.querySelector('svg')).toBeNull();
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
});
