import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Link2, X } from 'lucide-react';

// A fragment keeps the unlisted room ID out of the initial HTTP request.
export function roomLink(threadId, actorId, engine, invite = false) {
  const url = new URL(location.href);
  if (
    invite &&
    /^superchat-(lab|hono|fastify|meteor)\.os\.mieweb\.org$/.test(url.hostname)
  )
    url.hostname = 'superchat-' + engine + '.os.mieweb.org';
  url.hash = threadId
    ? new URLSearchParams({ room: threadId, as: actorId, engine }).toString()
    : '';
  return url.href;
}

// Pause while a local command is in flight. Resubscribing from the displayed
// version covers missed updates, including a stale write or interrupted poll.
export function useLiveRoom(session, busy, request, setSession, setResult) {
  const [status, setStatus] = useState('live');
  const room = session?.snapshot.threadId.startsWith('room-')
    ? session.snapshot.threadId
    : null;
  useEffect(() => {
    if (!session) return;
    history.replaceState(
      null,
      '',
      roomLink(room, session.actorId, session.engine)
    );
  }, [room, session?.actorId, session?.engine]);

  useEffect(() => {
    if (!room || busy) return;
    const { actorId, engine, snapshot } = session;
    const controller = new AbortController();
    const { signal } = controller;
    let retry;
    async function listen() {
      try {
        while (!signal.aborted) {
          const { version } = await request(
            engine,
            'watch',
            { threadId: room, after: snapshot.version },
            signal
          );
          if (signal.aborted) return;
          if (version > snapshot.version) {
            const latest = await request(
              engine,
              'view',
              { threadId: room, actorId },
              signal
            );
            if (signal.aborted) return;
            setResult(null);
            setStatus('live');
            setSession((current) => (current === session ? latest : current));
            return;
          }
          setStatus('live');
        }
      } catch (err) {
        if (signal.aborted) return;
        if (err.status === 404) return setStatus('expired');
        setStatus('reconnecting');
        retry = setTimeout(listen, 1500);
      }
    }
    listen();
    return () => {
      controller.abort();
      clearTimeout(retry);
    };
  }, [room, session, busy, request, setSession, setResult]);

  useEffect(() => {
    setStatus('live');
  }, [room]);
  return room ? status : null;
}

export function Invite({ session, engines, hasMeteor, t, onClose }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const people = session.archive.participants;
  const [actor, setActor] = useState(
    people.find((p) => p.id !== session.actorId)?.id ?? session.actorId
  );
  const [backend, setBackend] = useState(
    session.engine === 'hono' ? (hasMeteor ? 'meteor' : 'fastify') : 'hono'
  );
  const [copied, setCopied] = useState('');
  const url = roomLink(session.snapshot.threadId, actor, backend, true);

  useEffect(() => {
    dialog.current.showModal();
  }, []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(url);
    } catch {
      input.current.focus();
      input.current.select();
      setCopied('manual');
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="invite-heading"
      className="m-auto w-[min(27rem,92vw)] rounded-2xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-950/40"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="invite-heading"
          className="flex items-center gap-2 text-lg font-semibold"
        >
          <Link2 size={20} />
          {t.share}
        </h2>
        <button
          className="lab-button border-transparent px-2"
          onClick={() => dialog.current.close()}
          aria-label={t.close}
        >
          <X size={19} />
        </button>
      </div>
      <p className="mt-2 text-sm leading-5 text-slate-600">
        {t.inviteIntro}{' '}
        <strong>
          <bdi>{people.find((p) => p.id === session.actorId).name}</bdi>
        </strong>{' '}
        · {engines[session.engine][0]}
      </p>
      <div className="my-4 grid grid-cols-2 gap-3">
        <label className="text-sm font-medium">
          {t.inviteAs}
          <select
            className="lab-button mt-1 w-full truncate"
            value={actor}
            onChange={(e) => setActor(e.target.value)}
          >
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          {t.backend}
          <select
            className="lab-button mt-1 w-full"
            value={backend}
            onChange={(e) => setBackend(e.target.value)}
          >
            {Object.entries(engines).map(([key, [name]]) => (
              <option
                key={key}
                value={key}
                disabled={key === 'meteor' && !hasMeteor}
              >
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <input
        aria-label={t.inviteLink}
        dir="ltr"
        ref={input}
        readOnly
        value={url}
        onFocus={(e) => e.target.select()}
        className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs text-slate-700"
      />
      <p className="my-3 text-xs leading-5 text-slate-600">{t.linkNotice}</p>
      <button
        onClick={copy}
        className="lab-button w-full border-sky-800 bg-sky-800 text-white hover:bg-sky-900"
      >
        {copied === url ? <Check size={16} /> : <Copy size={16} />}
        <span aria-live="polite">
          {copied === url
            ? t.copied
            : copied === 'manual'
              ? t.copyManually
              : t.copy}
        </span>
      </button>
    </dialog>
  );
}
