import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import {
  NearbyProviderCard,
  NearbyProvidersList,
  type NearbyProviderCardProps,
} from './NearbyProviderCard';

const provider = {
  id: 'clinic',
  name: 'River Clinic',
  slug: 'river',
  distance: 1.25,
  logoUrl: '/logo.png',
};
const RouterLink: NonNullable<NearbyProviderCardProps['LinkComponent']> = ({
  to,
  children,
  className,
}) => (
  <a href={'/app' + to} className={className}>
    {children}
  </a>
);

describe('NearbyProviderCard', () => {
  it.each([undefined, RouterLink])(
    'keeps both links focused through updates with %s',
    (LinkComponent) => {
      const { rerender } = renderWithTheme(
        <NearbyProviderCard provider={provider} LinkComponent={LinkComponent} />
      );
      const [logo, name] = screen.getAllByRole('link');
      name.focus();
      rerender(
        <NearbyProviderCard
          provider={{ ...provider, distance: 2 }}
          LinkComponent={LinkComponent}
        />
      );
      expect(name).toHaveFocus();
      logo.focus();
      fireEvent.error(screen.getByRole('img'));
      expect(logo).toHaveFocus();
      expect(logo).toHaveAccessibleName(provider.name);
    }
  );

  it('names the fallback with the clinic name', () => {
    renderWithTheme(
      <NearbyProviderCard provider={{ ...provider, logoUrl: undefined }} />
    );
    expect(screen.getAllByRole('link', { name: provider.name })).toHaveLength(
      2
    );
  });

  it('applies localized labels and distance throughout the list', () => {
    renderWithTheme(
      <NearbyProvidersList
        providers={[provider]}
        zipcode="00601"
        title="Clínicas"
        labels={{
          showMore: (code) => `Clínicas en ${code}`,
          conciergeLogo: 'Ayuda',
          conciergeDescription: 'Gestionamos su cita.',
          learnMore: 'Más información',
        }}
        formatDistance={() => '2,0 km'}
      />
    );
    expect(screen.getByText('2,0 km')).toBeInTheDocument();
    expect(screen.getByText('Gestionamos su cita.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Ayuda' })).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Clínicas en 00601' })
    ).toHaveAttribute('href', '/providers/search/00601/25');
    expect(
      screen.getByRole('link', { name: 'Más información' })
    ).toBeInTheDocument();
  });

  it('uses the app router for the directory and leaves external links alone', () => {
    renderWithTheme(
      <NearbyProvidersList
        providers={[provider]}
        zipcode="00601"
        LinkComponent={RouterLink}
      />
    );
    expect(
      screen.getByRole('link', { name: /SHOW PROVIDERS/ })
    ).toHaveAttribute('href', '/app/providers/search/00601/25');
    expect(screen.getByRole('link', { name: /LEARN MORE/ })).toHaveAttribute(
      'href',
      'https://bluehive.com/concierge/'
    );
  });
});
