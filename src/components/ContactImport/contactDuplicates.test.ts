import { expect, it } from 'vitest';
import {
  findContactDuplicates,
  type DuplicateCandidate,
} from './contactDuplicates';

const candidate: DuplicateCandidate = {
  source: 'local',
  ref: 'r7',
  state: 'visible',
  label: 'María del Río',
  phones: ['+1 (650) 555-0148 ext. 12'],
  emails: ['maría@example.test'],
  firstName: 'María',
  lastName: 'del Río',
};

it('compares the complete normalized identifier, including extension, across all permitted methods', () => {
  const people = [
    {
      ...candidate,
      phones: ['415-555-0173', ...candidate.phones!],
      emails: ['alt@example.test', ...candidate.emails!],
    },
  ];
  const draft = {
    phones: ['tel:+16505550148;ext=12'],
    emails: [' mari\u0301a@EXAMPLE.TEST '],
  };
  const match = findContactDuplicates(draft, people);
  expect(match).toEqual([
    {
      contact: { source: 'local', ref: 'r7', label: 'María del Río' },
      strength: 'strong',
      reasons: ['phone', 'email'],
    },
  ]);
  for (const phones of [
    ['6505550148'],
    ['6505550148 x13'],
    ['5550148 x12'],
    ['6505550148,12'],
  ])
    expect(findContactDuplicates({ phones }, people)).toEqual([]);
  for (const emails of [['maria@example.test'], ['maría+clinic@example.test']])
    expect(findContactDuplicates({ emails }, people)).toEqual([]);
  const foreign = [{ ...candidate, phones: ['+33 1 23 45 67 89'] }];
  expect(
    findContactDuplicates({ phones: ['+33123456789'] }, foreign)
  ).toHaveLength(1);
  expect(
    findContactDuplicates({ phones: ['0123456789'] }, foreign)
  ).toHaveLength(0);
});
it('offers full-name suggestions after strong matches and keeps identical references from independent directories distinct', () => {
  const matches = findContactDuplicates(
    { firstName: 'MARIA   DEL RIO', phones: ['6505550148#12'] },
    [
      { ...candidate, phones: [] },
      { ...candidate, source: 'corporate', label: 'Clinic switchboard' },
      candidate,
      { ...candidate, source: 'protected', label: 'Other person' },
    ]
  );
  expect(matches.map((m) => [m.contact.source, m.strength])).toEqual([
    ['corporate', 'strong'],
    ['protected', 'strong'],
    ['local', 'name'],
  ]);
  expect(findContactDuplicates({ firstName: 'María' }, [candidate])).toEqual(
    []
  );
  expect(
    findContactDuplicates({ company: candidate.label }, [candidate])
  ).toEqual([]);
});
it('omits hidden, malformed-expiry and expired records, including at the exact deadline', () => {
  const now = Date.UTC(2026, 0, 1);
  const draft = { emails: candidate.emails!.slice() };
  const end = new Date(now + 1000).toISOString();
  const protectedContact = {
    ...candidate,
    source: 'protected',
    expiresAt: end,
  };
  expect(findContactDuplicates(draft, [protectedContact], now)).toHaveLength(1);
  expect(findContactDuplicates(draft, [protectedContact], now + 1000)).toEqual(
    []
  );
  expect(
    findContactDuplicates(
      draft,
      [
        { ...protectedContact, state: 'masked' },
        { ...protectedContact, expiresAt: '?' },
        { ...protectedContact, expiresAt: new Date(now).toISOString() },
      ],
      now
    )
  ).toEqual([]);
});
