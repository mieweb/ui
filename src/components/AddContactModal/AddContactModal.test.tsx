import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { renderWithTheme } from '../../test/test-utils';
import { AddContactModal } from './AddContactModal';

it('uses the translated dialog name and focuses the first error with its description', () => {
  const save = vi.fn();
  renderWithTheme(
    <AddContactModal
      open
      onOpenChange={vi.fn()}
      onSave={save}
      title="Agregar contacto"
      labels={{
        firstName: 'Nombre',
        firstNameRequired: 'Escribe el nombre',
        save: 'Guardar',
      }}
    />
  );
  expect(
    screen.getByRole('dialog', { name: 'Agregar contacto' })
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  const name = screen.getByRole('textbox', { name: 'Nombre' });
  expect(name).toHaveFocus();
  expect(name).toHaveAccessibleDescription('Escribe el nombre');
  expect(name).toHaveAttribute('aria-invalid', 'true');
  fireEvent.change(name, { target: { value: 'Avery' } });
  expect(name).not.toHaveAccessibleDescription('Escribe el nombre');
  expect(save).not.toHaveBeenCalled();
});

it('keeps custom fields and address fields named, and disables edits during save', () => {
  const save = vi.fn();
  const contact = {
    id: 'one',
    firstName: 'Avery',
    lastName: 'Example',
    email: 'avery@example.test',
    customFields: [{ name: 'Room', value: '101' }],
  };
  renderWithTheme(
    <AddContactModal
      open
      isSaving
      contact={contact}
      title="Editar contacto"
      onOpenChange={vi.fn()}
      onSave={save}
    />
  );
  expect(
    screen.getByRole('dialog', { name: 'Editar contacto' })
  ).toBeInTheDocument();
  const fields = screen.getByRole('region', { name: 'Saving...' });
  expect(fields).toHaveAttribute('tabindex', '0');
  fields.focus();
  expect(fields).toHaveFocus();
  for (const name of [
    'First Name',
    'Email',
    'Street Address',
    'City',
    'ZIP',
    'Country',
    'Field name',
    'Value',
  ]) {
    expect(screen.getByRole('textbox', { name })).toBeDisabled();
  }
  expect(
    screen.getByRole('button', { name: 'Remove custom field Room' })
  ).toBeDisabled();
  fireEvent.submit(
    screen.getByRole('textbox', { name: 'First Name' }).closest('form')!
  );
  expect(save).not.toHaveBeenCalled();
});

it('allows correction of a bad email without losing other contact details', () => {
  const onSave = vi.fn();
  renderWithTheme(
    <AddContactModal
      open
      onOpenChange={vi.fn()}
      onSave={onSave}
      contact={{
        id: 'a',
        firstName: 'Avery',
        lastName: 'Example',
        email: 'not-an-email',
      }}
      labels={{ emailInvalid: 'Revisa el correo' }}
    />
  );
  const submit = screen.getByRole('button', { name: 'Save Contact' });
  fireEvent.click(submit);
  const email = screen.getByRole('textbox', { name: 'Email' });
  expect(email).toHaveFocus();
  expect(email).toHaveAccessibleDescription('Revisa el correo');
  fireEvent.change(email, { target: { value: 'avery@example.test' } });
  fireEvent.click(submit);
  expect(onSave).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      firstName: 'Avery',
      lastName: 'Example',
      email: 'avery@example.test',
    })
  );
});

it('allows a county and focuses incomplete custom fields before saving the edited address', () => {
  const onSave = vi.fn();
  renderWithTheme(
    <AddContactModal
      open
      onOpenChange={vi.fn()}
      onSave={onSave}
      showCounty
      maxCustomFields={1}
      contact={{
        firstName: 'Dana',
        lastName: 'Example',
        email: 'dana@example.test',
        address: { county: 'Maricopa', city: 'Mesa' },
        customFields: [{ name: '', value: '  ' }],
      }}
      labels={{
        county: 'Condado',
        fieldNameRequired: 'Escribe el nombre del campo',
      }}
    />
  );
  const county = screen.getByLabelText('Condado');
  expect(county).toHaveValue('Maricopa');
  fireEvent.change(county, { target: { value: 'Pima' } });
  expect(screen.getByRole('button', { name: 'Add Field' })).toBeDisabled();
  const submit = screen.getByRole('button', { name: 'Save Contact' });
  fireEvent.click(submit);
  expect(onSave).not.toHaveBeenCalled();
  const name = screen.getByLabelText('Field name');
  expect(name).toHaveFocus();
  expect(name).toHaveAccessibleDescription('Escribe el nombre del campo');
  fireEvent.change(name, { target: { value: 'Desk' } });
  fireEvent.click(submit);
  const value = screen.getByLabelText('Value');
  expect(value).toHaveFocus();
  fireEvent.change(value, { target: { value: 'North' } });
  fireEvent.click(submit);
  expect(onSave).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      address: { county: 'Pima', city: 'Mesa' },
      customFields: [{ name: 'Desk', value: 'North' }],
    })
  );
});

it('announces a failed save and clears row validation when an incomplete row is removed', () => {
  const onSave = vi.fn();
  renderWithTheme(
    <AddContactModal
      open
      onOpenChange={vi.fn()}
      onSave={onSave}
      saveError="Try again after reloading."
      contact={{
        firstName: 'Mika',
        lastName: 'Example',
        email: 'mika@example.test',
        customFields: [
          { name: '', value: '' },
          { name: 'Floor', value: '2' },
        ],
      }}
    />
  );
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Try again after reloading.'
  );
  expect(screen.queryByLabelText('County')).toBeNull();
  const submit = screen.getByRole('button', { name: 'Save Contact' });
  fireEvent.click(submit);
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole('button', { name: 'Remove custom field 1' })
  );
  expect(screen.queryByText('Field name is required')).toBeNull();
  fireEvent.click(submit);
  expect(onSave).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      customFields: [{ name: 'Floor', value: '2' }],
    })
  );
});

it('adds a prefilled new contact with a trimmed email address', () => {
  const onSave = vi.fn();
  renderWithTheme(
    <AddContactModal
      open
      onOpenChange={vi.fn()}
      onSave={onSave}
      contact={{
        firstName: 'Ada',
        lastName: 'Example',
        email: '  ada@example.test  ',
      }}
    />
  );
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Add Contact');
  fireEvent.click(screen.getByRole('button', { name: 'Save Contact' }));
  expect(onSave).toHaveBeenCalledWith(
    expect.objectContaining({ email: 'ada@example.test' })
  );
});
