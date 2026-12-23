import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCheck,
  CircleCheck,
  CircleAlert,
  Coffee,
  Database,
  FileJson,
  Flame,
  GitCompareArrows,
  Languages,
  Link2,
  LogOut,
  LibraryBig,
  MessageCircle,
  MessagesSquare,
  Orbit,
  Pencil,
  RotateCcw,
  Sandwich,
  TrainFront,
  Zap,
} from 'lucide-react';
import { SuperChat } from '../../dist/components/SuperChat/index.js';
import { samples } from './samples.mjs';
import { compareSessions } from './compare.mjs';
import { labels } from './labels.mjs';
import { Invite, useLiveRoom } from './LiveRoom.jsx';
import './styles.css';

const engines = {
  hono: ['Hono', Flame, 'text-orange-600'],
  fastify: ['Fastify', Zap, 'text-indigo-600'],
  meteor: ['Meteor', Orbit, 'text-rose-600'],
};
const icons = [Coffee, Sandwich, CheckCheck, TrainFront, Languages];
const eventIcons = {
  'message.sent': MessageCircle,
  'message.edited': Pencil,
  'reply.context_invalidated': CircleAlert,
  'reply.reconfirmed': CheckCheck,
};
const params = new URLSearchParams(location.search);
const language = params.get('lang') || navigator.language.split('-')[0];
const t = Object.hasOwn(labels, language) ? labels[language] : labels.en;
document.documentElement.lang = t === labels.en ? 'en' : 'es';
if (params.get('dir') === 'rtl') document.documentElement.dir = 'rtl';
const time = {
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
  fractionalSecondDigits: 3,
};
const formatDate = (value) =>
  new Date(value).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...time,
  });
const plainText = (text) => text;

