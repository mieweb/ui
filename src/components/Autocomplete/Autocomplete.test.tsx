import { describe, it, expect, vi } from 'vitest';
import { act, screen, fireEvent, within } from '@testing-library/react';
import { renderWithTheme } from '../../test/test-utils';
import { Autocomplete } from './Autocomplete';

interface Person {
  id: string;
  name: string;
}

const people: Person[] = [
  { id: '1', name: 'Sarah Johnson' },
  { id: '2', name: 'Michael Chen' },
  { id: '3', name: 'Jennifer Smith' },
];

const baseProps = {
  items: people,
  getItemKey: (p: Person) => p.id,
  renderItem: (p: Person) => <span>{p.name}</span>,
  filter: (p: Person, q: string) =>
    p.name.toLowerCase().includes(q.toLowerCase()),
  'aria-label': 'Search people',
};

describe('Autocomplete', () => {
  it('is a closed combobox by default', () => {
    renderWithTheme(<Autocomplete {...baseProps} onSelect={vi.fn()} />);
    const input = screen.getByRole('combobox', { name: /search people/i });
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('exposes the Input density slot so condensed mode applies', () => {
    renderWithTheme(<Autocomplete {...baseProps} onSelect={vi.fn()} />);
    expect(screen.getByRole('combobox')).toHaveAttribute('data-slot', 'input');
  });

  it('opens and filters results as the user types', () => {
    renderWithTheme(<Autocomplete {...baseProps} onSelect={vi.fn()} />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'sa' } });
    expect(input).toHaveAttribute('aria-expanded', 'true');
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent('Sarah Johnson');
  });

  it('calls onSelect with the chosen item and clears the query', () => {
    const onSelect = vi.fn();
    renderWithTheme(<Autocomplete {...baseProps} onSelect={onSelect} />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'michael' } });
    fireEvent.click(screen.getByRole('option', { name: /michael chen/i }));
    expect(onSelect).toHaveBeenCalledWith(people[1]);
    expect((input as HTMLInputElement).value).toBe('');
  });

  it('shows the empty message when no items match', () => {
    renderWithTheme(
      <Autocomplete
        {...baseProps}
        onSelect={vi.fn()}
        emptyMessage="No people found"
      />
    );
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'zzz' },
    });
    expect(screen.getByText('No people found')).toBeInTheDocument();
    expect(screen.queryAllByRole('option')).toHaveLength(0);
  });

  it('renders a create action and calls onCreate with the query', () => {
    const onCreate = vi.fn();
    renderWithTheme(
      <Autocomplete
        {...baseProps}
        onSelect={vi.fn()}
        onCreate={onCreate}
        createLabel={(q) => `Create "${q}"`}
      />
    );
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'zzz' },
    });
    const createBtn = screen.getByRole('option', { name: /create "zzz"/i });
    fireEvent.click(createBtn);
    expect(onCreate).toHaveBeenCalledWith('zzz');
  });

  it('supports keyboard navigation and selection', () => {
    const onSelect = vi.fn();
    renderWithTheme(<Autocomplete {...baseProps} onSelect={onSelect} />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'e' } });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('keeps keyboard selection tied to the record when async results are reordered or replaced', () => {
    const onSelect = vi.fn();
    const control = (items: Person[]) => (
      <Autocomplete
        {...baseProps}
        filter={undefined}
        value="person"
        items={items}
        dismissOnEnter
        onSelect={onSelect}
        clearOnSelect={false}
      />
    );
    const { rerender } = renderWithTheme(control(people));
    const input = screen.getByRole('combobox');
    fireEvent.focus(input);
    // An unhighlighted popup consumes Enter without committing or submitting the form.
    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(false);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    const active = input.getAttribute('aria-activedescendant');
    rerender(control([people[1], people[0]]));
    expect(input).toHaveAttribute('aria-activedescendant', active);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(people[0]);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    rerender(control([people[2]]));
    expect(input).not.toHaveAttribute('aria-activedescendant');
    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(false);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('lets Tab leave the form field without stopping on portaled options', () => {
    const onSelect = vi.fn();
    const blur = vi.fn();
    renderWithTheme(
      <Autocomplete
        {...baseProps}
        defaultValue="e"
        inputProps={{ onBlur: blur }}
        onSelect={onSelect}
      />
    );
    const input = screen.getByRole('combobox');
    fireEvent.focus(input);
    expect(
      screen.getAllByRole('option').every((option) => option.tabIndex === -1)
    ).toBe(true);
    expect(fireEvent.keyDown(input, { key: 'Tab' })).toBe(true);
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.blur(input);
    expect(blur).toHaveBeenCalledOnce();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('preserves native input overrides and composes caller keyboard/focus handlers', () => {
    const onSelect = vi.fn();
    const onFocus = vi.fn();
    const onKeyDown = vi.fn((event: { preventDefault(): void }) =>
      event.preventDefault()
    );
    renderWithTheme(
      <Autocomplete
        {...baseProps}
        defaultValue="e"
        onSelect={onSelect}
        inputProps={{
          type: 'search',
          autoComplete: 'name',
          className: 'form-field',
          onFocus,
          onKeyDown,
        }}
      />
    );
    const input = screen.getByRole('combobox');
    expect(input).toHaveAttribute('type', 'search');
    expect(input).toHaveAttribute('autocomplete', 'name');
    expect(input).toHaveClass('form-field');
    fireEvent.focus(input);
    expect(onFocus).toHaveBeenCalledOnce();
    expect(screen.getAllByRole('option').length).toBeGreaterThan(0);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(onKeyDown).toHaveBeenCalledOnce();
    expect(input).not.toHaveAttribute('aria-activedescendant');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('closes on Escape', () => {
    renderWithTheme(<Autocomplete {...baseProps} onSelect={vi.fn()} />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'sa' } });
    expect(input).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('Autocomplete label', () => {
  it('renders a stacked label associated with the input', () => {
    renderWithTheme(
      <Autocomplete
        {...baseProps}
        aria-label={undefined}
        onSelect={vi.fn()}
        label="Assignee"
      />
    );
    const input = screen.getByLabelText(/assignee/i);
    expect(input).toHaveAttribute('role', 'combobox');
    const label = document.querySelector('[data-slot="autocomplete-label"]');
    expect(label).not.toHaveClass('absolute');
  });

  it('renders a floating label and blanks the placeholder', () => {
    renderWithTheme(
      <Autocomplete
        {...baseProps}
        aria-label={undefined}
        onSelect={vi.fn()}
        label="Assignee"
        labelVariant="floating"
        placeholder="Search…"
      />
    );
    const input = screen.getByLabelText(/assignee/i);
    expect(input).toHaveClass('peer');
    expect(input).toHaveAttribute('placeholder', ' ');
    const label = document.querySelector('[data-slot="autocomplete-label"]');
    expect(label).toHaveClass('absolute');
  });

  it('shows a destructive asterisk and required attribute when required', () => {
    renderWithTheme(
      <Autocomplete
        {...baseProps}
        onSelect={vi.fn()}
        label="Assignee"
        required
      />
    );
    expect(screen.getByRole('combobox')).toBeRequired();
    const star = screen.getByText('*');
    expect(star).toHaveClass('text-destructive');
    expect(star).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows a warning asterisk for requiredVariant="warning"', () => {
    renderWithTheme(
      <Autocomplete
        {...baseProps}
        onSelect={vi.fn()}
        label="Assignee"
        labelVariant="floating"
        required
        requiredVariant="warning"
      />
    );
    expect(screen.getByText('*')).toHaveClass('text-warning');
  });
});

describe('Autocomplete grid actions', () => {
  it.each([
    ['ltr', 'ArrowRight', 'ArrowLeft'],
    ['rtl', 'ArrowLeft', 'ArrowRight'],
  ])(
    'navigates and invokes the independent action in %s while focus stays on the input',
    (dir, forward, backward) => {
      const select = vi.fn();
      const invoke = vi.fn();
      const submit = vi.fn((event: { preventDefault(): void }) =>
        event.preventDefault()
      );
      const field = (label: string, items = people, disabled = false) => (
        <form onSubmit={submit}>
          <Autocomplete
            {...baseProps}
            value="draft"
            onSelect={select}
            filter={undefined}
            dir={dir}
            items={items}
            listLabel="Directory matches"
            dismissOnEnter
            getItemAction={(person) =>
              person.id === '1'
                ? { label, disabled, onClick: invoke }
                : undefined
            }
          />
          <button type="submit">Save</button>
        </form>
      );
      const { rerender } = renderWithTheme(field('Unmask'));
      const input = screen.getByRole('combobox');
      act(() => input.focus());
      expect(input).toHaveAttribute('aria-haspopup', 'grid');
      const grid = screen.getByRole('grid', { name: 'Directory matches' });
      expect(grid.id).toBe(input.getAttribute('aria-controls'));
      expect(within(grid).queryByRole('option')).toBeNull();
      const row = within(grid).getByRole('row', { name: /Sarah Johnson/ });
      const [identity, action] = within(row).getAllByRole('gridcell');
      expect(
        within(row).getByRole('button', { name: 'Unmask' })
      ).toHaveAttribute('type', 'button');
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      expect(input).toHaveAttribute('aria-activedescendant', identity.id);
      fireEvent.keyDown(input, { key: forward });
      expect(input).toHaveAttribute('aria-activedescendant', action.id);
      expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(false);
      expect(invoke).toHaveBeenCalledOnce();
      expect(input).toHaveFocus();
      expect(input).toHaveValue('draft');
      const reordered = [people[2], people[0], people[1]];
      rerender(field('Mask again', reordered, true));
      expect(input).toHaveAttribute('aria-activedescendant', action.id);
      expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(false);
      expect(invoke).toHaveBeenCalledOnce();
      rerender(field('Mask again', reordered));
      expect(fireEvent.keyDown(input, { key: ' ' })).toBe(false);
      expect(invoke).toHaveBeenCalledTimes(2);
      expect(select).not.toHaveBeenCalled();
      expect(submit).not.toHaveBeenCalled();
      fireEvent.keyDown(input, { key: backward });
      expect(input).toHaveAttribute('aria-activedescendant', identity.id);
      expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(false);
      expect(select).toHaveBeenCalledExactlyOnceWith(people[0]);
      expect(screen.queryByRole('grid')).toBeNull();
    }
  );

  it('does not turn a withdrawn action into a selection, and lets ordinary editing and dismissal resume', () => {
    const action = vi.fn();
    const select = vi.fn();
    const field = (allowed: boolean) => (
      <Autocomplete
        {...baseProps}
        defaultValue="Sarah"
        onSelect={select}
        dismissOnEnter
        getItemAction={() =>
          allowed ? { label: 'Review', onClick: action } : undefined
        }
      />
    );
    const { rerender } = renderWithTheme(field(true));
    const input = screen.getByRole('combobox');
    act(() => input.focus());
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    rerender(field(false));
    expect(input).not.toHaveAttribute('aria-activedescendant');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(select).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(fireEvent.keyDown(input, { key: 'Home' })).toBe(true);
    expect(input).not.toHaveAttribute('aria-activedescendant');
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('grid')).toBeNull();
    expect(input).toHaveFocus();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(fireEvent.keyDown(input, { key: 'Tab' })).toBe(true);
    expect(screen.queryByRole('grid')).toBeNull();
  });
});
