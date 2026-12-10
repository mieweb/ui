import * as React from 'react';
import { Badge } from '../Badge';
import { sampleTickets } from '../ReferenceChip/storyData';
import { useTextRenderContext } from './index';
import type {
  Participant,
  SuperChatConversation,
  SuperChatMediaAttachment,
  SuperChatMessage,
  SuperChatRenderPlugin,
} from './index';

/**
 * Fixtures for the Team Updates inbox stories: a team's running feed of
 * updates (plans, clock-ins, "working on" notes, videos, requests) that the
 * host groups into conversations — by day, person or ticket — before handing
 * them to `SuperChatInbox`. The feed's shape and the grouping live here, in the
 * host's code, as they would in an app; the library only sees conversations.
 */

// ============================================================================
// People
// ============================================================================

export const VIEWER_ID = 'u-ann';
const SYSTEM_ID = 'system';

const people: Participant[] = [
  { id: 'u-ann', kind: 'human', name: 'Ann Lee', color: '#0e7490' },
  { id: 'u-raj', kind: 'human', name: 'Raj Patel', color: '#9333ea' },
  { id: 'u-sofia', kind: 'human', name: 'Sofía Martínez', color: '#c2410c' },
  { id: SYSTEM_ID, kind: 'system', name: 'Notifications' },
];

const personById = new Map(people.map((person) => [person.id, person]));

// ============================================================================
// The feed
// ============================================================================

export type UpdateKind =
  | 'update'
  | 'plan'
  | 'working'
  | 'clock-in'
  | 'clock-out'
  | 'video'
  | 'notice';

export interface UpdatePost {
  id: string;
  authorId: string;
  kind: UpdateKind;
  /** ISO time. */
  time: string;
  text?: string;
  editedAt?: string;
  /** Not delivered yet: only its author sees it, drawn as pending. */
  scheduledFor?: string;
  /** Minutes a "working on" note's timer has run. */
  timerMinutes?: number;
  /** A document attached to the post. */
  file?: { name: string; size: number };
  /** The video's title (the clip itself is the story's sample). */
  videoTitle?: string;
}

const ticketLink = (id: string) => {
  const ticket = sampleTickets.find((t) => t.id === id)!;
  return `[${ticket.key}: ${ticket.title}](/tickets/${ticket.id})`;
};

export const olderPosts: UpdatePost[] = [
  {
    id: 'o1',
    authorId: 'u-raj',
    kind: 'update',
    time: '2026-11-06T15:20:00Z',
    text: `Wrapped up ${ticketLink('t-21')} — the catalog page now shows this year's prices.`,
  },
  {
    id: 'o2',
    authorId: 'u-sofia',
    kind: 'update',
    time: '2026-11-06T16:45:00Z',
    text: 'Fire-safety walk-through is booked for Monday morning. [@Ann Lee](/people/u-ann) can you join?',
  },
];

export const updatePosts: UpdatePost[] = [
  {
    id: 'p1',
    authorId: 'u-ann',
    kind: 'clock-in',
    time: '2026-11-09T13:58:00Z',
  },
  {
    id: 'p2',
    authorId: 'u-ann',
    kind: 'plan',
    time: '2026-11-09T14:02:00Z',
    text: [
      "**Today's plan**",
      '',
      `- [ ] ${ticketLink('t-12')}`,
      `- [ ] ${ticketLink('t-15')}`,
      '- [ ] Review PRs with [@Raj Patel](/people/u-raj)',
    ].join('\n'),
  },
  {
    id: 'p3',
    authorId: 'u-raj',
    kind: 'clock-in',
    time: '2026-11-09T14:05:00Z',
  },
  {
    id: 'p4',
    authorId: 'u-ann',
    kind: 'working',
    time: '2026-11-09T14:10:00Z',
    text: `Working on ${ticketLink('t-12')}`,
    timerMinutes: 42,
  },
  {
    id: 'p5',
    authorId: 'u-raj',
    kind: 'video',
    time: '2026-11-09T15:30:00Z',
    text: 'Walkthrough of the staging build, with the login fix in.',
    videoTitle: 'Staging build walkthrough',
  },
  {
    id: 'p6',
    authorId: 'u-ann',
    kind: 'update',
    time: '2026-11-09T16:15:00Z',
    text: `Login on phones is fixed — the keyboard no longer covers the button. Notes for ${ticketLink('t-12')} are attached.`,
    editedAt: '2026-11-09T16:20:00Z',
    file: { name: 'login-fix-notes.pdf', size: 184_320 },
  },
  {
    id: 'p7',
    authorId: 'u-ann',
    kind: 'clock-out',
    time: '2026-11-09T21:30:00Z',
  },
  {
    id: 'p8',
    authorId: 'u-sofia',
    kind: 'plan',
    time: '2026-11-10T14:00:00Z',
    text: [
      "**Today's plan**",
      '',
      `- [ ] ${ticketLink('t-15')}`,
      `- [ ] ${ticketLink('t-21')}`,
    ].join('\n'),
  },
  {
    id: 'p9',
    authorId: 'u-raj',
    kind: 'update',
    time: '2026-11-10T14:40:00Z',
    text: `Pairing with [@Sofía Martínez](/people/u-sofia) on ${ticketLink('t-15')} this morning.`,
  },
  {
    id: 'p10',
    authorId: SYSTEM_ID,
    kind: 'notice',
    time: '2026-11-10T15:05:00Z',
    text: 'Raj Patel asked to change a timesheet entry: Mon, Nov 9, 8:00 AM – 4:30 PM.',
  },
  {
    id: 'p11',
    authorId: 'u-ann',
    kind: 'update',
    time: '2026-11-10T15:30:00Z',
    text: 'Reviewing the fire-safety checklist before the walk-through.',
  },
  {
    id: 'p12',
    authorId: 'u-ann',
    kind: 'update',
    time: '2026-11-10T16:00:00Z',
    scheduledFor: '2026-11-11T13:00:00Z',
    text: 'Reminder for tomorrow: demo the login fix to the support team.',
  },
];

