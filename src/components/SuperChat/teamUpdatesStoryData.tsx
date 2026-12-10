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

/** The people a conversation can include. */
export const teamMembers = people.filter((person) => person.kind === 'human');

// ============================================================================
// Teams, conversations and sessions
// ============================================================================

export interface Team {
  id: string;
  name: string;
}

/** The viewer's own posts across every team, not a team. */
export const PERSONAL_VIEW = 'personal';

export const teams: Team[] = [
  { id: 'alpha', name: 'Test Team Alpha' },
  { id: 'guild', name: 'Design Guild' },
];

/** What a team's Huddle notifies the viewer about. */
export type NotifyLevel = 'all' | 'mentions' | 'mute';

export const NOTIFY_LEVELS: {
  level: NotifyLevel;
  label: string;
  description: string;
}[] = [
  {
    level: 'all',
    label: 'All posts',
    description: "Every update in this team's Huddle",
  },
  {
    level: 'mentions',
    label: 'Mentions & replies',
    description: 'Only when someone @mentions you',
  },
  {
    level: 'mute',
    label: 'Mute',
    description: 'No pop-ups, nothing under the bell',
  },
];

/** A conversation posts go into: a workday, a team conversation or a direct message. */
export interface Topic {
  id: string;
  teamId: string;
  kind: 'workday' | 'group' | 'direct';
  title: string;
  /** A name everyone sees, set by renaming it for everyone. */
  label?: string;
  /** A name only the viewer sees. */
  myLabel?: string;
}

export const topicTitle = (topic: Topic) =>
  topic.myLabel ?? topic.label ?? topic.title;

export const topics: Topic[] = [
  { id: 'wd-nov9', teamId: 'alpha', kind: 'workday', title: 'Mon, Nov 9' },
  { id: 'wd-nov10', teamId: 'alpha', kind: 'workday', title: 'Tue, Nov 10' },
  {
    id: 'g-release',
    teamId: 'alpha',
    kind: 'group',
    title: 'Release planning',
  },
  { id: 'd-raj', teamId: 'alpha', kind: 'direct', title: 'Raj Patel' },
  { id: 'wd-guild', teamId: 'guild', kind: 'workday', title: 'Tue, Nov 10' },
  { id: 'g-crit', teamId: 'guild', kind: 'group', title: 'Design crit' },
];

/** The workday that comes with the older posts "Load older" brings. */
export const olderTopics: Topic[] = [
  { id: 'wd-nov6', teamId: 'alpha', kind: 'workday', title: 'Fri, Nov 6' },
];

/** A clock-in to clock-out, with its posts; no `end` while it runs. */
interface Session {
  id: string;
  authorId: string;
  start: string;
  end?: string;
}

const sessions: Session[] = [
  {
    id: 's-ann',
    authorId: 'u-ann',
    start: '2026-11-09T13:58:00Z',
    end: '2026-11-09T21:30:00Z',
  },
  { id: 's-raj', authorId: 'u-raj', start: '2026-11-09T14:05:00Z' },
  { id: 's-sofia', authorId: 'u-sofia', start: '2026-11-10T14:00:00Z' },
];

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
  teamId: string;
  /** The conversation (topic) it was posted to. */
  conversationId: string;
  /** The clock-in to clock-out it belongs to, if any. */
  sessionId?: string;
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

const post = (
  fields: Omit<UpdatePost, 'teamId'> & { teamId?: string }
): UpdatePost => ({ teamId: 'alpha', ...fields });

export const olderPosts: UpdatePost[] = [
  post({
    id: 'o1',
    conversationId: 'wd-nov6',
    authorId: 'u-raj',
    kind: 'update',
    time: '2026-11-06T15:20:00Z',
    text: `Wrapped up ${ticketLink('t-21')} — the catalog page now shows this year's prices.`,
  }),
  post({
    id: 'o2',
    conversationId: 'wd-nov6',
    authorId: 'u-sofia',
    kind: 'update',
    time: '2026-11-06T16:45:00Z',
    text: 'Fire-safety walk-through is booked for Monday morning. [@Ann Lee](/people/u-ann) can you join?',
  }),
];

