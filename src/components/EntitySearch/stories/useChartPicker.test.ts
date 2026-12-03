import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  EntitySearchRequestError,
  type EntitySearchDetail,
  type EntitySearchSession,
} from '../entitySearchClient';
import { clients } from './useDirectorySearch';
import { useChartPicker } from './useChartPicker';

const masked: EntitySearchDetail = {
  source: 'protected',
  ref: 'r_opaque',
  kind: 'person',
  state: 'masked',
  label: 'Sam••• T.',
  canReveal: true,
  age: 24,
};
const revealed: EntitySearchDetail = {
  ...masked,
  state: 'visible',
  label: 'Sam Taylor',
  birthDate: '2002-03-04',
  canReveal: false,
};
const policy = {
  discoveryScope: 'enterprise',
  mayRevealIdentity: true,
} as const;
function deadline() {
  return new Date(Date.now() + 300000).toISOString();
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function setup() {
  vi.spyOn(clients.protected, 'capabilities').mockResolvedValue({
    supportsNormalReveal: true,
    sessionPolicy: policy,
  });
  vi.spyOn(clients.corporate, 'search').mockResolvedValue([]);
  vi.spyOn(clients.protected, 'search').mockResolvedValue([masked]);
  const read = vi.spyOn(clients.protected, 'read').mockResolvedValue(masked);
  const startSession = vi
    .spyOn(clients.protected, 'startSession')
    .mockResolvedValue({
      id: 's_picker',
      sessionPolicy: policy,
      expiresAt: deadline(),
    });
  const endSession = vi
    .spyOn(clients.protected, 'endSession')
    .mockResolvedValue(undefined);
  const onChange = vi.fn();
  const { result, unmount } = renderHook(() => useChartPicker(onChange));
  await waitFor(() => expect(result.current.policy).toEqual(policy));
  async function select() {
    act(() => result.current.edit('Taylor'));
    await waitFor(() => expect(result.current.remote.items).toHaveLength(1));
    act(() => result.current.accept(masked));
    await waitFor(() => expect(result.current.detail).toEqual(masked));
  }
  async function start() {
    act(() => result.current.openPrompt());
    await act(async () => result.current.start('Clinical care coordination'));
    expect(startSession).toHaveBeenCalledWith(
      'Clinical care coordination',
      policy
    );
  }
  return { result, unmount, select, start, read, endSession, onChange };
}
afterEach(() => vi.restoreAllMocks());

it('ignores an elevated detail arriving after End and re-reads the same selected reference at ordinary access', async () => {
  const { result, select, start, read, endSession, onChange } = await setup();
  await select();
  const late = deferred<EntitySearchDetail>();
  read.mockImplementation(async (_ref, selector) =>
    selector ? late.promise : masked
  );
  await start();
  expect(read).toHaveBeenLastCalledWith(
    masked.ref,
    's_picker',
    expect.any(AbortSignal)
  );
  act(() => result.current.end());
  await waitFor(() => expect(result.current.detail).toEqual(masked));
  expect(endSession).toHaveBeenCalledWith('s_picker');
  await act(async () => late.resolve(revealed));
  expect(result.current.query).toBe(masked.label);
  expect(result.current.detail?.birthDate).toBeUndefined();
  expect(result.current.selected).toEqual({
    source: 'protected',
    ref: masked.ref,
  });
  expect(onChange).toHaveBeenCalledTimes(2);
});

it('quarantines identity after a failed remask and retries revocation before reading again', async () => {
  const { result, select, read } = await setup();
  await select();
  vi.spyOn(clients.protected, 'reveal').mockResolvedValue({
    ...revealed,
    expiresAt: deadline(),
  });
  const revoke = vi
    .spyOn(clients.protected, 'remask')
    .mockRejectedValueOnce(new Error('Offline'))
    .mockResolvedValue(masked);
  await act(async () => result.current.reveal());
  expect(result.current.query).toBe(revealed.label);
  expect(result.current.canRemask).toBe(true);
  const reads = read.mock.calls.length;
  act(() => result.current.remask());
  await waitFor(() => expect(result.current.accessError).toBe(true));
  expect(result.current.query).toBe('');
  expect(result.current.detail).toBeUndefined();
  expect(result.current.selected?.ref).toBe(masked.ref);
  expect(read).toHaveBeenCalledTimes(reads);
  expect(result.current.formReference).toBeUndefined();
  act(() => result.current.retryAccess());
  await waitFor(() => expect(result.current.detail).toEqual(masked));
  expect(revoke).toHaveBeenCalledTimes(2);
});

it('keeps a ref after transient read failure but clears it when ordinary discovery is denied', async () => {
  const { result, select, read } = await setup();
  await select();
  read.mockRejectedValueOnce(new EntitySearchRequestError(503));
  act(() => result.current.refresh());
  await waitFor(() => expect(result.current.accessError).toBe(true));
  expect(result.current.query).toBe('');
  expect(result.current.selected?.ref).toBe(masked.ref);
  read.mockRejectedValueOnce(new EntitySearchRequestError(404));
  act(() => result.current.retryAccess());
  await waitFor(() => expect(result.current.selected).toBeUndefined());
  expect(result.current.query).toBe('Taylor');
});

it('keeps completed grants when the user searches again and withdraws only an abandoned pending reveal', async () => {
  const { result, select, read } = await setup();
  const second = { ...masked, ref: 'r_second', label: 'Jo••• B.' };
  const granted = new Set<string>();
  const viewFirst = () =>
    granted.has(masked.ref) ? { ...revealed, expiresAt: deadline() } : masked;
  vi.mocked(clients.protected.search).mockImplementation(async (query) =>
    query === 'Jordan' ? [second] : [viewFirst()]
  );
  read.mockImplementation(async (ref) =>
    ref === second.ref ? second : viewFirst()
  );
  const late = deferred<EntitySearchDetail>();
  vi.spyOn(clients.protected, 'reveal').mockImplementation(async (ref) => {
    granted.add(ref);
    return ref === second.ref ? late.promise : viewFirst();
  });
  const revoke = vi
    .spyOn(clients.protected, 'remask')
    .mockImplementation(async (ref) => {
      granted.delete(ref);
      return ref === second.ref ? second : masked;
    });

  await select();
  await act(async () => {
    await result.current.reveal();
  });
  expect(result.current.query).toBe(revealed.label);
  act(() => result.current.edit('Jordan'));
  await waitFor(() => expect(result.current.items).toEqual([second]));
  act(() => result.current.accept(second));
  await waitFor(() => expect(result.current.detail).toEqual(second));
  act(() => {
    void result.current.reveal();
  });
  act(() => result.current.edit('Taylor'));
  expect(revoke).not.toHaveBeenCalled();
  await act(async () =>
    late.resolve({
      ...second,
      state: 'visible',
      label: 'Jordan Blake',
      expiresAt: deadline(),
    })
  );
  await waitFor(() => expect(revoke).toHaveBeenCalledTimes(1));
  expect(revoke).toHaveBeenCalledWith(second.ref, undefined);
  await waitFor(() =>
    expect(result.current.items[0]?.label).toBe(revealed.label)
  );
  expect(result.current.query).toBe('Taylor');
  expect(result.current.detail).toBeUndefined();

  act(() => result.current.accept(result.current.items[0]));
  await waitFor(() => expect(result.current.canRemask).toBe(true));
  act(() => result.current.remask());
  await waitFor(() => expect(result.current.query).toBe(masked.label));
  expect(revoke).toHaveBeenNthCalledWith(2, masked.ref, undefined);
});

it('uses the same local reference after creating and searching for an organization', async () => {
  const { result, read } = await setup();
  act(() => result.current.addLocal('River Clinic', 'organization'));
  const reference = result.current.formReference;
  expect(reference).toEqual({
    source: 'local',
    ref: expect.stringMatching(/^local:/u),
  });
  expect(result.current.query).toBe('River Clinic');
  act(() => result.current.edit('clinic'));
  await waitFor(() =>
    expect(result.current.items).toContainEqual(
      expect.objectContaining({
        ...reference,
        kind: 'organization',
        label: 'River Clinic',
      })
    )
  );
  const organization = result.current.items.find(
    (item) => item.source === 'local'
  )!;
  act(() => result.current.accept(organization));
  expect(result.current.formReference).toEqual(reference);
  expect(read).not.toHaveBeenCalled();
});

it('reports a permission denial without exposing any identity fields', async () => {
  const { result, select } = await setup();
  await select();
  vi.spyOn(clients.protected, 'reveal').mockRejectedValue(
    new EntitySearchRequestError(403)
  );
  await act(async () => {
    await result.current.reveal();
  });
  await waitFor(() => expect(result.current.revealDenied).toBe(true));
  expect(result.current.query).toBe(masked.label);
  expect(result.current.detail?.birthDate).toBeUndefined();
});

it('remasks an ordinary grant without ending a discovery-only session', async () => {
  const { result, select, start, endSession } = await setup();
  const discoveryOnly = { ...policy, mayRevealIdentity: false };
  vi.mocked(clients.protected.startSession).mockResolvedValue({
    id: 's_picker',
    expiresAt: deadline(),
    sessionPolicy: discoveryOnly,
  });
  await start();
  await select();
  vi.spyOn(clients.protected, 'reveal').mockResolvedValue({
    ...revealed,
    expiresAt: deadline(),
  });
  const revoke = vi
    .spyOn(clients.protected, 'remask')
    .mockResolvedValue(masked);
  await act(async () => result.current.reveal());
  expect(result.current.canRemask).toBe(true);
  act(() => result.current.remask());
  await waitFor(() => expect(result.current.detail).toEqual(masked));
  expect(revoke).toHaveBeenCalledWith(masked.ref, 's_picker');
  expect(endSession).not.toHaveBeenCalled();
  expect(result.current.session?.id).toBe('s_picker');
});

it('offers the new policy for fresh confirmation after a 409 response', async () => {
  const { result } = await setup();
  const newPolicy = { ...policy, mayRevealIdentity: false };
  vi.mocked(clients.protected.startSession).mockRejectedValueOnce(
    new EntitySearchRequestError(409)
  );
  vi.mocked(clients.protected.capabilities).mockResolvedValue({
    supportsNormalReveal: true,
    sessionPolicy: newPolicy,
  });
  act(() => result.current.openPrompt());
  await act(async () => result.current.start('Clinical care coordination'));
  await waitFor(() => expect(result.current.policy).toEqual(newPolicy));
  expect(result.current.promptOpen).toBe(false);
  expect(result.current.session).toBeUndefined();
  act(() => result.current.openPrompt());
  await act(async () => result.current.start('Clinical care coordination'));
  expect(clients.protected.startSession).toHaveBeenLastCalledWith(
    'Clinical care coordination',
    newPolicy
  );
});

it('offers a capabilities retry after a network error and refreshes the available policy', async () => {
  const caps = vi
    .spyOn(clients.protected, 'capabilities')
    .mockRejectedValueOnce(new Error('Offline'))
    .mockResolvedValue({ supportsNormalReveal: true, sessionPolicy: policy });
  const { result } = renderHook(() => useChartPicker());
  await waitFor(() => expect(result.current.accessError).toBe(true));
  expect(result.current.policy).toBeUndefined();
  act(() => result.current.retryAccess());
  await waitFor(() => expect(result.current.policy).toEqual(policy));
  expect(result.current.accessError).toBe(false);
  expect(caps).toHaveBeenCalledTimes(2);
});

it('revokes a session returned after the host goes into the background, and can retry a failed End', async () => {
  const { result, endSession } = await setup();
  const late = deferred<EntitySearchSession>();
  vi.mocked(clients.protected.startSession).mockReturnValue(late.promise);
  endSession.mockRejectedValueOnce(new EntitySearchRequestError(503));
  const visibility = vi.spyOn(document, 'visibilityState', 'get');
  act(() => result.current.openPrompt());
  act(() => {
    void result.current.start('Clinical care coordination');
  });
  visibility.mockReturnValue('hidden');
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await act(async () =>
    late.resolve({ id: 'late', sessionPolicy: policy, expiresAt: deadline() })
  );
  expect(result.current.session).toBeUndefined();
  expect(result.current.accessError).toBe(true);
  visibility.mockReturnValue('visible');
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    result.current.retryAccess();
  });
  await waitFor(() => expect(result.current.accessError).toBe(false));
  expect(endSession).toHaveBeenNthCalledWith(1, 'late');
  expect(endSession).toHaveBeenNthCalledWith(2, 'late');
});
