import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

function simulateViewport(initialWidth: number) {
  let width = initialWidth;
  const events = new globalThis.EventTarget();
  const base = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...base(query),
    matches:
      query === '(max-width: 639px)'
        ? width < 640
        : query === '(min-width: 1024px)' && width >= 1024,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  }));
  return (nextWidth: number) =>
    act(() => {
      width = nextWidth;
      events.dispatchEvent(new Event('change'));
    });
}

afterEach(() => vi.restoreAllMocks());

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

  it('shows permitted age independently and a civil birth date only on visible people', () => {
    const input = props();
    const person = { ...local, age: 0, birthDate: '2000-02-29' };
    const { rerender } = render(
      <EntitySearch {...input} lang="en-US" items={[person]} />
    );
    const result = () => screen.getByRole('button', { name: /Phil Dunphy/ });
    expect(result()).toHaveAccessibleName(/Age 0.*Date of birth Feb 29, 2000/);
    expect(result().querySelector('time')).toHaveAttribute(
      'datetime',
      '2000-02-29'
    );
    rerender(
      <EntitySearch {...input} items={[{ ...person, state: 'masked' }]} />
    );
    expect(result()).toHaveAccessibleName(/Age 0/);
    expect(result()).not.toHaveTextContent('Date of birth');
    expect(result().querySelector('time')).toBeNull();
    for (const kind of ['organization', undefined] as const) {
      rerender(<EntitySearch {...input} items={[{ ...person, kind }]} />);
      expect(result()).not.toHaveTextContent(/Age|Date of birth/);
    }
  });

  it('omits partial or invalid civil dates and never infers a missing value', () => {
    const input = props();
    const { rerender } = render(<EntitySearch {...input} items={[local]} />);
    const result = () => screen.getByRole('button', { name: /Phil Dunphy/ });
    for (const birthDate of [
      undefined,
      '2000',
      '2000-02',
      '1900-02-29',
      '2005-02-30',
      '0000-01-01',
      '2000-02-29T00:00:00Z',
    ]) {
      rerender(
        <EntitySearch {...input} items={[{ ...local, age: 37, birthDate }]} />
      );
      expect(result()).toHaveTextContent('Age 37');
      expect(result().querySelector('time')).toBeNull();
    }
    rerender(
      <EntitySearch
        {...input}
        items={[{ ...local, birthDate: '2000-02-29' }]}
      />
    );
    expect(result().querySelector('time')).toBeInTheDocument();
    expect(result()).not.toHaveTextContent('Age');
  });

  it('localizes age and birth date in the compact Arabic picker', () => {
    render(
      <EntitySearch
        {...props()}
        mode="picker"
        lang="ar-EG"
        dir="rtl"
        labels={{ age: 'العمر', birthDate: 'تاريخ الميلاد' }}
        items={[{ ...local, age: 12, birthDate: '2000-02-29' }]}
      />
    );
    fireEvent.focus(screen.getByRole('combobox', { name: 'Search contacts' }));
    const option = screen.getByRole('option', { name: /Phil Dunphy/ });
    expect(option).toHaveAccessibleName(/العمر ١٢.*تاريخ الميلاد/);
    expect(option.querySelector('time')).toHaveTextContent(
      new Intl.DateTimeFormat('ar-EG', {
        dateStyle: 'medium',
        calendar: 'gregory',
        timeZone: 'UTC',
      }).format(new Date(Date.UTC(2000, 1, 29)))
    );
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

  it('opens one compact options group and sends the existing query to one-tap Add', () => {
    simulateViewport(390);
    const input = props();
    const add = vi.fn();
    const command = vi.fn();
    render(
      <EntitySearch
        {...input}
        onAdd={add}
        actions={<button onClick={command}>Break Glass</button>}
      />
    );
    const more = screen.getByRole('button', { name: 'More options' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', { name: 'Directory' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add contact' }));
    expect(add).toHaveBeenCalledExactlyOnceWith('Patel');
    fireEvent.click(more);
    const panel = within(screen.getByRole('group', { name: 'More options' }));
    expect(more).toHaveAttribute('aria-expanded', 'true');
    fireEvent.change(panel.getByRole('combobox', { name: 'Directory' }), {
      target: { value: 'protected' },
    });
    expect(input.onSourceChange).toHaveBeenCalledExactlyOnceWith('protected');
    expect(more).toHaveFocus();
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    fireEvent.click(screen.getByRole('button', { name: 'Break Glass' }));
    expect(command).toHaveBeenCalledOnce();
    expect(more).toHaveFocus();
    expect(screen.queryByRole('group', { name: 'More options' })).toBeNull();
    fireEvent.click(more);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps host selections open and omits More when there is nothing to configure', () => {
    simulateViewport(320);
    const input = {
      ...props(),
      sources: [{ id: 'local', label: 'Local' }],
      source: 'local',
    };
    const { rerender } = render(
      <EntitySearch {...input} items={[]} actions={<>{false}</>} />
    );
    expect(screen.queryByRole('button', { name: 'More options' })).toBeNull();
    expect(
      screen.getByText('Local', {
        selector: '[data-slot="entity-search-active-source"]',
      })
    ).toBeVisible();
    const permission = (
      <select aria-label="Contacts permission" defaultValue="limited">
        <option value="limited">Limited</option>
        <option value="all">Full</option>
      </select>
    );
    rerender(
      <EntitySearch
        {...input}
        actions={permission}
        labels={{ moreOptions: 'خيارات إضافية' }}
      />
    );
    const more = screen.getByRole('button', { name: 'خيارات إضافية' });
    fireEvent.click(more);
    const select = screen.getByRole('combobox', {
      name: 'Contacts permission',
    });
    fireEvent.change(select, { target: { value: 'all' } });
    expect(more).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(more);
    fireEvent.click(more);
    expect(
      screen.getByRole('combobox', { name: 'Contacts permission' })
    ).toHaveValue('all');
    fireEvent.mouseDown(document.body);
    expect(more).toHaveAttribute('aria-expanded', 'false');
  });

  it('changes the source presentation as the viewport, mode and number of sources change', () => {
    const resize = simulateViewport(390);
    const input = props();
    const { rerender } = render(<EntitySearch {...input} />);
    const search = screen.getByRole('searchbox', { name: 'Search contacts' });
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    resize(1200);
    const group = within(screen.getByRole('radiogroup', { name: 'Directory' }));
    expect(group.getByRole('radio', { name: 'All' })).toBeChecked();
    fireEvent.click(group.getByRole('radio', { name: 'Protected' }));
    expect(input.onSourceChange).toHaveBeenCalledExactlyOnceWith('protected');
    expect(search).toHaveValue('Patel');
    resize(390);
    expect(
      screen.getByRole('button', { name: 'More options' })
    ).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('radiogroup')).toBeNull();
    resize(768);
    expect(
      screen.getByRole('combobox', { name: 'Directory' })
    ).toBeInTheDocument();
    resize(1200);
    rerender(
      <EntitySearch
        {...input}
        sources={Array.from({ length: 7 }, (_, n) => ({
          id: String(n),
          label: String(n),
        }))}
      />
    );
    expect(
      screen.getByRole('combobox', { name: 'Directory' })
    ).toBeInTheDocument();
    rerender(<EntitySearch {...input} mode="picker" />);
    expect(
      screen.getByRole('combobox', { name: 'Directory' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: 'Search contacts' })
    ).toHaveValue('Patel');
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

describe('embedded chart picker', () => {
  const field: EntitySearchProps = {
    mode: 'picker',
    query: '',
    items: [protectedRow],
    onQueryChange: vi.fn(),
    onSelect: vi.fn(),
    inputProps: { id: 'chart', required: true, 'aria-describedby': 'hint' },
  };

  it.each([390, 1200])(
    'integrates one Add button and a More disclosure into the picker at %ipx',
    (width) => {
      simulateViewport(width);
      const onAdd = vi.fn();
      const action = vi.fn();
      const input = props();
      const { container } = render(
        <EntitySearch
          {...input}
          mode="picker"
          pickerAppearance="pill"
          onAdd={onAdd}
          actions={
            <button type="button" aria-haspopup="dialog" onClick={action}>
              Break Glass
            </button>
          }
        />
      );
      const query = screen.getByRole('combobox', { name: 'Search contacts' });
      const add = screen.getByRole('button', { name: 'Add contact' });
      const more = screen.getByRole('button', { name: 'More options' });
      const bar = container.querySelector<HTMLElement>(
        '[data-slot="entity-search-bar"]'
      )!;
      expect(bar).toContainElement(query);
      expect(bar).toContainElement(add);
      expect(bar).toContainElement(more);
      expect(screen.queryByRole('button', { name: 'Break Glass' })).toBeNull();
      vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue(
        new globalThis.DOMRect(16, 80, 350, 46)
      );
      fireEvent.focus(query);
      const list = screen.getByRole('listbox');
      expect(list).toHaveStyle({ width: '350px', left: '16px', top: '130px' });
      expect(
        within(list).queryByRole('option', { name: 'Add contact' })
      ).toBeNull();
      fireEvent.click(add);
      expect(onAdd).toHaveBeenCalledExactlyOnceWith(input.query);
      fireEvent.click(more);
      expect(more).toHaveAttribute('aria-expanded', 'true');
      const group = screen.getByRole('group', { name: 'More options' });
      const command = within(group).getByRole('button', {
        name: 'Break Glass',
      });
      const select = within(group).getByRole('combobox', { name: 'Directory' });
      expect(
        command.compareDocumentPosition(select) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
      fireEvent.click(command);
      expect(action).toHaveBeenCalledOnce();
      expect(more).toHaveFocus();
      expect(more).toHaveAttribute('aria-expanded', 'false');
      fireEvent.click(more);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(more).toHaveFocus();
      expect(screen.queryByRole('group')).toBeNull();
    }
  );

  it('exposes only the offered suggestion command and keeps its click separate from chart selection', () => {
    const input = props();
    const reveal = vi.fn();
    render(
      <EntitySearch
        {...input}
        mode="picker"
        pickerAppearance="pill"
        getItemAction={(item) =>
          item.state === 'masked'
            ? {
                label: 'Unmask',
                ariaLabel: 'Unmask protected identity',
                onClick: reveal,
              }
            : undefined
        }
      />
    );
    const query = screen.getByRole('combobox', { name: 'Search contacts' });
    act(() => query.focus());
    const grid = screen.getByRole('grid', { name: 'Search results' });
    const row = within(grid).getByRole('row', { name: /Ale••• P/ });
    const action = within(row).getByRole('button', {
      name: 'Unmask protected identity',
    });
    fireEvent.click(action);
    expect(reveal).toHaveBeenCalledOnce();
    expect(input.onSelect).not.toHaveBeenCalled();
    expect(input.onQueryChange).not.toHaveBeenCalled();
    expect(query).toHaveValue('Patel');
    expect(query).toHaveFocus();
    expect(grid).toBeVisible();
    expect(within(grid).getAllByRole('row')[1]).not.toHaveTextContent('Unmask');
    fireEvent.click(within(row).getByRole('button', { name: /Ale••• P/ }));
    expect(input.onSelect).toHaveBeenCalledExactlyOnceWith(protectedRow);
    expect(screen.queryByRole('grid')).toBeNull();
  });

  it('keeps an unconfigured pill readable without drawing inactive actions', () => {
    render(<EntitySearch {...field} pickerAppearance="pill" />);
    fireEvent.focus(screen.getByRole('combobox'));
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('uses a native form label and stays quiet until enough characters are typed', () => {
    const wrapper = (options: Partial<EntitySearchProps>) => (
      <form>
        <label htmlFor="chart">Patient chart</label>
        <span id="hint">Choose a record</span>
        <EntitySearch {...field} {...options} />
      </form>
    );
    const { rerender } = render(wrapper({}));
    const input = screen.getByRole('combobox', { name: 'Patient chart' });
    expect(input).toBeRequired();
    expect(input).toHaveAccessibleDescription('Choose a record');
    fireEvent.focus(input);
    for (const query of ['', '   ', 'x']) {
      rerender(wrapper({ query, minQueryLength: 2, loading: true }));
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      expect(screen.queryByRole('listbox')).toBeNull();
      expect(screen.queryByRole('status')).toBeNull();
    }
    const sources = [{ id: 'protected', label: 'Private' }];
    rerender(wrapper({ minQueryLength: 0, sources, onSourceChange: vi.fn() }));
    fireEvent.focus(input);
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(
      screen.getByRole('option', { name: /Ale••• P.*Private/ })
    ).toBeVisible();
    rerender(wrapper({ inputProps: { id: 'chart', disabled: true } }));
    expect(input).toBeDisabled();
    expect(screen.queryByRole('option')).toBeNull();
  });

  it('withholds pending rows, shows failure and empty feedback, and quiets a committed selection', () => {
    const { rerender } = render(
      <EntitySearch {...field} query="Patel" loading />
    );
    const input = screen.getByRole('combobox');
    fireEvent.focus(input);
    expect(screen.getByRole('status')).toHaveTextContent('Searching…');
    expect(screen.queryByRole('option')).toBeNull();
    rerender(
      <EntitySearch {...field} query="Patel" items={[]} error="Offline" />
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Offline');
    rerender(<EntitySearch {...field} query="Patel" items={[]} />);
    expect(screen.getByRole('status')).toHaveTextContent('No matches');
    rerender(<EntitySearch {...field} query="Patel" />);
    expect(screen.getByRole('option', { name: /Ale••• P/ })).toBeVisible();
    rerender(
      <EntitySearch
        {...field}
        query={protectedRow.label}
        selected={protectedRow}
      />
    );
    fireEvent.blur(input);
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input).toHaveValue(protectedRow.label);
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('option')).toBeNull();
    fireEvent.change(input, { target: { value: 'Phil' } });
    expect(field.onQueryChange).toHaveBeenCalledWith('Phil');
    rerender(<EntitySearch {...field} query="Phil" items={[local]} />);
    expect(screen.getByRole('option', { name: /Phil Dunphy/ })).toBeVisible();
  });
});

describe('built-in contact import', () => {
  const adapter = {
    contactNotes: true,
    capabilities: { qr: 'available' as const },
    scan: vi.fn(async () => ({
      status: 'captured' as const,
      kind: 'barcode' as const,
      value: 'mailto:visible@example.test',
    })),
  };

  it('opens from the public picker create option, prefills the query and returns the edited draft to the caller', async () => {
    const input = { ...props(), onAdd: vi.fn() };
    const save = vi.fn();
    const close = vi.fn();
    render(
      <EntitySearch
        {...input}
        items={[]}
        mode="picker"
        query="Northside"
        contactImport={{ adapter, onSave: save, onClose: close }}
      />
    );
    const field = screen.getByRole('combobox', { name: 'Search contacts' });
    fireEvent.focus(field);
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    fireEvent.keyDown(field, { key: 'Enter' });
    const sheet = within(
      await screen.findByRole('dialog', { name: 'Add contact' })
    );
    fireEvent.click(sheet.getByRole('button', { name: 'Enter manually' }));
    expect(sheet.getByRole('textbox', { name: 'Name' })).toHaveValue(
      'Northside'
    );
    fireEvent.click(sheet.getByRole('button', { name: 'Save contact' }));
    await vi.waitFor(() => expect(close).toHaveBeenCalledWith('saved'));
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Northside', kind: 'person' }),
      expect.any(AbortSignal)
    );
    expect(input.onAdd).not.toHaveBeenCalled();
  });

  it('checks visible search fields for duplicate contact methods; opening one uses the host selection callback', async () => {
    const input = props();
    const visible = {
      ...local,
      label: 'Practice front desk',
      secondary: 'visible@example.test',
    };
    render(
      <EntitySearch
        {...input}
        items={[
          visible,
          { ...protectedRow, secondary: 'visible@example.test' },
        ]}
        contactImport={{ adapter, onSave: vi.fn() }}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add contact' }));
    fireEvent.click(screen.getByRole('button', { name: 'Scan a QR code' }));
    const review = within(
      await screen.findByRole('dialog', { name: 'Review scan' })
    );
    expect(review.getByText('Possible duplicate')).toBeVisible();
    expect(review.queryByText(protectedRow.label)).toBeNull();
    fireEvent.click(
      review.getByRole('button', {
        name: 'View existing contact Practice front desk',
      })
    );
    expect(input.onSelect).toHaveBeenCalledWith(visible);
  });

  it('removing the last writable destination closes the editor and discards its draft', async () => {
    const input = props();
    const config = { adapter, onSave: vi.fn() };
    const { rerender } = render(
      <EntitySearch {...input} query="Initial" contactImport={config} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add contact' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enter manually' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
      target: { value: 'Abandoned draft' },
    });
    rerender(
      <EntitySearch
        {...input}
        query="Next"
        contactImport={{ ...config, destinations: [] }}
      />
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add contact' })).toBeNull();
    rerender(<EntitySearch {...input} query="Next" contactImport={config} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add contact' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enter manually' }));
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Next');
    expect(config.onSave).not.toHaveBeenCalled();
  });
});
