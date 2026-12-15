import { Buffer } from 'node:buffer';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import fixtures from '../../../../docs/masked-entity-search/directory-fixtures.json';
import { createEntitySearchClient, EntitySearchProtocolError } from '..';
import { sessionHeader } from '../entitySearchClient';
import { localRecords, searchLocal } from '../stories/localDirectory';
import { protectedPortraitForFixture } from './protectedPortraits';
import {
  createDirectoryHandlers,
  createDirectoryMock,
  type DirectoryMockOptions,
} from './directoryHandlers';

const baseUrl = 'https://directory.example.test/api/entity-search';
const server = setupServer();
const corporate = createEntitySearchClient('corporate', baseUrl);
const protectedDirectory = createEntitySearchClient('protected', baseUrl);
const reason = 'Synthetic care coordination';
let now = 0;

function configure(options: DirectoryMockOptions = {}) {
  server.resetHandlers(
    ...createDirectoryHandlers({ baseUrl, now: () => now, ...options })
  );
}
async function start() {
  const { sessionPolicy } = await protectedDirectory.capabilities();
  if (!sessionPolicy) throw new Error('Expected a fixture session policy');
  return protectedDirectory.startSession(reason, sessionPolicy);
}
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  now = Date.UTC(2026, 10, 23);
  configure();
});
afterAll(() => server.close());

