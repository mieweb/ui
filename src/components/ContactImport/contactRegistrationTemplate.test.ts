import { expect, it } from 'vitest';
import {
  getContactMethods,
  MAX_CONTACT_ENTRIES,
  normalizeContactDraft,
  type ContactDraft,
  type ContactIdentifierOption,
} from './contactDraft';
import {
  initializeContactDraft,
  isOptionalRegistrationIdentifier,
  projectRegistrationDraft,
  registrationSlotBindings,
  requestedIdentifierSystems,
  requiredRegistrationEntry,
  type ContactRegistrationTemplate,
} from './contactRegistrationTemplate';

const mrn: ContactIdentifierOption = {
  system: 'https://north.example.org/mrn',
  type: {
    coding: [
      { system: 'http://terminology.hl7.org/CodeSystem/v2-0203', code: 'MR' },
    ],
  },
  assigner: { reference: 'Organization/north' },
  authority: {
    longName: 'North',
    shortName: 'NMR',
    uuid: '13efe153-eb80-45ff-9c13-16e57eb20471',
    oid: '1.2.3.4',
  },
  label: 'North medical record number',
};
const payroll: ContactIdentifierOption = {
  system: 'https://north.example.org/payroll',
  type: {
    coding: [
      { system: 'http://terminology.hl7.org/CodeSystem/v2-0203', code: 'EI' },
    ],
  },
  assigner: { reference: 'Organization/north' },
  label: 'North employee identifier',
};
const issued: ContactRegistrationTemplate = {
  identifiers: {
    display: 'collapsed',
    rows: [
      { assignment: 'manual', option: payroll },
      { assignment: 'server', option: mrn },
    ],
  },
};

it('keeps the legacy mobile row and preserves preexisting untyped contact methods', () => {
  expect(getContactMethods(initializeContactDraft({}), 'phones')).toEqual([
    { types: ['cell'], value: '' },
  ]);
  const initial = { phones: ['(317) 555-0100'], emails: ['name@example.org'] };
  expect(initializeContactDraft(initial)).toEqual(initial);
});

it('sets typed defaults, lets scans fill matching slots, and preserves other real values', () => {
  const initial: ContactDraft = {
    methods: {
      emails: [
        { types: ['WORK', 'internet'], value: 'scanned@work.example' },
        { value: 'unknown@example.org' },
      ],
    },
    addresses: [{ types: ['work'], street: '14 Main Street' }],
  };
  const template: ContactRegistrationTemplate = {
    emails: {
      rows: [
        {
          types: ['work'],
          value: 'default@work.example',
          preference: 1,
          required: true,
        },
        { types: ['home'], value: 'home@example.org' },
      ],
    },
    phones: { rows: [] },
    addresses: { rows: [{ types: ['work'], country: 'US', required: true }] },
  };
  const draft = initializeContactDraft(initial, template);
  expect(draft.methods).toEqual({
    emails: [
      {
        types: ['WORK', 'internet'],
        value: 'scanned@work.example',
        preference: 1,
      },
      { types: ['home'], value: 'home@example.org' },
      { value: 'unknown@example.org' },
    ],
  });
  expect(draft.addresses).toEqual([
    { types: ['work'], street: '14 Main Street', country: 'US' },
  ]);
  expect(requiredRegistrationEntry(draft, template)).toBeUndefined();
  expect(initial.addresses?.[0].country).toBeUndefined();
  expect(template.emails?.rows?.[0].value).toBe('default@work.example');
});

it('filters hidden collection from flat and rich scan data at initialization and submission', () => {
  const template: ContactRegistrationTemplate = {
    phones: { display: 'hidden', rows: [{ required: true, types: ['cell'] }] },
    emails: { display: 'hidden' },
    addresses: { display: 'hidden' },
    identifiers: {
      display: 'hidden',
      rows: [{ assignment: 'server', option: mrn }],
    },
  };
  const scan = {
    firstName: 'Monica',
    phones: ['3175550100'],
    emails: ['private@example.org'],
    methods: { emails: [{ value: 'private@example.org' }] },
    addresses: [{ street: 'Private address' }],
    identifiers: [{ ...mrn, value: '0012' }],
  };
  expect(initializeContactDraft(scan, template)).toEqual({
    firstName: 'Monica',
  });
  expect(projectRegistrationDraft(scan, template)).toEqual({
    firstName: 'Monica',
  });
  expect(requestedIdentifierSystems(template)).toEqual([]);
  expect(requiredRegistrationEntry(scan, template)).toBeUndefined();
});

