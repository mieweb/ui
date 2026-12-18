import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

describe('WorkspaceSwitcher', () => {
  const workspaces = [
    { id: 'a', name: 'Alpha' },
    { id: 'b', name: 'Beta' },
  ];

  it('shows a static name without an action and offers creation even with no workspaces', async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn();
    const view = renderWithTheme(<WorkspaceSwitcher workspaces={workspaces} />);
    expect(screen.getByText('Alpha')).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    view.rerender(
      <WorkspaceSwitcher
        workspaces={[]}
        onCreate={onCreate}
        createLabel="Crear espacio"
      />
    );
    await user.click(screen.getByRole('button', { name: 'Crear espacio' }));
    expect(onCreate).toHaveBeenCalledOnce();
    view.rerender(
      <WorkspaceSwitcher workspaces={workspaces} onCreate={onCreate} />
    );
    await user.click(screen.getByRole('button', { name: 'Add workspace' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(onCreate).toHaveBeenCalledTimes(2);
  });

  it('exposes the active choice and translated names and moves focus into the menu', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderWithTheme(
      <WorkspaceSwitcher
        workspaces={workspaces}
        onSelect={onSelect}
        labels={{
          switchWorkspace: (name) => 'Cambiar de espacio, ' + name,
          workspaces: 'Espacios',
        }}
      />
    );
    const trigger = screen.getByRole('button', {
      name: 'Cambiar de espacio, Alpha',
    });
    trigger.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Espacios')).toBeVisible();
    const first = screen.getByRole('menuitem', { name: 'Alpha' });
    expect(first).toHaveAttribute('aria-current', 'true');
    await waitFor(() => expect(first).toHaveFocus());
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onSelect).toHaveBeenCalledWith(workspaces[1]);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('closes the menu after selecting or creating a workspace', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onCreate = vi.fn();
    renderWithTheme(
      <WorkspaceSwitcher
        workspaces={workspaces}
        currentId="a"
        onSelect={onSelect}
        onCreate={onCreate}
      />
    );
    const trigger = screen.getByRole('button', {
      name: 'Switch workspace from Alpha',
    });
    await user.click(trigger);
    await user.click(screen.getByText('Beta'));
    expect(onSelect).toHaveBeenCalledWith({ id: 'b', name: 'Beta' });
    await waitFor(() =>
      expect(screen.queryByText('Beta')).not.toBeInTheDocument()
    );
    await user.click(trigger);
    await user.click(screen.getByText('Add workspace'));
    expect(onCreate).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(screen.queryByText('Add workspace')).not.toBeInTheDocument()
    );
  });
});
