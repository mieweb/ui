import { describe, expect, it } from 'vitest';
import {
  parseScannedContact,
  normalizeContactDraft,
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
    'tel:+16505550148;ext=321',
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

function license(fields: string[], extra = '') {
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
    '@\n\u001e\rANSI 0000001000' +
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
