import { DatabaseSync } from 'node:sqlite';
import { openDocumentStore } from './document-store.mjs';
import { threadLimit } from './store.mjs';

function sqliteStore(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS threads (
    id TEXT PRIMARY KEY, version INTEGER NOT NULL, record TEXT NOT NULL
  )`);
  const select = db.prepare('SELECT record FROM threads WHERE id=?');
  const insert = db.prepare('INSERT OR IGNORE INTO threads VALUES (?,?,?)');
  const update = db.prepare(
    'UPDATE threads SET version=?,record=? WHERE id=? AND version=?'
  );
  const remove = db.prepare('DELETE FROM threads WHERE id=?');
  return {
    async read(id) {
      const row = select.get(id);
      return row && JSON.parse(row.record);
    },
    async compareAndSwap(expected, next) {
      const { threadId, version } = next;
      const data = JSON.stringify(next);
      const result =
        expected === 0
          ? insert.run(threadId, version, data)
          : update.run(version, data, threadId, expected);
      return result.changes === 1;
    },
    async remove(id) {
      remove.run(id);
    },
  };
}

// A single gateway orders commands for each room. The selected backend writes
// first. Its committed record (including server times and events) is copied
// verbatim to peers, never replayed with another clock.
async function sync(target, record) {
  const previous = await target.read(record.threadId);
  const version = previous?.version ?? 0;
  if (version === record.version) return;
  if (
    version > record.version ||
    !(await target.compareAndSwap(version, record))
  )
    throw new Error('Conflicting room replica.');
}

export async function openDatabases(
  {
    SC_LAB_DB_PATH: path,
    SC_LAB_CHIMERA_URI: chimera,
    SC_LAB_MONGO_URI: mongo,
  },
  onCommit
) {
  if (!path && !chimera && !mongo) return null;
  if (!path || !chimera || !mongo || mongo === chimera)
    throw new Error(
      'Provide the lab SQLite path and separate ChimeraDB and MongoDB URIs.'
    );
  const db = new DatabaseSync(path);
  const stores = { hono: sqliteStore(db) };
  async function close() {
    db.close();
    await Promise.all([stores.fastify?.close(), stores.meteor?.close()]);
  }
  try {
    stores.fastify = await openDocumentStore(chimera);
    stores.meteor = await openDocumentStore(mongo);
    return await openCatalog(db, stores, close, onCommit);
  } catch (error) {
    await close();
    throw error;
  }
}

// The lab's SQLite catalog contains the portable action logs and the last
// writer. A write intent makes the DB → catalog gap recoverable after restart.
async function openCatalog(db, stores, close, onCommit) {
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT UNIQUE, engine TEXT NOT NULL, archive TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pending (
      id TEXT PRIMARY KEY, engine TEXT NOT NULL, archive TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS removals (id TEXT PRIMARY KEY, engine TEXT NOT NULL);`);
  const stage = db.prepare('INSERT OR REPLACE INTO pending VALUES (?,?,?)');
  const discard = db.prepare('DELETE FROM pending WHERE id=?');
  const persist = db.prepare(
    'INSERT OR REPLACE INTO sessions SELECT * FROM pending WHERE id=?'
  );
  const writer = db.prepare('SELECT engine FROM sessions WHERE id=?');
  const trash = db.prepare('INSERT OR IGNORE INTO removals VALUES (?,?)');
  const erase = db.prepare('DELETE FROM sessions WHERE id=?');
  const done = db.prepare('DELETE FROM removals WHERE id=?');
  const sessions = new Map(
    ['hono', 'fastify', 'meteor', 'rooms'].map((key) => [key, new Map()])
  );
  const group = (id, engine) =>
    sessions.get(id.startsWith('room-') ? 'rooms' : engine);

  const intent = db.prepare('SELECT * FROM pending WHERE id=?');
  const queued = db.prepare('SELECT * FROM removals LIMIT 12');

  // Retain failed removals for retry without undoing an unrelated committed write.
  let cleaning = false;
  async function cleanup() {
    if (cleaning) return;
    cleaning = true;
    try {
      for (const { id, engine } of queued.all()) {
        const targets = id.startsWith('room-')
          ? Object.values(stores)
          : [stores[engine]];
        const results = await Promise.allSettled(
          targets.map((store) => store.remove(id))
        );
        if (results.every((r) => r.status === 'fulfilled')) done.run(id);
      }
    } finally {
      cleaning = false;
    }
  }

  async function commit(id, engine, archive) {
    const version = archive.actions.length;
    const record = version ? await stores[engine].read(id) : null;
    if (version && record?.version !== version)
      throw new Error('Missing committed thread version.');
    const threads = group(id, engine);
    // Do not evict a thread while a different request is writing it.
    const oldest =
      !threads.has(id) && threads.size >= threadLimit
        ? [...threads.keys()].find((key) => !intent.get(key))
        : undefined;
    db.exec('BEGIN IMMEDIATE');
    try {
      if (!persist.run(id).changes) throw new Error('Missing write intent.');
      discard.run(id);
      if (oldest) {
        trash.run(oldest, engine);
        erase.run(oldest);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    if (oldest) threads.delete(oldest);
    threads.delete(id);
    threads.set(id, archive);

    if (id.startsWith('room-') && record) {
      onCommit?.(record);
      // A temporarily unavailable peer catches up on its next read.
      await Promise.allSettled(
        Object.values(stores)
          .filter((s) => s !== stores[engine])
          .map((s) => sync(s, record))
      );
    }
    await cleanup();
  }

  for (const { id, engine, archive } of db
    .prepare('SELECT * FROM sessions ORDER BY rowid')
    .all())
    group(id, engine).set(id, JSON.parse(archive));

  async function recover(id) {
    const pending = intent.get(id);
    if (!pending) return;
    const { engine } = pending;
    if (!writer.get(id)) {
      // An interrupted import or promotion never returned a public handle.
      trash.run(id, engine);
      discard.run(id);
      return;
    }
    const archive = JSON.parse(pending.archive);
    const record = await stores[engine].read(id);
    if (record?.version === archive.actions.length)
      await commit(id, engine, archive);
    else discard.run(id);
  }
  for (const { id } of db.prepare('SELECT id FROM pending').all())
    await recover(id);
  await cleanup();

  return {
    stores,
    sessions,
    close,
    prepare(id, engine, archive) {
      stage.run(id, engine, JSON.stringify(archive));
    },
    commit,
    async failed(id) {
      await recover(id);
      await cleanup();
    },
    async ready(id, engine) {
      await recover(id);
      if (!id.startsWith('room-')) return;
      const version = sessions.get('rooms').get(id)?.actions.length;
      if (!version) return;
      const target = stores[engine];
      if ((await target.read(id))?.version === version) return;
      // Even the last writer can be restored from a peer at the committed version.
      const peers = Object.values(stores).filter((store) => store !== target);
      const results = await Promise.allSettled(
        peers.map((store) => store.read(id))
      );
      const source = results.find((r) => r.value?.version === version);
      if (!source) throw new Error('Room source is unavailable.');
      await sync(target, source.value);
    },
  };
}
