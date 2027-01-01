import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { PortalShell } from './PortalShell';

it('returns focus to the mobile navigation toggle after a pointer click and Escape', () => {
  const matchMedia = window.matchMedia.bind(window);
  const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...matchMedia(query),
    matches: query.includes('max-width'),
  }));
  try {
    renderWithTheme(
      <PortalShell brand="Example" navGroups={[]}>
        <h1>Page</h1>
      </PortalShell>
    );
    const open = screen.getByRole('button', { name: 'Open navigation' });
    screen.getByRole('main').focus();
    // A click alone, as in WebKit, does not first move focus to the button.
    fireEvent.click(open);
    const close = screen.getByRole('button', { name: 'Close navigation' });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(open).toHaveFocus();
  } finally {
    media.mockRestore();
  }
});

describe('PortalShell nested navigation', () => {
  it('hides empty navigation trees and permits localized skip text', () => {
    renderWithTheme(
      <PortalShell
        brand="Example"
        skipLinkLabel="Ir al contenido"
        navGroups={[
          {
            label: 'Private',
            items: [
              {
                key: 'a',
                label: 'Admin',
                href: '/admin',
                children: [
                  {
                    key: 'tools',
                    label: 'Tools',
                    href: '/tools',
                    children: [
                      {
                        key: 'hidden',
                        label: 'Hidden',
                        href: '/hidden',
                        hidden: true,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]}
      >
        <h1>Welcome</h1>
      </PortalShell>
    );
    expect(screen.queryByText('Private')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Ir al contenido' }));
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('reflects navigation that changes the history entry without a router rerender', () => {
    const initial = window.location.href;
    try {
      renderWithTheme(
        <PortalShell
          brand="Example"
          navGroups={[
            {
              items: [
                { label: 'Inbox', key: 'inbox', href: '/inbox' },
                { label: 'Billing', key: 'billing', href: '/billing' },
              ],
            },
          ]}
          onNavigate={(item) => window.history.pushState(null, '', item.href)}
        >
          <h1>Page</h1>
        </PortalShell>
      );
      const inbox = screen.getByRole('link', { name: 'Inbox' });
      const billing = screen.getByRole('link', { name: 'Billing' });
      expect(fireEvent.click(inbox)).toBe(false);
      expect(inbox).toHaveAttribute('aria-current', 'page');
      fireEvent.click(billing);
      expect(billing).toHaveAttribute('aria-current', 'page');
      expect(inbox).not.toHaveAttribute('aria-current');
      window.history.replaceState(null, '', '/inbox');
      fireEvent.popState(window);
      expect(inbox).toHaveAttribute('aria-current', 'page');
    } finally {
      window.history.replaceState(null, '', initial);
    }
  });

  it('reveals a newly active nested destination without replacing its button', () => {
    const shell = (current: string) => (
      <PortalShell
        brand="Example"
        isItemActive={(item) => item.key === current}
        navGroups={[
          {
            label: 'Team',
            items: ['People', 'Billing'].map((label) => ({
              label,
              key: label,
              href: '/' + label,
              children: [
                {
                  key: label + '-list',
                  label: label + ' list',
                  href: '/' + label + '/list',
                },
              ],
            })),
          },
        ]}
      >
        <h1>Page</h1>
      </PortalShell>
    );
    const view = renderWithTheme(shell('People-list'));
    const billing = screen.getByRole('button', { name: 'Billing' });
    expect(billing).toHaveAttribute('aria-expanded', 'false');
    billing.focus();
    view.rerender(shell('Billing-list'));
    expect(billing).toHaveFocus();
    expect(billing).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Billing list' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    fireEvent.click(billing);
    view.rerender(shell('Billing-list'));
    expect(billing).toHaveAttribute('aria-expanded', 'false');
  });

  it('renders active descendants and toggles their group without closing the parent', () => {
    renderWithTheme(
      <PortalShell
        brand="BlueHive"
        isItemActive={(item) => item.key === 'child'}
        navGroups={[
          {
            label: 'Workforce',
            items: [
              {
                key: 'parent',
                label: 'Employees',
                href: '/employees',
                children: [
                  { key: 'child', label: 'Directory', href: '/directory' },
                  {
                    key: 'hidden',
                    label: 'Hidden',
                    href: '/hidden',
                    hidden: true,
                  },
                ],
              },
            ],
          },
        ]}
      >
        <h1>Page</h1>
      </PortalShell>
    );
    const outer = screen.getByRole('button', { name: 'Workforce' });
    const nested = screen.getByRole('button', { name: 'Employees' });
    expect(outer).toHaveAttribute('aria-expanded', 'true');
    expect(nested).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Directory' })).toHaveAttribute(
      'href',
      '/directory'
    );
    expect(screen.queryByText('Hidden')).toBeNull();
    fireEvent.click(nested);
    expect(outer).toHaveAttribute('aria-expanded', 'true');
    expect(nested).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'Directory' })).toBeNull();
  });
});
