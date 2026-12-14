import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  type ContactIdentifierOption,
  findContactDuplicates,
  parseScannedContact,
} from '../../ContactImport';
import { contactImportLabels } from '../../ContactImport/contactImportLabels';
import { contactDetailFields } from '../../ContactImport/contactMethodLabels';
import { createDemoContactImport } from '../demo/contactImport';
import type {
  EntitySearchDetail,
  EntitySearchRow,
} from '../entitySearchClient';
import { createLocalRecord, localRecords, searchLocal } from './localDirectory';
import { useDirectoryContactImport } from './useDirectoryContactImport';
import { clients } from './useDirectorySearch';

afterEach(() => vi.restoreAllMocks());

it('checks only permitted identities and reauthorizes a remote match before opening', async () => {
  const local = localRecords('device', 'rachel');
  const concealed = {
    ref: 'hidden',
    source: 'protected',
    state: 'masked',
    label: 'Mon••• G.',
  } as const;
  const visible = {
    ref: 'shown',
    source: 'protected',
    state: 'visible',
    label: 'Monica Geller',
    secondary: 'monica.geller@example.com',
  } as const;
  const expired = {
    ...visible,
    ref: 'old',
    expiresAt: new Date(0).toISOString(),
  };
  const onExisting = vi.fn();
  const { result } = renderHook(() =>
    useDirectoryContactImport({
      locale: 'en',
      local,
      remote: [concealed, visible, expired],
      onSave: vi.fn(),
      onExisting,
    })
  );
  expect(result.current.adapter).toBeUndefined();
  expect(result.current.destinations).toMatchObject([
    { id: 'local', contactNotes: true },
  ]);
  const captured = await createDemoContactImport('sample').adapter.scan(
    'qr',
    'en'
  );
  const matches = findContactDuplicates(
    parseScannedContact('qr', captured),
    result.current.candidates
  );
  expect(
    matches.map(({ contact, strength }) => [contact.ref, strength])
  ).toEqual([['shown', 'strong']]);
  const read = vi.spyOn(clients.protected, 'read');
  read.mockResolvedValue({ ...concealed, ref: 'shown', canReveal: false });
  const signal = new AbortController().signal;
  expect(await result.current.onViewExisting(visible, signal)).toBe(false);
  expect(onExisting).not.toHaveBeenCalled();
  read.mockResolvedValue({ ...visible, canReveal: false });
  expect(await result.current.onViewExisting(visible, signal)).toBe(true);
  expect(onExisting).toHaveBeenCalledWith({ ...visible, canReveal: false });
});

it('requires permission before simulated scans and publishes the recovered formats', async () => {
  const { adapter } = createDemoContactImport('camera-denied');
  const signal = new AbortController().signal;
  const update = vi.fn();
  const unsubscribe = adapter.observeCapabilities!(update);
  expect(update).toHaveBeenLastCalledWith(
    expect.objectContaining({ qr: 'requestable' })
  );
  await expect(adapter.requestCameraAccess!(signal)).rejects.toThrow(
    'SCAN_PERMISSION'
  );
  expect(update).toHaveBeenLastCalledWith(
    expect.objectContaining({ qr: 'denied' })
  );
  await expect(adapter.scan('qr', 'en')).rejects.toThrow('SCAN_PERMISSION');
  await adapter.openSettings!();
  expect(update).toHaveBeenLastCalledWith(
    expect.objectContaining({ qr: 'available' })
  );
  expect(await adapter.scan('qr', 'en')).toMatchObject({
    status: 'captured',
    kind: 'barcode',
  });
  unsubscribe();
});

it('drops a delayed view result if permission disappears during the read', async () => {
  const item = {
    ref: 'r',
    source: 'protected',
    state: 'visible',
    label: 'Example',
  } as const;
  const onExisting = vi.fn();
  let finish!: (detail: EntitySearchDetail) => void;
  vi.spyOn(clients.protected, 'read').mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  const { result, rerender } = renderHook(
    ({ remote }: { remote: EntitySearchRow[] }) =>
      useDirectoryContactImport({
        locale: 'en',
        local: [],
        remote,
        onSave: vi.fn(),
        onExisting,
      }),
    {
      initialProps: { remote: [item] },
    }
  );
  const pending = result.current.onViewExisting(
    item,
    new AbortController().signal
  );
  rerender({ remote: [] });
  finish({ ...item, canReveal: false });
  expect(await pending).toBe(false);
  expect(onExisting).not.toHaveBeenCalled();
});

