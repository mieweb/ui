import {
  formDefinitionSchema,
  createFormStore,
  type FieldDefinition,
  type FormDefinition,
} from '@esheet/core';
import { expect, it } from 'vitest';
import type { ContactIdentifierOption } from './contactDraft';
import {
  compileContactRegistrationForm,
  contactRegistrationFormSections,
  contactRegistrationScalarFields,
  projectRegistrationFormScalars,
} from './contactRegistrationForm';
import {
  initializeContactDraft,
  requestedIdentifierSystems,
  projectRegistrationDraft,
  requiredRegistrationEntry,
} from './contactRegistrationPolicy';

type Binding = Record<string, unknown>;
const system = 'https://clinic.example/systems/patient';
const type = {
  system: 'http://terminology.hl7.org/CodeSystem/v2-0203',
  code: 'MR',
};
const mrn: ContactIdentifierOption = {
  system,
  type: { coding: [type] },
  label: 'North medical record number',
  authority: { longName: 'North Clinic', shortName: 'NMR', oid: '1.2.3.4' },
  assigner: { reference: 'Organization/north' },
};
const local: ContactIdentifierOption = {
  system: 'https://clinic.example/employee',
  type: { coding: [{ ...type, code: 'EI' }] },
  label: 'Employee number',
};

function text(
  id: string,
  inputType: 'string' | 'tel' | 'email' | 'url',
  contact?: Binding,
  props: Partial<Extract<FieldDefinition, { fieldType: 'text' }>> = {}
): FieldDefinition {
  return {
    id,
    fieldType: 'text',
    inputType,
    ...(contact && { _sourceData: { contact } }),
    ...props,
  };
}
function section(
  part: string,
  fields: FieldDefinition[] = [],
  extra: Binding = {}
): Extract<FieldDefinition, { fieldType: 'section' }> {
  return {
    id: `group-${part}`,
    fieldType: 'section',
    _sourceData: { contact: { part, ...extra } },
    fields,
  };
}
/** Use the real core schema at the plug-in boundary, exactly as the registration form does. */
function definition(...fields: FieldDefinition[]): FormDefinition {
  return formDefinitionSchema.parse({
    id: 'registration',
    pages: [{ id: 'page-1', fields }],
  });
}

it('preserves author order and native defaults, required state and collapse behavior in the registration model', () => {
  const form = definition(
    section('routing'),
    section('name', [text('contact-name', 'string', { part: 'displayName' })]),
    {
      ...section('phones', [
        text('cell', 'tel', { types: ['cell'] }, { required: true }),
      ]),
      sectionCollapse: 'collapsed',
    },
    section('emails', [
      text(
        'work-email',
        'email',
        { types: ['work'], preference: 1, label: 'Office' },
        { defaultAnswer: 'reception@clinic.example' }
      ),
      text('home-email', 'email', { types: ['home'] }),
    ]),
    section('identifiers', [
      text(
        'patient-identity',
        'string',
        { system, assignment: 'server' },
        { readOnly: true }
      ),
      text(
        'payroll',
        'string',
        { system: local.system, assignment: 'manual' },
        { defaultAnswer: '00002' }
      ),
    ])
  );
  expect(
    contactRegistrationFormSections(form).map(({ part, section }) => [
      part,
      section.id,
    ])
  ).toEqual(
    ['routing', 'name', 'phones', 'emails', 'identifiers'].map((part) => [
      part,
      'group-' + part,
    ])
  );
  const template = compileContactRegistrationForm(form, [mrn, local]);
  expect(template).toMatchObject({
    phones: {
      display: 'collapsed',
      rows: [{ types: ['cell'], required: true }],
    },
    emails: {
      display: 'expanded',
      rows: [
        {
          types: ['work'],
          label: 'Office',
          preference: 1,
          value: 'reception@clinic.example',
        },
        { types: ['home'] },
      ],
    },
    urls: { display: 'hidden' },
    addresses: { display: 'hidden' },
    identifiers: {
      rows: [
        { option: mrn, assignment: 'server' },
        { option: local, assignment: 'manual', value: '00002' },
      ],
    },
  });
  const draft = initializeContactDraft(
    {
      urls: ['https://example.org'],
      identifiers: [{ ...mrn, value: 'FORGED' }],
    },
    template
  );
  expect(draft.urls).toBeUndefined();
  expect(draft.identifiers).toMatchObject([
    { system: local.system, value: '00002' },
  ]);
  expect(requestedIdentifierSystems(template)).toEqual([
    {
      system,
      type: mrn.type,
      assigner: mrn.assigner,
      authority: mrn.authority,
    },
  ]);
});

