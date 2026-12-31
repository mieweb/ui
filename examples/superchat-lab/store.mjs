/* global structuredClone */
export const threadLimit = 100;
export function labStore(sharedRooms) {
  const threads = new Map();
  return {
    async read(threadId) {
      if (sharedRooms && threadId.startsWith('room-'))
        return sharedRooms.read(threadId);
      return structuredClone(threads.get(threadId));
    },
    async compareAndSwap(expectedVersion, next) {
      const { threadId } = next;
      if (sharedRooms && threadId.startsWith('room-'))
        return sharedRooms.compareAndSwap(expectedVersion, next);
      if ((threads.get(threadId)?.version ?? 0) !== expectedVersion)
        return false;
      const record = structuredClone(next);
      threads.delete(threadId);
      threads.set(threadId, record);
      if (threads.size > threadLimit)
        threads.delete(threads.keys().next().value);
      return true;
    },
  };
}