it('keeps an imported secondary number/address searchable and excludes raw license data by default', async () => {
  const { adapter } = createDemoContactImport('sample');
  const license = await adapter.scan('driversLicense', 'en');
  const draft = parseScannedContact('driversLicense', license);
  expect(draft).toMatchObject({
    firstName: 'Casey',
    lastName: 'Sample',
    addresses: [{ street: '100 Example Street' }],
  });
  const contact = createLocalRecord(
    {
      name: 'Casey Sample',
      kind: 'person',
      draft: { ...draft, phones: ['+1 317-555-0100', '+1 317-555-0191'] },
    },
    'device'
  );
  expect(searchLocal([contact], '0191')[0].ref).toBe(contact.ref);
  expect(searchLocal([contact], 'Example Street')[0].ref).toBe(contact.ref);
  expect(JSON.stringify(contact)).not.toContain('DEMO-ONLY');
  expect(contact.notes).toBeUndefined();
});

it('keeps labeled methods searchable and uses preference for the directory summary', () => {
  const draft = {
    firstName: 'Nora',
    methods: {
      phones: [
        { value: '+1 317-555-0100', types: ['work', 'voice'], preference: 4 },
        {
          value: '+1 317-555-0154',
          types: ['cell'],
          label: 'After hours',
          preference: 1,
        },
      ],
      emails: [
        { value: 'office@example.test', types: ['work'] },
        { value: 'nora@example.test', types: ['home'], preference: 2 },
      ],
    },
    urls: ['https://example.test'],
    addresses: [
      {
        poBox: 'Box 47',
        extendedAddress: 'Suite 6',
        city: 'Muncie',
        types: ['work'],
      },
    ],
  };
  const record = createLocalRecord(
    { name: 'Nora', kind: 'person', draft },
    'device'
  );
  expect(record).toMatchObject({
    secondary: '+1 317-555-0154',
    phone: '+1 317-555-0154',
    email: 'nora@example.test',
    contactFields: draft,
  });
  for (const query of [
    '0100',
    '0154',
    'After hours',
    'office@',
    'nora@',
    'Box 47',
    'Suite 6',
    'https://example.test',
  ]) {
    const [row] = searchLocal([record], query);
    expect(row).toMatchObject({
      ref: record.ref,
      secondary: '+1 317-555-0154',
    });
    expect(row).not.toHaveProperty('contactFields');
  }

  const { result } = renderHook(() =>
    useDirectoryContactImport({
      locale: 'en',
      local: [record],
      remote: [],
      onSave: vi.fn(),
      onExisting: vi.fn(),
    })
  );
  const [match] = findContactDuplicates(
    {
      methods: { phones: [{ value: '317-555-0100', types: ['home'] }] },
      emails: ['OFFICE@example.test'],
    },
    result.current.candidates
  );
  expect(match).toMatchObject({
    contact: { ref: record.ref },
    strength: 'strong',
    reasons: ['phone', 'email'],
  });
});

it('carries the sample QR labels through scan review and into the saved contact card', async () => {
  const scan = await createDemoContactImport('sample').adapter.scan('qr', 'en');
  const draft = parseScannedContact('qr', scan);
  const record = createLocalRecord({
    name: 'Monica Geller',
    kind: 'person',
    draft,
  });
  const fields = contactDetailFields(
    record.contactFields!,
    contactImportLabels('en')
  );
  expect(fields).toContainEqual([
    'Phone number · Mobile · Preferred',
    record.phone,
  ]);
  expect(fields).toContainEqual(['Email address · Home', record.email]);
  const arabic = contactImportLabels('ar');
  expect(contactDetailFields(record.contactFields!, arabic)).toContainEqual([
    [arabic.phone, arabic.mobile, arabic.preferred].join(' · '),
    record.phone,
  ]);
});

it('offers scoped identifier choices in the EHR and keeps their values in the readable contact only', () => {
  const { result } = renderHook(() =>
    useDirectoryContactImport({
      locale: 'en',
      local: [],
      remote: [],
      onSave: vi.fn(),
      onExisting: vi.fn(),
    })
  );
  const [mrn, employee, license] = result.current.identifierOptions;
  expect(result.current.onCreateIdentifierOption).toBeUndefined();
  expect(mrn.system).not.toBe(employee.system);
  expect(employee.assigner).toEqual(mrn.assigner);
  expect(license.system).toBe('urn:oid:2.16.840.1.113883.4.3.18');
  const identifiers = [mrn, employee].map(({ type, system, assigner }) => ({
    type,
    system,
    assigner,
    value: '00042',
  }));
  const record = createLocalRecord({
    name: 'Avery Jordan',
    kind: 'person',
    draft: { identifiers },
  });
  expect(record.contactFields?.identifiers).toEqual(identifiers);
  expect(searchLocal([record], '00042')).toEqual([]);
  expect(searchLocal([record], 'Avery')[0]).not.toHaveProperty('contactFields');
  expect(JSON.stringify(searchLocal([record], 'Avery'))).not.toContain('00042');
});