it('reserves the right numbers when personal and work mobile slots overlap', () => {
  const template: ContactRegistrationTemplate = {
    phones: {
      rows: [
        { types: ['cell'], required: true },
        { types: ['work', 'cell'], required: true },
      ],
    },
    emails: { display: 'collapsed', rows: [{ types: ['home'] }] },
  };
  const draft = initializeContactDraft(
    { methods: { phones: [{ types: ['CELL', 'work'], value: '3175550100' }] } },
    template
  );
  expect(getContactMethods(draft, 'phones')).toEqual([
    { types: ['cell'], value: '' },
    { types: ['CELL', 'work'], value: '3175550100' },
  ]);
  expect(requiredRegistrationEntry(draft, template)).toMatchObject({
    field: 'phones',
    index: 0,
  });
  getContactMethods(draft, 'phones')[0].value = '3175550111';
  expect(requiredRegistrationEntry(draft, template)).toBeUndefined();
  draft.methods!.phones!.shift();
  expect(requiredRegistrationEntry(draft, template)).toMatchObject({
    field: 'phones',
    index: undefined,
  });
  expect(normalizeContactDraft(draft).emails).toBeUndefined();
});

it('requires a value in each configured address and respects a custom method label', () => {
  const template: ContactRegistrationTemplate = {
    phones: { rows: [{ label: 'Desk line', required: true }] },
    addresses: {
      display: 'collapsed',
      rows: [{ types: ['work'], required: true }],
    },
  };
  const draft = initializeContactDraft({ phones: ['3175550100'] }, template);
  expect(requiredRegistrationEntry(draft, template)).toMatchObject({
    field: 'phones',
    index: 0,
  });
  draft.methods!.phones![0].value = '3175550101';
  expect(requiredRegistrationEntry(draft, template)).toMatchObject({
    field: 'addresses',
    index: 0,
  });
  draft.addresses![0].postalCode = '00012';
  expect(requiredRegistrationEntry(draft, template)).toBeUndefined();
});

it('preserves every captured method at the row limit and does not silently satisfy a missing required slot', () => {
  const emails = Array.from({ length: MAX_CONTACT_ENTRIES }, (_, i) => ({
    value: i + '@example.org',
    types: ['home'],
  }));
  const template: ContactRegistrationTemplate = {
    emails: { rows: [{ types: ['work'], required: true }] },
  };
  const draft = initializeContactDraft({ methods: { emails } }, template);
  expect(draft.methods?.emails).toEqual(emails);
  expect(
    registrationSlotBindings('emails', draft, template)[0].index
  ).toBeUndefined();
  expect(requiredRegistrationEntry(draft, template)?.field).toBe('emails');
});

it('requests server assignment without generating a value or accepting an imported alias', () => {
  const uuid = 'urn:uuid:' + mrn.authority!.uuid;
  const oid = 'urn:oid:' + mrn.authority!.oid;
  const other = {
    ...payroll,
    assigner: { reference: 'Organization/unrelated' },
    value: '221',
  };
  const initial: ContactDraft = {
    identifiers: [
      { ...mrn, system: oid, value: 'untrusted' },
      { ...mrn, system: uuid, value: 'another' },
      { ...payroll, value: '00081' },
      other,
      { ...payroll, system: 'https://another.example/unknown', value: '001' },
    ],
  };
  const draft = initializeContactDraft(initial, issued);
  expect(draft.identifiers).toEqual([
    {
      system: payroll.system,
      type: payroll.type,
      assigner: payroll.assigner,
      value: '00081',
    },
  ]);
  expect(projectRegistrationDraft(initial, issued).identifiers).toEqual(
    draft.identifiers
  );
  expect(requestedIdentifierSystems(issued)).toEqual([
    {
      system: mrn.system,
      type: mrn.type,
      assigner: mrn.assigner,
      authority: mrn.authority,
    },
  ]);
});

it('keeps declared manual defaults and excludes empty optional slots when normalized', () => {
  const option = issued.identifiers!.rows![0].option;
  const draft = initializeContactDraft({}, issued);
  expect(draft.identifiers?.[0].value).toBe('');
  expect(isOptionalRegistrationIdentifier(draft.identifiers![0], issued)).toBe(
    true
  );
  expect(isOptionalRegistrationIdentifier(draft.identifiers![0])).toBe(false);
  expect(normalizeContactDraft(draft).identifiers).toBeUndefined();
  const required: ContactRegistrationTemplate = {
    identifiers: {
      rows: [{ assignment: 'manual', option, required: true, value: '00427' }],
    },
  };
  const withValue = initializeContactDraft({}, required);
  expect(withValue.identifiers?.[0].value).toEqual('00427');
  expect(requiredRegistrationEntry(withValue, required)).toBeUndefined();
  withValue.identifiers![0].value = '';
  expect(requiredRegistrationEntry(withValue, required)).toMatchObject({
    field: 'identifiers',
    index: 0,
  });
  expect(
    isOptionalRegistrationIdentifier(withValue.identifiers![0], required)
  ).toBe(false);
});

it('excludes ambiguous imports and keeps manual entry outside a specified list out of the save request', () => {
  const other = { ...payroll, assigner: { reference: 'Organization/another' } };
  const draft = {
    identifiers: [{ ...payroll, assigner: undefined, value: '012' }],
  };
  const constrained: ContactRegistrationTemplate = {
    identifiers: {
      rows: [
        { assignment: 'manual', option: payroll },
        { assignment: 'manual', option: other },
      ],
    },
  };
  expect(projectRegistrationDraft(draft, constrained).identifiers).toEqual([]);
  expect(
    projectRegistrationDraft(draft, { identifiers: { rows: [] } }).identifiers
  ).toEqual([]);
  expect(
    projectRegistrationDraft(draft, { identifiers: { display: 'collapsed' } })
      .identifiers
  ).toEqual(draft.identifiers);
});

