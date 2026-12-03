import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  EntitySearch,
  type EntitySearchItem,
  type EntitySearchProps,
} from './index';

const local: EntitySearchItem = {
  ref: 'same-id',
  source: 'local',
  kind: 'person',
  state: 'visible',
  label: 'Phil Dunphy',
};
const protectedRow: EntitySearchItem = {
  ref: 'same-id',
  source: 'protected',
  kind: 'person',
  state: 'masked',
  label: 'Ale••• P.',
};

function props(): EntitySearchProps {
  return {
    items: [protectedRow, local],
    query: 'Patel',
    onQueryChange: vi.fn(),
    sources: [
      { id: 'all', label: 'All' },
      { id: 'local', label: 'Local' },
      { id: 'protected', label: 'Protected' },
    ],
    source: 'all',
    onSourceChange: vi.fn(),
    onSelect: vi.fn(),
  };
}

describe('EntitySearch', () => {
  it('respects supplied order, masked labels and source-scoped selection', () => {
    const input = props();
    render(<EntitySearch {...input} selected={local} />);
    const list = screen.getByRole('list', { name: 'Search results' });
    const [masked, visible] = within(list).getAllByRole('button');
    expect(masked).toHaveAccessibleName(/Ale••• P\..*Protected identity/);
    expect(masked).not.toHaveAttribute('aria-current');
    expect(visible).toHaveAccessibleName(/Phil Dunphy/);
    expect(visible).toHaveAttribute('aria-current', 'true');
    expect(list).not.toHaveTextContent('Patel');
    fireEvent.click(masked);
    expect(input.onSelect).toHaveBeenCalledWith(protectedRow);
    expect(screen.getByRole('status')).toHaveTextContent('2 results');
  });

  it('uses portraits and extra identity details only on visible rows', () => {
    const input = props();
    const privatePhoto = '/private-alex.jpg';
    render(
      <EntitySearch
        {...input}
        items={[
          { ...protectedRow, photoUrl: privatePhoto, secondary: 'Alex Patel' },
          { ...local, photoUrl: '/phil.jpg', secondary: 'Family' },
        ]}
      />
    );
    const [masked, visible] = within(screen.getByRole('list')).getAllByRole(
      'button'
    );
    expect(masked.querySelector('img')).toBeNull();
    expect(masked).not.toHaveTextContent('Alex Patel');
    expect(visible.querySelector('img')).toHaveAttribute('src', '/phil.jpg');
    expect(visible).toHaveAccessibleName(/Phil Dunphy.*Family.*Local/);
  });

  it('isolates the direction of each permitted label, context and search query', () => {
    const row = { ...protectedRow, context: 'Monday 09:00' };
    const input = { ...props(), dir: 'rtl', items: [row] };
    const { rerender } = render(<EntitySearch {...input} />);
    const result = screen.getByRole('button', { name: /Ale••• P\./ });
    for (const text of [row.label, row.context]) {
      const field = within(result).getByText(text);
      expect(field.tagName).toBe('BDI');
      expect(field).toHaveAttribute('dir', 'auto');
    }
    expect(screen.getByRole('searchbox')).toHaveAttribute('dir', 'auto');
    rerender(<EntitySearch {...input} mode="picker" />);
    expect(
      screen.getByRole('combobox', { name: 'Search contacts' })
    ).toHaveAttribute('dir', 'auto');
  });

  it('preserves the controlled query when switching the source or selecting', () => {
    const input = props();
    render(<EntitySearch {...input} />);
    const query = screen.getByRole('searchbox', { name: 'Search contacts' });
    fireEvent.change(query, { target: { value: 'Phil' } });
    expect(input.onQueryChange).toHaveBeenCalledWith('Phil');
    fireEvent.change(screen.getByRole('combobox', { name: 'Directory' }), {
      target: { value: 'local' },
    });
    expect(input.onSourceChange).toHaveBeenCalledWith('local');
    fireEvent.click(screen.getByRole('button', { name: /Phil Dunphy/ }));
    expect(input.onQueryChange).toHaveBeenCalledTimes(1);
    expect(query).toHaveValue('Patel');
  });

  it('reports partial failure alongside usable results and can retry', () => {
    const input = props();
    const retry = vi.fn();
    const { rerender } = render(
      <EntitySearch
        {...input}
        error="Protected directory unavailable"
        onRetry={retry}
      />
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Protected directory unavailable'
    );
    expect(screen.getByRole('list')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
    rerender(<EntitySearch {...input} items={[]} error="Local unavailable" />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    rerender(<EntitySearch {...input} items={[]} loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Searching…');
    rerender(<EntitySearch {...input} items={[]} />);
    expect(screen.getByRole('status')).toHaveTextContent('No matches');
  });

  it('lets the host enable Add independently of search results', () => {
    const input = props();
    const onAdd = vi.fn();
    const { rerender } = render(<EntitySearch {...input} />);
    expect(
      screen.queryByRole('button', { name: 'Add contact' })
    ).not.toBeInTheDocument();
    rerender(<EntitySearch {...input} items={[]} onAdd={onAdd} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add contact' }));
    expect(onAdd).toHaveBeenCalledWith('Patel');
  });

  it('passes a masked surname match through the picker and supports keyboard selection', () => {
    const input = props();
    render(<EntitySearch {...input} mode="picker" />);
    const query = screen.getByRole('combobox', { name: 'Search contacts' });
    fireEvent.focus(query);
    expect(
      screen.getByRole('option', { name: /Ale••• P\./ })
    ).toBeInTheDocument();
    fireEvent.keyDown(query, { key: 'ArrowDown' });
    fireEvent.keyDown(query, { key: 'Enter' });
    expect(input.onSelect).toHaveBeenCalledWith(protectedRow);
    expect(input.onQueryChange).not.toHaveBeenCalled();
    expect(query).toHaveValue('Patel');
  });

  it('uses the same Add callback in picker mode and supports host-localized labels', () => {
    const input = props();
    const onAdd = vi.fn();
    render(
      <EntitySearch
        {...input}
        mode="picker"
        onAdd={onAdd}
        labels={{ search: 'بحث', add: 'إضافة', source: 'دليل' }}
        dir="rtl"
      />
    );
    const query = screen.getByRole('combobox', { name: 'بحث' });
    fireEvent.focus(query);
    fireEvent.click(screen.getByRole('option', { name: 'إضافة' }));
    expect(onAdd).toHaveBeenCalledWith('Patel');
    expect(screen.getByRole('combobox', { name: 'دليل' })).toBeInTheDocument();
  });
});