async function request(engine, op, body, signal) {
  const response = await fetch('/api/' + engine + '/' + op, {
    signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error(t.failed);
  const result = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(engines[engine][0] + ' · ' + result.error), {
      status: response.status,
    });
  return result;
}

function download(archive) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' })
  );
  a.download = 'superchat-v1.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function Library({ original, load, session, busy, onError }) {
  const input = useRef(null);
  async function upload(event) {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file || busy) return;
    if (file.size > 1048576) return onError(t.badFile);
    try {
      await load(JSON.parse(await file.text()));
    } catch {
      onError(t.badFile);
    }
  }
  return (
    <>
      <h2 className="lab-heading mb-4">
        <LibraryBig size={18} />
        {t.samples}
      </h2>
      <div className="flex flex-col gap-1">
        {samples.map((sample, index) => {
          const Icon = icons[index];
          return (
            <button
              key={sample.title}
              disabled={busy}
              aria-pressed={sample === original}
              className="flex w-full items-center gap-3 rounded-xl border border-transparent p-2.5 text-start hover:bg-slate-50 aria-pressed:border-sky-200 aria-pressed:bg-sky-50"
              onClick={() => load(sample)}
            >
              <Icon size={18} className="shrink-0 text-sky-800" />
              <span>
                <span className="block text-sm font-semibold">
                  {sample.title}
                </span>
                <span className="text-xs text-slate-500">{t.hints[index]}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-auto pt-6">
        <h3 className="lab-heading mb-3 border-t border-slate-200 pt-5">
          <FileJson size={17} />
          {t.archive}
          <code className="ms-auto text-xs font-normal text-slate-500">
            superchat/v1
          </code>
        </h3>
        <div className="flex flex-wrap gap-2">
          <button
            className="lab-button grow"
            disabled={busy}
            onClick={() => input.current.click()}
          >
            <ArrowUpFromLine size={15} />
            {t.load}
          </button>
          <input
            ref={input}
            type="file"
            hidden
            accept=".json,application/json"
            onChange={upload}
          />
          <button
            className="lab-button grow"
            disabled={!session || busy}
            onClick={() => download(session.archive)}
          >
            <ArrowDownToLine size={15} />
            {t.save}
          </button>
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">{t.notice}</p>
      </div>
    </>
  );
}

function Inspector({ session, result, databases }) {
  const [json, setJson] = useState(false);
  const { archive, events, actorId, snapshot, engine } = session;
  const stores = [...new Set(Object.values(databases).filter(Boolean))];
  const name = (id) => archive.participants.find((p) => p.id === id)?.name;
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h2 className="lab-heading">
          <Activity size={18} />
          {t.inspector}
        </h2>
        <code className="text-xs text-slate-500">
          {engines[engine][0]} · v{snapshot.version}
        </code>
      </div>
      {databases[engine] && (
        <dl className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-600">
          <dt className="flex items-center gap-2">
            <Database size={16} aria-hidden />
            {t.database}
          </dt>
          <dd className="font-medium text-slate-900">{databases[engine]}</dd>
        </dl>
      )}
      <div className="my-4 flex rounded-lg bg-slate-100 p-1">
        <button
          className="lab-switch"
          aria-pressed={!json}
          onClick={() => setJson(false)}
        >
          {t.events}
        </button>
        <button
          className="lab-switch"
          aria-pressed={json}
          onClick={() => setJson(true)}
        >
          {t.data}
        </button>
      </div>
      {result !== null && (
        <div
          role="status"
          className={`mb-4 rounded-lg p-3 text-sm ${result ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`}
        >
          {result ? (
            <>
              <div className="mb-1 flex items-center gap-2 font-semibold">
                <CircleCheck size={16} />
                {t.match}
              </div>
              {stores.length > 0 && (
                <p className="mb-1.5 text-xs font-medium">
                  <span className="sr-only">{t.databases} </span>
                  {stores.join(' · ')}
                </p>
              )}
              {t.compared} <bdi>{name(actorId)}</bdi>.
            </>
          ) : (
            t.mismatch
          )}
        </div>
      )}
      {json ? (
        <pre
          dir="ltr"
          className="overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-xs leading-5 text-sky-100"
        >
          {JSON.stringify({ snapshot, events, archive }, null, 2)}
        </pre>
      ) : (
        <>
          <h3 className="mb-3 text-sm text-slate-600">
            {t.for}{' '}
            <strong>
              <bdi>{name(actorId)}</bdi>
            </strong>
          </h3>
          {!events.length && (
            <p className="text-sm text-slate-500">{t.empty}</p>
          )}
          <ol className="min-h-0 overflow-auto" aria-live="polite">
            {[...events].reverse().map((event) => {
              const Icon = eventIcons[event.type];
              const author =
                event.recipientId ?? archive.actions[event.version - 1].actorId;
              const ids = event.replyIds ??
                event.messageIds ?? [event.messageId];
              return (
                <li
                  key={event.version + event.type}
                  className="flex items-start gap-2.5 border-b border-slate-100 py-3 text-sm"
                >
                  <span
                    className={`mt-0.5 rounded-lg p-1.5 ${event.recipientId ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}
                  >
                    <Icon size={15} />
                  </span>
                  <div className="min-w-0 grow">
                    <div className="flex items-baseline justify-between gap-1 font-semibold">
                      <bdi className="truncate">{name(author)}</bdi>
                      <span className="font-mono text-xs font-normal text-slate-500">
                        v{event.version}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-700">
                      {t[event.type]} · {ids.map((id) => '#' + id).join(', ')}
                    </p>
                    <time
                      dateTime={event.time}
                      title={formatDate(event.time)}
                      className="text-xs text-slate-500 tabular-nums"
                    >
                      {new Date(event.time).toLocaleTimeString(undefined, time)}
                    </time>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </>
  );
}

function App() {
  const inFlight = useRef(false);
  const [session, setSession] = useState();
  const [engine, setEngine] = useState('hono');
  const [original, setOriginal] = useState(samples[0]);
  const [panel, setPanel] = useState('chat');
  const [busy, setBusy] = useState('load');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [inviting, setInviting] = useState(false);
  const [hasMeteor, setHasMeteor] = useState(false);
  const [databases, setDatabases] = useState({});
  const live = useLiveRoom(session, busy, request, setSession, setResult);

  async function perform(operation, task) {
    if (inFlight.current) {
      if (operation === 'act') throw new Error(t.loading);
      return;
    }
    inFlight.current = true;
    setBusy(operation);
    setError('');
    setResult(null);
    try {
      await task();
    } catch (err) {
      setError(
        err.status === 404 && operation === 'join'
          ? t.expired
          : err instanceof TypeError
            ? t.failed
            : err.message
      );
      if (operation === 'act') throw err;
    } finally {
      inFlight.current = false;
      setBusy('');
    }
  }

  function load(archive, target = engine, actorId) {
    return perform('load', async () => {
      const next = await request(target, 'load', { archive, actorId });
      setSession(next);
      setEngine(target);
      if (!actorId)
        setOriginal(samples.includes(archive) ? archive : next.archive);
      setPanel('chat');
    });
  }

  function join(engine, threadId, actorId) {
    return perform('join', async () => {
      const current = await request(engine, 'view', { threadId, actorId });
      setSession(current);
      setEngine(engine);
      setOriginal(null);
      setPanel('chat');
    });
  }

  function share() {
    if (live) return setInviting(true);
    perform('share', async () => {
      const { threadId, version } = session.snapshot;
      setSession(
        await request(engine, 'share', {
          threadId,
          actorId: session.actorId,
          expectedVersion: version,
        })
      );
      setInviting(true);
    });
  }

  useEffect(() => {
    // A second invite can open in the same tab with only the fragment changed.
    const reopen = () => location.reload();
    window.addEventListener('hashchange', reopen);
    fetch('/api/config')
      .then((res) => res.json())
      .then(({ defaultEngine, hasMeteor, databases = {} }) => {
        setHasMeteor(hasMeteor);
        setDatabases(
          Object.fromEntries(
            Object.keys(engines).map((key) => [
              key,
              databases[key] === 'Memory' ? t.memory : databases[key],
            ])
          )
        );
        const params = new URLSearchParams(location.hash.slice(1));
        const room = params.get('room');
        const requested = params.get('engine');
        const start =
          room && Object.hasOwn(engines, requested) ? requested : defaultEngine;
        setEngine(start);
        if (room) return join(start, room, params.get('as') || undefined);
        return load(samples[0], start);
      })
      .catch(() => {
        setError(t.failed);
        setBusy('');
      });
    return () => window.removeEventListener('hashchange', reopen);
  }, []);

  function compare() {
    perform('compare', async () => {
      const { archive, actorId } = session;
      const runs = await Promise.all(
        Object.keys(engines).map((key) =>
          key === engine ? session : request(key, 'load', { archive, actorId })
        )
      );
      setResult(compareSessions(runs));
      setPanel('inspector');
    });
  }

  function update(command, actorId = session.actorId) {
    const { threadId, version } = session.snapshot;
    const op = command ? 'act' : 'view';
    return perform(op, async () => {
      setSession(
        await request(engine, op, {
          threadId,
          actorId,
          command,
          expectedVersion: version,
        })
      );
    });
  }

  // SuperChat fires one callback per reply in the same turn. Commit the entire
  // selection against the single snapshot the participant actually reviewed.
  let batch;
  function confirmReply(id) {
    if (!batch) {
      const messageIds = [];
      batch = {
        messageIds,
        done: Promise.resolve().then(() =>
          update({ type: 'reconfirm', messageIds })
        ),
      };
    }
    batch.messageIds.push(id);
    return batch.done;
  }

  return (
    <main className="flex min-h-0 flex-col bg-slate-50 font-sans text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:px-6 lg:py-4">
        <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-xl">
          <span className="rounded-xl bg-sky-800 p-2 text-white">
            <MessagesSquare size={21} />
          </span>
          SuperChat <span className="font-medium text-slate-500">Lab</span>
        </h1>
        <div
          role="group"
          aria-label={t.backend}
          className="order-last flex w-full rounded-xl bg-slate-100 p-1 sm:order-none sm:w-auto"
        >
          {Object.entries(engines).map(([key, [title, Icon, color]]) => (
            <button
              className="lab-switch flex-col gap-0.5 px-1 py-1 sm:px-3"
              key={key}
              disabled={!!busy}
              aria-label={title}
              aria-describedby={databases[key] ? `database-${key}` : undefined}
              aria-pressed={engine === key}
              onClick={() => {
                if (key === engine && session) return;
                if (live) join(key, session.snapshot.threadId, session.actorId);
                else if (!session && location.hash) {
                  const params = new URLSearchParams(location.hash.slice(1));
                  join(key, params.get('room'), params.get('as') || undefined);
                } else
                  load(session?.archive ?? original, key, session?.actorId);
              }}
            >
              <span className="flex items-center gap-1.5 leading-4">
                <Icon className={color} size={16} />
                {title}
              </span>
              {databases[key] && (
                <span
                  id={`database-${key}`}
                  className="text-xs leading-4 font-normal text-slate-600"
                >
                  <span className="sr-only">{t.database} </span>
                  {databases[key]}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button
            disabled={!!busy || !session || live === 'expired'}
            onClick={share}
            title={t.share}
            aria-label={t.share}
            className="lab-button px-2 sm:px-3"
          >
            <Link2 size={17} />
            {live ? (
              <span
                role="status"
                className={
                  live === 'live'
                    ? 'flex items-center gap-1.5 text-emerald-700'
                    : 'text-amber-800'
                }
              >
                <span className="size-2 rounded-full bg-current" />
                {live === 'live' ? (
                  t.live
                ) : (
                  <span className="sr-only">{t[live]}</span>
                )}
              </span>
            ) : (
              <>
                <span className="hidden md:inline">{t.share}</span>
                <span className="hidden min-[365px]:inline md:hidden">
                  {t.shareShort}
                </span>
              </>
            )}
          </button>
          <button
            disabled={!!busy || !session}
            aria-label={t.compare}
            title={t.compare}
            onClick={compare}
            className="lab-button border-slate-900 bg-slate-900 text-white hover:bg-slate-700"
          >
            <GitCompareArrows size={17} />
            <span className="hidden min-[470px]:inline">
              {busy === 'compare' ? t.comparing : t.compare}
            </span>
          </button>
        </div>
      </header>
      {inviting && session && (
        <Invite
          session={session}
          engines={engines}
          hasMeteor={hasMeteor}
          t={t}
          onClose={() => setInviting(false)}
        />
      )}
      {live && live !== 'live' && (
        <div
          role="status"
          className="bg-amber-50 p-2 text-center text-sm text-amber-900"
        >
          {t[live]}
        </div>
      )}
      <nav className="flex gap-1 border-b border-slate-200 bg-slate-100 p-1 lg:hidden">
        {['samples', 'chat', 'inspector'].map((key) => (
          <button
            className="lab-switch"
            key={key}
            aria-pressed={panel === key}
            onClick={() => setPanel(key)}
          >
            {t[key]}
          </button>
        ))}
      </nav>
      {error && (
        <div
          role="alert"
          className="flex items-center justify-center gap-3 bg-rose-50 p-2 text-sm text-rose-900"
        >
          {error}
          {!session && (
            <button className="lab-button" onClick={() => load(samples[0])}>
              {t.fresh}
            </button>
          )}
        </div>
      )}
      <div className="lab-panels grid min-h-0 flex-1 lg:gap-4 lg:p-5">
        <aside
          className={`flex-col overflow-auto bg-white p-4 lg:flex lg:rounded-2xl lg:border lg:border-slate-200 ${panel === 'samples' ? 'flex' : 'hidden'}`}
        >
          <Library
            {...{ session, original, load }}
            busy={!!busy}
            onError={setError}
          />
        </aside>
        <div
          aria-busy={!!busy}
          inert={!!busy && busy !== 'act'}
          className={`min-h-0 min-w-0 flex-col overflow-hidden bg-white lg:flex lg:rounded-2xl lg:border lg:border-slate-200 ${panel === 'chat' ? 'flex' : 'hidden'}`}
        >
          {session ? (
            <SuperChat
              key={session.snapshot.threadId + session.actorId}
              conversation={{
                id: session.snapshot.threadId,
                title: session.archive.title,
                participants: session.archive.participants.map((p) => ({
                  ...p,
                  kind: 'human',
                })),
                thread: session.snapshot.messages,
              }}
              currentParticipantId={session.actorId}
              readOnly={live === 'expired'}
              allowAttachments={false}
              renderTextContent={plainText}
              messageLabels={{ formatRevisionTime: formatDate }}
              headerActions={
                <>
                  <label className="flex min-w-0 items-center gap-2 text-xs text-slate-600">
                    <span className="sr-only sm:not-sr-only">{t.actor}</span>
                    <select
                      aria-label={t.actor}
                      className="max-w-24 truncate rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm font-medium text-slate-900"
                      disabled={!!busy}
                      value={session.actorId}
                      onChange={(e) => update(null, e.target.value)}
                    >
                      {session.archive.participants.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    disabled={!!busy}
                    className="lab-button border-transparent px-2"
                    title={live ? t.leave : t.reset}
                    aria-label={live ? t.leave : t.reset}
                    onClick={() =>
                      live ? load(session.archive, engine) : load(original)
                    }
                  >
                    {live ? (
                      <LogOut size={16} className="rtl:-scale-x-100" />
                    ) : (
                      <RotateCcw size={16} />
                    )}
                  </button>
                </>
              }
              onMessageSent={(text) => update({ type: 'send', text })}
              onMessageEdited={(messageId, text) =>
                update({ type: 'edit', messageId, text }).catch(() => {})
              }
              onMessageReconfirmed={confirmReply}
            />
          ) : (
            <div className="m-auto text-slate-600" role="status">
              {busy && t.loading}
            </div>
          )}
        </div>
        <aside
          className={`min-h-0 min-w-0 flex-col overflow-auto bg-white p-5 lg:flex lg:rounded-2xl lg:border lg:border-slate-200 ${panel === 'inspector' ? 'flex' : 'hidden'}`}
        >
          {session && (
            <Inspector
              session={session}
              result={result}
              databases={databases}
            />
          )}
        </aside>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
