import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createEntitySearchClient,
  type EntitySearchSession,
} from '../entitySearchClient';
import { createDirectoryHandlers } from './directoryHandlers';

// The external mode expects a dedicated, seeded US clinician login with
// relationship discovery and a discovery-only partition exception.
const provider = process.env.ENTITY_SEARCH_TEST_BASE_URL?.replace(/\/$/, '');
const root = provider || 'https://directory.example.test/api/entity-search';
const token = provider ? process.env.ENTITY_SEARCH_TEST_TOKEN : undefined;
const mock = provider
  ? undefined
  : setupServer(...createDirectoryHandlers({ baseUrl: root }));
const directory = createEntitySearchClient('protected', root, token);
const corporate = createEntitySearchClient('corporate', root, token);

beforeAll(() => mock?.listen({ onUnhandledRequest: 'error' }));
afterAll(() => mock?.close());

describe('reference provider conformance', () => {
  it('projects a discoverable masked person and a corporate organization in their respective directories', async () => {
    const horner = await directory.search('Horner');
    expect(horner.map(({ label }) => label)).toEqual(['Dou••• H.']);
    expect(horner[0].ref).not.toBe('protected-001');
    expect(horner[0].age).toBe(48);
    expect(horner[0]).not.toHaveProperty('birthDate');
    if (horner[0].ordinaryAction !== undefined)
      expect(horner[0].ordinaryAction).toBe('reveal');
    const [row] = (await corporate.search('Dunder Mifflin')).filter(
      (result) => result.kind === 'organization'
    );
    expect(row.label).toBe('Dunder Mifflin');
    expect(row).not.toHaveProperty('age');
    expect(row).not.toHaveProperty('birthDate');
    expect(row).not.toHaveProperty('ordinaryAction');
    await expect(directory.read(row.ref)).rejects.toMatchObject({
      status: 404,
    });
  });
  it('returns full calendar birth date with permitted identity and removes it after remask', async () => {
    const [row] = await directory.search('Horner');
    try {
      const revealed = await directory.reveal(row.ref);
      expect(revealed).toMatchObject({
        state: 'visible',
        age: 48,
        birthDate: '1978-03-14',
      });
      const [suggestion] = await directory.search('Horner');
      expect(suggestion.birthDate).toBe(revealed.birthDate);
      if (suggestion.ordinaryAction !== undefined)
        expect(suggestion.ordinaryAction).toBe('remask');
      expect(await directory.search(revealed.birthDate!)).toEqual([]);
    } finally {
      await directory.remask(row.ref);
    }
    expect(await directory.read(row.ref)).not.toHaveProperty('birthDate');
    expect(await directory.search('Horner')).toEqual([row]);
  });
  it('enforces the recorded Patel lifecycle, masks the wire view and rejects the ended selector', async () => {
    const { sessionPolicy } = await directory.capabilities();
    expect(sessionPolicy).toEqual({
      discoveryScope: 'myPartitions',
      mayRevealIdentity: false,
    });
    if (!sessionPolicy)
      throw new Error('Fixture requires partition discovery-only access');
    expect(await directory.search('Patel')).toEqual([]);
    let session: EntitySearchSession | undefined;
    try {
      session = await directory.startSession(
        'Synthetic care coordination',
        sessionPolicy
      );
      expect(Date.parse(session.expiresAt)).not.toBeNaN();
      const [row] = await directory.search('Patel', session.id);
      expect(row).toMatchObject({
        label: 'Ale••• P.',
        state: 'masked',
        age: 36,
        source: 'protected',
      });
      expect(row).not.toHaveProperty('birthDate');
      expect(row).not.toHaveProperty('photoUrl');
      expect(row).not.toHaveProperty('ordinaryAction');
      expect(row).not.toHaveProperty('secondary');
      expect(JSON.stringify(row)).not.toMatch(
        /Patel|protected-010|portraits|example\.com/i
      );
      const detail = await directory.read(row.ref, session.id);
      expect(detail).toMatchObject({
        label: row.label,
        ref: row.ref,
        state: 'masked',
        age: 36,
        canReveal: false,
      });
      for (const field of [
        'phone',
        'email',
        'birthDate',
        'complaint',
        'appointment',
        'photo',
        'photoUrl',
        'secondary',
        'notes',
      ])
        expect(detail).not.toHaveProperty(field);
      expect(await directory.search('1990-08-21', session.id)).toEqual([]);
      expect(await directory.search('Patel')).toEqual([]);
      await expect(directory.reveal(row.ref, session.id)).rejects.toMatchObject(
        { status: 403 }
      );
    } finally {
      if (session) await directory.endSession(session.id);
    }
    await expect(directory.search('Patel', session.id)).rejects.toMatchObject({
      status: 403,
    });
    expect(await directory.search('Patel')).toEqual([]);
  });
});
