import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { createAdapters } from '../adapters.mjs';
import { openDatabases } from '../databases.mjs';
import { samples } from '../samples.mjs';
import { createSessions } from '../sessions.mjs';

const { SC_LAB_CHIMERA_URI, SC_LAB_MONGO_URI } = process.env;
const integration = { skip: !SC_LAB_CHIMERA_URI || !SC_LAB_MONGO_URI };

async function setup(t, onCommit) {
  const directory = await mkdtemp(join(tmpdir(), 'superchat-lab-'));
  const config = {
    SC_LAB_DB_PATH: join(directory, 'lab.sqlite'),
    SC_LAB_CHIMERA_URI,
    SC_LAB_MONGO_URI,
  };
  let db, adapters, threadId;
  async function close() {
    await adapters?.close();
    await db?.close();
  }
  async function reopen() {
    await close();
    db = await openDatabases(config, onCommit);
    adapters = createAdapters({ stores: db.stores });
    return { db, adapters, run: createSessions(adapters, null, db) };
  }
  t.after(async () => {
    try {
      // Only the promoted room's UUID is present in the two document stores.
      if (threadId)
        await Promise.all([
          db.stores.fastify.remove(threadId),
          db.stores.meteor.remove(threadId),
        ]);
    } finally {
      await close();
      await rm(directory, { recursive: true, force: true });
    }
  });
  const lab = await reopen();
  const original = await lab.run('hono', 'load', { archive: samples[1] });
  const room = await lab.run('hono', 'share', {
    threadId: original.snapshot.threadId,
    actorId: original.actorId,
    expectedVersion: original.snapshot.version,
  });
  threadId = room.snapshot.threadId;
  assert.deepEqual(room.snapshot, { ...original.snapshot, threadId });
  return { ...lab, room, threadId, reopen };
}

async function replicas({ stores }, snapshot) {
  const record = await stores.hono.read(snapshot.threadId);
  assert.equal(record.version, snapshot.version);
  assert.deepEqual(record.messages, snapshot.messages);
  assert.equal(record.batches.length, snapshot.version);
  for (const store of [stores.fastify, stores.meteor]) {
    assert.deepEqual(await store.read(snapshot.threadId), record);
  }
}

test(
  'a missing replica catches up before Fastify writes and the room survives restart',
  integration,
  async (t) => {
    const { db, run, threadId, room, reopen } = await setup(t);
    await replicas(db, room.snapshot);
    await db.stores.fastify.remove(threadId);
    assert.equal(await db.stores.fastify.read(threadId), undefined);
    assert.deepEqual(await run('fastify', 'view', { threadId }), {
      ...room,
      engine: 'fastify',
    });
    await replicas(db, room.snapshot);

    const saved = await run('fastify', 'act', {
      threadId,
      actorId: room.actorId,
      expectedVersion: room.snapshot.version,
      command: { type: 'reconfirm', messageIds: ['2'] },
    });
    await replicas(db, saved.snapshot);
    // The last writer can also catch up when a peer has the committed version.
    await db.stores.fastify.remove(threadId);
    assert.deepEqual(await run('fastify', 'view', { threadId }), saved);
    await replicas(db, saved.snapshot);
    const next = await reopen();
    assert.deepEqual(await next.run('hono', 'view', { threadId }), {
      ...saved,
      engine: 'hono',
    });
    await replicas(next.db, saved.snapshot);
  }
);

test(
  'concurrent writers commit one action to all three databases',
  integration,
  async (t) => {
    const { db, run, room, threadId } = await setup(t);
    const results = await Promise.allSettled(
      ['hono', 'fastify'].map((engine) =>
        run(engine, 'act', {
          threadId,
          actorId: room.actorId,
          expectedVersion: room.snapshot.version,
          command: { type: 'send', text: engine },
        })
      )
    );
    const winner = results.find((r) => r.status === 'fulfilled').value;
    assert.equal(
      results.find((r) => r.status === 'rejected').reason.status,
      409
    );
    assert.equal(winner.archive.actions.length, room.snapshot.version + 1);
    assert.equal(winner.snapshot.messages.at(-1).text, winner.engine);
    await replicas(db, winner.snapshot);
  }
);

test(
  'restart recovers an interrupted catalog commit but discards an unwritten action',
  integration,
  async (t) => {
    const { db, adapters, room, threadId, reopen } = await setup(t);
    const actorId = room.actorId;
    const command = { type: 'send', text: 'After the edit' };
    const append = (archive) => ({
      ...archive,
      actions: [...archive.actions, { actorId, command }],
    });
    const archive = append(room.archive);
    db.prepare(threadId, 'fastify', archive);
    const saved = await adapters.fastify.execute(actorId, threadId, {
      ...command,
      expectedVersion: room.snapshot.version,
    });
    // Simulate a restart between the database write and the catalog commit.
    const recovered = await reopen();
    const view = await recovered.run('hono', 'view', { threadId });
    assert.deepEqual(view.archive, archive);
    assert.deepEqual(view.snapshot, saved);
    await replicas(recovered.db, saved);

    recovered.db.prepare(threadId, 'fastify', append(archive));
    const restarted = await reopen();
    assert.deepEqual(await restarted.run('hono', 'view', { threadId }), view);
  }
);

test(
  'a lost write response still advances the watch and is safe to retry',
  integration,
  async (t) => {
    const updates = [];
    const { run, adapters, threadId, room, db } = await setup(
      t,
      ({ version }) => updates.push(version)
    );
    const execute = adapters.fastify.execute;
    adapters.fastify.execute = async (...args) => {
      await execute(...args);
      throw new Error('Lost response');
    };
    const action = {
      threadId,
      actorId: room.actorId,
      expectedVersion: room.snapshot.version,
      command: { type: 'send', text: 'Still here' },
    };
    await assert.rejects(run('fastify', 'act', action), /Lost response/);
    assert.deepEqual(updates, [
      room.snapshot.version,
      room.snapshot.version + 1,
    ]);
    await assert.rejects(run('hono', 'act', action), { status: 409 });
    const view = await run('hono', 'view', { threadId });
    assert.equal(view.snapshot.messages.at(-1).text, 'Still here');
    await replicas(db, view.snapshot);
  }
);

test(
  'failed imports remove partial records before reopening',
  integration,
  async (t) => {
    const { run, adapters, db, reopen } = await setup(t);
    const execute = adapters.hono.execute;
    let partial;
    adapters.hono.execute = async (...args) => {
      partial = await execute(...args);
      throw new Error('Incomplete import');
    };
    await assert.rejects(
      run('hono', 'load', { archive: samples[1] }),
      /Incomplete import/
    );
    assert.equal(await db.stores.hono.read(partial.threadId), undefined);
    const next = await reopen();
    await assert.rejects(
      next.run('hono', 'view', { threadId: partial.threadId }),
      { status: 404 }
    );
  }
);

test('memory mode requires all database settings to be absent', async () => {
  assert.equal(await openDatabases({}), null);
  await assert.rejects(
    openDatabases({ SC_LAB_DB_PATH: ':memory:' }),
    /separate ChimeraDB/
  );
  await assert.rejects(
    openDatabases({
      SC_LAB_DB_PATH: ':memory:',
      SC_LAB_MONGO_URI: 'same',
      SC_LAB_CHIMERA_URI: 'same',
    }),
    /separate ChimeraDB/
  );
});
