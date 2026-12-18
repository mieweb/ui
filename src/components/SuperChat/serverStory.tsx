import * as React from 'react';
import { Bell, RotateCcw } from 'lucide-react';
import {
  createMemoryStore,
  createSuperChatServer,
  type ChatEvent,
  type Command,
  type PushNotice,
} from '../../../packages/superchat-server/src/index';
import { Button } from '../Button';
import { SuperChat } from './SuperChat';
import {
  createStandup,
  editedQuestion,
  lateReply,
  correctedAnswer,
  riley,
} from './standupStoryData';

const steps = [
  {
    label: 'Edit question',
    actor: 'alex',
    command: { type: 'edit', messageId: '1', text: editedQuestion },
  },
  {
    label: 'Add late reply',
    actor: 'riley',
    command: { type: 'send', text: lateReply },
  },
  {
    label: 'Correct answer',
    actor: 'sam',
    command: { type: 'edit', messageId: '2', text: correctedAnswer },
  },
] as const;

// Storybook is the only consumer that puts this service in a browser.
// Production hosts keep authorize, the store and the delivery worker private.
async function startThread() {
  const { initial, nextTime } = createStandup();
  const people = [...initial.participants, riley];
  const times = initial.thread.map((m) => new Date(m.time).getTime());
  const chat = createSuperChatServer({
    store: createMemoryStore(),
    authorize: (actor, threadId) =>
      threadId === initial.id && people.some((p) => p.id === actor),
    pushSubscribers: () => ['sam', 'maya'],
    now: () => times.shift() ?? nextTime().getTime(),
  });
  for (const [expectedVersion, message] of initial.thread.entries()) {
    await chat.execute(message.participantId, initial.id, {
      type: 'send',
      text: message.text,
      expectedVersion,
    });
  }
  const snapshot = await chat.getThread('sam', initial.id);
  return {
    chat,
    people,
    initial,
    snapshot,
    events: [] as ChatEvent[],
    pushes: [] as PushNotice[],
    step: 0,
  };
}

export function ServerLifecycleDemo() {
  const [run, setRun] = React.useState(0);
  const [session, setSession] =
    React.useState<Awaited<ReturnType<typeof startThread>>>();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    void startThread().then(
      (current) => {
        if (active) setSession(current);
      },
      () => {
        if (active) setError(true);
      }
    );
    return () => {
      active = false;
    };
  }, [run]);

  if (!session)
    return (
      <p role="status">
        {error ? 'Could not load the thread.' : 'Loading thread…'}
      </p>
    );
  const { chat, people, initial, snapshot, events, pushes, step } = session;
  const { threadId, version } = snapshot;
  const action = steps[step];
  const viewer = step === steps.length ? 'riley' : 'sam';
  const name = (id: string) => people.find((p) => p.id === id)?.name;

  const recipients = new Map<string, string[]>();
  for (const event of events) {
    const audience = recipients.get(event.type) ?? [];
    audience.push(
      'recipientId' in event
        ? (name(event.recipientId) ?? event.recipientId)
        : 'Everyone in the thread'
    );
    recipients.set(event.type, audience);
  }

  const execute = async (actor: string, command: Command) => {
    setBusy(true);
    setError(false);
    try {
      const updated = await chat.execute(actor, threadId, command);
      const events: ChatEvent[] = [];
      const pushes: PushNotice[] = [];
      await chat.deliverSince(threadId, version, {
        async publish(event) {
          events.push(event);
        },
        async push(notice) {
          pushes.push(notice);
        },
      });
      setSession({
        ...session,
        snapshot: updated,
        events,
        pushes,
        step: command.type === 'reconfirm' ? step : step + 1,
      });
    } catch (cause) {
      if (command.type === 'reconfirm') setError(true);
      throw cause;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="text-foreground mx-auto flex w-full max-w-6xl flex-col">
      <div className="border-border flex flex-wrap items-center gap-2 border-b p-3">
        <h2 className="me-auto text-sm font-semibold">Server lifecycle</h2>
        {action && (
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              void execute(action.actor, {
                ...action.command,
                expectedVersion: version,
              }).catch(() => setError(true))
            }
          >
            {action.label}
          </Button>
        )}
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Reset"
          title="Reset"
          disabled={busy}
          onClick={() => {
            setError(false);
            setSession(undefined);
            setRun((n) => n + 1);
          }}
        >
          <RotateCcw size={16} aria-hidden="true" />
        </Button>
      </div>
      {error && (
        <p role="alert">Could not update the thread. Reset to try again.</p>
      )}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1">
          <SuperChat
            conversation={{
              ...initial,
              thread: snapshot.messages,
              participants: step >= 2 ? people : initial.participants,
            }}
            currentParticipantId={viewer}
            allowAttachments={false}
            composerProps={{
              disabled: true,
              placeholder: 'Use the scenario controls above',
            }}
            onMessageReconfirmed={(id) =>
              execute(viewer, {
                type: 'reconfirm',
                messageIds: [id],
                expectedVersion: version,
              })
            }
          />
        </div>
        <aside
          aria-label="Server activity"
          className="border-border bg-muted/30 max-h-[42%] overflow-y-auto border-t p-3 text-sm md:max-h-none md:w-96 md:border-s md:border-t-0 md:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">Server activity</h3>
            <span
              className="bg-background border-border rounded-full border px-2 py-1 text-xs"
              role="status"
            >
              Version {version.toLocaleString()}
            </span>
          </div>
          <p className="text-muted-foreground mt-1 text-xs">
            In memory · Viewing as {name(viewer)}
          </p>
          <div className="border-border my-2 border-y py-2 md:my-4 md:py-4">
            <code dir="ltr" className="text-xs">
              {events.length ? 'execute → deliverSince' : 'getThread'}
            </code>
            {events.length === 0 && (
              <p className="mt-1">
                Fetched the coffee invitation and three replies.
              </p>
            )}
            <ul className="mt-2 space-y-1 md:space-y-2" aria-live="polite">
              {Array.from(recipients, ([type, audience]) => (
                <li
                  key={type}
                  className="bg-background border-border rounded-md border px-2 py-1 md:p-3"
                >
                  <code dir="ltr" className="block text-xs break-all">
                    {type}
                  </code>
                  <span className="text-muted-foreground text-xs">
                    {audience.join(', ')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="flex items-center gap-2 font-semibold">
              <Bell aria-hidden="true" size={16} />
              Push preview
            </h4>
            <span>
              {pushes.length
                ? pushes.map((p) => name(p.recipientId)).join(', ')
                : 'No push for this action.'}
            </span>
          </div>
          <p className="text-muted-foreground mt-1 text-xs">
            Sam and Maya subscribe to edits. Delivery is simulated.
          </p>
          <details className="border-border mt-3 border-t pt-3 text-xs">
            <summary className="focus-visible:ring-ring cursor-pointer rounded font-semibold focus-visible:ring-2">
              Meteor and HTTP calls
            </summary>
            <dl dir="ltr" className="mt-2 space-y-2">
              {[
                ['superchat.getThread', 'GET /threads/standup'],
                ['superchat.execute', 'POST /threads/standup/commands'],
                [
                  'superchat.eventsSince',
                  `GET /threads/standup/events?after=${version}`,
                ],
              ].map(([method, route]) => (
                <div key={method}>
                  <dt className="font-medium">{method}</dt>
                  <dd className="text-muted-foreground break-all">
                    <code>{route}</code>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-3">
              Subscribe to <code>superchat.thread</code> for live Meteor
              snapshots. Fetch missed events from the version you last
              processed.
            </p>
          </details>
        </aside>
      </div>
    </div>
  );
}
