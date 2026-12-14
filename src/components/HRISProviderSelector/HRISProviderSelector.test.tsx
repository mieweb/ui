import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { HRISProviderSelector } from './HRISProviderSelector';

const provider = { id: 'fixture', displayName: 'Payroll Demo' };
const connected = {
  ...provider,
  connected: true,
  statusMessage: 'Import manually.',
};

describe('HRISProviderSelector', () => {
  it('shows the granted action without offering company-wide changes', async () => {
    const user = userEvent.setup();
    const onRefreshSync = vi.fn();
    renderWithTheme(
      <HRISProviderSelector
        currentProvider={connected}
        providers={[]}
        onRefreshSync={onRefreshSync}
        labels={{
          refreshSync: 'Import people',
          never: 'None yet',
          syncPending: '',
        }}
      />
    );
    expect(
      screen.queryByRole('button', { name: 'Disconnect' })
    ).not.toBeInTheDocument();
    expect(screen.getByText('Import manually.')).toBeInTheDocument();
    expect(screen.getByText('None yet')).toBeInTheDocument();
    expect(screen.queryByText(/automatically sync/i)).not.toBeInTheDocument();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(onRefreshSync).toHaveBeenCalledTimes(1);
  });
  it('supports read-only connections and keeps localized dates readable', () => {
    const lastSync = '2026-08-11T01:20:00Z';
    renderWithTheme(
      <HRISProviderSelector
        locale="es-MX"
        currentProvider={{ ...connected, lastSync }}
        providers={[]}
      />
    );
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(
      screen.getByText(new Date(lastSync).toLocaleString('es-MX'))
    ).toBeInTheDocument();
  });
  it('disables both actions while a request is in progress', () => {
    renderWithTheme(
      <HRISProviderSelector
        currentProvider={connected}
        providers={[]}
        loading
        onRefreshSync={vi.fn()}
        onDisconnect={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Update Employees' })
    ).toBeDisabled();
  });
  it('lets a keyboard user filter and select a payroll provider by name', async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    renderWithTheme(
      <HRISProviderSelector
        providers={[provider, { id: 'other', displayName: 'Workplace' }]}
        onProviderSelect={select}
        labels={{ search: 'Find a provider' }}
        showCSVOption={false}
      />
    );
    const search = screen.getByRole('searchbox', { name: 'Find a provider' });
    await user.type(search, 'pay');
    expect(
      screen.queryByRole('button', { name: 'Workplace' })
    ).not.toBeInTheDocument();
    await user.tab();
    expect(
      screen.getByRole('button', { name: provider.displayName })
    ).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(select).toHaveBeenCalledWith(provider);
  });
  it('reports a localized empty search and tolerates an invalid date', () => {
    const { rerender } = renderWithTheme(
      <HRISProviderSelector
        searchQuery="elsewhere"
        providers={[provider]}
        labels={{ noProviders: 'No matches' }}
      />
    );
    expect(screen.getByRole('status')).toHaveTextContent('No matches');
    rerender(
      <HRISProviderSelector
        providers={[]}
        currentProvider={{ ...connected, lastSync: 'not-a-date' }}
        labels={{ never: 'No date' }}
      />
    );
    expect(screen.getByText('No date')).toBeInTheDocument();
  });
});