// ============================================================================
// Posts → conversations
// ============================================================================

export type GroupBy = 'all' | 'day' | 'person' | 'ticket';

export const GROUP_BY_LABELS: Record<GroupBy, string> = {
  all: 'All updates',
  day: 'Day',
  person: 'Person',
  ticket: 'Ticket',
};

const NOTICE_PREFIX = 'notice-actions:';

/** The placeholder attachment a message carries so the host can draw buttons in it. */
const noticeMedia = (id: string): SuperChatMediaAttachment[] => [
  { id: `${NOTICE_PREFIX}${id}`, kind: 'image', src: '' },
];

export const isNoticeMedia = (attachment: SuperChatMediaAttachment) =>
  attachment.id.startsWith(NOTICE_PREFIX);

export const noticeIdOf = (attachment: SuperChatMediaAttachment) =>
  attachment.id.slice(NOTICE_PREFIX.length);

const formatClock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });

const nameOf = (id: string) => personById.get(id)?.name ?? 'Someone';

function toMessage(post: UpdatePost, videoUrl: string): SuperChatMessage {
  const base = { id: post.id, participantId: post.authorId, time: post.time };
  switch (post.kind) {
    case 'clock-in':
    case 'clock-out':
      return {
        ...base,
        type: 'system',
        participantId: SYSTEM_ID,
        text: `${nameOf(post.authorId)} clocked ${post.kind === 'clock-in' ? 'in' : 'out'} · ${formatClock(post.time)}`,
      };
    case 'video':
      return {
        ...base,
        text: post.text,
        media: [
          {
            id: `video-${post.id}`,
            kind: 'video',
            src: videoUrl,
            title: post.videoTitle,
            caption: post.text,
          },
        ],
      };
    case 'notice':
      return { ...base, text: post.text, media: noticeMedia(post.id) };
    default:
      return {
        ...base,
        text: post.text,
        ...(post.editedAt ? { editedAt: post.editedAt } : {}),
        ...(post.scheduledFor
          ? { scheduledFor: post.scheduledFor, status: 'pending' as const }
          : {}),
        ...(post.file
          ? {
              files: [
                {
                  id: `file-${post.id}`,
                  name: post.file.name,
                  url: '#',
                  size: post.file.size,
                },
              ],
            }
          : {}),
      };
  }
}

/** The key and title of the conversation a post sits in. */
function threadOf(post: UpdatePost, groupBy: GroupBy): [string, string] {
  switch (groupBy) {
    case 'all':
      return ['all', GROUP_BY_LABELS.all];
    case 'day': {
      const date = new Date(post.time);
      const title = date.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
      return [title, title];
    }
    case 'person':
      return [post.authorId, nameOf(post.authorId)];
    case 'ticket': {
      // A post threads under the first ticket it links.
      const id = /\/tickets\/([^)\s]+)/.exec(post.text ?? '')?.[1];
      const ticket = sampleTickets.find((t) => t.id === id);
      return ticket
        ? [ticket.id, `${ticket.key}: ${ticket.title}`]
        : ['none', 'No ticket'];
    }
  }
}

/**
 * The feed as conversations, newest-active first. A scheduled post stays out
 * of everyone's thread but its author's, as it would until it is delivered.
 */
export function groupUpdates(
  posts: UpdatePost[],
  groupBy: GroupBy,
  videoUrl: string,
  viewerId: string = VIEWER_ID
): SuperChatConversation[] {
  const threads = new Map<string, SuperChatConversation>();
  const visible = posts
    .filter((post) => !post.scheduledFor || post.authorId === viewerId)
    .sort((a, b) => a.time.localeCompare(b.time));

  for (const post of visible) {
    const [key, title] = threadOf(post, groupBy);
    const message = toMessage(post, videoUrl);
    const thread = threads.get(key);
    if (thread) {
      thread.thread.push(message);
      thread.lastActivity = post.time;
    } else {
      threads.set(key, {
        id: `${groupBy}:${key}`,
        title,
        participants: people,
        thread: [message],
        lastActivity: post.time,
      });
    }
  }

  return [...threads.values()].sort((a, b) =>
    String(b.lastActivity).localeCompare(String(a.lastActivity))
  );
}

// ============================================================================
// Host render plugin: a running timer beside a ticket link
// ============================================================================

const timers = new Map(
  updatePosts.flatMap((post) =>
    post.timerMinutes !== undefined
      ? [[post.id, post.timerMinutes] as const]
      : []
  )
);

/**
 * `plugin` with the time a "working on" note's timer has run beside its ticket
 * link. It wraps the references plugin's link, so every other link renders
 * as it did. The app's version reads the timer from the post and ticks live.
 */
export function withWorkingTimer(
  plugin: SuperChatRenderPlugin
): SuperChatRenderPlugin {
  const found = plugin.components?.a;
  if (!found) return plugin;
  const Link: React.ComponentType<Record<string, unknown>> = found;

  function WorkingTicketLink(props: Record<string, unknown>) {
    const { messageId } = useTextRenderContext();
    const minutes = timers.get(messageId);
    if (minutes === undefined) return <Link {...props} />;
    return (
      <span className="inline-flex max-w-full flex-wrap items-center gap-1 align-middle">
        <Link {...props} />
        <Badge variant="secondary" size="sm">
          {minutes} min
        </Badge>
      </span>
    );
  }

  return {
    ...plugin,
    name: `${plugin.name}+working-timer`,
    components: { ...plugin.components, a: WorkingTicketLink },
  };
}
