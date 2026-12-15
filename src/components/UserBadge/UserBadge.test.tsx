import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { UserBadge } from './UserBadge';

describe('UserBadge', () => {
  it.each([true, false])(
    'names the profile once with presence (avatarOnly %s)',
    (avatarOnly) => {
      renderWithTheme(
        <UserBadge
          name="Ada Example"
          status="active"
          href="/ada"
          avatarOnly={avatarOnly}
        />
      );
      expect(screen.getByRole('link')).toHaveAccessibleName(
        'Ada Example Active'
      );
    }
  );

  it('retains the name if the avatar fails', () => {
    renderWithTheme(
      <UserBadge
        name="Ada Example"
        avatarSrc="/avatar.jpg"
        href="/ada"
        avatarOnly
      />
    );
    const link = screen.getByRole('link');
    fireEvent.error(link.querySelector('img')!);
    expect(link).toHaveAccessibleName('Ada Example');
  });

  it('makes a preview without a profile link available to the keyboard', () => {
    renderWithTheme(
      <UserBadge name="Ada Example" roles={['Clinic']} status="inactive" />
    );
    const trigger = screen.getByRole('button', {
      name: 'Ada Example Inactive',
    });
    fireEvent.focus(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Ada Example preview' });
    expect(within(dialog).getByText('Clinic')).toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('announces localized presence once and returns focus when the preview closes', () => {
    renderWithTheme(
      <UserBadge
        name="Ada Example"
        status="active"
        href="/ada"
        lastActiveLabel="Hoy"
        labels={{
          active: 'En línea',
          preview: (name) => `Perfil de ${name}`,
          lastActive: 'Última actividad',
        }}
      />
    );
    const trigger = screen.getByRole('link', { name: 'Ada Example En línea' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).not.toHaveAttribute('aria-controls');
    fireEvent.focus(trigger);
    const dialog = screen.getByRole('dialog', {
      name: 'Perfil de Ada Example',
    });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-controls', dialog.id);
    expect(within(dialog).getByText('Última actividad')).toBeInTheDocument();
    const profile = within(dialog).getByRole('link');
    act(() => profile.focus());
    fireEvent.keyDown(profile, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).not.toHaveAttribute('aria-controls');
  });

  it('leaves the profile link alone when previews are disabled', () => {
    renderWithTheme(
      <UserBadge name="Ada Example" href="/ada" disableHoverCard />
    );
    const trigger = screen.getByRole('link');
    fireEvent.focus(trigger);
    expect(trigger).not.toHaveAttribute('aria-haspopup');
    expect(trigger).not.toHaveAttribute('aria-expanded');
    expect(trigger).not.toHaveAttribute('aria-controls');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the profile link focused when the pointer leaves the preview', () => {
    vi.useFakeTimers();
    try {
      renderWithTheme(<UserBadge name="Ada Example" href="/ada" />);
      const trigger = screen.getByRole('link');
      act(() => trigger.focus());
      const dialog = screen.getByRole('dialog');
      const profile = within(dialog).getByRole('link');
      act(() => profile.focus());
      fireEvent.mouseLeave(dialog);
      act(() => vi.runOnlyPendingTimers());
      expect(profile).toHaveFocus();
      act(() => profile.blur());
      act(() => vi.runOnlyPendingTimers());
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves plain text without a preview out of tab order', () => {
    renderWithTheme(<UserBadge name="Ada Example" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