it('compiles the stock builder’s edited and hydrated definition without changing collection policy', () => {
  const form = definition(
    section('name', [text('contact-name', 'string', { part: 'displayName' })]),
    section('phones', [
      text('mobile', 'tel', { types: ['cell'] }, { required: true }),
    ]),
    section('notes', [
      {
        id: 'scan-notes',
        fieldType: 'longtext',
        question: 'Notes',
        _sourceData: { contact: { part: 'notes' } },
      },
    ]),
    section('addresses', [
      {
        id: 'home-address',
        fieldType: 'section',
        _sourceData: { contact: { types: ['home'] } },
        fields: [text('postal', 'string', { part: 'postalCode' })],
      },
    ]),
    section('identifiers', [
      text(
        'mrn',
        'string',
        { system, assignment: 'server' },
        { readOnly: true }
      ),
    ])
  );
  const store = createFormStore(form);
  store
    .getState()
    .updateField('mobile', {
      question: 'Callback mobile',
      defaultAnswer: '+1 317 555 0127',
    });
  const exported = store.getState().hydrateDefinition();
  const fields = exported.pages[0].fields!;
  expect(fields[1]).toMatchObject({
    sectionIcon: 'folder',
    width: 'none',
    sectionCollapse: 'expanded',
    fields: [{ id: 'mobile', width: 'third' }],
  });
  expect(fields[2]).toMatchObject({
    fields: [{ id: 'scan-notes', inputType: 'string', width: 'third' }],
  });
  const policy = compileContactRegistrationForm(
    formDefinitionSchema.parse(exported),
    [mrn]
  );
  expect(policy.phones?.rows).toEqual([
    { types: ['cell'], required: true, value: '+1 317 555 0127' },
  ]);
  const draft = projectRegistrationDraft(
    {
      emails: ['private@example.com'],
      addresses: [
        { types: ['home'], street: 'Private street', postalCode: '01111' },
      ],
      identifiers: [{ ...mrn, value: 'FORGED' }],
    },
    policy
  );
  expect(draft).toEqual({
    addresses: [{ types: ['home'], postalCode: '01111' }],
    identifiers: [],
  });
  expect(requestedIdentifierSystems(policy)).toMatchObject([{ system }]);
});

it('uses address components to seed a typed address slot and distinguishes free from empty identifier catalogs', () => {
  const row: FieldDefinition = {
    id: 'postal',
    fieldType: 'section',
    required: true,
    _sourceData: { contact: { types: ['home'] } },
    fields: [
      text(
        'preferred-country',
        'string',
        { part: 'country' },
        { defaultAnswer: 'CA' }
      ),
    ],
  };
  expect(
    compileContactRegistrationForm(
      definition(section('addresses', [row]), section('identifiers'))
    )
  ).toMatchObject({
    addresses: { rows: [{ types: ['home'], required: true, country: 'CA' }] },
    identifiers: { display: 'expanded' },
  });
  expect(
    compileContactRegistrationForm(definition(section('identifiers')))
      .identifiers?.rows
  ).toBeUndefined();
  expect(
    compileContactRegistrationForm(
      definition(section('identifiers', [], { allowAdditional: false }))
    ).identifiers?.rows
  ).toEqual([]);
});

