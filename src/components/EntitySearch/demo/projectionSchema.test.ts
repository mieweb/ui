import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import { parse } from 'yaml';
import { expect, it } from 'vitest';

const contract = parse(
  readFileSync(resolve('docs/masked-entity-search/openapi.yaml'), 'utf8')
);
// OpenAPI annotations and formats are not relevant to these field-presence rules.
const ajv = new Ajv2020({ strict: false, validateFormats: false });
ajv.addSchema({ $id: 'directory', components: contract.components });
const validate = ajv.compile({ $ref: 'directory#/components/schemas/View' });
const validateDetail = ajv.compile({
  $ref: 'directory#/components/schemas/Detail',
});
const masked = {
  ref: 'synthetic',
  source: 'protected',
  kind: 'person',
  state: 'masked',
  label: 'Sam••• T.',
  age: 24,
};

it('accepts a masked projection with permitted context and age', () => {
  expect(validate({ ...masked, context: 'Synthetic appointment' })).toBe(true);
});

it.each([
  ['birthDate', '2002-03-04'],
  ['photoUrl', '/private-portrait'],
  ['secondary', 'private@example.test'],
])(
  'rejects %s on masked views but permits it on visible views',
  (field, value) => {
    expect(validate({ ...masked, [field]: value })).toBe(false);
    expect(validate({ ...masked, state: 'visible', [field]: value })).toBe(
      true
    );
  }
);

it('accepts a masked detail with permitted context and age', () => {
  expect(
    validateDetail({ ...masked, canReveal: true, appointment: 'Monday 09:00' })
  ).toBe(true);
});

it.each([
  ['phone', '+12025550123'],
  ['email', 'private@example.test'],
  [
    'identifiers',
    [
      {
        system: 'urn:synthetic:mrn',
        value: '12345',
        type: {
          coding: [{ system: 'urn:synthetic:identifier-types', code: 'MR' }],
        },
      },
    ],
  ],
])(
  'rejects %s on masked details but permits it on visible details',
  (field, value) => {
    const detail = { ...masked, canReveal: false, [field]: value };
    expect(validateDetail(detail)).toBe(false);
    expect(validateDetail({ ...detail, state: 'visible' })).toBe(true);
  }
);
