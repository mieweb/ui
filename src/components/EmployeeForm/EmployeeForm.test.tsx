import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithTheme } from '../../test/test-utils';
import { EmployeeForm } from './EmployeeForm';

const base = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  dob: '1990-01-01',
};

function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
}

describe('EmployeeForm address requirements', () => {
  it('keeps employee notes in a plain multiline text field', () => {
    renderWithTheme(<EmployeeForm initialData={base} onSubmit={vi.fn()} />);
    expect(
      screen.getByRole('textbox', { name: /Additional Information/i }).tagName
    ).toBe('TEXTAREA');
  });

  it('keeps an invalid email domain out of the saved employee', async () => {
    const onSubmit = vi.fn();
    renderWithTheme(
      <EmployeeForm
        requireAddress={false}
        initialData={{ ...base, email: 'ada@bad!.example' }}
        onSubmit={onSubmit}
      />
    );
    submit();
    expect(
      await screen.findByText('Enter a valid email address')
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('blocks save and shows inline errors when the address is empty', async () => {
    const onSubmit = vi.fn();
    renderWithTheme(<EmployeeForm initialData={base} onSubmit={onSubmit} />);

    submit();

    await screen.findByText('Address line 1 is required');
    expect(screen.getByText('City is required')).toBeInTheDocument();
    expect(screen.getByText('State is required')).toBeInTheDocument();
    expect(screen.getByText('Postal code is required')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects a state that is not a 2-letter code', async () => {
    const onSubmit = vi.fn();
    renderWithTheme(
      <EmployeeForm
        initialData={{
          ...base,
          address: {
            street1: '1 Main St',
            city: 'Fort Wayne',
            state: 'Indiana',
            postalCode: '46802',
          },
        }}
        onSubmit={onSubmit}
      />
    );

    submit();

    await screen.findByText('Use the 2-letter state code');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('accepts the full province and a postal code with letters outside the US', async () => {
    const onSubmit = vi.fn();
    const address = {
      street1: '1 Main St',
      city: 'Ottawa',
      country: 'Canada',
      state: 'Ontario',
      postalCode: 'K1A 0A6',
    };
    renderWithTheme(
      <EmployeeForm initialData={{ ...base, address }} onSubmit={onSubmit} />
    );
    expect(screen.getByDisplayValue('Ontario')).not.toHaveAttribute(
      'maxlength',
      '2'
    );
    expect(screen.getByDisplayValue('K1A 0A6')).not.toHaveAttribute(
      'inputmode',
      'numeric'
    );
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].address).toMatchObject(address);
  });

  it('submits a complete address', async () => {
    const onSubmit = vi.fn();
    const address = {
      street1: '1 Main St',
      city: 'Fort Wayne',
      state: 'IN',
      postalCode: '46802',
    };
    renderWithTheme(
      <EmployeeForm initialData={{ ...base, address }} onSubmit={onSubmit} />
    );

    submit();

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].address).toMatchObject(address);
  });

  it('allows an empty address when requireAddress is false', async () => {
    const onSubmit = vi.fn();
    renderWithTheme(
      <EmployeeForm
        initialData={base}
        requireAddress={false}
        onSubmit={onSubmit}
      />
    );

    submit();

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('City is required')).not.toBeInTheDocument();
  });
});

describe('EmployeeForm invitations', () => {
  const invite = () =>
    screen.queryByRole('switch', { name: 'Invite Employee' });

  it('keeps the invite option available by default', async () => {
    const onSubmit = vi.fn();
    renderWithTheme(
      <EmployeeForm
        initialData={base}
        requireAddress={false}
        onSubmit={onSubmit}
      />
    );
    fireEvent.click(invite()!);
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].sendInvite).toBe(true);
  });

  it.each([{ allowInvite: false }, { isNew: false }, { isUserLinked: true }])(
    'clears a previous choice when the invitation becomes unavailable (%j)',
    async (restriction) => {
      const props = {
        initialData: base,
        requireAddress: false,
        onSubmit: vi.fn(),
      };
      const { rerender } = renderWithTheme(<EmployeeForm {...props} />);
      fireEvent.click(invite()!);
      rerender(<EmployeeForm {...props} {...restriction} />);
      expect(invite()).not.toBeInTheDocument();
      submit();
      await waitFor(() => expect(props.onSubmit).toHaveBeenCalledTimes(1));
      expect(props.onSubmit.mock.calls[0][0].sendInvite).toBeUndefined();
      rerender(<EmployeeForm {...props} />);
      expect(invite()).not.toBeChecked();
    }
  );

  it('rechecks availability if policy changes during postal code validation', async () => {
    let finish!: (error: string | null) => void;
    const pending = new Promise<string | null>((resolve) => {
      finish = resolve;
    });
    const props = {
      initialData: { ...base, address: { postalCode: '46802' } },
      validatePostalCode: vi.fn(() => pending),
      requireAddress: false,
      onSubmit: vi.fn(),
    };
    const { rerender } = renderWithTheme(<EmployeeForm {...props} />);
    fireEvent.click(invite()!);
    submit();
    await waitFor(() => expect(props.validatePostalCode).toHaveBeenCalled());
    rerender(<EmployeeForm {...props} allowInvite={false} />);
    finish(null);
    await waitFor(() => expect(props.onSubmit).toHaveBeenCalledTimes(1));
    expect(props.onSubmit.mock.calls[0][0].sendInvite).toBeUndefined();
  });
});

