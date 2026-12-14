import { describe, expect, it } from 'vitest';
import {
  parseScannedContact,
  normalizeContactDraft,
  getContactMethods,
  CONTACT_IDENTIFIER_TYPE_SYSTEM,
  MAX_CONTACT_ENTRIES,
  MAX_CONTACT_IDENTIFIER_VALUE_LENGTH,
  findContactIdentifierOption,
  createContactIdentifierLookup,
  formatContactIdentifierLabel,
  formatContactIdentifierValue,
  normalizeContactAuthorityOid,
  normalizeContactAuthorityShortName,
  normalizeContactAuthorityUuid,
  splitContactIdentifierQuery,
  normalizeContactIdentifierOption,
  type ScanMode,
  type ScanResult,
} from './contactImport';
import { formatScanDetails, MAX_SCAN_DETAILS_BYTES } from './scanDetails';

const qr = (value: string): ScanResult => ({
  status: 'captured',
  kind: 'barcode',
  value,
});
const draftForQr = (value: string) => parseScannedContact('qr', qr(value));
const card = (fields: string[], version = '4.0') =>
  ['BEGIN:VCARD', 'VERSION:' + version, ...fields, 'END:VCARD'].join('\r\n');

describe('contact QR suggestions', () => {
  it('parses folded native-language names, repeated methods, escaped separators and structured addresses', () => {
    const fields = [
      'N:Yamamoto;Ren;Akira;Dr.;',
      'item1.TEL;TYPE="work:voice":tel:%2B16505550148',
      'TEL:650-555-0149',
      'EMAIL:mailto:ren%40example.test',
      'ADR:;;25 Marina St\\, Apt 4;Berkeley;CA;94710;US',
      'ORG:Example\\; Group;Community',
      'TITLE:Medical',
      '  director',
      'URL:https://example.test/ren',
      'NOTE:private',
      'BDAY:19000101',
    ];
    const expected = {
      firstName: 'Ren',
      middleName: 'Akira',
      lastName: 'Yamamoto',
      namePrefix: 'Dr.',
      phones: ['+16505550148', '650-555-0149'],
      emails: ['ren@example.test'],
      addresses: [
        {
          street: '25 Marina St, Apt 4',
          city: 'Berkeley',
          state: 'CA',
          postalCode: '94710',
          country: 'US',
        },
      ],
      company: 'Example; Group / Community',
      jobTitle: 'Medical director',
      urls: ['https://example.test/ren'],
    };
    for (const version of ['3.0', '4.0'])
      expect(draftForQr(card(fields, version))).toEqual(expected);
    expect(draftForQr(card(['FN:山本 蓮']))).toEqual({ firstName: '山本 蓮' });
    expect(
      draftForQr(
        'MECARD:N:Rivera,Ada;EMAIL:ada@example.test;ADR:PO Box 7\\; Annex B;ORG:Clinic;X-CODE:ignored;;'
      )
    ).toEqual({
      firstName: 'Ada',
      lastName: 'Rivera',
      emails: ['ada@example.test'],
      addresses: [{ street: 'PO Box 7; Annex B' }],
      company: 'Clinic',
    });
  });
  it('keeps vCard types, ranked preference and grouped custom labels on the corresponding entries', () => {
    const draft = draftForQr(
      card([
        'item1.TEL;TYPE="work,voice";PREF=2:tel:+16505550148',
        'item2.X-ABLabel:After hours',
        'ITEM2.TEL;TYPE=VOICE;TYPE=cell;PREF=1:tel:+16505550148',
        'item1.X-ABLabel:_$!<Office>!$_',
        'EMAIL;TYPE=work;PREF=3:ren@example.test',
        'URL;TYPE=home:https://example.test',
        'ADR;TYPE=home;PREF=1:PO Box 9;Unit 4;25 Marina St;Berkeley;CA;94710;US',
      ])
    );
    expect(draft.methods).toEqual({
      phones: [
        {
          value: '+16505550148',
          types: ['work', 'voice'],
          preference: 2,
          label: 'Office',
        },
        {
          value: '+16505550148',
          types: ['voice', 'cell'],
          preference: 1,
          label: 'After hours',
        },
      ],
      emails: [{ value: 'ren@example.test', types: ['work'], preference: 3 }],
      urls: [{ value: 'https://example.test', types: ['home'] }],
    });
    expect(draft.phones).toEqual(['+16505550148']);
    expect(draft.addresses).toEqual([
      {
        types: ['home'],
        preference: 1,
        poBox: 'PO Box 9',
        extendedAddress: 'Unit 4',
        street: '25 Marina St',
        city: 'Berkeley',
        state: 'CA',
        postalCode: '94710',
        country: 'US',
      },
    ]);
    expect(normalizeContactDraft(draft)).toEqual(draft);
  });
  it.each([';ext=5555', '%3Bext%3D5555'])(
    'preserves the extension, TYPE and PREF of a telephone URI (%s)',
    (extension) => {
      const draft = draftForQr(
        card([
          'TEL;VALUE=uri;PREF=1;TYPE="voice,home":tel:+1-555-555-5555' +
            extension,
        ])
      );
      expect(getContactMethods(draft, 'phones')).toEqual([
        {
          value: '+1-555-555-5555;ext=5555',
          types: ['voice', 'home'],
          preference: 1,
        },
      ]);
    }
  );
  it('recognizes vCard 3 TYPE=pref and ignores unrelated parameters and unsupported type tokens', () => {
    const draft = draftForQr(
      card(
        [
          'item1.X-ABLabel;ENCODING=b:cHJpdmF0ZQ==',
          'item1.TEL;TYPE=HOME,PREF,fax,HOME;X-OTHER="foo;TYPE=work:ignore":650-555-0148',
          'EMAIL;TYPE="work:voice";PREF=101:ren@example.test',
        ],
        '3.0'
      )
    );
    expect(getContactMethods(draft, 'phones')).toEqual([
      { value: '650-555-0148', types: ['home', 'fax'], preference: 1 },
    ]);
    expect(getContactMethods(draft, 'emails')).toEqual([
      { value: 'ren@example.test' },
    ]);
    expect(draft.methods?.emails).toBeUndefined();
  });
  it.each([
    ['tel:%2B16505550148', { phones: ['+16505550148'] }],
    ['mailto:ren%40example.test', { emails: ['ren@example.test'] }],
  ])('decodes a single contact URI %s', (raw, expected) =>
    expect(draftForQr(String(raw))).toEqual(expected)
  );
  it.each([
    card(['FN:Ren'], '2.1'),
    card(['FN;ENCODING=QUOTED-PRINTABLE:Ren']),
    card(['FN:Ren\\Q']),
    card(['FN:Ren']) + '\n' + card(['FN:Ada']),
    'tel:+16505550148;phone-context=example.test',
    'tel:+16505550148%3Bext%3Dnot-numeric',
    'tel:+16505550148;ext=9;other=1',
    'mailto:r@example.test?subject=test',
    'BEGIN:VEVENT\nSUMMARY:Meeting\nEND:VEVENT',
    'https://example.test/sample.vcf',
  ])('keeps unsupported QR data in the inert review only', (raw) => {
    expect(() => draftForQr(raw)).toThrow('scanUnsupported');
    expect(formatScanDetails('qr', qr(raw)).rawText).toBe(raw);
  });
  it.each([
    card(['N:A;B', 'N:C;D']),
    card(['ADR:street;city']),
    card(['FN:truncated\\']),
    card(['VERSION:3.0']),
    'mailto:%ZZ',
  ])('rejects malformed input', (raw) =>
    expect(() => draftForQr(raw)).toThrow('scanInvalid')
  );
});

