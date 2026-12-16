import type { ChatStore, ThreadRecord } from './model.js';

/** For tests, Storybook and a single disposable process. */
export function createMemoryStore(): ChatStore {
  const records = new Map<string, ThreadRecord>();
  return {
    async read(threadId) {
      return structuredClone(records.get(threadId));
    },
    async compareAndSwap(expectedVersion, next) {
      if ((records.get(next.threadId)?.version ?? 0) !== expectedVersion)
        return false;
      records.set(next.threadId, structuredClone(next));
      return true;
    },
  };
}

/** Structural subset of a Mongo driver collection, including Meteor's rawCollection(). */
export interface ThreadCollection {
  findOne(filter: { _id: string }): Promise<{ data: ThreadRecord } | null>;
  insertOne(document: { _id: string; data: ThreadRecord }): Promise<unknown>;
  updateOne(
    filter: { _id: string; 'data.version': number },
    update: { $set: { data: ThreadRecord } }
  ): Promise<{ matchedCount: number }>;
}

/** One atomic document per small thread. Use a dedicated, server-only collection. */
export function createMongoStore(collection: ThreadCollection): ChatStore {
  return {
    async read(threadId) {
      return (await collection.findOne({ _id: threadId }))?.data;
    },
    async compareAndSwap(expectedVersion, next) {
      const _id = next.threadId;
      if (expectedVersion === 0) {
        try {
          await collection.insertOne({ _id, data: next });
          return true;
        } catch (error) {
          // Concurrent first write lost the unique _id race.
          if (error instanceof Error && 'code' in error && error.code === 11000)
            return false;
          throw error;
        }
      }
      const result = await collection.updateOne(
        { _id, 'data.version': expectedVersion },
        { $set: { data: next } }
      );
      return result.matchedCount === 1;
    },
  };
}
