import { setupServer } from 'msw/node';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { NewContact } from '../../ContactImport';
import {
  clinicRegistrationHandler,
  createClinicRegistrationClient,
} from './contactRegistration';
import { storyIdentifierOptions } from './identifierCatalog';

const server = setupServer();
const endpoint = new URL(
  '/api/demo/clinic-registrations',
  window.location.href
);
const [mrn, employee] = storyIdentifierOptions('en');
const contact: NewContact = {
  name: 'Example Person',
  kind: 'person',
  destination: 'local',
  draft: {},
  identifierRequests: [{ system: mrn.system, type: mrn.type }],
};

function save(body: unknown, key: string) {
  return fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(body),
  });
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => server.resetHandlers(clinicRegistrationHandler()));
afterAll(() => server.close());

it('assigns a distinct MRN at Save and replays one registration without issuing another', async () => {
  const input = {
    ...contact,
    draft: { identifiers: [{ ...employee, value: '00057' }] },
  };
  const [first, retry] = await Promise.all([
    save(input, 'a'),
    save(input, 'a'),
  ]);
  expect([first.status, retry.status].sort()).toEqual([200, 201]);
  const receipt = await first.json();
  expect(await retry.json()).toEqual(receipt);
  expect(receipt).toMatchObject({
    ref: expect.stringMatching(/^local:/),
    identifiers: [
      { system: employee.system, value: '00057' },
      { system: mrn.system, value: '000001' },
    ],
  });
  expect((await save({ ...input, name: 'Changed' }, 'a')).status).toBe(409);
  const next = await save(contact, 'b');
  expect(next.status).toBe(201);
  expect(await next.json()).toMatchObject({
    identifiers: [{ value: '000002' }],
  });
});

it('allocates only a requested North Clinic MRN and rejects supplied values in the managed namespace', async () => {
  for (const input of [
    { ...contact, identifierRequests: [] },
    { ...contact, identifierRequests: [employee] },
    { ...contact, identifierRequests: [{ ...mrn, value: 'chosen' }] },
    { ...contact, draft: { identifiers: [{ ...mrn, value: 'chosen' }] } },
  ])
    expect((await save(input, 'a')).status).toBe(403);
  const [arabic] = storyIdentifierOptions('ar');
  const translated = await save(
    { ...contact, identifierRequests: [arabic] },
    'a'
  );
  expect(translated.status).toBe(201);
  expect(await translated.json()).toMatchObject({
    identifiers: [{ value: '000001', authority: mrn.authority }],
  });
});

it('recovers a committed registration after cancellation and resets only after confirmed save', async () => {
  const client = createClinicRegistrationClient();
  const cancelled = new AbortController();
  let signal = cancelled.signal;
  const interceptedFetch = globalThis.fetch;
  const keys: string[] = [];
  const spy = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (_input, init) => {
      keys.push(new globalThis.Headers(init?.headers).get('Idempotency-Key')!);
      expect(init?.signal).toBe(signal);
      // Node fetch uses a different AbortSignal constructor from this DOM.
      const receipt = await interceptedFetch(endpoint, {
        ...init,
        signal: undefined,
      });
      if (keys.length === 1) {
        cancelled.abort();
        throw new Error('Connection lost after assigning the number');
      }
      return receipt;
    });
  try {
    await expect(client.save(contact, signal)).rejects.toThrow(
      'Connection lost'
    );
    expect(cancelled.signal.aborted).toBe(true);
    // Reopening the editor creates a fresh signal, not a new registration key.
    signal = new AbortController().signal;
    expect(await client.save(contact, signal)).toMatchObject({
      identifiers: [{ value: '000001' }],
    });
    client.reset();
    expect(await client.save(contact, signal)).toMatchObject({
      identifiers: [{ value: '000002' }],
    });
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  } finally {
    spy.mockRestore();
  }
});
