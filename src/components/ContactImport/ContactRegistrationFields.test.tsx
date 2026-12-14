import { fireEvent, render, screen } from '@testing-library/react';
import type { FormDefinition } from '@esheet/core';
import { expect, it, vi } from 'vitest';
import { ContactDraftEditor } from './ContactDraftEditor';
import RegistrationFields from './ContactRegistrationFields';
import { compileContactRegistrationForm } from './contactRegistrationForm';
import { contactImportLabels } from './contactImportLabels';

const definition: FormDefinition = {
  id: 'directory-contact',
  pages: [
    {
      id: 'registration',
      fields: [
        {
          id: 'identity',
          fieldType: 'section',
          _sourceData: { contact: { part: 'name' } },
          fields: [
            {
              id: 'display-name',
              fieldType: 'text',
              question: 'Contact name',
              _sourceData: { contact: { part: 'displayName' } },
            },
          ],
        },
        {
          id: 'mail',
          fieldType: 'section',
          title: 'Email addresses',
          _sourceData: { contact: { part: 'emails' } },
          fields: [
            {
              id: 'home-mail',
              fieldType: 'text',
              inputType: 'email',
              question: 'Home email',
              _sourceData: { contact: { types: ['home'] } },
            },
          ],
        },
        {
          id: 'remarks',
          fieldType: 'section',
          _sourceData: { contact: { part: 'notes' } },
          fields: [
            {
              id: 'scan-notes',
              fieldType: 'longtext',
              question: 'Scan notes',
              _sourceData: { contact: { part: 'notes' } },
            },
          ],
        },
      ],
    },
  ],
};