describe('directory HTTP contract', () => {
  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])(
    'offers record-specific remasking with identity policy %s and record coverage %s',
    async (breakGlassDetails, covered) => {
      configure({
        principal: {
          ...fixtures.demoPrincipal,
          role: 'clinician',
          partitionIds: covered
            ? fixtures.contacts.find((contact) =>
                contact.name.includes('Horner')
              )!.partitionIds!
            : [],
        },
        policy: {
          discovery: 'enterprise',
          breakGlassDiscovery: 'partitions',
          breakGlassDetails,
        },
      });
      const [row] = await protectedDirectory.search('Horner');
      const session = await start();
      await protectedDirectory.reveal(row.ref, session.id);
      const detail = await protectedDirectory.read(row.ref, session.id);
      const [result] = await protectedDirectory.search('Horner', session.id);
      expect(detail.canRemask === true).toBe(
        result.ordinaryAction === 'remask'
      );
      expect(detail.canRemask === true).toBe(!breakGlassDetails || !covered);
      const remasked = await protectedDirectory.remask(row.ref, session.id);
      expect(remasked.state).toBe(
        breakGlassDetails && covered ? 'visible' : 'masked'
      );
    }
  );

  it('uses the complete authority-qualified MRN for protected discovery and projects it only after reveal', async () => {
    const query = 'EH-1826648';
    const [row] = await protectedDirectory.search(query);
    expect(row).toMatchObject({
      label: 'Dou••• H.',
      state: 'masked',
      ordinaryAction: 'reveal',
    });
    expect(await protectedDirectory.search('eh-1826648')).toEqual([row]);
    for (const other of [
      '1826648',
      'EH-18266',
      'EH-01826648',
      'INDL-1826648',
    ]) {
      expect(await protectedDirectory.search(other)).toEqual([]);
    }
    expect(await corporate.search(query)).toEqual([]);
    expect(JSON.stringify(row)).not.toContain('1826648');
    expect(await protectedDirectory.read(row.ref)).not.toHaveProperty(
      'identifiers'
    );
    const revealed = await protectedDirectory.reveal(row.ref);
    expect(revealed.identifiers).toEqual([
      expect.objectContaining({
        authority: fixtures.numberingAuthorities.enterpriseHealth,
        value: '1826648',
        system:
          'urn:uuid:' + fixtures.numberingAuthorities.enterpriseHealth.uuid,
      }),
    ]);
    expect((await protectedDirectory.search(query))[0]).not.toHaveProperty(
      'identifiers'
    );
    expect(await protectedDirectory.remask(row.ref)).not.toHaveProperty(
      'identifiers'
    );
    expect(await protectedDirectory.read(row.ref)).not.toHaveProperty(
      'identifiers'
    );
  });

  it('checks scope and role before confirming a qualified number and keeps the value out of audit', async () => {
    const query = 'EH-2764821';
    expect(await protectedDirectory.search(query)).toEqual([]);
    const session = await start();
    const [row] = await protectedDirectory.search(query, session.id);
    expect(row).toMatchObject({ state: 'masked', label: 'Ale••• P.' });
    expect(JSON.stringify(row)).not.toContain('2764821');
    expect(
      await protectedDirectory.read(row.ref, session.id)
    ).not.toHaveProperty('identifiers');
    await protectedDirectory.endSession(session.id);
    expect(await protectedDirectory.search(query)).toEqual([]);
    await expect(
      protectedDirectory.search(query, session.id)
    ).rejects.toMatchObject({ status: 403 });
    configure({ principal: { ...fixtures.demoPrincipal, role: 'auditor' } });
    expect(await protectedDirectory.search('EH-1826648')).toEqual([]);
    const mock = createDirectoryMock({ baseUrl });
    server.resetHandlers(...mock.handlers);
    await protectedDirectory.search('EH-1826648');
    expect(JSON.stringify(mock.readAudit())).not.toContain('1826648');
  });

  it.each([
    ['repeated', ['a', 'a']],
    ['cycling', ['a', 'b', 'a']],
  ] as const)(
    'rejects a %s pagination cursor before fetching it twice',
    async (_case, cursors) => {
      let requests = 0;
      server.use(
        http.post(`${baseUrl}/protected/search`, () => {
          const nextCursor = cursors[requests++];
          // A broken implementation would finish successfully on this final empty page.
          return HttpResponse.json({
            items: [],
            ...(nextCursor && { nextCursor }),
          });
        })
      );
      await expect(protectedDirectory.search('patient')).rejects.toBeInstanceOf(
        EntitySearchProtocolError
      );
      expect(requests).toBe(cursors.length);
    }
  );

  it.each(fixtures.scenarios)(
    'replays $id using the original fixture results',
    async (scenario) => {
      configure({ policy: scenario.policy as DirectoryMockOptions['policy'] });
      const directory =
        scenario.scope === 'all' ? corporate : protectedDirectory;
      let id: string | undefined;
      for (const step of scenario.steps) {
        if (step.session === 'active') id = (await start()).id;
        if (step.session === 'ended' && id) {
          await directory.endSession(id);
          id = undefined;
        }
        const rows = await directory.search(scenario.query, id);
        // The mixed scenario's Local records are supplied by the host's personal adapter.
        const expected = step.results.filter(
          (item) => !item.ref.startsWith('personal-')
        );
        expect(rows.map(({ label, state }) => ({ label, state }))).toEqual(
          expected.map(({ label, state }) => ({ label, state }))
        );
        for (const item of rows) {
          expect(expected.some(({ ref }) => ref === item.ref)).toBe(false);
        }
      }
    }
  );

  it('returns only the permitted wire view and requires a valid selector on subsequent reads', async () => {
    const session = await start();
    const res = await fetch(`${baseUrl}/protected/search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        [sessionHeader]: session.id,
      },
      body: JSON.stringify({ q: 'Patel' }),
    });
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const { items } = await res.json();
    expect(items).toEqual([
      {
        ref: expect.any(String),
        source: 'protected',
        kind: 'person',
        state: 'masked',
        label: 'Ale••• P.',
        age: 36,
        expiresAt: session.expiresAt,
      },
    ]);
    const ref = items[0].ref;
    expect(await protectedDirectory.read(ref, session.id)).toEqual({
      ...items[0],
      canReveal: false,
    });
    expect(await protectedDirectory.search('1990-08-21', session.id)).toEqual(
      []
    );
    await expect(
      protectedDirectory.reveal(ref, session.id)
    ).rejects.toMatchObject({ status: 403 });
    const hidden = await fetch(`${baseUrl}/protected/entities/${ref}`);
    const unknown = await fetch(`${baseUrl}/protected/entities/missing`);
    expect(hidden.status).toBe(404);
    expect(hidden.headers.get('Cache-Control')).toBe('no-store');
    expect(hidden.status).toBe(unknown.status);
    expect(await hidden.text()).toBe(await unknown.text());
    await expect(corporate.read(ref, session.id)).rejects.toMatchObject({
      status: 403,
    });
    now += 5 * 60_000;
    await expect(
      protectedDirectory.search('Patel', session.id)
    ).rejects.toMatchObject({ status: 403 });
    expect(await protectedDirectory.search('Patel')).toEqual([]);
  });

  it('binds ordinary reveal to a direct relationship and preserves the grant deadline on retry', async () => {
    const [row] = await protectedDirectory.search('Horner');
    const contact = await protectedDirectory.read(row.ref);
    expect(contact).toMatchObject({
      canReveal: true,
      state: 'masked',
      appointment: 'Monday 09:00',
    });
    expect(row.ordinaryAction).toBe('reveal');
    expect(row).not.toHaveProperty('canReveal');
    expect(row.age).toBe(48);
    expect(contact.age).toBe(48);
    expect(row).not.toHaveProperty('birthDate');
    expect(contact).not.toHaveProperty('birthDate');
    expect(contact).not.toHaveProperty('phone');
    expect(await protectedDirectory.search('doug.horner@example.com')).toEqual(
      []
    );
    const visible = await protectedDirectory.reveal(row.ref);
    expect(visible.birthDate).toBe('1978-03-14');
    expect(await protectedDirectory.search('Horner')).toEqual([
      expect.objectContaining({
        ref: row.ref,
        age: 48,
        birthDate: visible.birthDate,
        ordinaryAction: 'remask',
      }),
    ]);
    expect(await protectedDirectory.search('1978-03-14')).toEqual([]);
    now += 60_000;
    expect(await protectedDirectory.reveal(row.ref)).toEqual(visible);
    expect(
      await protectedDirectory.search('doug.horner@example.com')
    ).toHaveLength(1);
    expect(await protectedDirectory.remask(row.ref)).toEqual(contact);
    expect(await protectedDirectory.read(row.ref)).toEqual(contact);
    expect(await protectedDirectory.search('Horner')).toEqual([row]);
    expect(await protectedDirectory.search('doug.horner@example.com')).toEqual(
      []
    );
  });

  it.each(['end', 'expiry'] as const)(
    'withdraws birth date from both projections after session %s',
    async (closure) => {
      configure({
        policy: {
          discovery: 'enterprise',
          breakGlassDiscovery: 'partitions',
          breakGlassDetails: true,
        },
      });
      const [ordinary] = await protectedDirectory.search('Patel');
      const masked = {
        ref: ordinary.ref,
        source: 'protected',
        kind: 'person',
        state: 'masked',
        label: 'Ale••• P.',
        age: 36,
      };
      expect(ordinary).toEqual(masked);
      const session = await start();
      const [visible] = await protectedDirectory.search('Patel', session.id);
      expect(visible).toMatchObject({
        ref: ordinary.ref,
        state: 'visible',
        age: 36,
        birthDate: '1990-08-21',
      });
      expect(visible).not.toHaveProperty('ordinaryAction');
      expect(
        await protectedDirectory.read(ordinary.ref, session.id)
      ).toMatchObject({ age: 36, birthDate: '1990-08-21' });
      expect(await protectedDirectory.search('1990-08-21', session.id)).toEqual(
        []
      );
      if (closure === 'expiry') now += 5 * 60_000;
      else await protectedDirectory.endSession(session.id);
      await expect(
        protectedDirectory.read(ordinary.ref, session.id)
      ).rejects.toMatchObject({ status: 403 });
      expect(await protectedDirectory.search('Patel')).toEqual([masked]);
      expect(await protectedDirectory.read(ordinary.ref)).toEqual({
        ...masked,
        canReveal: false,
      });
      expect(await protectedDirectory.search('1990-08-21')).toEqual([]);
    }
  );

  it('permits a coordinator to read birth date only on a revealed identity', async () => {
    configure({
      principal: { ...fixtures.demoPrincipal, role: 'coordinator' },
    });
    const [row] = await protectedDirectory.search('Horner');
    expect(row).not.toHaveProperty('age');
    expect(row).not.toHaveProperty('birthDate');
    const detail = await protectedDirectory.reveal(row.ref);
    expect(detail.birthDate).toBe('1978-03-14');
    expect(detail).not.toHaveProperty('age');
    const [visible] = await protectedDirectory.search('Horner');
    expect(visible.birthDate).toBe(detail.birthDate);
    expect(visible).not.toHaveProperty('age');
    now += 5 * 60_000;
    expect(await protectedDirectory.search('Horner')).toEqual([row]);
    expect(await protectedDirectory.read(row.ref)).not.toHaveProperty(
      'birthDate'
    );
  });

  it('returns published portraits and secondary text from the existing local and corporate fixtures', async () => {
    const [rachel] = searchLocal(localRecords('device', 'rachel'), 'Green');
    const [michael] = await corporate.search('Michael Scott');
    for (const [row, id] of [
      [rachel, 'personal-rachel'],
      [michael, 'company-michael'],
    ] as const) {
      const fixture = fixtures.contacts.find((c) => c.id === id)!;
      expect(row.photoUrl).toEqual(expect.any(String));
      expect(row.secondary).toEqual(fixture.phone);
    }
    expect(await corporate.read(michael.ref)).toMatchObject({
      role: 'Regional Manager',
      company: 'Dunder Mifflin',
      photoUrl: michael.photoUrl,
      notes: ['Prefers a quick call before meetings.'],
    });
    expect(searchLocal(localRecords('device', 'denied'), '')).toEqual([]);
  });

  it('serves ordinary authorized photo bytes and invalidates the URL across remask, regrant and expiry', async () => {
    const mock = createDirectoryMock({ baseUrl, now: () => now });
    server.resetHandlers(...mock.handlers);
    const [row] = await protectedDirectory.search('Horner');
    expect(row).not.toHaveProperty('photoUrl');
    expect(row).not.toHaveProperty('secondary');
    const contact = fixtures.contacts.find(({ id }) => id === 'protected-001')!;
    const detail = await protectedDirectory.reveal(row.ref);
    expect(detail.secondary).toBe(contact.phone);
    expect(detail.photoUrl).toEqual(expect.any(String));
    const url = detail.photoUrl!;
    expect(url).not.toContain(row.ref);
    expect(url).not.toMatch(/Horner|protected-001|portraits/i);
    expect((await protectedDirectory.search('Horner'))[0].photoUrl).toBe(url);
    const response = await fetch(url);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/jpeg');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const bytes = Buffer.from(await response.arrayBuffer());
    expect([...bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    expect(`data:image/jpeg;base64,${bytes.toString('base64')}`).toBe(
      protectedPortraitForFixture(contact.id)
    );
    expect(mock.readAudit().at(-1)).toMatchObject({
      action: 'photo',
      refs: [row.ref],
    });

    for (const unauthorized of [
      url.replace('/protected/', '/corporate/'),
      `${baseUrl}/protected/photos/${row.ref}`,
      `${baseUrl}/protected/photos/${contact.id}`,
    ]) {
      expect((await fetch(unauthorized)).status).toBe(404);
    }
    await protectedDirectory.remask(row.ref);
    const revoked = await fetch(url);
    expect(revoked.status).toBe(404);
    expect(revoked.headers.get('Cache-Control')).toBe('no-store');
    const renewed = (await protectedDirectory.reveal(row.ref)).photoUrl!;
    expect(renewed).not.toBe(url);
    expect((await fetch(url)).status).toBe(404);
    now += 5 * 60_000;
    expect((await fetch(renewed)).status).toBe(404);
  });

  it('binds a session photo to its particular directory login, scope and deadline', async () => {
    const options: DirectoryMockOptions = {
      policy: {
        discovery: 'relationship',
        breakGlassDiscovery: 'partitions',
        breakGlassDetails: true,
      },
    };
    configure(options);
    const session = await start();
    const [patel] = await protectedDirectory.search('Patel', session.id);
    const url = patel.photoUrl!;
    expect(url).not.toContain(session.id);
    expect((await fetch(url)).status).toBe(200);
    expect(await protectedDirectory.search('Wilson', session.id)).toEqual([]);
    await protectedDirectory.endSession(session.id);
    expect((await fetch(url)).status).toBe(404);
    const next = await start();
    const renewed = (await protectedDirectory.read(patel.ref, next.id))
      .photoUrl!;
    expect(renewed).not.toBe(url);
    expect((await fetch(url)).status).toBe(404);
    now += 5 * 60_000;
    expect((await fetch(renewed)).status).toBe(404);
    const final = await start();
    const current = (await protectedDirectory.read(patel.ref, final.id))
      .photoUrl!;
    configure({
      ...options,
      principal: {
        id: 'other-clinician',
        role: 'clinician',
        partitionIds: ['country-us'],
      },
    });
    expect((await fetch(current)).status).toBe(404);
  });

  it('enforces role-specific contact fields even when the entire source is discoverable', async () => {
    configure({
      principal: {
        id: 'demo-care-user',
        partitionIds: ['country-us'],
        role: 'auditor',
      },
      policy: {
        discovery: 'enterprise',
        breakGlassDiscovery: 'enterprise',
        breakGlassDetails: true,
      },
    });
    const session = await start();
    const [row] = await protectedDirectory.search('Patel', session.id);
    const detail = await protectedDirectory.read(row.ref, session.id);
    expect(detail.label).toBe('Alex Patel');
    for (const view of [row, detail]) {
      expect(view).not.toHaveProperty('birthDate');
      expect(view).not.toHaveProperty('age');
    }
    expect((await fetch(detail.photoUrl!)).status).toBe(200);
    for (const field of [
      'secondary',
      'phone',
      'email',
      'complaint',
      'appointment',
    ])
      expect(detail).not.toHaveProperty(field);
    expect(
      await protectedDirectory.search('alex.patel@example.com', session.id)
    ).toEqual([]);
  });

  it('validates the reason and scope, keeps repeated starts stable, and ignores repeated closes of a prior session', async () => {
    const { sessionPolicy } = await protectedDirectory.capabilities();
    if (!sessionPolicy) throw new Error('Missing session policy');
    await expect(
      protectedDirectory.startSession(' short ', sessionPolicy)
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      protectedDirectory.startSession(reason, {
        ...sessionPolicy,
        mayRevealIdentity: true,
      })
    ).rejects.toMatchObject({ status: 409 });
    const original = await start();
    now += 5_000;
    expect(await start()).toEqual(original);
    await protectedDirectory.endSession(original.id);
    const next = await start();
    expect(next.id).not.toBe(original.id);
    await protectedDirectory.endSession(original.id);
    expect(await protectedDirectory.search('Patel', next.id)).toHaveLength(1);
    expect(await corporate.capabilities()).toMatchObject({
      sessionPolicy: null,
    });
    await expect(
      corporate.startSession(reason, sessionPolicy)
    ).rejects.toMatchObject({ status: 403 });
  });

  it('isolates the private corporate memory in both search and detail', async () => {
    const [owned] = await corporate.search('quick call before meetings');
    expect((await corporate.read(owned.ref)).notes).toEqual([
      'Prefers a quick call before meetings.',
    ]);
    configure({
      principal: {
        id: 'other-clinician',
        role: 'clinician',
        partitionIds: ['country-us'],
      },
    });
    expect(await corporate.search('quick call before meetings')).toEqual([]);
    const [other] = await corporate.search('Michael Scott');
    expect(await corporate.read(other.ref)).not.toHaveProperty('notes');
  });

  it('correlates actual disclosures with the opening decision and omits raw values from the mock audit', async () => {
    const mock = createDirectoryMock({ baseUrl, now: () => now });
    server.resetHandlers(...mock.handlers);
    const session = await start();
    const [patel] = await protectedDirectory.search('Patel', session.id);
    await protectedDirectory.read(patel.ref, session.id);
    const [horner] = await protectedDirectory.search('Horner', session.id);
    await protectedDirectory.reveal(horner.ref, session.id);
    await protectedDirectory.endSession(session.id);
    const events = mock.readAudit();
    expect(events.map(({ action }) => action)).toEqual([
      'start',
      'search',
      'read',
      'search',
      'reveal',
      'end',
    ]);
    expect(events.every(({ sessionId }) => sessionId === session.id)).toBe(
      true
    );
    expect(events[1].refs).toEqual([patel.ref]);
    const raw = JSON.stringify(events);
    for (const value of ['Patel', 'Horner', reason, 'Ale•••', '@example.com'])
      expect(raw).not.toContain(value);
    const next = await start();
    now += 5 * 60_000;
    await expect(
      protectedDirectory.read(patel.ref, next.id)
    ).rejects.toMatchObject({ status: 403 });
    expect(mock.readAudit().at(-1)).toMatchObject({
      action: 'expiry',
      sessionId: next.id,
    });
  });

  it('binds every cursor to its source, query, page size and current access', async () => {
    const session = await start();
    const opts = { pageSize: 2, session: session.id };
    const first = await protectedDirectory.searchPage('patient', opts);
    expect(first.nextCursor).toBeTruthy();
    const continuation = { ...opts, cursor: first.nextCursor };
    const second = await protectedDirectory.searchPage('patient', continuation);
    expect(
      first.items.some((one) => second.items.some((two) => two.ref === one.ref))
    ).toBe(false);
    await expect(
      protectedDirectory.searchPage('other', continuation)
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      protectedDirectory.searchPage('patient', {
        ...continuation,
        session: undefined,
      })
    ).rejects.toMatchObject({ status: 400 });
    await protectedDirectory.endSession(session.id);
    await expect(
      protectedDirectory.searchPage('patient', continuation)
    ).rejects.toMatchObject({ status: 403 });
  });

  it('scopes opaque references by directory and returns an independent organization', async () => {
    const [item] = (await corporate.search('Dunder Mifflin')).filter(
      (row) => row.kind === 'organization'
    );
    expect(await corporate.read(item.ref)).toMatchObject({
      kind: 'organization',
      label: 'Dunder Mifflin',
    });
    await expect(protectedDirectory.read(item.ref)).rejects.toMatchObject({
      status: 404,
    });
    expect(await corporate.search('Rachel Green')).toEqual([]);
  });
});