it('projects a configured address slot before review and submit, and validates only collected components', () => {
  const form = definition(
    section('addresses', [
      {
        id: 'postal-only',
        fieldType: 'section',
        required: true,
        _sourceData: { contact: { types: ['home'] } },
        fields: [text('zip', 'string', { part: 'postalCode' })],
      },
    ])
  );
  const policy = compileContactRegistrationForm(form);
  const captured = {
    addresses: [
      { types: ['home'], street: 'Private street', postalCode: '04072' },
      { types: ['work'], street: '1 Work Lane' },
    ],
  };
  expect(projectRegistrationDraft(captured, policy).addresses).toEqual([
    { types: ['home'], postalCode: '04072' },
    captured.addresses[1],
  ]);
  const draft = initializeContactDraft(
    { addresses: [{ types: ['home'], street: 'Uncollected only' }] },
    policy
  );
  expect(draft.addresses).toEqual([{ types: ['home'] }]);
  expect(requiredRegistrationEntry(draft, policy)).toMatchObject({
    field: 'addresses',
    index: 0,
  });
  const edited = {
    addresses: [
      { types: ['home'], street: 'Uncollected value', postalCode: '90210' },
    ],
  };
  expect(projectRegistrationDraft(edited, policy).addresses).toEqual([
    { types: ['home'], postalCode: '90210' },
  ]);
  expect(captured.addresses[0].street).toBe('Private street');
});

it('resolves a trusted OID alias and asks for qualifiers when the directory maps a namespace to multiple issuers or types', () => {
  const other = {
    ...mrn,
    label: 'South MRN',
    assigner: { reference: 'Organization/south' },
  };
  const otherType = { ...mrn, type: local.type, label: 'North payroll' };
  const field = (meta: Binding) =>
    text('id-value', 'string', {
      system: 'urn:oid:1.2.3.4',
      assignment: 'manual',
      ...meta,
    });
  const compile = (meta: Binding) =>
    compileContactRegistrationForm(
      definition(section('identifiers', [field(meta)])),
      [mrn, other, otherType]
    );
  expect(() => compile({})).toThrow(/ambiguous/);
  expect(() => compile({ assigner: 'Organization/north' })).toThrow(
    /ambiguous/
  );
  expect(
    compile({ assigner: 'Organization/north', type }).identifiers?.rows
  ).toEqual([{ assignment: 'manual', option: mrn }]);
  expect(() => compile({ assigner: 'Organization/unknown' })).toThrow(
    /missing/
  );
});

it('strips unauthored scalar scan data and projects a display name according to entity kind', () => {
  const scan = {
    namePrefix: 'Dr',
    firstName: 'Pat',
    lastName: 'Rivera',
    jobTitle: 'Private note',
    company: 'North Clinic',
    phones: ['3175550100'],
  };
  const structured = definition(
    section('name', [text('given', 'string', { part: 'firstName' })])
  );
  expect(projectRegistrationFormScalars(scan, structured, 'person')).toEqual({
    firstName: 'Pat',
    phones: scan.phones,
  });
  const display = definition(
    section('name', [text('shown-name', 'string', { part: 'displayName' })])
  );
  expect(projectRegistrationFormScalars(scan, display, 'person')).toEqual({
    firstName: 'Dr Pat Rivera',
    phones: scan.phones,
  });
  expect(projectRegistrationFormScalars(scan, display, 'organization')).toEqual(
    { company: scan.company, phones: scan.phones }
  );
  expect(
    projectRegistrationFormScalars(
      scan,
      definition(section('phones')),
      'person'
    )
  ).toEqual({ phones: scan.phones });
});

it('shares a display name with explicitly authorized legal name parts across repeated edit/save projections', () => {
  const name = section('name', [
    text('name', 'string', { part: 'displayName' }),
    {
      ...section('nameParts', [
        text('given', 'string', { part: 'firstName' }),
        text('family', 'string', { part: 'lastName' }),
      ]),
      sectionCollapse: 'collapsed',
    },
  ]);
  const form = definition(name);
  expect(() => compileContactRegistrationForm(form)).not.toThrow();
  expect(
    contactRegistrationScalarFields(name).map((field) => field.id)
  ).toEqual(['name', 'given', 'family']);
  const scan = {
    namePrefix: 'Dr.',
    firstName: 'Alex',
    middleName: 'Private',
    lastName: 'Rivera',
    nameSuffix: 'Sr.',
    company: 'Private Employer',
  };
  const permitted = { firstName: 'Alex', lastName: 'Rivera' };
  expect(projectRegistrationFormScalars(scan, form, 'person')).toEqual(
    permitted
  );
  expect(projectRegistrationFormScalars(permitted, form, 'person')).toEqual(
    permitted
  );
  const edited = { ...permitted, firstName: 'Avery' };
  expect(projectRegistrationFormScalars(edited, form, 'person')).toEqual(
    edited
  );
  expect(projectRegistrationFormScalars(scan, form, 'organization')).toEqual({
    company: 'Private Employer',
  });
  expect(
    projectRegistrationFormScalars({ firstName: 'Lin Wei' }, form, 'person')
  ).toEqual({ firstName: 'Lin Wei' });
});