it('keeps collapsed and additional answers in the native response, and removes revoked scan Notes', async () => {
  const props = {
    initial: { firstName: 'Jordan' },
    formId: 'contact-editor',
    disabled: false,
    registrationForm: definition,
    registrationPolicy: compileContactRegistrationForm(definition),
    registrationFields: RegistrationFields,
    copy: contactImportLabels('en'),
    onDestinationChange: vi.fn(),
    onNotesChange: vi.fn(),
    onSubmitOption: vi.fn(),
    onSave: vi.fn(),
  };
  const { rerender } = render(
    <ContactDraftEditor {...props} notes="Consented scan Notes" />
  );
  expect(
    await screen.findByRole('textbox', { name: 'Contact name' })
  ).toHaveValue('Jordan');
  fireEvent.change(screen.getByRole('textbox', { name: 'Email address 1' }), {
    target: { value: 'home@example.test' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add email address' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Email address 2' }), {
    target: { value: 'second@example.test' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Email addresses' }));
  expect(screen.queryByRole('textbox', { name: 'Email address 1' })).toBeNull();
  fireEvent.submit(screen.getByRole('form', { name: 'Add contact' }));
  const first = props.onSave.mock.calls[0][1];
  expect(first['scan-notes']).toEqual({ answer: 'Consented scan Notes' });
  expect(first['home-mail']).toEqual({ answer: 'home@example.test' });
  expect(JSON.parse(first.mail.answer)).toMatchObject([
    { value: 'second@example.test' },
  ]);
  rerender(<ContactDraftEditor {...props} />);
  expect(screen.queryByRole('textbox', { name: 'Scan notes' })).toBeNull();
  fireEvent.submit(screen.getByRole('form', { name: 'Add contact' }));
  const [saved, second] = props.onSave.mock.calls[1];
  expect(saved).not.toHaveProperty('scanNotes');
  expect(second).not.toHaveProperty('scan-notes');
  expect(second['home-mail']).toEqual({ answer: 'home@example.test' });
});

it('edits the parts of a scanned name and retains the composed name when its disclosure closes', async () => {
  const identity: FormDefinition = {
    id: 'names',
    pages: [
      {
        id: 'registration',
        fields: [
          {
            id: 'contact-name',
            fieldType: 'section',
            _sourceData: { contact: { part: 'name' } },
            fields: [
              {
                id: 'label',
                fieldType: 'text',
                question: 'Name',
                _sourceData: { contact: { part: 'displayName' } },
              },
              {
                id: 'parts',
                fieldType: 'section',
                title: 'Name details',
                sectionCollapse: 'collapsed',
                _sourceData: { contact: { part: 'nameParts' } },
                fields: [
                  {
                    id: 'first',
                    fieldType: 'text',
                    question: 'Given name',
                    _sourceData: { contact: { part: 'firstName' } },
                  },
                  {
                    id: 'last',
                    fieldType: 'text',
                    question: 'Family name',
                    _sourceData: { contact: { part: 'lastName' } },
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
  const save = vi.fn();
  render(
    <ContactDraftEditor
      formId="chart-registration"
      initial={{ firstName: 'Isabel', lastName: 'Yang' }}
      copy={contactImportLabels('en')}
      registrationFields={RegistrationFields}
      registrationForm={identity}
      registrationPolicy={compileContactRegistrationForm(identity)}
      onDestinationChange={vi.fn()}
      onNotesChange={vi.fn()}
      onSubmitOption={vi.fn()}
      onSave={save}
      disabled={false}
    />
  );
  expect(await screen.findByText('Isabel Yang')).toBeVisible();
  const family = screen.getByRole('textbox', { name: 'Family name' });
  expect(family).toHaveValue('Yang');
  fireEvent.change(family, { target: { value: 'Li' } });
  expect(screen.getByText('Isabel Li')).toBeVisible();
  fireEvent.click(screen.getByText('Name details'));
  expect(family).not.toBeVisible();
  fireEvent.submit(screen.getByRole('form', { name: 'Add contact' }));
  expect(save).toHaveBeenCalledWith(
    {
      kind: 'person',
      name: 'Isabel Li',
      draft: { firstName: 'Isabel', lastName: 'Li' },
    },
    {
      label: { answer: 'Isabel Li' },
      first: { answer: 'Isabel' },
      last: { answer: 'Li' },
    }
  );
});

it('restores focus and native answers on returning from creation of a numbering system', async () => {
  const form: FormDefinition = {
    ...definition,
    pages: [
      {
        ...definition.pages[0],
        fields: [
          ...(definition.pages[0].fields ?? []),
          {
            id: 'numbers',
            fieldType: 'section',
            _sourceData: { contact: { part: 'identifiers' } },
          },
        ],
      },
    ],
  };
  const option = {
    label: 'Employee number',
    system: 'urn:example:payroll',
    type: {
      coding: [
        { system: 'http://terminology.hl7.org/CodeSystem/v2-0203', code: 'EI' },
      ],
    },
  };
  const props = {
    formId: 'contact-editor',
    initial: { firstName: 'Jordan' },
    copy: contactImportLabels('en'),
    disabled: false,
    registrationForm: form,
    registrationPolicy: compileContactRegistrationForm(form, [option]),
    registrationFields: RegistrationFields,
    identifierOptions: [option],
    onDestinationChange: vi.fn(),
    onNotesChange: vi.fn(),
    onSubmitOption: vi.fn(),
    onStartOption: vi.fn(),
    onSave: vi.fn(),
  };
  const { rerender } = render(<ContactDraftEditor {...props} />);
  fireEvent.change(
    await screen.findByRole('textbox', { name: 'Contact name' }),
    { target: { value: 'Robin' } }
  );
  fireEvent.click(screen.getByRole('button', { name: 'Add identifier' }));
  fireEvent.change(
    screen.getByRole('combobox', { name: 'Numbering system 1' }),
    { target: { value: 'create' } }
  );
  expect(props.onStartOption).toHaveBeenCalledWith(0);
  rerender(<ContactDraftEditor {...props} creatingFor={0} />);
  expect(
    screen.getByRole('textbox', { name: 'Issuing authority' })
  ).toBeVisible();
  rerender(<ContactDraftEditor {...props} />);
  const picker = await screen.findByRole('combobox', {
    name: 'Numbering system 1',
  });
  expect(picker).toHaveFocus();
  fireEvent.change(picker, { target: { value: '0' } });
  fireEvent.change(
    screen.getByRole('textbox', { name: 'Identifier value 1' }),
    { target: { value: '1004' } }
  );
  fireEvent.submit(screen.getByRole('form', { name: 'Add contact' }));
  const response = props.onSave.mock.calls[0][1];
  expect(response['display-name']).toEqual({ answer: 'Robin' });
  expect(JSON.parse(response.numbers.answer)).toMatchObject([
    { system: option.system, value: '1004' },
  ]);
});
