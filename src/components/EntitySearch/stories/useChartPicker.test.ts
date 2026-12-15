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
  act(() =>
    result.current.addLocal({
      name: 'River Clinic',
      kind: 'organization',
      draft: { company: 'River Clinic' },
    })
  );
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

it('retains a session after a record denial until failed closure is retried', async () => {
  const { result, select, start, endSession } = await setup();
  await select();
  await start();
  endSession.mockRejectedValueOnce(new Error('Offline'));
  vi.spyOn(clients.protected, 'reveal').mockRejectedValue(
    new EntitySearchRequestError(403)
  );
  vi.spyOn(clients.protected, 'remask').mockResolvedValue(masked);
  await act(async () => result.current.reveal());
  await waitFor(() => expect(endSession).toHaveBeenCalledWith('s_picker'));
  await waitFor(() => expect(result.current.accessError).toBe(true));
  expect(result.current.session).toBeUndefined();
  expect(result.current.detail).toBeUndefined();
  act(() => result.current.retryAccess());
  await waitFor(() => expect(endSession).toHaveBeenCalledTimes(2));
  expect(endSession.mock.calls).toEqual([['s_picker'], ['s_picker']]);
  await waitFor(() => expect(result.current.accessError).toBe(false));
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

it.each([false, true])(
  'remasks a provider-authorized ordinary grant without ending a session (identity policy: %s)',
  async (mayRevealIdentity) => {
    const { result, select, start, endSession } = await setup();
    const discoveryOnly = { ...policy, mayRevealIdentity };
    vi.mocked(clients.protected.startSession).mockResolvedValue({
      id: 's_picker',
      expiresAt: deadline(),
      sessionPolicy: discoveryOnly,
    });
    await start();
    await select();
    vi.spyOn(clients.protected, 'reveal').mockResolvedValue({
      ...revealed,
      canRemask: true,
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
  }
);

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

it('replaces the protected suggestions with the fresh search projection while the query and other sources stay in place', async () => {
  const { result } = await setup();
  const row = {
    source: 'protected',
    ref: 'r_first',
    kind: 'person' as const,
    state: 'masked' as const,
    label: 'Fir••• C.',
    age: 42,
    ordinaryAction: 'reveal' as const,
  };
  const second = { ...row, ref: 'r_second', label: 'Sec••• C.' };
  const removed = { ...row, ref: 'r_removed' };
  const company = {
    source: 'corporate',
    ref: row.ref,
    state: 'visible' as const,
    label: 'Care Clinic',
  };
  const authorized = {
    ...row,
    state: 'visible' as const,
    label: 'First Chart',
    birthDate: '1984-03-14',
    photoUrl: '/permitted-portrait',
    expiresAt: deadline(),
    ordinaryAction: 'remask' as const,
  };
  const protectedSearch = vi
    .mocked(clients.protected.search)
    .mockResolvedValue([row, second, removed]);
  const corporateSearch = vi
    .mocked(clients.corporate.search)
    .mockResolvedValue([company]);
  const reveal = vi.spyOn(clients.protected, 'reveal').mockResolvedValue({
    ...authorized,
    canReveal: false,
    notes: ['Detail-only note'],
    email: 'detail-only@example.org',
  });
  act(() => result.current.edit('Chart'));
  await waitFor(() =>
    expect(result.current.items).toEqual([company, row, second, removed])
  );
  protectedSearch.mockResolvedValue([second, authorized]);
  act(() => result.current.applyRowAction(row));
  await waitFor(() =>
    expect(result.current.items).toEqual([company, second, authorized])
  );
  expect(reveal).toHaveBeenCalledWith(row.ref, undefined);
  expect(corporateSearch).toHaveBeenCalledTimes(1);
  expect(result.current.query).toBe('Chart');
  expect(result.current.selected).toBeUndefined();
  expect(result.current.formReference).toBeUndefined();

  const late = deferred<EntitySearchDetail>();
  vi.spyOn(clients.protected, 'remask').mockReturnValue(late.promise);
  protectedSearch.mockResolvedValue([second, row]);
  act(() => result.current.applyRowAction(authorized));
  const pending = result.current.items.find(
    (item) => item.source === 'protected' && item.ref === row.ref
  )!;
  expect(pending).not.toHaveProperty('birthDate');
  expect(pending).not.toHaveProperty('photoUrl');
  expect(pending.label).not.toBe(authorized.label);
  act(() => result.current.accept(pending));
  expect(result.current.formReference).toBeUndefined();
  await act(async () => late.resolve({ ...row, canReveal: true }));
  await waitFor(() =>
    expect(result.current.items).toEqual([company, second, row])
  );
  expect(result.current.query).toBe('Chart');
});

it('rejects unadvertised row commands and discards a late suggestion reveal after an edit', async () => {
  const { result } = await setup();
  const eligible = {
    source: 'protected',
    ref: masked.ref,
    state: 'masked' as const,
    label: masked.label,
    ordinaryAction: 'reveal' as const,
  };
  const ineligible = {
    source: 'protected',
    ref: 'r_discovery',
    state: 'masked' as const,
    label: 'Lee•••',
  };
  vi.mocked(clients.protected.search).mockImplementation(async (query) =>
    query === 'Taylor' ? [eligible, ineligible] : []
  );
  const late = deferred<EntitySearchDetail>();
  const reveal = vi
    .spyOn(clients.protected, 'reveal')
    .mockReturnValue(late.promise);
  const revoke = vi
    .spyOn(clients.protected, 'remask')
    .mockResolvedValue(masked);
  act(() => result.current.edit('Taylor'));
  await waitFor(() => expect(result.current.items).toHaveLength(2));
  act(() =>
    result.current.applyRowAction({ ...ineligible, ordinaryAction: 'reveal' })
  );
  expect(reveal).not.toHaveBeenCalled();
  act(() => result.current.applyRowAction(eligible));
  act(() => result.current.edit('Other'));
  await act(async () => late.resolve({ ...revealed, expiresAt: deadline() }));
  await waitFor(() =>
    expect(revoke).toHaveBeenCalledWith(eligible.ref, undefined)
  );
  expect(result.current.items).toEqual([]);
  expect(result.current.query).toBe('Other');
  expect(result.current.formReference).toBeUndefined();
});

const bulkMatch = (ref: string) => ({
  ref,
  source: 'protected',
  state: 'masked' as const,
  label: ref.slice(0, 3) + '•••',
  ordinaryAction: 'reveal' as const,
});
const bulkGrant = (ref: string) => ({
  ref,
  source: 'protected',
  state: 'visible' as const,
  label: 'Chart ' + ref,
  canReveal: false,
  ordinaryAction: 'remask' as const,
  expiresAt: deadline(),
});

it('withholds expired search rows on receipt and refreshes once at a future grant deadline', async () => {
  const { result, unmount } = await setup();
  vi.useFakeTimers();
  try {
    const now = Date.now();
    const ends = now + 60000;
    const current = {
      ...bulkGrant('current'),
      birthDate: '1978-03-14',
      photoUrl: '/temporary-portrait',
      expiresAt: new Date(ends).toISOString(),
    };
    const expired = {
      ...current,
      ref: 'expired',
      expiresAt: new Date(now - 1).toISOString(),
    };
    const invalid = {
      ...current,
      ref: 'invalid',
      expiresAt: 'invalid deadline',
    };
    const maskedAgain = bulkMatch(current.ref);
    const search = vi
      .mocked(clients.protected.search)
      .mockImplementation(async () => [
        expired,
        invalid,
        Date.now() < ends ? current : maskedAgain,
      ]);
    await act(async () => result.current.edit('patient'));
    expect(result.current.remote.items).toEqual([current]);
    await act(async () => vi.advanceTimersByTimeAsync(59999));
    expect(search).toHaveBeenCalledTimes(1);
    expect(result.current.remote.items).toEqual([current]);
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(search).toHaveBeenCalledTimes(2);
    expect(result.current.remote.items).toEqual([maskedAgain]);
    await act(async () => vi.advanceTimersByTimeAsync(60000));
    expect(search).toHaveBeenCalledTimes(2);
  } finally {
    unmount();
    vi.useRealTimers();
  }
});

it('snapshots only distinct eligible ordinary matches and retries only unconfirmed refs still eligible', async () => {
  const { result } = await setup();
  const candidate = bulkMatch('first');
  const denied = bulkMatch('denied');
  const unknown = bulkMatch('unknown');
  const already = bulkGrant('previous');
  const eligibleLater = bulkMatch('new');
  const corporate = { ...candidate, source: 'corporate' };
  const locked = { ...denied, ref: 'outside', ordinaryAction: undefined };
  vi.mocked(clients.corporate.search).mockResolvedValue([corporate]);
  const search = vi
    .mocked(clients.protected.search)
    .mockResolvedValue([
      candidate,
      denied,
      unknown,
      candidate,
      already,
      locked,
      { ...candidate, ref: 'expired', expiresAt: new Date(0).toISOString() },
    ]);
  const first = bulkGrant(candidate.ref);
  const uncertain = bulkGrant(unknown.ref);
  const reveal = vi
    .spyOn(clients.protected, 'reveal')
    .mockResolvedValueOnce(first)
    .mockRejectedValueOnce(new EntitySearchRequestError(403))
    .mockRejectedValueOnce(new Error('Response lost'));
  act(() => result.current.edit('patient'));
  await waitFor(() => expect(result.current.bulkEligible).toBe(3));
  // The server installed the uncertain grant before its response was lost.
  search.mockResolvedValue([
    first,
    denied,
    uncertain,
    already,
    locked,
    eligibleLater,
  ]);
  await act(async () => result.current.unmaskAll());
  expect(reveal.mock.calls).toEqual([
    [candidate.ref, undefined],
    [denied.ref, undefined],
    [unknown.ref, undefined],
  ]);
  expect(result.current.bulkOutcome).toMatchObject({
    total: 3,
    failed: [denied.ref, unknown.ref],
  });
  expect(result.current.retryEligible).toBe(1);
  expect(result.current.query).toBe('patient');
  expect(result.current.selected).toBeUndefined();
  expect(result.current.formReference).toBeUndefined();
  expect(result.current.items).toContain(already);
  reveal.mockResolvedValueOnce(bulkGrant(denied.ref));
  search.mockResolvedValue([
    first,
    bulkGrant(denied.ref),
    uncertain,
    already,
    locked,
    eligibleLater,
  ]);
  await act(async () => result.current.unmaskAll(true));
  expect(reveal.mock.calls.slice(3)).toEqual([[denied.ref, undefined]]);
  expect(result.current.bulkOutcome).toMatchObject({
    total: 3,
    failed: [unknown.ref],
  });
  expect(result.current.retryEligible).toBe(0);
  expect(result.current.bulkEligible).toBe(1);
});

it('stops a batch on edit and revokes only the outstanding ordinary request', async () => {
  const { result } = await setup();
  const rows = ['first', 'second', 'third'].map(bulkMatch);
  vi.mocked(clients.protected.search).mockImplementation(async (query) =>
    query === 'patient' ? rows : []
  );
  const late = deferred<EntitySearchDetail>();
  const reveal = vi
    .spyOn(clients.protected, 'reveal')
    .mockResolvedValueOnce(bulkGrant('first'))
    .mockReturnValueOnce(late.promise);
  const revoke = vi
    .spyOn(clients.protected, 'remask')
    .mockResolvedValue(masked);
  act(() => result.current.edit('patient'));
  await waitFor(() => expect(result.current.bulkEligible).toBe(3));
  act(() => {
    void result.current.unmaskAll();
  });
  await waitFor(() => expect(reveal).toHaveBeenCalledTimes(2));
  act(() => result.current.edit('other'));
  expect(result.current.bulkRunning).toBe(false);
  await act(async () => late.resolve(bulkGrant('second')));
  await waitFor(() => expect(revoke).toHaveBeenCalledTimes(1));
  expect(revoke).toHaveBeenCalledWith('second', undefined);
  expect(reveal).toHaveBeenCalledTimes(2);
  expect(result.current.query).toBe('other');
  expect(result.current.bulkOutcome).toBeUndefined();
});

it('stops before the next reference when a session expires between batch requests', async () => {
  const { result, start, endSession } = await setup();
  const time = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(time);
  const rows = ['first', 'second'].map(bulkMatch);
  vi.mocked(clients.protected.search).mockResolvedValue(rows);
  await start();
  const sessionDeadline = Date.parse(result.current.session!.expiresAt);
  const reveal = vi
    .spyOn(clients.protected, 'reveal')
    .mockImplementation(async (ref) => {
      clock.mockReturnValue(sessionDeadline + 1);
      return bulkGrant(ref);
    });
  act(() => result.current.edit('patient'));
  await waitFor(() => expect(result.current.bulkEligible).toBe(2));
  await act(async () => result.current.unmaskAll());
  expect(reveal.mock.calls).toEqual([['first', 's_picker']]);
  expect(endSession).toHaveBeenCalledWith('s_picker');
  expect(result.current.session).toBeUndefined();
  expect(result.current.bulkOutcome).toBeUndefined();
});

it('ends a batch when a per-record denial is followed by a rejected session selector', async () => {
  const { result, start } = await setup();
  const rows = ['first', 'second'].map(bulkMatch);
  const search = vi.mocked(clients.protected.search).mockResolvedValue(rows);
  await start();
  const reveal = vi
    .spyOn(clients.protected, 'reveal')
    .mockRejectedValue(new EntitySearchRequestError(403));
  act(() => result.current.edit('patient'));
  await waitFor(() => expect(result.current.bulkEligible).toBe(2));
  search.mockImplementation(async (_query, selector) => {
    if (selector) throw new EntitySearchRequestError(403);
    return [];
  });
  vi.spyOn(clients.protected, 'remask').mockResolvedValue(masked);
  await act(async () => result.current.unmaskAll());
  expect(reveal.mock.calls).toEqual([['first', 's_picker']]);
  expect(result.current.session).toBeUndefined();
  expect(result.current.bulkOutcome).toBeUndefined();
  expect(result.current.retryEligible).toBe(0);
});
