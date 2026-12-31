import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import process from 'node:process';
import test from 'node:test';
import { createSuperChatServer } from '@mieweb/superchat-server';
import { openDocumentStore } from '../document-store.mjs';
import { samples } from '../samples.mjs';

test('document store errors omit connection details', async () => {
  await assert.rejects(openDocumentStore('invalid://secret@example/db'), {
    message: 'Thread database connect failed.',
  });
});

for (const [engine, uri] of [
  ['MongoDB', process.env.SC_LAB_MONGO_URI],
  ['ChimeraDB', process.env.SC_LAB_CHIMERA_URI],
]) {
  // Each integration test owns one random thread in the configured database.
  async function setup(t) {
    const id = 'room-' + randomUUID();
    const store = await openDocumentStore(uri);
    t.after(async () => {
      try {
        await store.remove(id);
      } finally {
        await store.close();
      }
    });
    return { store, id };
  }

  test(
    `${engine} reopens the exact history, confirmation and private events`,
    { skip: !uri },
    async (t) => {
      const { store, id } = await setup(t);
      const { actions } = samples.find(
        (s) => s.title === 'The train changed twice'
      );
      const writer = await openDocumentStore(uri);
      const chat = createSuperChatServer({
        store: writer,
        authorize: () => true,
      });
      let snapshot;
      try {
        for (const [
          expectedVersion,
          { actorId, command },
        ] of actions.entries()) {
          snapshot = await chat.execute(actorId, id, {
            ...command,
            expectedVersion,
          });
        }
      } finally {
        await writer.close();
      }
      const reader = createSuperChatServer({ store, authorize: () => true });
      assert.deepEqual(await reader.getThread('kim', id), snapshot);
      const [question, reply] = snapshot.messages;
      assert.deepEqual(
        question.revisions.map((r) => r.text),
        [actions[0].command.text, actions[2].command.text]
      );
      assert.equal(
        reply.reconfirmation.edits[0].editedAt,
        question.revisions[1].time
      );
      const events = await reader.eventsSince('kim', id, 4);
      assert.deepEqual(
        events.map((e) => e.type),
        ['message.edited', 'reply.context_invalidated', 'message.sent']
      );
      assert.equal(events[1].recipientId, 'kim');
      assert.ok(
        (await reader.eventsSince('jo', id, 4)).every((e) => !e.recipientId)
      );
    }
  );

  test(
    `${engine} atomically inserts and advances replicas across version gaps`,
    { skip: !uri },
    async (t) => {
      const { store, id } = await setup(t);
      const archive = samples.find((s) => s.title === 'Café by the river ☕');
      const record = {
        threadId: id,
        version: archive.actions.length,
        messages: [{ text: '☕', parts: [[1, 'غدًا'], [], [false, null]] }],
        batches: [],
        archive,
      };
      assert.equal(await store.read(id), undefined);
      assert.equal(await store.compareAndSwap(0, record), true);
      assert.equal(
        await store.compareAndSwap(0, { ...record, messages: [] }),
        false
      );
      assert.deepEqual(await store.read(id), record);
      await store.remove(id);
      assert.equal(await store.read(id), undefined);

      // Concurrent creators race on the unique ID, then concurrent replicas
      // jump from v1 to the full archive in a single conditional update.
      for (const [before, version] of [
        [0, 1],
        [1, record.version],
      ]) {
        const candidates = Array.from({ length: 8 }, (_, replica) => ({
          ...record,
          version,
          replica,
        }));
        const results = await Promise.all(
          candidates.map((next) => store.compareAndSwap(before, next))
        );
        assert.equal(results.filter(Boolean).length, 1);
        assert.deepEqual(
          await store.read(id),
          candidates[results.indexOf(true)]
        );
      }
      assert.equal(await store.compareAndSwap(1, record), false);
    }
  );
}
