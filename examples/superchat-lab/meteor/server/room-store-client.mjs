// The gateway owns the rooms. Never fall back to a private copy on failure.
export function roomStoreClient(secret, port = 4104) {
  async function call(operation, body) {
    const response = await globalThis.fetch(
      `http://127.0.0.1:${port}/${operation}`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${secret}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: globalThis.AbortSignal.timeout(5000),
      }
    );
    if (!response.ok) throw new Error('Room storage unavailable.');
    return (await response.json()) ?? undefined;
  }
  return {
    read: (threadId) => call('read', { threadId }),
    compareAndSwap: (expectedVersion, next) =>
      call('compareAndSwap', { expectedVersion, next }),
  };
}
