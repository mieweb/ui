// Every committed action emits a public event. Use its version as a clock
// shared by the snapshot, its revision history and the viewer's event stream.
function signature({ archive, actorId, snapshot, events }) {
  const versions = new Map();
  let previous = -Infinity;
  for (const event of events) {
    const instant = Date.parse(event.time);
    if (
      !Number.isFinite(instant) ||
      instant < previous ||
      event.threadId !== snapshot.threadId ||
      event.recipientId !==
        (event.type === 'reply.context_invalidated' ? actorId : undefined)
    )
      return null;
    if (instant > previous) versions.set(event.time, versions.size + 1);
    if (
      event.version !== versions.size ||
      versions.get(event.time) !== event.version
    )
      return null;
    previous = instant;
  }
  if (
    snapshot.version !== versions.size ||
    archive.actions.length !== versions.size
  )
    return null;

  for (const {
    id,
    time,
    revisions = [],
    editedAt,
    reconfirmation,
  } of snapshot.messages) {
    const current = editedAt ?? time;
    const history = [...revisions.map((r) => r.time), current];
    if (
      String(versions.get(time)) !== id ||
      history[0] !== time ||
      history.some(
        (t, i) => i && versions.get(t) <= versions.get(history[i - 1])
      ) ||
      (reconfirmation && reconfirmation.replyVersion !== current)
    )
      return null;
  }

  let valid = true;
  const normalized = JSON.stringify(
    { archive, actorId, snapshot, events },
    (key, value) => {
      if (key === 'threadId') return null;
      if (key === 'time' || key === 'editedAt' || key === 'replyVersion') {
        if (!versions.has(value)) valid = false;
        return versions.get(value);
      }
      // Object key order can change in transit. Array order is significant.
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((k) => [k, value[k]])
        );
      }
      return value;
    }
  );
  return valid ? normalized : null;
}

/** Compare complete replays for the same viewer, ignoring engine and fresh IDs. */
export function compareSessions(sessions) {
  const results = new Set(sessions.map(signature));
  return sessions.length >= 2 && results.size === 1 && !results.has(null);
}
