import type { ContactCaptureAdapter } from '../../ContactImport';
import directory from '../../../../docs/masked-entity-search/directory-fixtures.json';

export const demoImportScenarios = [
  'ready',
  'camera-denied',
  'camera-unavailable',
  'cancelled',
  'empty',
  'unmapped-qr',
  'no-notes',
  'save-denied',
  'save-unavailable',
] as const;
export type DemoImportScenario = (typeof demoImportScenarios)[number];

const monica = directory.contacts.find(
  (contact) => contact.id === 'personal-monica'
)!;
const businessCard = [
  'Jordan Ellis',
  'Northline Studio',
  'Designer',
  '+1 317-555-0186',
  'jordan.ellis@example.com',
  'https://northline.example.com',
].join('\n');
const qr = [
  'BEGIN:VCARD',
  'VERSION:4.0',
  'N:Geller;Monica;;;',
  'FN:' + monica.name,
  'TEL:' + monica.phone,
  'EMAIL:' + monica.email,
  'ORG:Sample Kitchen',
  'TITLE:Chef',
  'X-DEMO:Storybook contact QR',
  'END:VCARD',
].join('\r\n');

// A fictional AAMVA payload with a correctly sized DL subfile.
const licenseData =
  [
    'DLDCSSample',
    'DACCasey',
    'DAG100 Example Street',
    'DAISample City',
    'DAJIN',
    'DAK00000',
    'DCGUSA',
    'DAQDEMO-ONLY',
  ].join('\n') + '\r';
const driversLicense =
  '@\n\u001e\rANSI 636000100001DL0031' +
  String(licenseData.length).padStart(4, '0') +
  licenseData;
const capturedText = { businessCard, qr, driversLicense };

export function importCaptureHint(locale: string) {
  return locale.startsWith('ar')
    ? 'يستخدم هذا المثال مسحًا تجريبيًا ويحفظ جهات الاتصال داخل القصة.'
    : 'This demo uses sample scans and saves contacts in this story.';
}

export function createDemoContactImport(
  scenario: DemoImportScenario = 'ready'
) {
  let cameraDenied = scenario === 'camera-denied';
  let saveDenied = scenario === 'save-denied';
  const adapter: ContactCaptureAdapter = {
    contactNotes: scenario !== 'no-notes',
    async scan(mode) {
      if (cameraDenied) throw new Error('SCAN_PERMISSION');
      if (scenario === 'camera-unavailable')
        throw new Error('SCAN_UNAVAILABLE');
      if (scenario === 'cancelled') return { status: 'cancelled' };
      let value = capturedText[mode];
      if (scenario === 'empty') value = '';
      if (scenario === 'unmapped-qr' && mode === 'qr')
        value = 'https://example.com/unmapped-sample';
      return {
        status: 'captured',
        kind: mode === 'businessCard' ? 'text' : 'barcode',
        value,
      };
    },
    async openSettings() {
      cameraDenied = false;
      saveDenied = false;
    },
  };
  function checkSave() {
    if (saveDenied) throw new Error('CONTACT_PERMISSION');
    if (scenario === 'save-unavailable') throw new Error('CONTACT_UNAVAILABLE');
  }
  return { adapter, checkSave };
}