export const updatePosts: UpdatePost[] = [
  post({
    id: 'p1',
    conversationId: 'wd-nov9',
    sessionId: 's-ann',
    authorId: 'u-ann',
    kind: 'clock-in',
    time: '2026-11-09T13:58:00Z',
  }),
  post({
    id: 'p2',
    conversationId: 'wd-nov9',
    sessionId: 's-ann',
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
  }),
  post({
    id: 'p3',
    conversationId: 'wd-nov9',
    sessionId: 's-raj',
    authorId: 'u-raj',
    kind: 'clock-in',
    time: '2026-11-09T14:05:00Z',
  }),
  post({
    id: 'p4',
    conversationId: 'wd-nov9',
    sessionId: 's-ann',
    authorId: 'u-ann',
    kind: 'working',
    time: '2026-11-09T14:10:00Z',
    text: `Working on ${ticketLink('t-12')}`,
    timerMinutes: 42,
  }),
  post({
    id: 'p5',
    conversationId: 'wd-nov9',
    sessionId: 's-raj',
    authorId: 'u-raj',
    kind: 'video',
    time: '2026-11-09T15:30:00Z',
    text: 'Walkthrough of the staging build, with the login fix in.',
    videoTitle: 'Staging build walkthrough',
  }),
  post({
    id: 'p6',
    conversationId: 'wd-nov9',
    sessionId: 's-ann',
    authorId: 'u-ann',
    kind: 'update',
    time: '2026-11-09T16:15:00Z',
    text: `Login on phones is fixed — the keyboard no longer covers the button. Notes for ${ticketLink('t-12')} are attached.`,
    editedAt: '2026-11-09T16:20:00Z',
    file: { name: 'login-fix-notes.pdf', size: 184_320 },
  }),
  post({
    id: 'p7',
    conversationId: 'wd-nov9',
    sessionId: 's-ann',
    authorId: 'u-ann',
    kind: 'clock-out',
    time: '2026-11-09T21:30:00Z',
  }),
  post({
    id: 'p8',
    conversationId: 'wd-nov10',
    sessionId: 's-sofia',
    authorId: 'u-sofia',
    kind: 'plan',
    time: '2026-11-10T14:00:00Z',
    text: [
      "**Today's plan**",
      '',
      `- [ ] ${ticketLink('t-15')}`,
      `- [ ] ${ticketLink('t-21')}`,
    ].join('\n'),
  }),
  post({
    id: 'p9',
    conversationId: 'wd-nov10',
    authorId: 'u-raj',
    kind: 'update',
    time: '2026-11-10T14:40:00Z',
    text: `Pairing with [@Sofía Martínez](/people/u-sofia) on ${ticketLink('t-15')} this morning.`,
  }),
  post({
    id: 'p10',
    conversationId: 'wd-nov10',
    authorId: SYSTEM_ID,
    kind: 'notice',
    time: '2026-11-10T15:05:00Z',
    text: 'Raj Patel asked to change a timesheet entry: Mon, Nov 9, 8:00 AM – 4:30 PM.',
  }),
  post({
    id: 'p11',
    conversationId: 'wd-nov10',
    authorId: 'u-ann',
    kind: 'update',
    time: '2026-11-10T15:30:00Z',
    text: 'Reviewing the fire-safety checklist before the walk-through.',
  }),
  post({
    id: 'p12',
    conversationId: 'wd-nov10',
    authorId: 'u-ann',
    kind: 'update',
    time: '2026-11-10T16:00:00Z',
    scheduledFor: '2026-11-11T13:00:00Z',
    text: 'Reminder for tomorrow: demo the login fix to the support team.',
  }),
  post({
    id: 'p13',
    conversationId: 'g-release',
    authorId: 'u-raj',
    kind: 'update',
    time: '2026-11-10T15:10:00Z',
    text: `Can we freeze the build on Thursday? ${ticketLink('t-12')} is the last blocker.`,
  }),
  post({
    id: 'p14',
    conversationId: 'g-release',
    authorId: 'u-ann',
    kind: 'update',
    time: '2026-11-10T15:20:00Z',
    text: 'Thursday works. I will cut the release notes tomorrow.',
  }),
  post({
    id: 'p15',
    conversationId: 'd-raj',
    authorId: 'u-raj',
    kind: 'update',
    time: '2026-11-10T15:45:00Z',
    text: 'Thanks for the review, [@Ann Lee](/people/u-ann).',
  }),
  post({
    id: 'p16',
    teamId: 'guild',
    conversationId: 'g-crit',
    authorId: 'u-sofia',
    kind: 'update',
    time: '2026-11-10T16:30:00Z',
    text: 'Posted the new empty-state illustrations for crit.',
  }),
  post({
    id: 'p17',
    teamId: 'guild',
    conversationId: 'wd-guild',
    authorId: 'u-ann',
    kind: 'update',
    time: '2026-11-10T16:45:00Z',
    text: 'Pairing on the design tokens audit this afternoon.',
  }),
];

// ============================================================================
// Posts → conversations
// ============================================================================

/** How the feed is cut into conversations, as Huddle's Group by offers. */
export type GroupBy = 'all' | 'conversation' | 'session' | 'person' | 'ticket';