function license(fields: string[], extra = '', version = '10') {
  const body = 'DL' + fields.join('\n') + '\r';
  const start = extra ? 41 : 31;
  const digits = (number: number) => number.toString().padStart(4, '0');
  const privateSubfile = extra ? 'ZX' + extra + '\r' : '';
  const table =
    'DL' +
    digits(start) +
    digits(body.length) +
    (extra
      ? 'ZX' + digits(start + body.length) + digits(privateSubfile.length)
      : '');
  return (
    '@\n\u001e\rANSI 000000' +
    version +
    '00' +
    (extra ? '02' : '01') +
    table +
    body +
    privateSubfile
  );
}
describe('license and business card suggestions', () => {
  const fields = [
    'DCSYAMAMOTO',
    'DACREN',
    'DADUNAVL',
    'DAQTEST-ONLY',
    'DBB00000000',
    'DAG25 Marina St',
    'DAHUnit 2',
    'DAIBerkeley',
    'DAJCA',
    'DAK94710',
    'DCGUSA',
  ];
  it.each(['02', '03'])(
    'reads legacy AAMVA v%s DCT given names and mailing address',
    (version) => {
      const scan = qr(
        license(
          [
            'DCSLEGACY',
            'DCTADA MARIE',
            'DAG21 Test Street',
            'DAITest City',
            'DAJCA',
            'DAK90000',
            'DCGUSA',
          ],
          '',
          version
        )
      );
      expect(parseScannedContact('driversLicense', scan)).toEqual({
        firstName: 'ADA MARIE',
        lastName: 'LEGACY',
        addresses: [
          {
            street: '21 Test Street',
            city: 'Test City',
            state: 'CA',
            postalCode: '90000',
            country: 'USA',
          },
        ],
      });
    }
  );
  it.each(['02', '03', '10'])(
    'preserves DAC priority over DCT in AAMVA v%s',
    (version) => {
      expect(
        parseScannedContact(
          'driversLicense',
          qr(
            license(
              ['DCSLEGACY', 'DACADA', 'DCTOTHER', 'DADMARIE'],
              '',
              version
            )
          )
        )
      ).toEqual({ firstName: 'ADA', middleName: 'MARIE', lastName: 'LEGACY' });
    }
  );
  it.each(['DAC', 'DACNONE', 'DACUNAVL'])(
    'uses DCT when the preferred given name is unavailable (%s)',
    (givenName) => {
      expect(
        parseScannedContact(
          'driversLicense',
          qr(license(['DCSLEGACY', givenName, 'DCTADA'], '', '02'))
        )
      ).toEqual({ firstName: 'ADA', lastName: 'LEGACY' });
    }
  );
  it('only maps name and mailing address, preserving other decoded fields separately in review', () => {
    const scan = qr(license(fields, 'ZXAUNMAPPED'));
    expect(parseScannedContact('driversLicense', scan)).toEqual({
      lastName: 'YAMAMOTO',
      firstName: 'REN',
      addresses: [
        {
          street: '25 Marina St, Unit 2',
          city: 'Berkeley',
          state: 'CA',
          postalCode: '94710',
          country: 'USA',
        },
      ],
    });
    expect(formatScanDetails('driversLicense', scan).notesText).toContain(
      'DAQTEST-ONLY'
    );
    expect(formatScanDetails('driversLicense', scan).displayText).toContain(
      'ZXAUNMAPPED'
    );
    expect(
      parseScannedContact('driversLicense', qr(license(['DAARIVERA,ADA,J,JR'])))
    ).toEqual({
      firstName: 'ADA',
      lastName: 'RIVERA',
      middleName: 'J',
      nameSuffix: 'JR',
    });
  });
  it.each([
    (s: string) => s.slice(0, -1),
    (s: string) => s.replace('DL0031', 'DL0001'),
    (s: string) => s.slice(0, 31) + 'ZX' + s.slice(33),
    (s: string) => s.replace('DADUNAVL', 'DACOTHER'),
  ])('rejects an inconsistent descriptor or duplicated field', (alter) => {
    expect(() =>
      parseScannedContact('driversLicense', qr(alter(license(fields))))
    ).toThrow('scanInvalid');
  });
  it('rejects a missing name, unexpected encoding or unsupported version', () => {
    expect(() =>
      parseScannedContact(
        'driversLicense',
        qr(license(['DCGUSA', 'DBB00000000']))
      )
    ).toThrow('scanNoContactDetails');
    for (const payload of [
      license(['DCS山本']),
      license(fields).replace('0000001000', '0000009900'),
      'DAG123 Main St',
    ]) {
      expect(() => parseScannedContact('driversLicense', qr(payload))).toThrow(
        'scanUnsupported'
      );
    }
  });
  it('preserves phone types printed on a business card while keeping unlabelled lines untyped', () => {
    const draft = parseScannedContact('businessCard', {
      status: 'captured',
      kind: 'text',
      value: 'Mobile: 650-555-0148\nFax: 650-555-0149\n650-555-0150',
    });
    expect(getContactMethods(draft, 'phones')).toEqual([
      { value: '650-555-0148', types: ['cell'] },
      { value: '650-555-0149', types: ['fax'] },
      { value: '650-555-0150' },
    ]);
  });
  it('suggests editable contact fields from OCR with a trailing city, region and postal code', () => {
    const raw =
      'Harbor Clinic\nRen Yamamoto\nNurse manager\nTel: 650-555-0148\nren@example.test\nwww.example.test\n25 Marina Street\nBerkeley, CA 94710\nUSA\nBadge 555010101';
    expect(
      parseScannedContact('businessCard', {
        status: 'captured',
        kind: 'text',
        value: raw,
      })
    ).toEqual({
      company: 'Harbor Clinic',
      firstName: 'Ren Yamamoto',
      jobTitle: 'Nurse manager',
      phones: ['650-555-0148'],
      emails: ['ren@example.test'],
      urls: ['https://www.example.test'],
      addresses: [
        {
          street: '25 Marina Street',
          city: 'Berkeley',
          state: 'CA',
          postalCode: '94710',
          country: 'USA',
        },
      ],
    });
  });
});

