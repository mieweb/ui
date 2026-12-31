import { setTimeout as delay } from 'node:timers/promises';
import { createMongoStore } from '@mieweb/superchat-server';
import { MongoClient, MongoServerError } from 'mongodb';

async function run(operation, call, attempt = 0) {
  try {
    return await call();
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 1) {
      // A competing writer for the same thread lost the version check.
      if (
        operation === 'write' &&
        error.message.startsWith(
          "Record has changed since last read in table 'threads'"
        )
      )
        return false;
      // ChimeraDB also serializes its oplog clock across unrelated threads.
      // Retry only that aborted transaction, keeping the original version guard.
      if (
        attempt < 5 &&
        (operation === 'write' || operation === 'remove') &&
        error.message.startsWith(
          "Record has changed since last read in table 'oplog_clock'"
        )
      ) {
        await delay(2 ** attempt * (1 + Math.random()));
        return run(operation, call, attempt + 1);
      }
    }
    // Driver messages can contain the original SQL, including the transcript.
    const code = Number.isInteger(error.code) ? ` (code ${error.code})` : '';
    throw new Error(`Thread database ${operation} failed${code}.`);
  }
}

// Both engines accept the MongoDB wire protocol. A replica may insert or
// advance several versions at once. Only the destination's prior version
// belongs in the atomic condition, with zero denoting a missing document.
export async function openDocumentStore(uri) {
  const client = await run('connect', () =>
    MongoClient.connect(uri, {
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 5000,
    })
  );
  const threads = client.db().collection('threads');
  const store = createMongoStore(threads);
  return {
    read: (id) => run('read', () => store.read(id)),
    compareAndSwap: (version, next) =>
      run('write', () => store.compareAndSwap(version, next)),
    remove: (id) => run('remove', () => threads.deleteOne({ _id: id })),
    close: () => run('close', () => client.close()),
  };
}
