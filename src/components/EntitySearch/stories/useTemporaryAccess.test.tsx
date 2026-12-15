import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { clients } from './useDirectorySearch';
import { useTemporaryAccess } from './useTemporaryAccess';

vi.mock('./useDirectorySearch', () => ({
  clients: {
    protected: { reveal: vi.fn(), remask: vi.fn(), endSession: vi.fn() },
  },
}));

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const masked = {
  ref: 'r_overlap',
  source: 'protected',
  kind: 'person',
  state: 'masked',
  label: 'Sam••• T.',
  canReveal: true,
} as const;

afterEach(() => vi.resetAllMocks());

it.each([false, true])(
  'waits for overlapping same-ref reveals before closing (session: %s)',
  async (session) => {
    const first = deferred();
    const second = deferred();
    const revoke = deferred();
    vi.mocked(clients.protected.reveal)
      .mockImplementationOnce(async () => {
        await first.promise;
        return masked;
      })
      .mockImplementationOnce(async () => {
        await second.promise;
        throw new Error('Response lost after grant');
      });
    vi.mocked(clients.protected.remask).mockImplementation(async () => {
      await revoke.promise;
      return masked;
    });
    vi.mocked(clients.protected.endSession).mockImplementation(
      () => revoke.promise
    );
    const { result } = renderHook(useTemporaryAccess);
    if (session) result.current.sessionRef.current = 's_overlap';
    const selector = session ? 's_overlap' : undefined;
    const firstRequest = result.current.reveal(masked.ref, selector);
    const secondRequest = result.current
      .reveal(masked.ref, selector)
      .catch(() => undefined);
    let closing!: Promise<void>;
    let closed = false;
    act(() => {
      closing = result.current.close();
      void closing.then(() => {
        closed = true;
      });
    });
    expect(result.current.status).toBe('closing');
    expect(result.current.close()).toBe(closing);
    await act(async () => {
      second.resolve();
      await secondRequest;
    });
    expect(clients.protected.remask).not.toHaveBeenCalled();
    expect(clients.protected.endSession).not.toHaveBeenCalled();
    expect(result.current.status).toBe('closing');
    expect(closed).toBe(false);
    await act(async () => {
      first.resolve();
      expect(await firstRequest).toBe(masked);
    });
    if (session) {
      expect(clients.protected.endSession).toHaveBeenCalledExactlyOnceWith(
        selector
      );
      expect(clients.protected.remask).not.toHaveBeenCalled();
    } else {
      expect(clients.protected.remask).toHaveBeenCalledExactlyOnceWith(
        masked.ref
      );
    }
    expect(result.current.status).toBe('closing');
    expect(closed).toBe(false);
    await act(async () => {
      revoke.resolve();
      await closing;
    });
    expect(result.current.status).toBe('ready');
    expect(closed).toBe(true);
    expect(result.current.sessionRef.current).toBeUndefined();
  }
);

it('recovers on Retry when explicit remask removed the last grant before duplicate closure failed', async () => {
  const explicit = deferred();
  vi.mocked(clients.protected.reveal).mockResolvedValue(masked);
  vi.mocked(clients.protected.remask)
    .mockImplementationOnce(async () => {
      await explicit.promise;
      return masked;
    })
    .mockRejectedValueOnce(new Error('Duplicate revocation failed'));
  const { result } = renderHook(useTemporaryAccess);
  await result.current.reveal(masked.ref);
  const remasking = result.current.remask(masked.ref);
  let closing!: Promise<void>;
  act(() => {
    closing = result.current.close();
  });
  await act(async () => {
    explicit.resolve();
    await remasking;
    await closing;
  });
  expect(result.current.status).toBe('failed');
  expect(clients.protected.remask).toHaveBeenCalledTimes(2);
  await act(async () => {
    await result.current.close();
  });
  expect(result.current.status).toBe('ready');
  expect(clients.protected.remask).toHaveBeenCalledTimes(2);
  expect(clients.protected.endSession).not.toHaveBeenCalled();
});

it('waits for every same-ref reveal before an explicit remask', async () => {
  const first = deferred();
  vi.mocked(clients.protected.reveal)
    .mockImplementationOnce(async () => {
      await first.promise;
      return masked;
    })
    .mockResolvedValueOnce(masked);
  vi.mocked(clients.protected.remask).mockResolvedValue(masked);
  const { result } = renderHook(useTemporaryAccess);
  const revealing = result.current.reveal(masked.ref);
  await result.current.reveal(masked.ref);
  const remasking = result.current.remask(masked.ref);
  await act(async () => {
    await Promise.resolve();
  });
  expect(clients.protected.remask).not.toHaveBeenCalled();
  await act(async () => {
    first.resolve();
    await revealing;
    await remasking;
    await result.current.close();
  });
  expect(clients.protected.remask).toHaveBeenCalledTimes(1);
  expect(result.current.status).toBe('ready');
});