describe('capture and editor boundaries', () => {
  const medicalRecordType = {
    coding: [
      {
        system: CONTACT_IDENTIFIER_TYPE_SYSTEM,
        code: 'MR',
        display: 'Medical record number',
      },
    ],
    text: 'Clinical record',
  };
  const clinic = {
    label: 'North Clinic · Medical record number',
    system: 'urn:oid:2.25.123456789',
    type: medicalRecordType,
    assigner: { reference: 'Organization/north', display: 'North Clinic' },
  };
  const secondClinic = {
    ...clinic,
    label: 'River Hospital · Medical record number',
    system: 'urn:uuid:9d73983f-f07b-46bd-baeb-3ea0dcc8e123',
    assigner: { display: 'River Hospital' },
  };

  it('keeps the namespace, opaque value, type and issuer when identical numbers occur at two authorities', () => {
    const value = '00a-42  1';
    const rows = [clinic, secondClinic].map((option) => ({
      ...option,
      value,
      extra: 'outside the contract',
    }));
    const expected = [clinic, secondClinic].map(
      ({ system, type, assigner }) => ({ system, type, assigner, value })
    );
    const draft = normalizeContactDraft({ identifiers: rows });
    expect(draft.identifiers).toEqual(expected);
    expect(normalizeContactDraft(draft)).toEqual(draft);
    expect(normalizeContactIdentifierOption(rows[0])).toEqual(clinic);
    expect(formatContactIdentifierLabel(draft.identifiers![0])).toBe(
      'North Clinic · Clinical record'
    );
    expect(
      formatContactIdentifierLabel({
        system: clinic.system,
        type: {
          coding: [{ system: CONTACT_IDENTIFIER_TYPE_SYSTEM, code: 'MR' }],
        },
      })
    ).toBe(clinic.system + ' · MR');
    const label = 'a'.repeat(200) + ' · Medical record number';
    expect(normalizeContactIdentifierOption({ ...clinic, label })?.label).toBe(
      label
    );
  });

  it('preserves a registered type from another coding system and matches options by system and coded type', () => {
    const employee = {
      ...clinic,
      label: 'North Clinic · Employee number',
      type: {
        coding: [{ system: CONTACT_IDENTIFIER_TYPE_SYSTEM, code: 'EI' }],
      },
    };
    const localType = { system: 'https://example.org/types', code: 'MR' };
    const multiCoded = {
      ...clinic,
      type: { coding: [localType, ...medicalRecordType.coding] },
    };
    expect(normalizeContactIdentifierOption(multiCoded)).toEqual(multiCoded);
    expect(
      findContactIdentifierOption([employee, clinic, secondClinic], multiCoded)
    ).toBe(clinic);
    expect(
      findContactIdentifierOption([clinic], {
        ...clinic,
        type: { coding: [localType] },
      })
    ).toBeUndefined();
    expect(findContactIdentifierOption([clinic], secondClinic)).toBeUndefined();
  });

  it('resolves shared numbering systems using the issuer and preserves an unrecognized issuer', () => {
    const river = { ...secondClinic, system: clinic.system };
    const central = {
      ...clinic,
      label: 'Central Clinic · MRN',
      assigner: {
        reference: 'Organization/central',
        display: clinic.assigner.display,
      },
    };
    expect(findContactIdentifierOption([central, river, clinic], clinic)).toBe(
      clinic
    );
    expect(findContactIdentifierOption([clinic, river], river)).toBe(river);
    expect(findContactIdentifierOption([central], clinic)).toBeUndefined();
    const outside = { ...river, assigner: { display: 'Outside Hospital' } };
    expect(findContactIdentifierOption([river], outside)).toBeUndefined();
    expect(formatContactIdentifierLabel(outside)).toBe(
      'Outside Hospital · Clinical record'
    );
    expect(
      findContactIdentifierOption([central, clinic], {
        ...clinic,
        assigner: { display: clinic.assigner.display },
      })
    ).toBeUndefined();
    expect(
      findContactIdentifierOption([clinic, river], {
        ...clinic,
        assigner: { display: 'Unknown issuer' },
      })
    ).toBeUndefined();
  });

  const uuid = 'e78f3ed0-9261-4f8e-bb02-c95323874b15';
  const oid = '2.25.123456789';
  const authority = { longName: 'Enterprise Health', shortName: 'EH', uuid };
  const mrn = {
    label: 'Enterprise Health · Medical record number',
    type: medicalRecordType,
    system: 'urn:uuid:' + uuid,
    assigner: { display: 'Enterprise Health' },
    authority,
  };

  it('normalizes authority identities while retaining the original system and value for exchange', () => {
    const system = mrn.system.toUpperCase();
    const draft = normalizeContactDraft({
      identifiers: [
        {
          ...mrn,
          system,
          authority: { ...authority, uuid: system, oid: 'URN:OID:' + oid },
          value: '001a-27',
        },
      ],
    });
    expect(draft.identifiers).toEqual([
      {
        system,
        type: mrn.type,
        assigner: mrn.assigner,
        authority: { ...authority, oid },
        value: '001a-27',
      },
    ]);
    expect(normalizeContactDraft(draft)).toEqual(draft);
    const oidOnly = normalizeContactIdentifierOption({
      ...mrn,
      system: 'urn:oid:' + oid,
      authority: { shortName: 'EH', longName: 'Enterprise Health' },
    });
    expect(oidOnly?.authority).toEqual({
      shortName: 'EH',
      longName: 'Enterprise Health',
      oid,
    });
    expect(
      normalizeContactAuthorityUuid('URN:UUID:' + uuid.toUpperCase())
    ).toBe(uuid);
    expect(normalizeContactAuthorityOid('2.99999999999999999999.0')).toBe(
      '2.99999999999999999999.0'
    );
  });

  it('uses registry-declared UUID/OID mappings for existing identifiers in either representation', () => {
    const old = { ...mrn, value: '1826648' };
    const mapped = {
      ...mrn,
      system: 'urn:oid:' + oid,
      authority: { ...authority, oid },
    };
    expect(findContactIdentifierOption([mapped], old)).toBe(mapped);
    const legacy = { system: old.system, type: old.type, value: old.value };
    expect(findContactIdentifierOption([mapped], legacy)).toBe(mapped);
    expect(formatContactIdentifierValue(legacy, mapped)).toBe('EH-1826648');
    expect(formatContactIdentifierValue(legacy)).toBe('1826648');
    const uuidCatalog = { ...mrn, authority: { ...authority, oid } };
    expect(
      findContactIdentifierOption([uuidCatalog], {
        ...legacy,
        system: 'URN:OID:' + oid,
      })
    ).toBe(uuidCatalog);
    const unknownUuid = 'urn:uuid:ad346cd5-a898-49a4-adfd-4133daa334fc';
    expect(
      findContactIdentifierOption([mapped], { ...legacy, system: unknownUuid })
    ).toBeUndefined();
    expect(
      findContactIdentifierOption([mapped], {
        ...legacy,
        system: 'https://outside.example/mrn',
        authority,
      })
    ).toBeUndefined();
    expect(
      findContactIdentifierOption([mapped], {
        ...old,
        authority: { ...authority, oid: '2.25.7' },
      })
    ).toBeUndefined();
    expect(
      findContactIdentifierOption([mapped], {
        ...old,
        type: {
          coding: [{ system: CONTACT_IDENTIFIER_TYPE_SYSTEM, code: 'EI' }],
        },
      })
    ).toBeUndefined();
  });

  it('resolves a translated authority title through its registry and preserves conflicting issuer references', () => {
    const translated = {
      ...mrn,
      authority: { ...authority, longName: 'مؤسسة صحية' },
      assigner: { display: 'مؤسسة صحية' },
    };
    const original = { ...mrn, value: '001' };
    expect(findContactIdentifierOption([translated], original)).toBe(
      translated
    );
    expect(formatContactIdentifierLabel(translated)).toBe(
      'مؤسسة صحية · Clinical record'
    );
    expect(
      findContactIdentifierOption(
        [
          {
            ...translated,
            assigner: {
              ...translated.assigner,
              reference: 'Organization/second',
            },
          },
        ],
        {
          ...original,
          assigner: { ...original.assigner, reference: 'Organization/first' },
        }
      )
    ).toBeUndefined();
  });

  it('compiles only registered qualified searches and fails closed on conflicting prefix ownership', () => {
    const legacy = { system: mrn.system, type: mrn.type, value: '0001-a' };
    const exchanged = {
      ...mrn,
      system: 'urn:oid:' + oid,
      authority: { ...authority, oid },
    };
    const outside = {
      ...exchanged,
      system: 'https://other.example/mrn',
      value: legacy.value,
    };
    const different = {
      ...mrn,
      system: secondClinic.system,
      authority: { ...authority, uuid: secondClinic.system.slice(9) },
    };
    const lookup = createContactIdentifierLookup('eh-0001-a', [exchanged]);
    expect(lookup?.([legacy])).toBe(true);
    expect(lookup?.([outside])).toBe(false);
    expect(lookup?.([{ ...legacy, value: '0001-A' }])).toBe(false);
    expect(lookup?.()).toBe(false);
    expect(
      createContactIdentifierLookup('unregistered-name', [mrn])
    ).toBeUndefined();
    expect(
      createContactIdentifierLookup('EH-0001-a', [mrn, different])?.([legacy])
    ).toBe(false);
    expect(
      createContactIdentifierLookup('EH-0001-a', [different, mrn])?.([legacy])
    ).toBe(false);
    const employee = {
      ...exchanged,
      type: {
        coding: [{ system: CONTACT_IDENTIFIER_TYPE_SYSTEM, code: 'EI' }],
      },
    };
    expect(
      createContactIdentifierLookup('EH-0001-a', [mrn, employee])?.([legacy])
    ).toBe(true);
  });

  it('rejects malformed UUID/OID aliases and short names; preserves base data from a draft with invalid metadata', () => {
    for (const bad of [
      '1.40.1',
      '0.40',
      '3.0',
      '1',
      '2.01',
      '2..1',
      '2.0.',
      'urn:oid:2.-1',
    ])
      expect(normalizeContactAuthorityOid(bad)).toBeUndefined();
    expect(normalizeContactAuthorityUuid('urn:uuid:123abc')).toBeUndefined();
    for (const bad of ['EH-MR', 'EH MR', 'E/H', 'X'.repeat(33)])
      expect(normalizeContactAuthorityShortName(bad)).toBeUndefined();
    for (const bad of ['urn:uuid:not-a-uuid', 'urn:oid:1.40', 'urn:oid:'])
      expect(
        normalizeContactIdentifierOption({ ...mrn, system: bad })
      ).toBeUndefined();
    const incompatible = {
      ...mrn,
      authority: { ...authority, uuid: 'ad346cd5-a898-49a4-adfd-4133daa334fc' },
    };
    expect(normalizeContactIdentifierOption(incompatible)).toBeUndefined();
    expect(
      normalizeContactDraft({
        identifiers: [{ ...incompatible, value: '005' }],
      }).identifiers
    ).toEqual([
      {
        system: mrn.system,
        type: mrn.type,
        assigner: mrn.assigner,
        value: '005',
      },
    ]);
  });

  it('matches the whole authority-qualified value and preserves punctuation, case and leading zeros', () => {
    const id = { ...mrn, value: '001a-27' };
    expect(formatContactIdentifierValue(id)).toBe('EH-001a-27');
    expect(splitContactIdentifierQuery('eh-001a-27')).toEqual({
      shortName: 'eh',
      value: '001a-27',
    });
    expect(createContactIdentifierLookup('eh-001a-27', [mrn])?.([id])).toBe(
      true
    );
    for (const q of [
      '001a-27',
      'EH-001A-27',
      'EH-1a-27',
      'EH-001a',
      'EH-001a-270',
      'E-001a-27',
      'EH -001a-27',
      'RG-001a-27',
    ])
      expect(createContactIdentifierLookup(q, [mrn])?.([id]) ?? false).toBe(
        false
      );
    expect(splitContactIdentifierQuery('EH-')).toBeUndefined();
    expect(normalizeContactAuthorityShortName(' مشفى ')).toBe('مشفى');
    const localized = { ...id, authority: { ...authority, shortName: 'ÅB' } };
    expect(
      createContactIdentifierLookup('A\u030Ab-001a-27', [localized])?.([
        localized,
      ])
    ).toBe(true);
  });

  it('rejects incomplete identifiers, invalid namespaces and non-string numbers at the save boundary', () => {
    const good = { ...clinic, value: '001122' };
    const invalid = [
      null,
      { ...good, value: 1122 },
      { ...good, value: '  ' },
      { ...good, value: '001\u202e122' },
      { ...good, value: 'x'.repeat(MAX_CONTACT_IDENTIFIER_VALUE_LENGTH + 1) },
      { ...good, system: 'North Clinic' },
      { ...good, system: 'http://' },
      { ...good, type: { coding: [] } },
      { ...good, type: { coding: [{ system: 'local', code: 'MR' }] } },
    ];
    for (const row of invalid) {
      expect(normalizeContactDraft({ identifiers: [row] })).toEqual({});
    }
    expect(
      normalizeContactIdentifierOption({ ...clinic, label: ' ' })
    ).toBeUndefined();
    expect(
      normalizeContactDraft({
        identifiers: Array(MAX_CONTACT_ENTRIES + 1).fill(good),
      }).identifiers
    ).toHaveLength(MAX_CONTACT_ENTRIES);
  });

  it('omits extra data, invalid methods, oversized fields and methods beyond the field limit', () => {
    expect(
      normalizeContactDraft({
        company: 'Harbor\u202e Clinic',
        namePrefix: 'a'.repeat(201),
        notes: 'secret',
        contactId: 18,
        raw: 'secret',
        urls: [
          'file:///abc',
          'https://user@example.test',
          'https://example.test',
        ],
        emails: ['wrong', 'ren@example.test', 'ren@example.test'],
        phones: Array(9)
          .fill(0)
          .map((_, i) => '650-555-014' + i),
        addresses: [{ city: 'Oakland', license: 'secret' }],
      })
    ).toEqual({
      company: 'Harbor Clinic',
      emails: ['ren@example.test'],
      phones: Array(8)
        .fill(0)
        .map((_, i) => '650-555-014' + i),
      urls: ['https://example.test'],
      addresses: [{ city: 'Oakland' }],
    });
    expect(normalizeContactDraft(null)).toEqual({});
    expect(() => draftForQr(card(['NOTE:no mappable fields']))).toThrow(
      'scanNoContactDetails'
    );
  });
  it('reads legacy arrays, preserves edits and clears removed rows even when flat values exist', () => {
    expect(getContactMethods({ phones: ['650-555-0148'] }, 'phones')).toEqual([
      { value: '650-555-0148' },
    ]);
    const draft = normalizeContactDraft({
      phones: ['650-555-0148'],
      emails: ['old@example.test'],
      methods: {
        phones: [],
        emails: [
          {
            value: ' new@example.test ',
            types: ['WORK', 'work', 'not a type'],
            label: ' New label ',
            preference: 2,
            uid: 'private',
          },
          { value: 'bad', label: 'orphaned label' },
        ],
      },
      addresses: [
        { label: 'orphaned label', preference: 1 },
        { poBox: '9', types: ['HOME'], preference: 0, uid: 'private' },
      ],
    });
    expect(draft).toEqual({
      emails: ['new@example.test'],
      methods: {
        emails: [
          {
            value: 'new@example.test',
            types: ['work'],
            label: 'New label',
            preference: 2,
          },
        ],
      },
      addresses: [{ poBox: '9', types: ['home'] }],
    });
  });
  it('applies the field limit to labeled rows and rejects invalid types, ranks and labels', () => {
    const phones = Array.from({ length: 9 }, (_, i) => ({
      value: '650-555-014' + i,
      types: ['bad label'],
      preference: 101,
      label: 'x'.repeat(101),
    }));
    const draft = normalizeContactDraft({ methods: { phones } });
    expect(getContactMethods(draft, 'phones')).toHaveLength(8);
    expect(draft.methods).toBeUndefined();
    expect(
      normalizeContactDraft({
        methods: { phones: [{ label: 'only a label' }] },
      })
    ).toEqual({});
  });
  it('preserves full text, including unknown fields, with controls visible in optional Notes', () => {
    const raw = 'line\nnext\r\t\u202e\u{e0001}';
    const visible = 'line\nnext\\r\\u0009\\u202e\\u{e0001}';
    expect(formatScanDetails('qr', qr(raw))).toEqual({
      rawText: raw,
      notesText: visible,
      displayText: visible,
    });
    expect(
      formatScanDetails('qr', qr('é'.repeat(MAX_SCAN_DETAILS_BYTES / 2)))
        .rawText.length
    ).toBe(MAX_SCAN_DETAILS_BYTES / 2);
    for (const oversized of [
      'é'.repeat(MAX_SCAN_DETAILS_BYTES / 2 + 1),
      '\u202e'.repeat(6000),
    ])
      expect(() => formatScanDetails('qr', qr(oversized))).toThrow(
        'scanInvalid'
      );
  });
  it('rejects empty, mismatched and cancelled captures without producing a draft', () => {
    for (const read of [parseScannedContact, formatScanDetails]) {
      expect(() => read('businessCard', qr('Ren Yamamoto'))).toThrow(
        'scanUnsupported'
      );
      expect(() => read('qr', { status: 'cancelled' })).toThrow(
        'scanCancelled'
      );
      expect(() => read('qr', qr('  '))).toThrow('scanInvalid');
      expect(() => read('unsupported' as ScanMode, qr('xx'))).toThrow(
        'scanUnsupported'
      );
    }
  });
});