it('retains a typed standalone name while keeping unrequested structured name components out of partial profiles', () => {
  const family = section('nameParts', [
    text('family', 'string', { part: 'lastName' }),
  ]);
  const named = definition(
    section('name', [text('name', 'string', { part: 'displayName' }), family])
  );
  const structured = definition(section('name', [family]));
  const scan = { firstName: 'Casey', lastName: 'Jones', middleName: 'Private' };
  expect(() => compileContactRegistrationForm(structured)).not.toThrow();
  for (const form of [named, structured])
    expect(projectRegistrationFormScalars(scan, form, 'person')).toEqual({
      lastName: 'Jones',
    });
  const typed = { firstName: 'Alex Smith' };
  expect(projectRegistrationFormScalars(typed, named, 'person')).toEqual(typed);
  expect(projectRegistrationFormScalars(typed, structured, 'person')).toEqual(
    {}
  );
});

it('rejects ambiguous, unsafe, or unsupported native field behavior before opening the editor', () => {
  const rejects = (
    fields: FieldDefinition[],
    issue: RegExp,
    options: ContactIdentifierOption[] = []
  ) =>
    expect(() =>
      compileContactRegistrationForm(definition(...fields), options)
    ).toThrow(issue);
  rejects(
    [section('emails', [text('contact-phone', 'tel')])],
    /inputType email/
  );
  rejects(
    [section('phones', [text('maybe', 'tel', {}, { required: 'soft' })])],
    /hard required/
  );
  rejects(
    [section('phones', [text('unknown', 'tel', { foo: true })])],
    /unsupported property/
  );
  rejects([section('name')], /at least one native question/);
  rejects(
    [
      section('name', [
        text('full', 'string', { part: 'displayName' }),
        text('given', 'string', { part: 'firstName' }),
      ]),
    ],
    /structured name parts/
  );
  rejects(
    [
      section('name', [
        section('nameParts', [
          text('name-preview', 'string', { part: 'displayName' }),
        ]),
      ]),
    ],
    /only structured name parts/
  );
  rejects(
    [section('name', [section('nameParts')])],
    /needs a structured name question/
  );
  rejects(
    [
      section('employment', [
        section('nameParts', [text('given', 'string', { part: 'firstName' })]),
      ]),
    ],
    /within name/
  );
  rejects(
    [
      section('name', [
        text('given', 'string', { part: 'firstName' }),
        section('nameParts', [
          text('second-given', 'string', { part: 'firstName' }),
        ]),
      ]),
    ],
    /unique name question/
  );
  rejects(
    [section('phones', [text('phone', 'tel', {}, { rules: [] })])],
    /unsupported property/
  );
  rejects(
    [
      section('phones', [text('reused', 'tel')]),
      section('emails', [text('reused', 'email')]),
    ],
    /unique/
  );
  rejects(
    [
      section('identifiers', [
        text(
          'forged',
          'string',
          { assignment: 'server', system },
          { readOnly: true, defaultAnswer: '0001' }
        ),
      ]),
    ],
    /server assignment/,
    [mrn]
  );
  rejects(
    [
      section('identifiers', [
        text('manual', 'string', { assignment: 'manual', system }),
        text(
          'server',
          'string',
          { assignment: 'server', system: 'urn:oid:1.2.3.4' },
          { readOnly: true }
        ),
      ]),
    ],
    /duplicate identifier/,
    [mrn]
  );
});