it('gives server assignment priority when a template repeats an aliased system', () => {
  const alias = { ...mrn, system: 'urn:oid:' + mrn.authority!.oid };
  const template: ContactRegistrationTemplate = {
    identifiers: {
      rows: [
        { assignment: 'server', option: mrn },
        { assignment: 'server', option: alias },
        { assignment: 'manual', option: alias, value: '001111' },
      ],
    },
  };
  expect(requestedIdentifierSystems(template)).toHaveLength(1);
  expect(initializeContactDraft({}, template).identifiers).toBeUndefined();
});

it('counts each populated method once when required and optional rows use the same type', () => {
  const template: ContactRegistrationTemplate = {
    emails: {
      rows: [{ types: ['work'] }, { types: ['work'], required: true }],
    },
  };
  const result = initializeContactDraft(
    { methods: { emails: [{ value: 'work@example.org', types: ['work'] }] } },
    template
  );
  expect(requiredRegistrationEntry(result, template)).toBeUndefined();
  expect(getContactMethods(result, 'emails').map((e) => e.value)).toEqual([
    '',
    'work@example.org',
  ]);
});

it('honors issuer and type when server and manual rules share a namespace', () => {
  const license = { ...mrn, type: payroll.type };
  const other = { ...mrn, assigner: { reference: 'Organization/south' } };
  const template: ContactRegistrationTemplate = {
    identifiers: {
      rows: [
        { assignment: 'server', option: mrn },
        { assignment: 'manual', option: other },
        { assignment: 'manual', option: license },
      ],
    },
  };
  const initial: ContactDraft = {
    identifiers: [
      { ...mrn, value: 'server-supplied' },
      { ...mrn, assigner: undefined, value: 'ambiguous' },
      { ...other, value: 'south-1' },
      { ...license, value: 'employee-1' },
    ],
  };
  expect(
    projectRegistrationDraft(initial, template).identifiers?.map(
      (id) => id.value
    )
  ).toEqual(['south-1', 'employee-1']);
  expect(requestedIdentifierSystems(template)).toHaveLength(1);
});

it('keeps room for every manual and server slot when imported identifiers fill the editor', () => {
  const template: ContactRegistrationTemplate = {
    identifiers: {
      rows: [
        { assignment: 'manual', option: payroll },
        { assignment: 'manual', option: mrn, required: true },
      ],
    },
  };
  const many = Array.from({ length: MAX_CONTACT_ENTRIES }, (_, i) => ({
    ...payroll,
    value: 'employee-' + i,
  }));
  const draft = initializeContactDraft({ identifiers: many }, template);
  expect(draft.identifiers).toHaveLength(MAX_CONTACT_ENTRIES);
  expect(draft.identifiers?.[1]).toMatchObject({
    system: mrn.system,
    value: '',
  });
  draft.identifiers![1].value = '0001';
  expect(requiredRegistrationEntry(draft, template)).toBeUndefined();
  const complete = initializeContactDraft(
    { identifiers: [...many, { ...mrn, value: '0012' }] },
    template
  );
  expect(complete.identifiers?.[1].value).toBe('0012');
});

it('reassigns a compatible imported number when it is the only match for a later required slot', () => {
  const template: ContactRegistrationTemplate = {
    phones: {
      rows: [
        { types: ['work'], required: true },
        { types: ['voice'], required: true },
      ],
    },
  };
  const scan = {
    methods: {
      phones: [
        { types: ['work', 'voice'], value: '3175550100' },
        { types: ['work', 'cell'], value: '3175550111' },
      ],
    },
  };
  const draft = initializeContactDraft(scan, template);
  expect(getContactMethods(draft, 'phones').map((row) => row.value)).toEqual([
    '3175550111',
    '3175550100',
  ]);
  expect(requiredRegistrationEntry(draft, template)).toBeUndefined();
});

it('keeps an optional work mobile entry separate from the required personal mobile slot during editing', () => {
  const template: ContactRegistrationTemplate = {
    phones: {
      rows: [{ types: ['cell'], required: true }, { types: ['work', 'cell'] }],
    },
  };
  const draft = initializeContactDraft({}, template);
  getContactMethods(draft, 'phones')[1].value = '3175550100';
  expect(
    registrationSlotBindings('phones', draft, template).map((b) => b.index)
  ).toEqual([0, 1]);
  expect(
    requiredRegistrationEntry(
      projectRegistrationDraft(draft, template),
      template
    )
  ).toMatchObject({ field: 'phones', index: 0 });
  getContactMethods(draft, 'phones')[0].value = '3175550109';
  expect(requiredRegistrationEntry(draft, template)).toBeUndefined();
});