describe('EmployeeForm asynchronous validation', () => {
  function pendingCheck() {
    let finish!: (error: string | null) => void;
    const pending = new Promise<string | null>((resolve) => {
      finish = resolve;
    });
    const props = {
      initialData: { ...base, address: { postalCode: '46802', country: 'US' } },
      requireAddress: false,
      validatePostalCode: vi.fn(() => pending),
      onSubmit: vi.fn(),
    };
    const view = renderWithTheme(<EmployeeForm {...props} />);
    return { ...view, ...props, finish };
  }

  it('saves once even if a second submit event arrives before validation or saving finishes', async () => {
    const { onSubmit, finish, validatePostalCode } = pendingCheck();
    let saved!: () => void;
    onSubmit.mockReturnValue(
      new Promise<void>((resolve) => {
        saved = resolve;
      })
    );
    const button = screen.getByRole('button', { name: 'Save' });
    const form = button.closest('form')!;
    submit();
    fireEvent.submit(form);
    expect(button).toBeDisabled();
    expect(validatePostalCode).toHaveBeenCalledTimes(1);
    await act(async () => finish(null));
    expect(button).toBeDisabled();
    fireEvent.submit(form);
    await act(async () => saved());
    expect(button).toBeEnabled();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it.each([
    [/Postal Code/i, ''],
    [/Country/i, 'CA'],
    [/First Name/i, 'Grace'],
  ] as const)(
    'discards a pending save when the user edits %s',
    async (label, value) => {
      const { onSubmit, finish } = pendingCheck();
      submit();
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
      await act(async () => finish(null));
      expect(onSubmit).not.toHaveBeenCalled();
      submit();
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    }
  );

  it.each([
    [/Postal Code/i, ''],
    [/Country/i, 'CA'],
  ] as const)(
    'discards the old postal error after changing %s',
    async (label, value) => {
      const { finish } = pendingCheck();
      fireEvent.blur(screen.getByLabelText(/Postal Code/i));
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
      await act(async () => finish('Old ZIP error'));
      expect(screen.queryByText('Old ZIP error')).not.toBeInTheDocument();
      expect(screen.queryByText('Checking…')).not.toBeInTheDocument();
    }
  );

  it('reuses the postal lookup started by blur and respects its error on submit', async () => {
    const { finish, onSubmit, validatePostalCode } = pendingCheck();
    const postal = screen.getByLabelText(/Postal Code/i);
    fireEvent.blur(postal);
    expect(postal).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('status', { name: 'Checking…' })).toBeVisible();
    submit();
    expect(validatePostalCode).toHaveBeenCalledTimes(1);
    await act(async () => finish('Invalid ZIP'));
    expect(postal).not.toHaveAttribute('aria-busy');
    expect(screen.queryByRole('status', { name: 'Checking…' })).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('Invalid ZIP')).toBeInTheDocument();
  });

  it('does not save a dismissed form', async () => {
    const { onSubmit, finish, unmount } = pendingCheck();
    submit();
    unmount();
    await act(async () => finish(null));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('allows a corrected resubmission after a postal error', async () => {
    const { onSubmit, finish, validatePostalCode } = pendingCheck();
    submit();
    await act(async () => finish('Invalid ZIP'));
    expect(screen.getByText('Invalid ZIP')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Postal Code/i), {
      target: { value: '46804' },
    });
    validatePostalCode.mockResolvedValueOnce(null);
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  });
});

it('keeps the cleared unit, normalized email and phone digits in the saved employee', async () => {
  const onSubmit = vi.fn();
  renderWithTheme(
    <EmployeeForm
      initialData={{
        ...base,
        email: '  ada@example.com ',
        address: { street2: 'Unit 2', city: 'Existing city' },
      }}
      requireAddress={false}
      renderAddressLine1={({ onAddressSelect }) => (
        <button
          type="button"
          onClick={() =>
            onAddressSelect({
              street1: '2 Park Ave',
              street2: '',
              city: undefined,
            })
          }
        >
          Select address
        </button>
      )}
      onSubmit={onSubmit}
    />
  );
  fireEvent.click(screen.getByText('Select address'));
  fireEvent.change(screen.getByLabelText(/Phone Number/i), {
    target: { value: '3175550123' },
  });
  submit();
  await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  expect(onSubmit.mock.calls[0][0]).toMatchObject({
    email: base.email,
    phones: [{ number: '3175550123', type: 'cell' }],
    address: { street1: '2 Park Ave', street2: '', city: 'Existing city' },
  });
});