export const GROUP_BY_LABELS: Record<GroupBy, string> = {
  all: 'All',
  conversation: 'Conversation',
  session: 'Session',
  person: 'Author',
  ticket: 'Ticket',
};

export const GROUP_BY_DESCRIPTIONS: Record<GroupBy, string> = {
  all: 'Every update in one thread, oldest first',
  conversation:
    'Stand-up to stand-up threads, team conversations and direct messages',
  session: 'Each clock-in to clock-out with its plan, updates and wrap-up',
  person: 'Posts written by one teammate, visible to the whole team',
  ticket: 'Updates grouped by the work item they link to',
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

const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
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
function threadOf(
  post: UpdatePost,
  groupBy: GroupBy,
  topicById: Map<string, Topic>
): [string, string] {
  switch (groupBy) {
    case 'all':
      return ['feed', 'All updates'];
    case 'conversation': {
      const topic = topicById.get(post.conversationId);
      return [post.conversationId, topic ? topicTitle(topic) : 'Conversation'];
    }
    case 'session': {
      const session = sessions.find((s) => s.id === post.sessionId);
      if (!session) return ['off', 'Off the clock'];
      const range = session.end
        ? `${formatClock(session.start)} – ${formatClock(session.end)}`
        : `since ${formatClock(session.start)}`;
      return [
        session.id,
        `${formatDay(session.start)} · ${nameOf(session.authorId)} · ${range}`,
      ];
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

/** The posts a team view shows: that team's, or only the viewer's own in Personal. */
export function postsInView(
  posts: UpdatePost[],
  teamId: string,
  viewerId: string = VIEWER_ID
): UpdatePost[] {
  return posts.filter((post) =>
    teamId === PERSONAL_VIEW
      ? post.authorId === viewerId
      : post.teamId === teamId
  );
}

/**
 * The feed as conversations, newest-active first. A scheduled post stays out
 * of everyone's thread but its author's, as it would until it is delivered.
 * Grouped by Conversation, every topic of the view lists, even an empty one.
 */
export function groupUpdates(
  posts: UpdatePost[],
  groupBy: GroupBy,
  videoUrl: string,
  allTopics: Topic[],
  teamId: string,
  viewerId: string = VIEWER_ID
): SuperChatConversation[] {
  const topicById = new Map(allTopics.map((topic) => [topic.id, topic]));
  const threads = new Map<string, SuperChatConversation>();
  const visible = postsInView(posts, teamId, viewerId)
    .filter((post) => !post.scheduledFor || post.authorId === viewerId)
    .sort((a, b) => a.time.localeCompare(b.time));

  const empty = (id: string, title: string): SuperChatConversation => ({
    id: `${groupBy}:${id}`,
    title,
    participants: people,
    thread: [],
  });

  if (groupBy === 'conversation') {
    for (const topic of allTopics) {
      if (teamId === PERSONAL_VIEW || topic.teamId === teamId) {
        threads.set(topic.id, empty(topic.id, topicTitle(topic)));
      }
    }
  }

  for (const post of visible) {
    const [key, title] = threadOf(post, groupBy, topicById);
    const thread = threads.get(key) ?? empty(key, title);
    thread.thread.push(toMessage(post, videoUrl));
    thread.lastActivity = post.time;
    threads.set(key, thread);
  }

  return [...threads.values()].sort((a, b) =>
    String(b.lastActivity ?? '').localeCompare(String(a.lastActivity ?? ''))
  );
}

// ============================================================================
// Search
// ============================================================================

/** A link's target isn't searched, only what it shows. */
const withoutLinkTargets = (text: string) => text.replace(/\]\([^)]*\)/g, ']');

const words = (query: string) =>
  query.toLowerCase().split(/\s+/).filter(Boolean);

/**
 * `conversations` narrowed by a search. Grouped by All, single posts are
 * filtered; any other grouping keeps a whole thread once its title or any
 * post matches, so the thread being read doesn't vanish mid-search.
 */
export function searchConversations(
  conversations: SuperChatConversation[],
  query: string,
  groupBy: GroupBy
): SuperChatConversation[] {
  const needed = words(query);
  if (needed.length === 0) return conversations;
  const matches = (text: string) => {
    const haystack = text.toLowerCase();
    return needed.every((word) => haystack.includes(word));
  };
  const messageText = (message: SuperChatMessage) =>
    `${withoutLinkTargets(message.text ?? '')} ${nameOf(message.participantId)}`;

  if (groupBy === 'all') {
    return conversations
      .map((c) => ({
        ...c,
        thread: c.thread.filter((message) => matches(messageText(message))),
      }))
      .filter((c) => c.thread.length > 0);
  }
  return conversations.filter(
    (c) => matches(c.title) || matches(c.thread.map(messageText).join(' '))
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