it('keeps a device-created numbering system available across adds for the current story', () => {
  const { result } = renderHook(() =>
    useDirectoryContactImport({
      locale: 'en',
      local: [],
      remote: [],
      onSave: vi.fn(),
      onExisting: vi.fn(),
      allowNewIdentifierSystems: true,
    })
  );
  const request = {
    issuer: 'Sample West Clinic',
    shortName: 'SW',
    type: result.current.identifierOptions[0].type,
  };
  const signal = new AbortController().signal;
  act(() => {
    result.current.onCreateIdentifierOption!(request, signal);
  });
  const option = result.current.identifierOptions.find(
    (entry) => entry.assigner?.display === request.issuer
  );
  expect(option).toMatchObject({
    type: request.type,
    system: expect.stringMatching(/^urn:uuid:/),
  });
  act(() => {
    expect(result.current.onCreateIdentifierOption!(request, signal)).toEqual(
      option
    );
  });
  expect(
    result.current.identifierOptions.filter(
      (entry) => entry.system === option?.system
    )
  ).toHaveLength(1);
  const controller = new AbortController();
  controller.abort();
  expect(
    result.current.onCreateIdentifierOption!(
      { ...request, issuer: 'Cancelled Clinic' },
      controller.signal
    )
  ).toBeNull();
  expect(result.current.identifierOptions).toHaveLength(5);
});

it('retains the UUID on later OID assignment, finds the saved number under both mappings and rejects conflicting authorities', () => {
  const { result } = renderHook(() =>
    useDirectoryContactImport({
      locale: 'en',
      local: [],
      remote: [],
      onSave: vi.fn(),
      onExisting: vi.fn(),
      allowNewIdentifierSystems: true,
    })
  );
  const signal = new AbortController().signal;
  const create = result.current.onCreateIdentifierOption!;
  const request = {
    issuer: 'County Clinic',
    shortName: 'CC',
    type: result.current.identifierOptions[0].type,
  };
  let initial: ContactIdentifierOption | undefined;
  act(() => {
    initial = create(request, signal)!;
  });
  const { system, type, assigner, authority } = initial!;
  const raw = '00-A1';
  const uuidRecord = createLocalRecord({
    name: 'Example Contact',
    kind: 'person',
    draft: { identifiers: [{ system, type, assigner, authority, value: raw }] },
  });
  const oid = '2.25.211312513960530929686667944489633632102';
  act(() => {
    create({ ...request, oid }, signal);
  });
  const catalog = result.current.identifierOptions;
  const updated = catalog.find((option) => option.system === system)!;
  expect(updated.authority).toEqual({ ...authority, oid });
  expect(
    catalog.filter((option) => option.authority?.shortName === 'CC')
  ).toHaveLength(1);
  expect(uuidRecord.contactFields!.identifiers![0]).toMatchObject({
    system,
    value: raw,
  });
  const oidRecord = createLocalRecord({
    name: 'OID Contact',
    kind: 'person',
    draft: { identifiers: [{ system: 'urn:oid:' + oid, type, value: raw }] },
  });
  const records = [uuidRecord, oidRecord];
  expect(
    searchLocal(records, 'cc-00-A1', catalog).map((row) => row.label)
  ).toEqual(['Example Contact', 'OID Contact']);
  for (const other of ['00-A1', 'CC-0-A1', 'CC-00-a1', 'CC-00', 'EH-00-A1'])
    expect(searchLocal(records, other, catalog)).toEqual([]);
  expect(
    JSON.stringify(searchLocal(records, 'CC-00-A1', catalog))
  ).not.toContain(raw);
  expect(() =>
    create({ ...request, issuer: 'Other Clinic' }, signal)
  ).toThrow();
  expect(() => create({ ...request, shortName: 'QC', oid }, signal)).toThrow();
  expect(() => create({ ...request, oid: '2.25.1' }, signal)).toThrow();
});
