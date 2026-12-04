import { renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  findContactDuplicates,
  parseScannedContact,
} from '../../ContactImport';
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
  const captured = await result.current.adapter.scan('qr', 'en');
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
  const { adapter } = createDemoContactImport();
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
