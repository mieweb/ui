import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { AddressForm } from './AddressForm';

it('accepts zero coordinates and a cleared unit while retaining unspecified address fields', () => {
  const onChange = vi.fn();
  renderWithTheme(
    <AddressForm
      value={{
        street1: '1 Old Way',
        street2: 'Unit 2',
        city: 'Example',
        lat: 5,
        lng: 20,
      }}
      onChange={onChange}
      renderStreet1={({ onAddressSelect }) => (
        <button
          type="button"
          onClick={() =>
            onAddressSelect({
              street1: '3 New Road',
              street2: '',
              city: undefined,
              lat: 0,
              lng: 0,
            })
          }
        >
          Choose address
        </button>
      )}
    />
  );
  fireEvent.click(screen.getByRole('button', { name: 'Choose address' }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith({
    street1: '3 New Road',
    street2: '',
    city: 'Example',
    lat: 0,
    lng: 0,
  });
});
