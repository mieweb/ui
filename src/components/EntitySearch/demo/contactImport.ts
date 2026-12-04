import { useMemo } from 'react';
import type {
  ContactCaptureAdapter,
  ContactDestination,
  ContactScanCapabilities,
  ContactScanCapability,
} from '../../ContactImport';
import { copyForLocale } from '../stories/workbenchLabels';
import directory from '../../../../docs/masked-entity-search/directory-fixtures.json';

export const demoImportScenarios = [
  'live',
  'sample',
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

export const captureScenarioControl = {
  name: 'Contact capture',
  control: {
    type: 'select',
    labels: {
      live: 'Device camera',
      sample: 'Sample captures',
      'camera-denied': 'Simulated camera denial',
      'camera-unavailable': 'Simulated missing camera',
      cancelled: 'Simulated cancellation',
      empty: 'Simulated empty scan',
      'unmapped-qr': 'Sample QR with unmapped fields',
      'no-notes': 'Sample destination without Notes',
      'save-denied': 'Simulated save denial',
      'save-unavailable': 'Simulated unavailable destination',
    },
  },
  options: [...demoImportScenarios],
  description:
    'Use the device camera or explicitly choose a simulated capture or save outcome.',
} as const;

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
  'TEL;TYPE=cell;PREF=1:' + monica.phone,
  'EMAIL;TYPE=home:' + monica.email,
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

type SampleScenario = Exclude<DemoImportScenario, 'live'>;

function sampleCapabilities(
  status: ContactScanCapability
): ContactScanCapabilities {
  return { businessCard: status, qr: status, driversLicense: status };
}

export function createDemoContactImport(scenario: SampleScenario) {
  let camera = sampleCapabilities(
    scenario === 'camera-denied'
      ? 'requestable'
      : scenario === 'camera-unavailable'
        ? 'unavailable'
        : 'available'
  );
  let saveDenied = scenario === 'save-denied';
  const listeners = new Set<(value: ContactScanCapabilities) => void>();
  function changeCamera(status: ContactScanCapability) {
    camera = sampleCapabilities(status);
    for (const listener of listeners) listener(camera);
  }
  const adapter: ContactCaptureAdapter = {
    contactNotes: scenario !== 'no-notes',
    get capabilities() {
      return camera;
    },
    observeCapabilities(listener) {
      listeners.add(listener);
      listener(camera);
      return () => listeners.delete(listener);
    },
    async requestCameraAccess(signal) {
      if (signal.aborted) return;
      if (scenario === 'camera-denied') {
        changeCamera('denied');
        throw new Error('SCAN_PERMISSION');
      }
    },
    async scan(mode) {
      if (camera[mode] === 'denied' || camera[mode] === 'requestable')
        throw new Error('SCAN_PERMISSION');
      if (camera[mode] === 'unavailable') throw new Error('SCAN_UNAVAILABLE');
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
      if (scenario === 'camera-denied') changeCamera('available');
      saveDenied = false;
    },
  };
  function checkSave() {
    if (saveDenied) throw new Error('CONTACT_PERMISSION');
    if (scenario === 'save-unavailable') throw new Error('CONTACT_UNAVAILABLE');
  }
  return { adapter, checkSave };
}

export function useStoryContactCapture(
  locale: string,
  scenario: DemoImportScenario = 'live'
) {
  const sample = useMemo(
    () => (scenario === 'live' ? undefined : createDemoContactImport(scenario)),
    [scenario]
  );
  const ar = locale.startsWith('ar');
  const captureHint = sample
    ? ar
      ? 'يستخدم هذا المثال بيانات مسح تجريبية. تبقى جهات الاتصال المحفوظة ضمن هذه القصة.'
      : 'Sample capture is enabled. Contacts you save stay in this story.'
    : ar
      ? 'تبقى جهات الاتصال المحفوظة ضمن هذه القصة.'
      : 'Contacts you save stay in this story.';
  return {
    adapter: sample?.adapter,
    ocrAssetRoot: '/contact-ocr/',
    localDestination: {
      id: 'local',
      label: copyForLocale(locale).local,
      kinds: ['person', 'organization'],
      contactNotes: true,
    } as const satisfies ContactDestination,
    checkSave: sample?.checkSave,
    captureHint,
  };
}
