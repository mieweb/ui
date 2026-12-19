import { clearTimeout, setTimeout } from 'node:timers';

// Long polls carry a version only. Each viewer fetches their own filtered events
// through the selected backend. Register synchronously so a write cannot slip
// between the version check and subscription.
export function roomWatches(versionOf, timeout = 20_000) {
  const waiting = new Map();
  let count = 0;
  function watch(body, res, json) {
    const { threadId, after } = body ?? {};
    const version = versionOf(threadId);
    if (!Number.isSafeInteger(after) || after < 0 || after > version)
      return json(400, { error: 'Invalid room version.' });
    if (version > after) return json(200, { version });
    if (count >= 256) return json(429, { error: 'Too many active viewers.' });
    const viewers = waiting.get(threadId) ?? new Set();
    waiting.set(threadId, viewers);
    function close() {
      if (!viewers.delete(send)) return;
      count--;
      if (!viewers.size) waiting.delete(threadId);
      clearTimeout(timer);
      res.off('close', close);
    }
    function send(latest) {
      close();
      if (!res.destroyed) json(200, { version: latest });
    }
    const timer = setTimeout(send, timeout, version);
    viewers.add(send);
    count++;
    res.once('close', close);
  }
  function changed({ threadId, version }) {
    waiting.get(threadId)?.forEach((send) => send(version));
  }
  return { watch, changed };
}
